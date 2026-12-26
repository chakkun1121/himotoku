mod budget;
#[cfg(not(any(windows, target_os = "macos")))]
mod procfs;
#[cfg(any(windows, target_os = "macos"))]
mod system;
#[cfg(test)]
mod tests;

#[cfg(not(any(windows, target_os = "macos")))]
use std::sync::atomic::{AtomicUsize, Ordering};
const MIB: usize = 1 << 20;
const FALLBACK: (usize, usize) = (768 * MIB, 2048 * MIB);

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
    pub fn current() -> Self {
        let (available, total) = Self::capacity();
        let reserve = (total / 6).clamp(384 * MIB, 4096 * MIB);
        Self { available, reserve }
    }
    #[cfg(target_os = "linux")]
    pub fn tight_for_webkit(&self) -> bool {
        self.available < self.reserve.max(1536 * MIB)
    }
    pub fn low(&self) -> bool {
        self.available < self.reserve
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
