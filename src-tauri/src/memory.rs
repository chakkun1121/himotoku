#[cfg(not(any(windows, target_os = "macos")))]
use std::sync::atomic::{AtomicUsize, Ordering};
const MIB: usize = 1 << 20;
#[cfg(not(any(windows, target_os = "macos")))]
static MOBILE_FREE: AtomicUsize = AtomicUsize::new(usize::MAX);
#[cfg(target_os = "android")]
static MOBILE_THRESHOLD: AtomicUsize = AtomicUsize::new(0);
#[cfg(target_os = "android")]
#[tauri::command]
pub fn mobile_memory(
    free_mib: usize,
    trim: bool,
    threshold_mib: usize,
    cache: tauri::State<crate::raster::Cache>,
) {
    MOBILE_THRESHOLD.store(threshold_mib.saturating_mul(MIB), Ordering::Relaxed);
    MOBILE_FREE.store(free_mib.saturating_mul(MIB), Ordering::Relaxed);
    if trim || free_mib == 0 {
        cache.request_trim();
    }
}

pub struct Memory {
    pub available: usize,
    pub reserve: usize,
}
impl Memory {
    #[cfg(target_os = "macos")]
    fn capacity() -> (usize, usize) {
        // Keep one host port for the lifetime of the process, including repeated trim checks.
        static HOST: std::sync::OnceLock<libc::mach_port_t> = std::sync::OnceLock::new();
        let host = *HOST.get_or_init(|| unsafe { libc::mach_host_self() });
        let mut count = libc::HOST_VM_INFO64_COUNT;
        // SAFETY: vm_statistics64 is a zero-initializable C struct. The count is
        // the size in integer_t units, not bytes. Older kernels fill a prefix.
        let mut stats: libc::vm_statistics64 = unsafe { std::mem::zeroed() };
        let (page, pages, result) = unsafe {
            (
                libc::sysconf(libc::_SC_PAGESIZE),
                libc::sysconf(libc::_SC_PHYS_PAGES),
                libc::host_statistics64(
                    host,
                    libc::HOST_VM_INFO64,
                    std::ptr::addr_of_mut!(stats).cast(),
                    &mut count,
                ),
            )
        };
        if result != libc::KERN_SUCCESS || page <= 0 || pages <= 0 {
            return (768 * MIB, 2048 * MIB);
        }
        // Free includes speculative pages. Count only cleanable inactive file pages.
        let reusable = stats.inactive_count.min(stats.external_page_count);
        let free = stats.free_count as usize + reusable as usize;
        (
            free.saturating_mul(page as usize),
            (pages as usize).saturating_mul(page as usize),
        )
    }

    #[cfg(windows)]
    fn capacity() -> (usize, usize) {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        // SAFETY: the buffer has the expected size and lives for the entire call.
        if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
            return (768 * MIB, 2048 * MIB);
        }
        let free = status.ullAvailPhys.min(status.ullAvailPageFile);
        (free as usize, status.ullTotalPhys as usize)
    }

    #[cfg(not(any(windows, target_os = "macos")))]
    fn capacity() -> (usize, usize) {
        let text = std::fs::read_to_string("/proc/meminfo").unwrap_or_default();
        let value = |key: &str| {
            text.lines().find_map(|line| {
                line.strip_prefix(key)?
                    .split_whitespace()
                    .next()?
                    .parse::<usize>()
                    .ok()?
                    .checked_mul(1024)
            })
        };
        let reported = MOBILE_FREE.load(Ordering::Relaxed);
        let mut available = value("MemAvailable:")
            .unwrap_or_else(|| {
                if reported == usize::MAX {
                    768 * MIB
                } else {
                    reported
                }
            })
            .min(reported);
        let mut total = value("MemTotal:").unwrap_or(2048 * MIB);
        #[cfg(target_os = "linux")]
        if let Ok(group) = std::fs::read_to_string("/proc/self/cgroup") {
            if let Some(path) = group.lines().find_map(|l| l.strip_prefix("0::/")) {
                let root = std::path::Path::new("/sys/fs/cgroup");
                let mut dir = root.join(path);
                while dir.starts_with(root) {
                    let read = |file| {
                        std::fs::read_to_string(dir.join(file))
                            .ok()?
                            .trim()
                            .parse::<usize>()
                            .ok()
                    };
                    let limit = read("memory.max")
                        .into_iter()
                        .chain(read("memory.high"))
                        .min();
                    if let (Some(limit), Some(used)) = (limit, read("memory.current")) {
                        total = total.min(limit);
                        available = available.min(limit.saturating_sub(used));
                    }
                    if !dir.pop() {
                        break;
                    }
                }
            }
        }
        (available, total)
    }
    pub fn current() -> Self {
        let (available, total) = Self::capacity();
        let reserve = (total / 6).clamp(384 * MIB, 4096 * MIB);
        Self { available, reserve }
    }
    #[cfg(target_os = "linux")]
    pub fn tight_for_webkit(&self) -> bool {
        self.available < self.reserve.max(1536 * MIB)
    }
    // A short-lived decoder can use more than the persistent raster cache.
    // Keep the Android low-memory threshold plus WebView headroom untouched.
    pub fn decode_budget(&self) -> usize {
        #[cfg(target_os = "android")]
        return self.mobile_decode_budget(MOBILE_THRESHOLD.load(Ordering::Relaxed));
        #[cfg(not(target_os = "android"))]
        {
            // A small transient tile may still fit when the desktop cache
            // budget is exhausted on a large, busy machine.
            self.budget(0)
                .max(self.available.saturating_sub(512 * MIB) / 8)
        }
    }
    #[cfg(any(target_os = "android", test))]
    fn mobile_decode_budget(&self, threshold: usize) -> usize {
        let reserve = if threshold == 0 {
            self.reserve
        } else {
            threshold.max(128 * MIB)
        };
        let spare = self
            .available
            .saturating_sub(reserve.saturating_add(128 * MIB));
        spare - spare / 4
    }
    pub fn low(&self) -> bool {
        self.available < self.reserve
    }
    pub fn budget(&self, held: usize) -> usize {
        // Leave a band of headroom between spilling and growing again.
        let limit = if cfg!(target_os = "android") {
            64 * MIB
        } else {
            usize::MAX
        };
        self.available
            .saturating_add(held)
            .saturating_sub(self.reserve + 128 * MIB)
            .min(limit)
    }
}

