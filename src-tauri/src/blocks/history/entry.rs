use super::{Bands, Entry, File, Path, PathBuf, Pending, ROOT, fs, hash, identity, limit, records};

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
    pub(in crate::blocks) fn stage(self) -> Option<(File, Pending)> {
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
}

impl Pending {
    pub(in crate::blocks) fn directory(&self) -> PathBuf {
        self.entry.dest.parent().unwrap().to_owned()
    }
}
