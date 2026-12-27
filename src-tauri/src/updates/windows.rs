use std::{
    fs,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    sync::Mutex,
};

struct Pending {
    file: PathBuf,
    // Deny replacement while the verified file is awaiting confirmation.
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
    Ok(!manual)
}

pub(super) fn stage(tag: &str, url: &str, cache: &Path) -> Result<(), String> {
    static ACTIVE: Mutex<()> = Mutex::new(());
    let _lock = ACTIVE.try_lock().map_err(|_| "更新中です")?;
    let dir = cache.join("updates");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut pending = tempfile::NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
    let setup = dir.join("himotoku-setup.exe");
    let pinned = || fs::OpenOptions::new().read(true).share_mode(1).open(&setup);
    let cached = pinned().ok();
    let (size, digest, reuse) = super::installer::fetch(
        tag,
        url,
        env!("CARGO_PKG_VERSION"),
        &mut pending,
        cached.as_ref(),
    )
    .map_err(|e| e.to_string())?;
    let mut state = READY.lock().map_err(|_| "更新処理に失敗しました")?;
    if reuse {
        *state = Some(Pending {
            file: setup,
            _guard: cached.ok_or("更新ファイルがありません")?,
        });
        return Ok(());
    }
    drop(cached);
    state.take();
    // Keep Windows' Internet zone checks when handing the download to Explorer.
    let mut zone = pending.path().as_os_str().to_owned();
    zone.push(":Zone.Identifier");
    fs::write(
        zone,
        format!("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl={url}\r\n"),
    )
    .map_err(|e| e.to_string())?;
    drop(pending.persist(&setup).map_err(|e| e.to_string())?);

    let guard = pinned().map_err(|e| e.to_string())?;
    super::installer::verify(&guard, &mut std::io::sink(), size, &digest)
        .map_err(|e| e.to_string())?;
    *state = Some(Pending {
        file: setup,
        _guard: guard,
    });
    Ok(())
}

#[tauri::command]
pub(crate) fn restart_updated(app: tauri::AppHandle) -> Result<(), String> {
    let mut state = READY.lock().map_err(|_| "更新処理に失敗しました")?;
    let pending = state.as_ref().ok_or("更新の準備ができていません")?;
    super::launch::run(&pending.file)?;
    state.take();
    drop(state);
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub(crate) fn unrestricted_network() -> bool {
    use ::windows::Networking::Connectivity::{NetworkCostType, NetworkInformation};
    let check = || -> ::windows::core::Result<bool> {
        let cost = NetworkInformation::GetInternetConnectionProfile()?.GetConnectionCost()?;
        Ok(cost.NetworkCostType()? == NetworkCostType::Unrestricted
            && !cost.Roaming()?
            && !cost.OverDataLimit()?
            && !cost.ApproachingDataLimit()?
            && !cost.BackgroundDataUsageRestricted()?)
    };
    check().unwrap_or(false)
}
