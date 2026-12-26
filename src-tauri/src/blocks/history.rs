// Only complete, lossless scan caches are published. Deleting an entry never
// touches the source or its history record. Keep the original file mandatory.
use super::*;
use std::{
    fs,
    hash::{Hash, Hasher},
    io,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::SystemTime,
};
use tempfile::TempPath;

static ROOT: OnceLock<PathBuf> = OnceLock::new();
static LOCK: Mutex<()> = Mutex::new(());
const MIB: u64 = 1 << 20;
const MAGIC: &[u8] = b"HIMOB02\0";

pub fn init(base: PathBuf) {
    let dir = base.join("decoded-v1");
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    #[cfg(target_os = "linux")]
    if !rustix::fs::statfs(&dir).is_ok_and(|s| !matches!(s.f_type as u32, 0x01021994 | 0x858458f6))
    {
        return;
    }
    let _ = ROOT.set(dir);
    std::thread::spawn(maintain);
}

// An index entry contains no file names. Reopening the same unchanged source
// only stats it. An unknown path must match all bytes before sharing tiles.
#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct Record {
    key: String,
    stamp: u64,
    digest: String,
}

#[tauri::command]
pub async fn clear_image_cache() -> Result<(), String> {
    let Some(dir) = ROOT.get() else { return Ok(()) };
    let _guard = LOCK.lock().map_err(|_| STORAGE_ERROR)?;
    update(dir, &[]).map_err(|e| e.to_string())?;
    if fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .flatten()
        .any(|f| f.path().extension().is_some_and(|e| e == "scan"))
    {
        return Err(STORAGE_ERROR.into());
    }
    Ok(())
}

#[tauri::command]
pub async fn image_digest(
    gallery: tauri::State<'_, crate::gallery::Gallery>,
    source: crate::raster::Source,
) -> Result<Option<String>, String> {
    let file = crate::gallery::path(&gallery, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || identify(ROOT.get()?, &file))
        .await
        .map_err(|e| e.to_string())
}

#[derive(Clone, PartialEq, Eq)]
pub struct Entry {
    dest: PathBuf,
    stamp: u64,
}
pub(super) struct Pending {
    path: TempPath,
    entry: Entry,
}

pub(crate) use digest::identify;
use digest::{hash, identity};
#[cfg(test)]
use eviction::clean_with_space;
pub use eviction::maintain;
use eviction::{clean, limit};
pub use index::forget;
use index::{records, update};

mod digest;
mod entry;
mod eviction;
mod index;
mod publish;
mod read;
#[cfg(test)]
mod roundtrip;
#[cfg(test)]
mod tests;
