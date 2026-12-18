use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Gallery {
    recents: Mutex<()>,
    dropped: Mutex<Option<PathBuf>>,
    #[cfg(target_os = "macos")]
    finder: Mutex<Finder>,
    files: Mutex<Selections>,
}

#[derive(Default)]
struct Selections {
    generation: u64,
    paths: std::collections::HashMap<u64, Vec<PathBuf>>,
}

#[derive(serde::Serialize)]
pub struct Listing {
    id: u64,
    names: Vec<String>,
}

pub(crate) const EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "gif", "tif", "tiff"];

pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
        let state = window.state::<Gallery>();
        if let Ok(mut dropped) = state.dropped.lock() {
            *dropped = paths.first().cloned();
        }
        let _ = window.emit("image-dropped", ());
    }
}

// Finder may open a document before the webview has registered its listener.
#[cfg(target_os = "macos")]
#[derive(Default)]
struct Finder {
    ready: bool,
    pending: Option<PathBuf>,
}

#[cfg(target_os = "macos")]
pub fn finder_open(app: &tauri::AppHandle, path: PathBuf) {
    let gallery = app.state::<Gallery>();
    let Ok(mut finder) = gallery.finder.lock() else {
        return;
    };
    if !finder.ready {
        finder.pending = Some(path);
        return;
    }
    drop(finder);
    if let Ok(mut dropped) = gallery.dropped.lock() {
        *dropped = Some(path);
    }
    let _ = app.emit("image-dropped", ());
}

fn launch_paths(_gallery: &Gallery) -> Result<Vec<PathBuf>, String> {
    #[cfg(target_os = "macos")]
    if let Ok(mut finder) = _gallery.finder.lock() {
        finder.ready = true;
        if let Some(path) = finder.pending.take() {
            return Ok(vec![path]);
        }
    }
    crate::cli::expand(std::env::args_os().skip(1))
}

// Entry zero is always the user's selection. Natural ordering is done in core.
fn siblings(selected: PathBuf) -> Vec<PathBuf> {
    let mut files = vec![selected];
    let Some(dir) = files[0].parent() else {
        return files;
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return files;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path == files[0]
            || !path
                .extension()
                .and_then(|s| s.to_str())
                .is_some_and(|s| EXTENSIONS.iter().any(|ext| s.eq_ignore_ascii_case(ext)))
        {
            continue;
        }
        if entry.file_type().is_ok_and(|kind| kind.is_file()) {
            files.push(path);
        }
    }
    files
}

// Keep paths on the native side. The WebView can only reopen a file
// previously selected through a trusted picker, CLI or gallery listing.
fn path_key(path: &Path) -> String {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut hash);
    format!("{:016x}", hash.finish())
}

fn recent_paths(
    window: &tauri::Window,
    state: &Gallery,
    update: impl FnOnce(&mut Vec<PathBuf>),
) -> Result<Vec<PathBuf>, String> {
    let _guard = state.recents.lock().map_err(|_| "履歴が使用中です")?;
    let dir = window
        .app_handle()
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("recent.json");
    let mut paths: Vec<PathBuf> = match fs::read(&file) {
        Ok(data) => serde_json::from_slice(&data).unwrap_or_default(),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => vec![],
        Err(e) => return Err(e.to_string()),
    };
    let before = paths.clone();
    update(&mut paths);
    if paths != before {
        let temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        serde_json::to_writer(temp.as_file(), &paths).map_err(|e| e.to_string())?;
        temp.persist(file).map_err(|e| e.to_string())?;
    }
    Ok(paths)
}

#[derive(serde::Serialize)]
pub struct ImageInfo {
    path: PathBuf,
    size: u64,
    modified: Option<u128>,
    header: Vec<u8>,
}

#[tauri::command]
pub async fn image_info(
    state: State<'_, Gallery>,
    source: crate::raster::Source,
) -> Result<ImageInfo, String> {
    use std::io::Read;
    let path = path(&state, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || -> std::io::Result<ImageInfo> {
        let file = fs::File::open(&path)?;
        let meta = file.metadata()?;
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis());
        // Keep the request bounded even for multi-gigabyte TIFFs.
        let mut header = Vec::new();
        file.take(128 * 1024).read_to_end(&mut header)?;
        Ok(ImageInfo {
            path,
            size: meta.len(),
            modified,
            header,
        })
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remember_source(
    window: tauri::Window,
    state: State<'_, Gallery>,
    source: crate::raster::Source,
) -> Result<String, String> {
    let file = path(&state, source.id, source.index)?;
    let key = path_key(&file);
    recent_paths(&window, &state, |paths| {
        paths.retain(|p| p != &file);
        paths.insert(0, file);
        paths.truncate(12);
    })?;
    Ok(key)
}

#[tauri::command]
pub fn forget_source(
    window: tauri::Window,
    state: State<'_, Gallery>,
    key: String,
) -> Result<(), String> {
    recent_paths(&window, &state, |paths| {
        paths.retain(|p| path_key(p) != key)
    })?;
    Ok(())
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
            let paths = recent_paths(&window, &state, |_| {})?;
            vec![
                paths
                    .into_iter()
                    .find(|p| path_key(p) == key)
                    .ok_or("履歴がありません")?,
            ]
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

fn filename(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

// Never accept a path from the webview. Only read indexed files from the current selection.
pub fn path(state: &Gallery, id: u64, index: usize) -> Result<PathBuf, String> {
    let path = {
        let files = state.files.lock().map_err(|_| "読込エラー")?;
        files
            .paths
            .get(&id)
            .and_then(|paths| paths.get(index))
            .cloned()
            .ok_or("画像がありません")?
    };
    if index != 0 && !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err("画像ファイルが見つかりません".into());
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    fn finder_delivers_launch_file_before_webview_start() {
        let gallery = Gallery::default();
        let file = PathBuf::from("/tmp/絵 1.png");
        gallery.finder.lock().unwrap().pending = Some(file.clone());
        assert_eq!(launch_paths(&gallery).unwrap(), vec![file]);
        let finder = gallery.finder.lock().unwrap();
        assert!(finder.ready && finder.pending.is_none());
    }

    #[test]
    fn indexes_only_sibling_images_and_preserves_selection() -> std::io::Result<()> {
        let folder = std::env::temp_dir().join(format!("himotoku-test-{}", std::process::id()));
        fs::create_dir(&folder)?;
        let selected = folder.join("絵 2.jpeg");
        fs::write(&selected, [])?;
        fs::write(folder.join("1.PNG"), [])?;
        fs::write(folder.join("note.txt"), [])?;
        fs::create_dir(folder.join("subfolder.jpg"))?;
        let paths = siblings(selected.clone());
        assert_eq!(paths, [selected, folder.join("1.PNG")]);
        fs::remove_dir_all(folder)
    }
}
