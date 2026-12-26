use super::{Cache, Memory, Ordering, Pixels, history};

impl Cache {
    #[cfg(any(target_os = "android", test))]
    pub fn request_trim(&self) {
        self.2.store(true, Ordering::Release);
        if let Some(thread) = self.3.get() {
            thread.unpark()
        }
    }
    // Busy renderers keep their data until the next pass. Never lose a trim
    // request just because a tile was being sampled when Android sent it.
    pub(super) fn reclaim(&self, spill: bool) -> Option<bool> {
        let mut items = self.0.try_lock().ok()?;
        items.truncate(1);
        if let Some((_, pixels, _)) = items.front() {
            if let Pixels::Jp2 { data, .. } = pixels.as_ref() {
                data.try_lock().ok()?.trim();
            }
            if let Pixels::Tiff { data, .. } = pixels.as_ref() {
                data.try_lock().ok()?.trim();
            }
            if let Pixels::Large { bands, .. } = pixels.as_ref() {
                let mut data = bands.try_lock().ok()?;
                if spill {
                    return Some(data.spill_one().unwrap_or(false));
                }
                data.trim();
            }
        }
        Some(false)
    }
    pub fn watch(&self, notify_pressure: impl Fn()) {
        let _ = self.3.set(std::thread::current());
        let mut trimmed = false;
        let mut maintenance = std::time::Instant::now();
        loop {
            if maintenance.elapsed().as_secs() >= 300 {
                history::maintain();
                maintenance = std::time::Instant::now();
            }
            let low = Memory::current().low();
            if low && !trimmed {
                notify_pressure();
            }
            let requested = self.2.swap(false, Ordering::AcqRel);
            let delay = if requested || (low && !trimmed) {
                if self.reclaim(false).is_none() {
                    self.2.store(true, Ordering::Release);
                    100
                } else {
                    trimmed = low;
                    500
                }
            } else if low {
                if self.reclaim(true) == Some(true) {
                    20
                } else {
                    750
                }
            } else {
                trimmed = false;
                2000
            };
            std::thread::park_timeout(std::time::Duration::from_millis(delay));
        }
    }
}
