use super::{MOBILE_FREE, Memory, Ordering};

impl Memory {
    pub(super) fn capacity() -> (usize, usize) {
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
                    super::FALLBACK.0
                } else {
                    reported
                }
            })
            .min(reported);
        let mut total = value("MemTotal:").unwrap_or(super::FALLBACK.1);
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
}
