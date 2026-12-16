use std::sync::atomic::{AtomicUsize, Ordering};
const MIB: usize = 1 << 20;
static MOBILE_FREE: AtomicUsize = AtomicUsize::new(usize::MAX);
#[cfg(target_os = "android")]
#[tauri::command]
pub fn mobile_memory(free_mib: usize, trim: bool, cache: tauri::State<crate::raster::Cache>) {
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
    pub fn current() -> Self {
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
        let mut available = value("MemAvailable:")
            .unwrap_or(768 * MIB)
            .min(MOBILE_FREE.load(Ordering::Relaxed));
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
                    if let (Some(limit), Some(used)) = (read("memory.max"), read("memory.current"))
                    {
                        total = total.min(limit);
                        available = available.min(limit.saturating_sub(used));
                    }
                    if !dir.pop() {
                        break;
                    }
                }
            }
        }
        let reserve = (total / 6).clamp(384 * MIB, 4096 * MIB);
        Self { available, reserve }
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

#[cfg(test)]
mod tests {
    use super::*;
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
