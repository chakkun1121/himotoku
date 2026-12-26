use super::{Manager, Path, PathBuf, fs};

// Keep paths on the native side. The WebView can only reopen a file
// previously selected through a trusted picker, CLI or gallery listing.
pub(crate) fn path_key(path: &Path) -> String {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut hash);
    format!("{:016x}", hash.finish())
}

// One opaque key per selection. Opening one image never rewrites all paths.
pub(super) fn recent_entry(dir: &Path, key: &str) -> Result<PathBuf, String> {
    if key.len() != 16 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("履歴がありません".into());
    }
    Ok(dir.join(format!("{key}.json")))
}

pub(super) fn store_path(dir: &Path, file: &Path) -> Result<String, String> {
    let key = path_key(file);
    let dest = recent_entry(dir, &key)?;
    if !dest.is_file() {
        let temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        serde_json::to_writer(temp.as_file(), file).map_err(|e| e.to_string())?;
        temp.persist(dest).map_err(|e| e.to_string())?;
    }
    Ok(key)
}

pub(super) fn migrate_recent(config: &Path) -> Result<PathBuf, String> {
    let dir = config.join("recent");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let old = config.join("recent.json");
    if old.is_file() {
        let data = fs::read(&old).map_err(|e| e.to_string())?;
        let paths: Vec<PathBuf> = serde_json::from_slice(&data).map_err(|e| e.to_string())?;
        for path in paths {
            store_path(&dir, &path)?;
        }
        fs::remove_file(old).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

pub(super) fn recent_dir(window: &tauri::Window) -> Result<PathBuf, String> {
    let config = window
        .app_handle()
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?;
    migrate_recent(&config)
}
