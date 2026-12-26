use super::{PathBuf, CACHE_DIR};

pub(super) fn import(token: &str) -> Result<PathBuf, String> {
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
