use super::*;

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
