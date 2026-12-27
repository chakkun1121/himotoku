use std::{
    collections::BTreeMap,
    env, fs, io,
    path::{Path, PathBuf},
};
type Settings = BTreeMap<String, String>;

pub(crate) fn directory(identifier: &str) -> io::Result<PathBuf> {
    let mut base = env::home_dir().map(|p| p.join(".config"));
    if cfg!(target_os = "linux") {
        base = env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .or(base);
    }
    Ok(base
        .ok_or_else(|| io::Error::other("設定フォルダーがありません"))?
        .join(identifier))
}

fn config(dir: &Path, values: Settings, migrate: bool) -> io::Result<Settings> {
    fs::create_dir_all(dir)?;
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join("settings.lock"))?;
    fs2::FileExt::lock_exclusive(&lock)?;
    let path = dir.join("settings.json");
    let mut current: Settings = match fs::read(&path) {
        Ok(data) => serde_json::from_slice(&data)?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => Settings::new(),
        Err(e) => return Err(e),
    };
    let mut changed = !path.exists();
    for (key, value) in values {
        if migrate && current.contains_key(&key) {
            continue;
        }
        if current.get(&key) != Some(&value) {
            current.insert(key, value);
            changed = true;
        }
    }
    if changed {
        let mut file = tempfile::NamedTempFile::new_in(dir)?;
        serde_json::to_writer_pretty(&mut file, &current)?;
        file.as_file().sync_all()?;
        file.persist(path)?;
    }
    Ok(current)
}

#[tauri::command]
pub(crate) fn preferences(
    app: tauri::AppHandle,
    values: Settings,
    migrate: bool,
) -> Result<Settings, String> {
    directory(&app.config().identifier)
        .and_then(|d| config(&d, values, migrate))
        .map_err(|e| e.to_string())
}

// Legacy Linux and installer flags are consumed once. Only the JSON file
// is needed to carry an OS-specific setting through another desktop OS.
pub(crate) fn flag(dir: &Path, key: &str, enabled: Option<bool>) -> io::Result<bool> {
    let marker = dir.join(key);
    let import = marker.is_file();
    let mut values = Settings::new();
    if let Some(v) = enabled.or(import.then_some(true)) {
        values.insert(key.to_owned(), if v { "1" } else { "0" }.to_owned());
    }
    let data = config(
        dir,
        values,
        enabled.is_none() && key == "software-rendering",
    )?;
    if import {
        fs::remove_file(marker)?;
    }
    Ok(data.get(key).is_some_and(|v| v == "1"))
}

#[cfg(test)]
mod tests;
