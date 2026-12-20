use std::{env, fs, io, path::PathBuf};

const FLAGS: [&str; 3] = [
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "WEBKIT_DISABLE_COMPOSITING_MODE",
    "LIBGL_ALWAYS_SOFTWARE",
];

// WebKit reads these flags before Tauri's path resolver becomes available.
fn preference(identifier: &str) -> io::Result<PathBuf> {
    let base = env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| env::home_dir().map(|p| p.join(".config")))
        .ok_or_else(|| io::Error::other("設定フォルダーがありません"))?;
    Ok(base.join(identifier).join("software-rendering"))
}

fn setting(path: PathBuf, enabled: Option<bool>) -> io::Result<bool> {
    match enabled {
        Some(true) => {
            fs::create_dir_all(path.parent().unwrap())?;
            if !path.is_file() {
                fs::File::create_new(&path)?;
            }
        }
        Some(false) => match fs::remove_file(&path) {
            Err(err) if err.kind() != io::ErrorKind::NotFound => return Err(err),
            _ => {}
        },
        None => {}
    }
    Ok(path.is_file())
}

#[tauri::command]
pub fn software_rendering(app: tauri::AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    configure(&app.config().identifier, enabled).map_err(|err| err.to_string())
}

pub fn configure(identifier: &str, enabled: Option<bool>) -> io::Result<bool> {
    setting(preference(identifier)?, enabled)
}

fn flags(software: bool, tight: bool) -> &'static [&'static str] {
    if software {
        &FLAGS
    } else if tight {
        &FLAGS[..1]
    } else {
        &[]
    }
}

pub fn prepare(identifier: &str) {
    use std::os::unix::process::CommandExt;
    let software = configure(identifier, None).unwrap_or(false);
    let desired = flags(
        software,
        !software && crate::memory::Memory::current().tight_for_webkit(),
    );
    let mut missing = desired
        .iter()
        .filter(|key| env::var_os(key).is_none())
        .peekable();
    if missing.peek().is_none() {
        return;
    }
    // Re-exec once with only missing variables. Keep explicit overrides and the file arguments.
    let error = std::process::Command::new("/proc/self/exe")
        .args(env::args_os().skip(1))
        .envs(missing.map(|key| (key, "1")))
        .exec();
    eprintln!("WebKit の描画設定を適用できませんでした: {error}");
}

#[test]
fn remembers_choice_across_launches_and_separates_channels() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("beta/software-rendering");
    assert!(!setting(path.clone(), None).unwrap());
    assert!(setting(path.clone(), Some(true)).unwrap());
    assert!(setting(path.clone(), None).unwrap());
    assert!(!setting(root.path().join("stable/software-rendering"), None).unwrap());
    assert!(!setting(path.clone(), Some(false)).unwrap());
    assert!(!setting(path, None).unwrap());
}

#[test]
fn recovery_can_repeat_and_reports_storage_failure() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("software-rendering");
    for _ in 0..2 {
        assert!(setting(path.clone(), Some(true)).unwrap());
    }
    assert_eq!(flags(setting(path.clone(), None).unwrap(), false), FLAGS);
    // A file blocking the config directory must not be reported as a successful save.
    assert!(setting(path.join("software-rendering"), Some(true)).is_err());
}

#[test]
fn software_uses_all_flags_and_automatic_mode_keeps_memory_fallback() {
    assert_eq!(flags(true, false), FLAGS);
    assert_eq!(flags(true, true), FLAGS);
    assert_eq!(flags(false, true), ["WEBKIT_DISABLE_DMABUF_RENDERER"]);
    assert!(flags(false, false).is_empty());
}
