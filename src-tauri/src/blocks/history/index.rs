use super::{LOCK, Path, ROOT, Record, fs, io};

pub(super) fn records(dir: &Path) -> Vec<Record> {
    fs::read(dir.join("recent.json"))
        .ok()
        .and_then(|data| serde_json::from_slice(&data).ok())
        .unwrap_or_default()
}
pub(super) fn update(dir: &Path, items: &[Record]) -> io::Result<()> {
    let tmp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(tmp.as_file(), items)?;
    tmp.persist(dir.join("recent.json"))?;
    for f in fs::read_dir(dir)?.flatten() {
        let path = f.path();
        if path.extension().is_some_and(|e| e == "scan")
            && !items
                .iter()
                .any(|i| path.file_stem() == Some(std::ffi::OsStr::new(&i.digest)))
        {
            let _ = fs::remove_file(path);
        }
    }
    Ok(())
}
pub fn forget(key: &str) {
    if let Some(dir) = ROOT.get() {
        if let Ok(_guard) = LOCK.lock() {
            let mut items = records(dir);
            items.retain(|r| r.key != key);
            let _ = update(dir, &items);
        }
    }
}
