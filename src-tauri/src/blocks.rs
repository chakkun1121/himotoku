// A bounded producer/consumer pipeline. Decoding the next PNG rows overlaps
// compression and disk writes. No full-size allocation or mapping is required.
pub mod history;
use crate::raster::STORAGE_ERROR;
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
    sync::mpsc::{SyncSender, sync_channel},
    thread::{JoinHandle, spawn},
};

const WIDTH: usize = 1024;
const BAND: usize = if cfg!(target_os = "android") {
    4 << 20
} else {
    16 << 20
};
const CACHE: usize = if cfg!(target_os = "android") {
    12 << 20
} else {
    48 << 20
};
const RESERVE: u64 = 256 << 20;

// Raw bands stay in RAM when there is headroom. The prefix may migrate
// to the anonymous file during loading or later, without copying the image.
pub struct Bands {
    width: usize,
    channels: usize,
    rows: usize,
    ram: std::collections::VecDeque<Vec<u8>>,
    prefix: usize,
    disk: Option<Blocks>,
}

type Worker = (SyncSender<Vec<u8>>, JoinHandle<Result<Blocks, String>>);
pub struct Writer {
    store: Bands,
    band: Vec<u8>,
    worker: Option<Worker>,
    pub entry: Option<history::Entry>,
}

impl Writer {
    pub fn resident(&self) -> usize {
        self.store.resident()
    }
    pub fn new(width: usize, channels: usize) -> Result<Self, String> {
        let stride = width.checked_mul(channels).ok_or(STORAGE_ERROR)?;
        let rows = (BAND / stride).clamp(1, 64);
        let store = Bands {
            width,
            channels,
            rows,
            ram: Default::default(),
            prefix: 0,
            disk: None,
        };
        Ok(Self {
            store,
            band: Vec::with_capacity(rows * stride),
            worker: None,
            entry: None,
        })
    }

    pub fn push(&mut self, row: &[u8], budget: usize) -> Result<(), String> {
        let stride = self.store.width * self.store.channels;
        if row.len() != stride {
            return Err("画像が不完全です".into());
        }
        self.band.extend_from_slice(row);
        if self.band.len() == self.store.rows * stride {
            self.flush(budget)?;
            self.band = Vec::with_capacity(self.store.rows * stride);
        }
        Ok(())
    }

    fn flush(&mut self, budget: usize) -> Result<(), String> {
        let store = &mut self.store;
        store.ram.push_back(std::mem::take(&mut self.band));
        let capacity = store.rows * store.width * store.channels;
        let held = store.ram.len() * capacity;
        if held <= budget {
            return Ok(());
        }
        if self.worker.is_none() {
            let mut blocks = Blocks::new(store.width, store.channels, store.rows)?;
            if let Some((file, pending)) = self.entry.take().and_then(history::Entry::stage) {
                blocks.file = file;
                blocks.dir = pending.directory();
                blocks.pending = Some(pending);
            }
            let (tx, rx) = sync_channel::<Vec<u8>>(0);
            let worker = spawn(move || {
                let mut encoder = zstd::bulk::Compressor::new(1).map_err(|e| e.to_string())?;
                encoder.include_checksum(true).map_err(|e| e.to_string())?;
                for band in rx {
                    blocks.append(&band, &mut encoder)?;
                }
                Ok(blocks)
            });
            self.worker = Some((tx, worker));
        }
        if let Some((tx, _)) = &self.worker {
            while store.ram.len() * capacity > budget {
                tx.send(store.ram.pop_front().ok_or(STORAGE_ERROR)?)
                    .map_err(|_| STORAGE_ERROR)?;
                store.prefix += 1;
            }
        }
        Ok(())
    }

    pub fn finish(mut self, budget: usize) -> Result<Bands, String> {
        if !self.band.is_empty() {
            self.flush(budget)?;
        }
        if let Some((tx, worker)) = self.worker {
            // Finish just the tail when a scan already had to spill. Do not
            // turn an all-RAM load into disk writes for the sake of caching.
            drop(tx);
            self.store.disk = Some(worker.join().map_err(|_| STORAGE_ERROR)??);
            if self
                .store
                .disk
                .as_ref()
                .is_some_and(|d| d.pending.is_some())
            {
                while !self.store.ram.is_empty() {
                    if self.store.spill_one().is_err() {
                        break;
                    }
                }
            }
        }
        Ok(self.store)
    }
}

