// Android bridge. Only opaque tokens for PNGs and TIFFs in our private import directory
// cross the WebView boundary, never a caller-supplied filesystem path.
use crate::raster::Source;
use std::{
    path::PathBuf,
    sync::{Mutex, OnceLock},
};
use tauri::State;

pub static CACHE_DIR: OnceLock<PathBuf> = OnceLock::new();

#[derive(Default)]
pub struct Gallery(Mutex<Vec<PathBuf>>);

fn import(token: &str) -> Result<PathBuf, String> {
    if !matches!(token.len(), 32 | 128) || !token.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("無効な画像です".into());
    }
    let dir = CACHE_DIR
        .get()
        .ok_or("保存先が見つかりません")?
        .join("himotoku-import");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(token))
}

#[tauri::command]
pub fn mobile_source(state: State<'_, Gallery>, token: String) -> Result<Source, String> {
    let path = import(&token)?;
    if !path.is_file() {
        return Err("画像が見つかりません".into());
    }
    let mut entries = state.0.lock().map_err(|_| "読込エラー")?;
    let id = if let Some(i) = entries.iter().position(|p| p == &path) {
        i
    } else {
        entries.push(path);
        entries.len() - 1
    };
    Ok(Source {
        id: id as u64,
        index: 0,
    })
}

#[tauri::command]
pub fn mobile_release(token: String) -> Result<(), String> {
    let _ = std::fs::remove_file(import(&token)?);
    Ok(())
}

pub fn path(state: &Gallery, id: u64, index: usize) -> Result<PathBuf, String> {
    if index != 0 {
        return Err("無効な画像です".into());
    }
    state
        .0
        .lock()
        .map_err(|_| "読込エラー")?
        .get(id as usize)
        .cloned()
        .ok_or("画像がありません".into())
}

#[tauri::command]
pub async fn mobile_history(
    state: State<'_, Gallery>,
    cache: State<'_, crate::raster::Cache>,
    key: String,
    retain: bool,
) -> Result<(), String> {
    let key = key.replace('-', "");
    if key.len() != 32 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Ok(());
    }
    if !retain {
        crate::blocks::history::forget(&key);
        return Ok(());
    }
    let item = state
        .0
        .lock()
        .map_err(|_| "読込エラー")?
        .iter()
        .enumerate()
        .rev()
        .find(|(_, path)| {
            path.file_name()
                .and_then(|f| f.to_str())
                .and_then(|f| f.get(32..64))
                == Some(key.as_str())
        })
        .map(|(id, path)| (id, path.clone()));
    if let Some((id, path)) = item {
        cache.retain(
            Source {
                id: id as u64,
                index: 0,
            },
            &path,
        );
    }
    Ok(())
}