// One 512² RGBA tile is at most one MiB. Leave headroom for native
// decoding and duplicate WebKit/GPU surfaces, even on a large desktop.
#[tauri::command]
pub fn tile_budget() -> usize {
    tile_capacity(Memory::current(), cfg!(target_os = "android"))
}

fn tile_capacity(memory: Memory, mobile: bool) -> usize {
    let spare = memory.available.saturating_sub(memory.reserve + 128 * MIB);
    if mobile {
        // ActivityManager can ask us to trim well before system RAM runs out.
        return match spare / MIB {
            0..=511 => 0,
            512..=1535 => 16,
            1536..=3071 => 32,
            _ => 48,
        };
    }
    // At most 1/32 of spare RAM for RGBA, allowing multiple surface copies.
    (spare / (32 * MIB)).min(384) / 16 * 16
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[test]
    fn webkit_headroom() {
        let mut mem = Memory {
            available: 1024 * MIB,
            reserve: 384 * MIB,
        };
        assert!(mem.tight_for_webkit());
        mem.available = 8192 * MIB;
        assert!(!mem.tight_for_webkit());
        mem.reserve = 4096 * MIB;
        mem.available = 3072 * MIB;
        assert!(mem.tight_for_webkit());
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn macos_reports_system_memory() {
        let (available, total) = Memory::capacity();
        assert!(total > 2048 * MIB && available <= total);
    }

    #[test]
    fn display_cache_reserves_headroom_and_caps_growth() {
        let tiles = |mib, mobile| {
            tile_capacity(
                Memory {
                    available: mib * MIB,
                    reserve: 1024 * MIB,
                },
                mobile,
            )
        };
        for mobile in [false, true] {
            assert_eq!(tiles(512, mobile), 0);
            assert_eq!(tiles(1663, mobile), 0);
            assert_eq!(tiles(1664, mobile), 16);
        }
        assert_eq!(tiles(5248, false), 128);
        assert_eq!(tiles(49152, false), 384);
        assert_eq!(tiles(49152, true), 48);
    }

    #[test]
    fn android_decoder_uses_os_threshold_and_keeps_headroom() {
        let room = |free| Memory {
            available: free * MIB,
            reserve: 2048 * MIB,
        };
        assert_eq!(room(0).mobile_decode_budget(256 * MIB), 0);
        assert_eq!(room(380).mobile_decode_budget(256 * MIB), 0);
        assert_eq!(room(768).mobile_decode_budget(0), 0);
        assert!(room(512).mobile_decode_budget(256 * MIB) > 512 * 512 * 40);
        assert!(room(1280).mobile_decode_budget(256 * MIB) >= 4000 * 3000 * 48);
        assert!(room(1280).mobile_decode_budget(256 * MIB) < 1024 * MIB);
    }

    #[test]
    fn ample_ram_and_sudden_pressure() {
        let high = Memory {
            available: 48 * 1024 * MIB,
            reserve: 4096 * MIB,
        };
        assert!(high.budget(0) > 24 * 1024 * MIB);
        let low = Memory {
            available: 128 * MIB,
            reserve: 1024 * MIB,
        };
        assert!(low.low());
        assert_eq!(low.budget(512 * MIB), 0);
        assert!(low.budget(2048 * MIB) < 2048 * MIB);
    }
}
