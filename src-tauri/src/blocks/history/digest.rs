use super::*;

pub(super) fn identity(path: &Path) -> Option<(String, u64)> {
    #[cfg(desktop)]
    {
        let m = fs::metadata(path).ok()?;
        #[cfg(unix)]
        let identity = {
            use std::os::unix::fs::MetadataExt;
            (m.dev(), m.ino(), m.ctime(), m.ctime_nsec())
        };
        #[cfg(not(unix))]
        let identity = m.created().ok();
        Some((
            crate::gallery::path_key(path),
            hash((path, m.len(), m.modified().ok()?, identity)),
        ))
    }
    #[cfg(target_os = "android")]
    {
        let t = path.file_name()?.to_str()?;
        if t.len() != 128 || !t.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        Some((t[32..64].to_owned(), hash(&t[64..])))
    }
}

#[cfg(desktop)]
pub(super) fn digest(path: &Path) -> Option<String> {
    use sha2::{Digest, Sha256};
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 256 << 10];
    loop {
        let n = f.read(&mut buffer).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    Some(
        hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect(),
    )
}
#[cfg(target_os = "android")]
pub(super) fn digest(path: &Path) -> Option<String> {
    Some(path.file_name()?.to_str()?.get(64..)?.to_owned())
}

pub(crate) fn identify(dir: &Path, path: &Path) -> Option<String> {
    let (key, stamp) = identity(path)?;
    let hit = records(dir)
        .into_iter()
        .find(|i| i.key == key && i.stamp == stamp);
    let digest = match hit {
        Some(rec) => rec.digest,
        None => digest(path)?,
    };
    if identity(path)?.1 != stamp {
        return None;
    }
    let _guard = LOCK.lock().ok()?;
    let mut items = records(dir);
    items.retain(|r| r.key != key);
    items.insert(
        0,
        Record {
            key,
            stamp,
            digest: digest.clone(),
        },
    );
    items.truncate(3);
    update(dir, &items).ok()?;
    Some(digest)
}

pub(super) fn hash(value: impl Hash) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    value.hash(&mut h);
    h.finish()
}
