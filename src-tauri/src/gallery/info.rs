use super::{Gallery, Manager, PathBuf, State, fs, path, recent_dir, recent_entry, store_path};

#[derive(serde::Serialize)]
pub struct ImageInfo {
    path: PathBuf,
    size: u64,
    modified: Option<u128>,
}

#[tauri::command]
pub async fn image_info(
    state: State<'_, Gallery>,
    source: crate::raster::Source,
) -> Result<ImageInfo, String> {
    let path = path(&state, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || -> std::io::Result<ImageInfo> {
        let file = fs::File::open(&path)?;
        let meta = file.metadata()?;
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis());
        Ok(ImageInfo {
            path,
            size: meta.len(),
            modified,
        })
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn remember_source(
    window: tauri::Window,
    state: State<'_, Gallery>,
    source: crate::raster::Source,
) -> Result<String, String> {
    let file = path(&state, source.id, source.index)?;
    let _guard = state.recents.lock().map_err(|_| "履歴が使用中です")?;
    let key = store_path(&recent_dir(&window)?, &file)?;
    window.state::<crate::raster::Cache>().retain(source, &file);
    Ok(key)
}

#[tauri::command]
pub fn forget_source(
    window: tauri::Window,
    state: State<'_, Gallery>,
    key: String,
) -> Result<(), String> {
    let _guard = state.recents.lock().map_err(|_| "履歴が使用中です")?;
    let entry = recent_entry(&recent_dir(&window)?, &key)?;
    crate::blocks::history::forget(&key);
    if entry.is_file() {
        fs::remove_file(entry).map_err(|e| e.to_string())?;
    }
    Ok(())
}
