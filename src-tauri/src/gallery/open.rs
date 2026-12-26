use super::{
    DialogExt, EXTENSIONS, Gallery, Listing, PathBuf, State, filename, fs, launch_paths,
    recent_dir, recent_entry, supported,
};

// Entry zero is always the user's selection. Natural ordering is done in core.
pub(super) fn siblings(selected: PathBuf) -> Vec<PathBuf> {
    let mut files = vec![selected];
    let Some(dir) = files[0].parent() else {
        return files;
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return files;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path == files[0] || !supported(&path) {
            continue;
        }
        if entry.file_type().is_ok_and(|kind| kind.is_file()) {
            files.push(path);
        }
    }
    files
}

#[tauri::command]
pub async fn open_gallery(
    window: tauri::Window,
    state: State<'_, Gallery>,
    source: &str,
    recent: Option<String>,
    active: Option<u64>,
) -> Result<Option<Listing>, String> {
    let mut paths = match source {
        "recent" => {
            let key = recent.ok_or("履歴がありません")?;
            let _guard = state.recents.lock().map_err(|_| "履歴が使用中です")?;
            let entry = recent_entry(&recent_dir(&window)?, &key)?;
            let data = fs::read(entry).map_err(|_| "履歴がありません")?;
            vec![serde_json::from_slice::<PathBuf>(&data).map_err(|e| e.to_string())?]
        }
        "launch" => launch_paths(&state)?,
        "drop" => state
            .dropped
            .lock()
            .map_err(|_| "読込エラー")?
            .take()
            .into_iter()
            .collect(),
        "dialog" => window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("画像を開く")
            .add_filter("画像", EXTENSIONS)
            .blocking_pick_file()
            .map(|file| file.into_path().map_err(|e| e.to_string()))
            .transpose()?
            .into_iter()
            .collect(),
        _ => return Err("不明な操作です".into()),
    };
    if paths.is_empty() {
        return Ok(None);
    }
    for path in &mut paths {
        *path = std::path::absolute(&*path).map_err(|e| e.to_string())?;
        if !path.is_file() {
            return Err("画像ファイルが見つかりません".into());
        }
    }
    if paths.len() == 1 {
        paths = siblings(paths.pop().unwrap());
    }
    let names = paths.iter().map(|path| filename(path)).collect();
    let mut files = state.files.lock().map_err(|_| "読込エラー")?;
    // Keep the displayed folder usable if the newly selected image fails to decode.
    files.paths.retain(|id, _| Some(*id) == active);
    files.generation += 1;
    let id = files.generation;
    files.paths.insert(id, paths);
    Ok(Some(Listing { id, names }))
}
