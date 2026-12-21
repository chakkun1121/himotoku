use std::{io::Write, path::PathBuf, sync::Mutex};
use tauri::{
    State,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Download(Mutex<Option<(std::fs::File, PathBuf)>>);

#[tauri::command]
pub async fn begin_download(
    window: tauri::Window,
    state: State<'_, Download>,
    ext: String,
) -> Result<bool, String> {
    if !matches!(ext.as_str(), "png" | "pdf" | "jpg" | "webp" | "jxl" | "jp2" | "j2k" | "bmp") {
        return Err("形式が不正です".into());
    }
    let Some(chosen) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("保存先を選ぶ")
        .set_file_name(format!("himotoku.{ext}"))
        .add_filter(&ext, &[&ext])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut path = chosen.into_path().map_err(|e| e.to_string())?;
    if path.extension().is_none() {
        path.set_extension(ext);
    }
    let mut slot = state.0.lock().map_err(|_| "保存エラー")?;
    if slot.is_some() {
        return Err("保存中です".into());
    }
    let file = std::fs::File::create_new(&path).map_err(|_| "別のファイル名を指定してください")?;
    *slot = Some((file, path));
    Ok(true)
}

#[tauri::command]
pub fn write_chunk(request: Request<'_>, state: State<'_, Download>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("データ形式が不正です".into());
    };
    let mut slot = state.0.lock().map_err(|_| "保存エラー")?;
    let (file, _) = slot.as_mut().ok_or("保存先がありません")?;
    file.write_all(bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn finish_download(state: State<'_, Download>, success: bool) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|_| "保存エラー")?;
    if let Some((file, path)) = slot.take() {
        drop(file);
        if !success {
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
