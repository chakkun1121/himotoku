mod store;
use store::{Settings, config};
pub(crate) use store::{directory, flag};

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

#[cfg(test)]
mod tests;