impl Bands {
    pub fn invalidate_restored(&mut self) -> bool {
        let Some(path) = self.disk.as_mut().and_then(|b| b.restored.take()) else {
            return false;
        };
        let _ = std::fs::remove_file(path);
        true
    }
    pub fn resident(&self) -> usize {
        self.ram.len() * self.rows * self.width * self.channels
    }
    pub fn trim(&mut self) {
        if let Some(disk) = &mut self.disk {
            disk.slots.clear();
            disk.indices.clear();
            disk.last = 0;
        }
    }
    pub fn spill_one(&mut self) -> Result<bool, String> {
        let Some(band) = self.ram.front() else {
            return Ok(false);
        };
        if self.disk.is_none() {
            self.disk = Some(Blocks::new(self.width, self.channels, self.rows)?);
        }
        let blocks = self.disk.as_mut().ok_or(STORAGE_ERROR)?;
        let mut encoder = zstd::bulk::Compressor::new(1).map_err(|e| e.to_string())?;
        encoder.include_checksum(true).map_err(|e| e.to_string())?;
        let start = blocks.offsets.len();
        if let Err(e) = blocks.append(band, &mut encoder) {
            blocks.offsets.truncate(start);
            return Err(e);
        }
        self.prefix += 1;
        self.ram.pop_front();
        Ok(true)
    }
    pub fn pixel(&mut self, x: usize, y: usize) -> Result<image::Rgba<u8>, String> {
        let index = y / self.rows;
        if index < self.prefix {
            return self.disk.as_mut().ok_or(STORAGE_ERROR)?.pixel(x, y);
        }
        let i = ((y % self.rows) * self.width + x) * self.channels;
        let p = &self.ram[index - self.prefix][i..i + self.channels];
        Ok(image::Rgba([
            p[0],
            p[1],
            p[2],
            p.get(3).copied().unwrap_or(255),
        ]))
    }
}

pub struct Blocks {
    file: File,
    pending: Option<history::Pending>,
    restored: Option<std::path::PathBuf>,
    dir: std::path::PathBuf,
    offsets: Vec<u64>,
    width: usize,
    channels: usize,
    rows: usize,
    // Hash lookup per block, not per pixel.
    indices: HashMap<usize, usize>,
    slots: Vec<(usize, Vec<u8>, u64)>,
    last: usize,
    clock: u64,
    packed: Vec<u8>,
}

// tmpfs pages count against the same memory limit as the original bands.
// Check the opened file, including mounts reached through symlinks.
#[cfg(target_os = "linux")]
fn spill_file(
    dirs: impl IntoIterator<Item = std::path::PathBuf>,
) -> Result<(std::path::PathBuf, File), String> {
    for dir in dirs {
        if !dir.is_absolute() || std::fs::create_dir_all(&dir).is_err() {
            continue;
        }
        let Ok(file) = tempfile::tempfile_in(&dir) else {
            continue;
        };
        let Ok(fs) = rustix::fs::fstatfs(&file) else {
            continue;
        };
        // Linux magic.h: TMPFS_MAGIC and RAMFS_MAGIC
        if matches!(fs.f_type as u32, 0x01021994 | 0x858458f6) {
            continue;
        }
        if fs2::available_space(&dir).unwrap_or_default() > RESERVE {
            return Ok((dir, file));
        }
    }
    Err(STORAGE_ERROR.into())
}

