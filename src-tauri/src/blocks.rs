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

#[cfg(all(test, target_os = "linux"))]
use storage::spill_file;
mod bands;
mod compress;
mod read;
mod storage;
pub(crate) use storage::temporary;
#[cfg(test)]
mod tests;
mod writer;
