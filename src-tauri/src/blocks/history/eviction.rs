use super::{LOCK, MIB, Path, ROOT, fs, io};

pub(super) fn limit(free: u64, used: u64) -> u64 {
    let (reserve, maximum) = if cfg!(target_os = "android") {
        (512 * MIB, 2048 * MIB)
    } else {
        (2048 * MIB, 16384 * MIB)
    };
    let available = free.saturating_add(used);
    (available / 4)
        .min(available.saturating_sub(reserve))
        .min(maximum)
}

pub(super) fn clean(dir: &Path, incoming: u64) -> io::Result<bool> {
    clean_with_space(dir, incoming, fs2::available_space(dir)?)
}

pub(super) fn clean_with_space(dir: &Path, incoming: u64, free: u64) -> io::Result<bool> {
    let mut files = Vec::new();
    let mut used = 0u64;
    for item in fs::read_dir(dir)?.flatten() {
        if !item.file_type().is_ok_and(|t| t.is_file()) {
            continue;
        }
        let Ok(meta) = item.metadata() else { continue };
        let Ok(time) = meta.modified() else { continue };
        let path = item.path();
        if path.extension().is_some_and(|e| e == "part") {
            if time.elapsed().is_ok_and(|age| age.as_secs() > 86400) {
                let _ = fs::remove_file(path);
            }
        } else if path.extension().is_some_and(|e| e == "scan") {
            files.push((time, meta.len(), path));
            used = used.saturating_add(meta.len());
        }
    }
    // The staged file has already been allocated, so include it in used.
    let budget = limit(free, used.saturating_add(incoming));
    if incoming > budget {
        return Ok(false);
    }
    files.sort_unstable_by_key(|f| f.0);
    for (_, len, path) in files {
        if used <= budget - incoming {
            break;
        }
        if fs::remove_file(path).is_ok() {
            used = used.saturating_sub(len);
        }
    }
    Ok(used <= budget - incoming)
}

pub fn maintain() {
    if let Some(dir) = ROOT.get() {
        if let Ok(_guard) = LOCK.try_lock() {
            let _ = clean(dir, 0);
        }
    }
}
