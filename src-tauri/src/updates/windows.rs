use std::{
    fs,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    sync::Mutex,
};

struct Pending {
    file: PathBuf,
    // Deny replacement while the verified file is waiting for exit.
    _guard: fs::File,
}
static READY: Mutex<Option<Pending>> = Mutex::new(None);

#[tauri::command]
pub(crate) fn background_updates(
    app: tauri::AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let dir = crate::startup::preferences::directory(&app.config().identifier)
        .map_err(|e| e.to_string())?;
    let manual = crate::startup::preferences::flag(&dir, "manual-updates", enabled.map(|v| !v))
        .map_err(|e| e.to_string())?;
    if manual {
        READY.lock().map_err(|_| "更新処理に失敗しました")?.take();
    }
    Ok(!manual)
}

pub(super) fn stage(tag: &str, url: &str, cache: &Path) -> Result<(), String> {
    static ACTIVE: Mutex<()> = Mutex::new(());
    let _lock = ACTIVE.try_lock().map_err(|_| "更新中です")?;
    let dir = cache.join("updates");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut pending = tempfile::NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
    let (size, digest) = super::installer::fetch(tag, url, env!("CARGO_PKG_VERSION"), &mut pending)
        .map_err(|e| e.to_string())?;
    // Keep Windows' Internet zone checks when handing the download to Explorer.
    let mut zone = pending.path().as_os_str().to_owned();
    zone.push(":Zone.Identifier");
    fs::write(
        zone,
        format!("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl={url}\r\n"),
    )
    .map_err(|e| e.to_string())?;
    let setup = dir.join("himotoku-setup.exe");
    drop(pending.persist(&setup).map_err(|e| e.to_string())?);

    let guard = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(&setup)
        .map_err(|e| e.to_string())?;
    super::installer::verify(&guard, &mut std::io::sink(), size, &digest)
        .map_err(|e| e.to_string())?;
    *READY.lock().map_err(|_| "更新処理に失敗しました")? = Some(Pending {
        file: setup,
        _guard: guard,
    });
    Ok(())
}

pub(crate) fn apply(restart: bool) -> Result<(), String> {
    let mut state = READY.lock().map_err(|_| "更新処理に失敗しました")?;
    if let Some(pending) = state.as_ref() {
        super::launch::run(&pending.file, restart)?;
        state.take();
    } else if restart {
        return Err("更新の準備ができていません".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn restart_updated(app: tauri::AppHandle) -> Result<(), String> {
    apply(true)?;
    app.exit(0);
    Ok(())
}

pub(crate) fn on_exit(event: tauri::RunEvent) {
    if let tauri::RunEvent::Exit = event {
        if let Err(err) = apply(false) {
            eprintln!("{err}")
        }
    }
}
