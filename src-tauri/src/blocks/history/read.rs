use super::{
    BAND, Bands, Blocks, Entry, File, HashMap, MAGIC, Read, Seek, SeekFrom, SystemTime, WIDTH, hash,
};

impl Entry {
    pub(super) fn read(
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
