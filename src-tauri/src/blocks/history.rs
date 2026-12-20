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
const MAGIC: &[u8] = b"HIMOB01\0";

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

fn hash(value: impl Hash) -> u64 {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    value.hash(&mut h);
    h.finish()
}

fn limit(free: u64, used: u64) -> u64 {
    let (reserve, maximum) = if cfg!(target_os = "android") {
        (512 * MIB, 2048 * MIB)
    } else {
        (2048 * MIB, 16384 * MIB)
    };
    let available = free.saturating_add(used);
    (available / 4)
        .min(available.saturating_sub(reserve))
        .min(maximum)
}

fn clean(dir: &Path, incoming: u64) -> io::Result<bool> {
    clean_with_space(dir, incoming, fs2::available_space(dir)?)
}

fn clean_with_space(dir: &Path, incoming: u64, free: u64) -> io::Result<bool> {
    let mut files = Vec::new();
    let mut used = 0u64;
    for item in fs::read_dir(dir)?.flatten() {
        if !item.file_type().is_ok_and(|t| t.is_file()) {
            continue;
        }
        let Ok(meta) = item.metadata() else { continue };
        let Ok(time) = meta.modified() else { continue };
        let path = item.path();
        if path.extension().is_some_and(|e| e == "part") {
            if time.elapsed().is_ok_and(|age| age.as_secs() > 86400) {
                let _ = fs::remove_file(path);
            }
        } else if path.extension().is_some_and(|e| e == "scan") {
            files.push((time, meta.len(), path));
            used = used.saturating_add(meta.len());
        }
    }
    // The staged file has already been allocated, so include it in used.
    let budget = limit(free, used.saturating_add(incoming));
    if incoming > budget {
        return Ok(false);
    }
    files.sort_unstable_by_key(|f| f.0);
    for (_, len, path) in files {
        if used <= budget - incoming {
            break;
        }
        if fs::remove_file(path).is_ok() {
            used = used.saturating_sub(len);
        }
    }
    Ok(used <= budget - incoming)
}

pub fn maintain() {
    if let Some(dir) = ROOT.get() {
        if let Ok(_guard) = LOCK.try_lock() {
            let _ = clean(dir, 0);
        }
    }
}

// An index entry contains no file names. Reopening the same unchanged source
// only stats it. An unknown path must match all bytes before sharing tiles.
#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct Record {
    key: String,
    stamp: u64,
    digest: String,
}

