use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent, ipc::Response};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Gallery {
    dropped: Mutex<Option<PathBuf>>,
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

const EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "gif"];

pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
        let state = window.state::<Gallery>();
        if let Ok(mut dropped) = state.dropped.lock() {
            *dropped = paths.first().cloned();
        }
        let _ = window.emit("image-dropped", ());
    }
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

#[tauri::command]
pub async fn open_gallery(
    window: tauri::Window,
    state: State<'_, Gallery>,
    source: &str,
    active: Option<u64>,
) -> Result<Option<Listing>, String> {
    let selected = match source {
        "launch" => std::env::args_os().nth(1).map(PathBuf::from),
        "drop" => state.dropped.lock().map_err(|_| "読込エラー")?.take(),
        "dialog" => window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("画像を開く")
            .add_filter("画像", EXTENSIONS)
            .blocking_pick_file()
            .map(|file| file.into_path().map_err(|e| e.to_string()))
            .transpose()?,
        _ => return Err("不明な操作です".into()),
    };
    let Some(path) = selected else {
        return Ok(None);
    };
    let path = std::path::absolute(path).map_err(|e| e.to_string())?;
    if !path.is_file() {
        return Err("画像ファイルが見つかりません".into());
    }
    let paths = siblings(path);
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
#[tauri::command]
pub async fn gallery_image(
    state: State<'_, Gallery>,
    id: u64,
    index: usize,
) -> Result<Response, String> {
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
    fs::read(path).map(Response::new).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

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
