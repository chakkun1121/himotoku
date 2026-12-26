use super::{MIB, Memory};
#[cfg(target_os = "android")]
use super::{MOBILE_THRESHOLD, Ordering};

impl Memory {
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
    pub(super) fn mobile_decode_budget(&self, threshold: usize) -> usize {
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