impl Blocks {
    fn new(width: usize, channels: usize, rows: usize) -> Result<Self, String> {
        #[cfg(target_os = "android")]
        let dir = crate::gallery::CACHE_DIR
            .get()
            .ok_or(STORAGE_ERROR)?
            .clone();
        #[cfg(any(windows, target_os = "macos"))]
        let dir = std::env::temp_dir();
        #[cfg(target_os = "linux")]
        let (dir, file) = spill_file(
            std::env::var_os("XDG_CACHE_HOME")
                .map(std::path::PathBuf::from)
                .into_iter()
                .chain(std::env::var_os("HOME").map(|p| std::path::Path::new(&p).join(".cache")))
                .chain([std::path::PathBuf::from("/var/tmp")]),
        )?;
        #[cfg(not(any(
            windows,
            target_os = "macos",
            target_os = "android",
            target_os = "linux"
        )))]
        let dir = std::env::temp_dir();
        #[cfg(not(target_os = "linux"))]
        let file = {
            std::fs::create_dir_all(&dir).map_err(|_| STORAGE_ERROR)?;
            tempfile::tempfile_in(&dir).map_err(|_| STORAGE_ERROR)?
        };
        Ok(Self {
            file,
            pending: None,
            restored: None,
            dir,
            offsets: vec![0],
            width,
            channels,
            rows,
            indices: HashMap::new(),
            slots: Vec::new(),
            last: 0,
            clock: 0,
            packed: Vec::new(),
        })
    }

    fn append(
        &mut self,
        band: &[u8],
        encoder: &mut zstd::bulk::Compressor<'_>,
    ) -> Result<(), String> {
        let (width, channels) = (self.width, self.channels);
        let stride = width * channels;
        let mut block = Vec::with_capacity(WIDTH * channels * self.rows);
        let mut remaining = 0;
        self.file
            .seek(SeekFrom::Start(*self.offsets.last().ok_or(STORAGE_ERROR)?))
            .map_err(|_| STORAGE_ERROR)?;
        for x in (0..width).step_by(WIDTH) {
            let line = (width - x).min(WIDTH) * channels;
            block.clear();
            for row in band.chunks_exact(stride) {
                block.extend_from_slice(&row[x * channels..x * channels + line]);
            }
            // Vertical differences make neighbouring scanlines compressible.
            for y in (1..band.len() / stride).rev() {
                let (before, after) = block.split_at_mut(y * line);
                for (v, prev) in after[..line].iter_mut().zip(&before[(y - 1) * line..]) {
                    *v = v.wrapping_sub(*prev);
                }
            }
            let packed = encoder.compress(&block).map_err(|e| e.to_string())?;
            if remaining < packed.len() as u64 {
                let mut free = fs2::available_space(&self.dir).map_err(|_| STORAGE_ERROR)?;
                if free < RESERVE + (32 << 20) {
                    history::maintain();
                    free = fs2::available_space(&self.dir).map_err(|_| STORAGE_ERROR)?;
                }
                remaining = free.saturating_sub(RESERVE).min(32 << 20);
                if remaining < packed.len() as u64 {
                    return Err(STORAGE_ERROR.into());
                }
            }
            self.file.write_all(&packed).map_err(|_| STORAGE_ERROR)?;
            remaining -= packed.len() as u64;
            self.offsets
                .push(self.offsets.last().copied().unwrap_or_default() + packed.len() as u64);
        }
        Ok(())
    }
    fn lookup(&mut self, id: usize) -> Result<usize, String> {
        self.clock += 1;
        if let Some(&index) = self.indices.get(&id) {
            self.slots[index].2 = self.clock;
            return Ok(index);
        }
        let size = WIDTH * self.channels * self.rows;
        let start = self.offsets[id];
        self.packed
            .resize((self.offsets[id + 1] - start) as usize, 0);
        self.file
            .seek(SeekFrom::Start(start))
            .and_then(|_| self.file.read_exact(&mut self.packed))
            .map_err(|_| STORAGE_ERROR)?;
        let mut pixels = zstd::bulk::decompress(&self.packed, size).map_err(|e| e.to_string())?;
        let x = (id % self.width.div_ceil(WIDTH)) * WIDTH;
        let line = (self.width - x).min(WIDTH) * self.channels;
        for y in 1..pixels.len() / line {
            let (before, after) = pixels.split_at_mut(y * line);
            for (v, prev) in after[..line].iter_mut().zip(&before[(y - 1) * line..]) {
                *v = v.wrapping_add(*prev);
            }
        }
        let index = if self.slots.len() < CACHE / size {
            self.slots.push((id, pixels, self.clock));
            self.slots.len() - 1
        } else {
            let i = self
                .slots
                .iter()
                .enumerate()
                .min_by_key(|(_, s)| s.2)
                .map(|(i, _)| i)
                .unwrap_or(0);
            self.indices.remove(&self.slots[i].0);
            self.slots[i] = (id, pixels, self.clock);
            i
        };
        self.indices.insert(id, index);
        Ok(index)
    }

    pub fn pixel(&mut self, x: usize, y: usize) -> Result<image::Rgba<u8>, String> {
        let id = y / self.rows * self.width.div_ceil(WIDTH) + x / WIDTH;
        if !self.slots.get(self.last).is_some_and(|s| s.0 == id) {
            self.last = self.lookup(id)?;
        }
        let width = (self.width - x / WIDTH * WIDTH).min(WIDTH);
        let i = ((y % self.rows) * width + x % WIDTH) * self.channels;
        let p = self.slots[self.last]
            .1
            .get(i..i + self.channels)
            .ok_or(STORAGE_ERROR)?;
        Ok(image::Rgba([
            p[0],
            p[1],
            p[2],
            p.get(3).copied().unwrap_or(255),
        ]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[test]
    fn never_spill_to_shared_memory() {
        let path = std::path::PathBuf::from("/dev/shm");
        if rustix::fs::statfs(&path).is_ok_and(|fs| fs.f_type as u32 == 0x01021994) {
            assert!(spill_file([path]).is_err());
        }
    }

    #[test]
    fn bands_migrate_without_changing_pixels() -> Result<(), String> {
        let mut writer = Writer::new(2051, 3)?;
        let row = |y: usize| {
            (0..2051 * 3)
                .map(|x| (x + 31 * y) as u8)
                .collect::<Vec<_>>()
        };
        for y in 0..133 {
            writer.push(&row(y), usize::MAX)?;
        }
        let mut image = writer.finish(usize::MAX)?;
        assert!(image.disk.is_none());
        let start = image.resident();
        assert!(image.spill_one()?);
        assert!(image.resident() < start);
        for _ in 0..3 {
            for y in [0, 1, 63, 64, 127, 128, 132] {
                for x in [0, 1023, 1024, 2047, 2048, 2050] {
                    assert_eq!(&image.pixel(x, y)?.0[..3], &row(y)[x * 3..x * 3 + 3]);
                }
            }
            image.trim();
            image.spill_one()?;
        }
        assert_eq!(image.resident(), 0);
        Ok(())
    }
}