fn records(dir: &Path) -> Vec<Record> {
    fs::read(dir.join("recent.json"))
        .ok()
        .and_then(|data| serde_json::from_slice(&data).ok())
        .unwrap_or_default()
}
fn update(dir: &Path, items: &[Record]) -> io::Result<()> {
    let tmp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(tmp.as_file(), items)?;
    tmp.persist(dir.join("recent.json"))?;
    for f in fs::read_dir(dir)?.flatten() {
        let path = f.path();
        if path.extension().is_some_and(|e| e == "scan")
            && !items
                .iter()
                .any(|i| path.file_stem() == Some(std::ffi::OsStr::new(&i.digest)))
        {
            let _ = fs::remove_file(path);
        }
    }
    Ok(())
}
pub fn forget(key: &str) {
    if let Some(dir) = ROOT.get() {
        if let Ok(_guard) = LOCK.lock() {
            let mut items = records(dir);
            items.retain(|r| r.key != key);
            let _ = update(dir, &items);
        }
    }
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

fn identity(path: &Path) -> Option<(String, u64)> {
    #[cfg(desktop)]
    {
        let m = fs::metadata(path).ok()?;
        #[cfg(unix)]
        let identity = {
            use std::os::unix::fs::MetadataExt;
            (m.dev(), m.ino(), m.ctime(), m.ctime_nsec())
        };
        #[cfg(not(unix))]
        let identity = m.created().ok();
        Some((
            crate::gallery::path_key(path),
            hash((path, m.len(), m.modified().ok()?, identity)),
        ))
    }
    #[cfg(target_os = "android")]
    {
        let t = path.file_name()?.to_str()?;
        if t.len() != 128 || !t.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        Some((t[32..64].to_owned(), hash(&t[64..])))
    }
}

#[cfg(desktop)]
fn digest(path: &Path) -> Option<String> {
    use sha2::{Digest, Sha256};
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 256 << 10];
    loop {
        let n = f.read(&mut buffer).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    Some(
        hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect(),
    )
}
#[cfg(target_os = "android")]
fn digest(path: &Path) -> Option<String> {
    Some(path.file_name()?.to_str()?.get(64..)?.to_owned())
}

pub(crate) fn identify(dir: &Path, path: &Path) -> Option<String> {
    let (key, stamp) = identity(path)?;
    let hit = records(dir)
        .into_iter()
        .find(|i| i.key == key && i.stamp == stamp);
    let digest = match hit {
        Some(rec) => rec.digest,
        None => digest(path)?,
    };
    if identity(path)?.1 != stamp {
        return None;
    }
    let _guard = LOCK.lock().ok()?;
    let mut items = records(dir);
    items.retain(|r| r.key != key);
    items.insert(
        0,
        Record {
            key,
            stamp,
            digest: digest.clone(),
        },
    );
    items.truncate(3);
    update(dir, &items).ok()?;
    Some(digest)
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
impl Entry {
    pub fn source(path: &Path) -> Option<Self> {
        let dir = ROOT.get()?;
        let (key, stamp) = identity(path)?;
        let rec = records(dir)
            .into_iter()
            .find(|r| r.key == key && r.stamp == stamp)?;
        if rec.digest.len() != 64 || !rec.digest.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        Some(Self {
            dest: dir.join(format!("{}.scan", rec.digest)),
            stamp: hash(rec.digest),
        })
    }
    pub(super) fn stage(self) -> Option<(File, Pending)> {
        let dir = self.dest.parent()?;
        if limit(fs2::available_space(dir).ok()?, 0) == 0 {
            return None;
        }
        let temp = tempfile::Builder::new()
            .suffix(".part")
            .tempfile_in(dir)
            .ok()?;
        let (file, path) = temp.into_parts();
        Some((file, Pending { path, entry: self }))
    }

    pub fn restore(
        &self,
        w: u32,
        h: u32,
        channels: usize,
        step: u32,
    ) -> Option<(Bands, image::RgbaImage)> {
        if !fs::symlink_metadata(&self.dest).ok()?.is_file() {
            return None;
        }
        let mut file = fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&self.dest)
            .ok()?;
        let restored = self.read(&mut file, w, h, channels, step);
        if restored.is_none() {
            let _ = fs::remove_file(&self.dest);
        }
        restored
    }

    fn read(
        &self,
        file: &mut File,
        w: u32,
        h: u32,
        channels: usize,
        step: u32,
    ) -> Option<(Bands, image::RgbaImage)> {
        let width = w as usize;
        let rows = (BAND / width.checked_mul(channels)?).clamp(1, 64);
        let prefix = (h as usize).div_ceil(rows);
        let count = prefix.checked_mul(width.div_ceil(WIDTH))?.checked_add(1)?;
        let (sw, sh) = (w.div_ceil(step), h.div_ceil(step));
        let preview = (sw as usize).checked_mul(sh as usize)?.checked_mul(4)?;
        let bytes = count
            .checked_mul(8)?
            .checked_add(preview)?
            .checked_add(24)?;
        if bytes > 64 << 20 {
            return None;
        }
        let pos = file.metadata().ok()?.len().checked_sub(bytes as u64)?;
        file.seek(SeekFrom::Start(pos)).ok()?;
        let mut footer = vec![0; bytes];
        file.read_exact(&mut footer).ok()?;
        if !footer.starts_with(MAGIC)
            || footer[8..16] != self.stamp.to_le_bytes()
            || footer[bytes - 8..] != hash(&footer[..bytes - 8]).to_le_bytes()
        {
            return None;
        }
        let offsets: Vec<u64> = footer[16 + preview..bytes - 8]
            .chunks_exact(8)
            .map(|v| u64::from_le_bytes(v.try_into().unwrap()))
            .collect();
        if offsets.first() != Some(&0)
            || offsets.last() != Some(&pos)
            || offsets
                .windows(2)
                .any(|v| v[0] >= v[1] || v[1] - v[0] > 512 * 1024)
        {
            return None;
        }
        let small = image::RgbaImage::from_raw(sw, sh, footer[16..16 + preview].to_vec())?;
        let _ = file.set_modified(SystemTime::now());
        let disk = Blocks {
            file: file.try_clone().ok()?,
            dir: self.dest.parent()?.to_owned(),
            offsets,
            width,
            channels,
            rows,
            indices: HashMap::new(),
            slots: Vec::new(),
            last: 0,
            clock: 0,
            packed: Vec::new(),
            pending: None,
            restored: Some(self.dest.clone()),
        };
        Some((
            Bands {
                width,
                channels,
                rows,
                ram: Default::default(),
                prefix,
                disk: Some(disk),
            },
            small,
        ))
    }
}

pub(super) struct Pending {
    path: TempPath,
    entry: Entry,
}

impl Pending {
    pub(super) fn directory(&self) -> PathBuf {
        self.entry.dest.parent().unwrap().to_owned()
    }
}
impl Bands {
    pub fn retain(&mut self, source: &Path, small: &image::RgbaImage) {
        let Some(entry) = Entry::source(source) else {
            return;
        };
        self.publish(&entry, small);
    }
    fn publish(&mut self, entry: &Entry, small: &image::RgbaImage) {
        if !self.ram.is_empty() {
            return;
        }
        let Some(blocks) = self.disk.as_mut() else {
            return;
        };
        let Some(staged) = blocks.pending.take() else {
            return;
        };
        if staged.entry.stamp != entry.stamp || staged.entry.dest != entry.dest {
            return;
        }
        let Ok(_guard) = LOCK.lock() else { return };
        // Ignore a late writer after a clear, deletion or eviction.
        if entry.dest.file_stem().is_some_and(|stem| {
            !records(&blocks.dir)
                .iter()
                .any(|item| stem == std::ffi::OsStr::new(&item.digest))
        }) {
            return;
        }
        let Some(&end) = blocks.offsets.last() else {
            return;
        };
        let size = 24 + small.len() + 8 * blocks.offsets.len();
        if size > 64 << 20 || !clean(&blocks.dir, end + size as u64).unwrap_or(false) {
            return;
        }
        let mut footer = Vec::with_capacity(size);
        footer.extend_from_slice(MAGIC);
        footer.extend_from_slice(&entry.stamp.to_le_bytes());
        footer.extend_from_slice(small);
        for offset in &blocks.offsets {
            footer.extend_from_slice(&offset.to_le_bytes())
        }
        footer.extend_from_slice(&hash(footer.as_slice()).to_le_bytes());
        if blocks
            .file
            .seek(SeekFrom::Start(end))
            .and_then(|_| blocks.file.write_all(&footer))
            .is_ok()
        {
            if staged.path.persist(&entry.dest).is_ok() {
                blocks.restored = Some(entry.dest.clone());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(desktop)]
    #[test]
    fn duplicate_paths_share_until_last_reference_expires() -> io::Result<()> {
        let tmp = tempfile::tempdir()?;
        let dir = tmp.path();
        let a = dir.join("first.png");
        let b = dir.join("alias.png");
        fs::write(&a, b"abc")?;
        fs::copy(&a, &b)?;
        let id = identify(dir, &a).unwrap();
        assert_eq!(
            id,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let scan = dir.join(format!("{id}.scan"));
        fs::write(&scan, b"stored")?;
        assert_eq!(identify(dir, &b).unwrap(), id);
        fs::write(&a, b"new bytes")?;
        assert_ne!(identify(dir, &a).unwrap(), id);
        assert!(scan.exists());
        for name in ["third", "fourth"] {
            let file = dir.join(name);
            fs::write(&file, name)?;
            identify(dir, &file).unwrap();
        }
        assert_eq!(records(dir).len(), 3);
        assert!(!scan.exists());
        update(dir, &[])?;
        assert!(records(dir).is_empty());
        assert_eq!(fs::read(b)?, b"abc");
        Ok(())
    }
    #[test]
    fn eviction_prefers_old_entries_and_never_removes_other_files() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        for (name, age) in [
            ("new.scan", 1),
            ("old.scan", 100),
            ("source.png", 150),
            ("live.part", 200),
        ] {
            let f = File::create(dir.join(name))?;
            f.set_len(1024)?;
            f.set_modified(SystemTime::now() - std::time::Duration::from_secs(age))?;
        }
        assert!(clean_with_space(dir, 0, 2048 * MIB - 1024)?);
        assert!(!dir.join("old.scan").exists());
        assert!(dir.join("new.scan").exists());
        assert!(clean_with_space(dir, 0, 0)?);
        assert!(!dir.join("new.scan").exists());
        assert!(dir.join("source.png").exists());
        assert!(dir.join("live.part").exists());
        assert!(!clean_with_space(dir, 1, 0)?);
        assert_eq!(limit(1024 * 1024 * MIB, 0), 16384 * MIB);
        Ok(())
    }

    #[test]
    fn scan_cache_round_trip_rejects_changed_or_damaged_data() -> Result<(), String> {
        let temp = tempfile::tempdir().unwrap();
        let mut entry = Entry {
            dest: temp.path().join("test.scan"),
            stamp: 123,
        };
        update(
            temp.path(),
            &[Record {
                key: "source".into(),
                stamp: 123,
                digest: "test".into(),
            }],
        )
        .unwrap();
        let small = image::RgbaImage::from_pixel(129, 9, image::Rgba([9, 8, 7, 6]));
        for budget in [usize::MAX, 64 * 1025 * 3] {
            let mut writer = Writer::new(1025, 3)?;
            writer.entry = Some(entry.clone());
            for y in 0..65 {
                writer.push(&vec![y; 1025 * 3], budget)?;
            }
            let mut bands = writer.finish(budget)?;
            assert!(!entry.dest.exists());
            bands.publish(&entry, &small);
            if budget == usize::MAX {
                assert!(!entry.dest.exists());
                continue;
            }
            drop(bands);
            let (mut disk, preview) = entry.restore(1025, 65, 3, 8).unwrap();
            assert_eq!(preview, small);
            assert_eq!(disk.pixel(1024, 64)?.0, [64, 64, 64, 255]);
            drop(disk);
            let bytes = fs::read(&entry.dest).unwrap();
            let mut damaged = bytes.clone();
            damaged[0] ^= 1;
            fs::write(&entry.dest, &damaged).unwrap();
            let (mut bad, _) = entry.restore(1025, 65, 3, 8).unwrap();
            assert!(bad.pixel(0, 0).is_err());
            assert!(bad.invalidate_restored());
            drop(bad);
            fs::write(&entry.dest, &bytes[..bytes.len() - 1]).unwrap();
            assert!(entry.restore(1025, 65, 3, 8).is_none());
            fs::write(&entry.dest, &bytes).unwrap();
            entry.stamp += 1;
            assert!(entry.restore(1025, 65, 3, 8).is_none());
            assert!(!entry.dest.exists());
        }
        Ok(())
    }
}
