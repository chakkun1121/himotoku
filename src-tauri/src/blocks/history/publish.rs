use super::*;

impl Bands {
    pub fn retain(&mut self, source: &Path, small: &image::RgbaImage) {
        let Some(entry) = Entry::source(source) else {
            return;
        };
        self.publish(&entry, small);
    }
    pub(super) fn publish(&mut self, entry: &Entry, small: &image::RgbaImage) {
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
