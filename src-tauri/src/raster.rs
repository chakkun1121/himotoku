use crate::gallery::{self, Gallery};
use image::{DynamicImage, GenericImageView, ImageReader, Limits};
use std::{
    cell::RefCell,
    collections::VecDeque,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    sync::{Arc, Mutex},
};
use tauri::{State, ipc::Response};

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct Source {
    pub id: u64,
    pub index: usize,
}

use crate::{
    blocks::{Bands, Writer, history},
    memory::Memory,
    tiff_view::{self, TiffView},
};
pub const STORAGE_ERROR: &str =
    "画像の展開に必要な一時ファイルを利用できません。空き容量を確認してください";
pub enum Pixels {
    Memory(DynamicImage),
    Jp2 {
        size: (u32, u32),
        data: Mutex<crate::jp2::View>,
    },
    Tiff {
        size: (u32, u32),
        data: Mutex<TiffView>,
    },
    Large {
        w: u32,
        h: u32,
        bands: Mutex<Bands>,
        small: image::RgbaImage,
        step: u32,
    },
}

pub struct View<'a> {
    image: &'a Pixels,
    bands: Option<RefCell<std::sync::MutexGuard<'a, Bands>>>,
    jp2: Option<RefCell<std::sync::MutexGuard<'a, crate::jp2::View>>>,
    tiff: Option<RefCell<std::sync::MutexGuard<'a, TiffView>>>,
    error: RefCell<Option<String>>,
}
impl Pixels {
    pub fn dimensions(&self) -> (u32, u32) {
        match self {
            Self::Memory(img) => img.dimensions(),
            Self::Jp2 { size, .. } | Self::Tiff { size, .. } => *size,
            Self::Large { w, h, .. } => (*w, *h),
        }
    }
    fn len(&self) -> usize {
        match self {
            Self::Memory(img) => img.as_bytes().len(),
            Self::Tiff { .. } => tiff_view::CACHE,
            Self::Jp2 { .. } => crate::jp2::CACHE,
            Self::Large { .. } => usize::MAX / 16,
        }
    }
    pub fn read<T>(&self, f: impl FnOnce(&View) -> T) -> Result<T, String> {
        let bands = match self {
            Self::Memory(_) | Self::Jp2 { .. } | Self::Tiff { .. } => None,
            Self::Large { bands, .. } => {
                Some(RefCell::new(bands.lock().map_err(|_| STORAGE_ERROR)?))
            }
        };
        let view = View {
            image: self,
            jp2: if let Self::Jp2 { data, .. } = self {
                Some(RefCell::new(data.lock().map_err(|_| STORAGE_ERROR)?))
            } else {
                None
            },
            tiff: if let Self::Tiff { data, .. } = self {
                Some(RefCell::new(data.lock().map_err(|_| STORAGE_ERROR)?))
            } else {
                None
            },
            bands,
            error: RefCell::new(None),
        };
        let result = f(&view);
        match view.error.into_inner() {
            Some(e) => Err(e),
            None => Ok(result),
        }
    }

    fn tile(&self, mut r: Region) -> Result<Vec<u8>, String> {
        if let Self::Jp2 { size, data } = self {
            validate(*size, r)?;
            return data
                .lock()
                .map_err(|_| STORAGE_ERROR)?
                .tile(r.x, r.y, r.w, r.h, r.step);
        }
        if let Self::Large { small, step, .. } = self {
            if r.step >= *step && r.x % step == 0 && r.y % step == 0 {
                r.x /= step;
                r.y /= step;
                r.step /= step;
                return sample(small, r);
            }
        }
        self.read(|v| sample(v, r))?
    }
}
impl GenericImageView for View<'_> {
    type Pixel = image::Rgba<u8>;
    fn dimensions(&self) -> (u32, u32) {
        self.image.dimensions()
    }
    fn get_pixel(&self, x: u32, y: u32) -> Self::Pixel {
        if let Pixels::Memory(img) = self.image {
            return img.get_pixel(x, y);
        }
        if self.error.borrow().is_none() {
            if let Some(jp2) = &self.jp2 {
                match jp2.borrow_mut().pixel(x, y) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
            if let Some(tiff) = &self.tiff {
                match tiff.borrow_mut().pixel(x, y) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
            if let Some(bands) = &self.bands {
                match bands.borrow_mut().pixel(x as usize, y as usize) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
        }
        image::Rgba([0; 4])
    }
}

#[derive(Default)]
pub struct Cache(
    Mutex<VecDeque<(Source, Arc<Pixels>, Option<history::Entry>)>>,
    AtomicU64,
    std::sync::atomic::AtomicBool,
    std::sync::OnceLock<std::thread::Thread>,
);
impl Cache {
    #[cfg(any(target_os = "android", test))]
    pub fn request_trim(&self) {
        self.2.store(true, Ordering::Release);
        if let Some(thread) = self.3.get() {
            thread.unpark()
        }
    }
    // Busy renderers keep their data until the next pass. Never lose a trim
    // request just because a tile was being sampled when Android sent it.
    fn reclaim(&self, spill: bool) -> Option<bool> {
        let mut items = self.0.try_lock().ok()?;
        items.truncate(1);
        if let Some((_, pixels, _)) = items.front() {
            if let Pixels::Jp2 { data, .. } = pixels.as_ref() {
                data.try_lock().ok()?.trim();
            }
            if let Pixels::Tiff { data, .. } = pixels.as_ref() {
                data.try_lock().ok()?.trim();
            }
            if let Pixels::Large { bands, .. } = pixels.as_ref() {
                let mut data = bands.try_lock().ok()?;
                if spill {
                    return Some(data.spill_one().unwrap_or(false));
                }
                data.trim();
            }
        }
        Some(false)
    }
    pub fn watch(&self, notify_pressure: impl Fn()) {
        let _ = self.3.set(std::thread::current());
        let mut trimmed = false;
        let mut maintenance = std::time::Instant::now();
        loop {
            if maintenance.elapsed().as_secs() >= 300 {
                history::maintain();
                maintenance = std::time::Instant::now();
            }
            let low = Memory::current().low();
            if low && !trimmed {
                notify_pressure();
            }
            let requested = self.2.swap(false, Ordering::AcqRel);
            let delay = if requested || (low && !trimmed) {
                if self.reclaim(false).is_none() {
                    self.2.store(true, Ordering::Release);
                    100
                } else {
                    trimmed = low;
                    500
                }
            } else if low {
                if self.reclaim(true) == Some(true) {
                    20
                } else {
                    750
                }
            } else {
                trimmed = false;
                2000
            };
            std::thread::park_timeout(std::time::Duration::from_millis(delay));
        }
    }
}

pub struct Progress<'a> {
    percent: tauri::ipc::Channel<u8>,
    preview: tauri::ipc::Channel<Response>,
    generation: u64,
    active: &'a AtomicU64,
}

pub fn reader(path: &Path) -> Result<ImageReader<std::io::BufReader<std::fs::File>>, String> {
    let mut reader = ImageReader::open(path)
        .and_then(|r| r.with_guessed_format())
        .map_err(|e| e.to_string())?;
    if reader.format().is_none() {
        use std::io::BufRead;
        let mut input = reader.into_inner();
        let header = input.fill_buf().map_err(|e| e.to_string())?;
        // BigTIFF has a distinct magic number and Android imports have no extension.
        let big = header.starts_with(b"II+\0") || header.starts_with(b"MM\0+");
        reader = ImageReader::new(input);
        if big {
            reader.set_format(image::ImageFormat::Tiff);
        }
    }
    reader.limits(Limits::no_limits());
    Ok(reader)
}

// Don't fill RAM with the beginning of a scan that cannot fit. Leave room
// for WebKit, the decoder and transient pressure while the writer catches up.
fn scan_budget(bytes: usize, available: usize) -> usize {
    if bytes >= 512 << 20 && bytes.saturating_add(512 << 20) > available {
        (available / 8).min(256 << 20)
    } else {
        available
    }
}

// For conventional 8-bit RGB(A) scans, expose actual decoded scanline progress.
// The image crate handles other color models, EXIF transforms and interlacing.
fn scanlines(
    path: &Path,
    progress: Option<&Progress>,
    budget: usize,
) -> Result<Option<Pixels>, String> {
    let input = std::io::BufReader::with_capacity(
        256 * 1024,
        std::fs::File::open(path).map_err(|e| e.to_string())?,
    );
    let mut decoder = png::Decoder::new_with_limits(input, png::Limits { bytes: usize::MAX });
    decoder.set_transformations(png::Transformations::EXPAND);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let info = reader.info();
    if info.interlaced
        || info.bit_depth != png::BitDepth::Eight
        || info
            .exif_metadata
            .as_deref()
            .and_then(image::metadata::Orientation::from_exif_chunk)
            .is_some_and(|o| o.to_exif() != 1)
        || info.animation_control.is_some()
    {
        return Ok(None);
    }
    let (w, h) = (info.width, info.height);
    let channels = match reader.output_color_type().0 {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        _ => return Ok(None),
    };
    let color = crate::color::Transform::new(info.icc_profile.as_deref(), channels, 8)?;
    let mut converted = Vec::new();
    let bytes = reader.output_buffer_size().ok_or("メモリ不足です")?;
    let mut data = Vec::new();
    let mut writer = if bytes > 32 << 20 || bytes > budget || data.try_reserve_exact(bytes).is_err()
    {
        Some(Writer::new(w as usize, channels)?)
    } else {
        None
    };
    let mut step = 8u32;
    while w.div_ceil(step) as u64 * h.div_ceil(step) as u64
        > if cfg!(target_os = "android") {
            1 << 20
        } else {
            4 << 20
        }
    {
        step = step.checked_mul(2).ok_or(STORAGE_ERROR)?;
    }
    if let Some(out) = &mut writer {
        let entry = history::Entry::source(path);
        if let Some((bands, small)) = entry
            .as_ref()
            .and_then(|item| item.restore(w, h, channels, step))
        {
            return Ok(Some(Pixels::Large {
                w,
                h,
                bands: Mutex::new(bands),
                small,
                step,
            }));
        }
        if progress.is_some() {
            out.entry = entry;
        }
    }
    let mut small = if writer.is_some() {
        image::RgbaImage::new(w.div_ceil(step), h.div_ceil(step))
    } else {
        image::RgbaImage::default()
    };
    let preview_h = h.min(640);
    let preview_w = (w as u64 * preview_h as u64 / h as u64).clamp(1, 1600) as u32;
    let mut preview_y = 0u32;
    let mut strip = Vec::new();
    let mut current_budget = scan_budget(bytes, budget);
    let mut next_check = 64usize << 20;
    let mut last = 0;
    for y in 1..=h {
        let row = reader
            .next_row()
            .map_err(|e| e.to_string())?
            .ok_or("画像が不完全です")?;
        let pixels = if matches!(color, crate::color::Transform::None) {
            row.data()
        } else {
            converted.clear();
            converted.extend_from_slice(row.data());
            color.bytes(&mut converted)?;
            &converted
        };
        if let Some(out) = &mut writer {
            if let Some(p) = progress {
                if p.active.load(Ordering::Relaxed) != p.generation {
                    return Err("読込を中断しました".into());
                }
                // Send only new rows of a bounded right-edge preview.
                if (y as u64) * preview_h as u64 > preview_y as u64 * h as u64 {
                    if strip.is_empty() {
                        for n in [preview_w, preview_h, preview_y] {
                            strip.extend(n.to_le_bytes());
                        }
                    }
                    for x in 0..preview_w {
                        let ix = w
                            - 1
                            - (((preview_w - 1 - x) as u64 * h as u64 / preview_h as u64) as u32)
                                .min(w - 1);
                        let i = ix as usize * channels;
                        strip.extend_from_slice(&pixels[i..i + channels]);
                        if channels == 3 {
                            strip.push(255)
                        }
                    }
                    preview_y += 1;
                    if preview_y % 16 == 0 || preview_y == preview_h {
                        let _ = p.preview.send(Response::new(std::mem::take(&mut strip)));
                    }
                }
            }
            if (y - 1) % step == 0 {
                for x in 0..small.width() {
                    let i = (x * step) as usize * channels;
                    let p = &pixels[i..i + channels];
                    small.put_pixel(
                        x,
                        (y - 1) / step,
                        image::Rgba([p[0], p[1], p[2], p.get(3).copied().unwrap_or(255)]),
                    );
                }
            }
            let read = y as usize * pixels.len();
            if read >= next_check {
                current_budget = scan_budget(bytes, Memory::current().budget(out.resident()))
                    .min(current_budget);
                next_check = read + (64 << 20);
            }
            out.push(pixels, current_budget)?;
        } else {
            data.extend_from_slice(pixels);
        }
        let percent = (y as u64 * 100 / h as u64) as u8;
        if percent > last {
            if let Some(channel) = progress {
                let _ = channel.percent.send(percent);
            }
            last = percent;
        }
    }
    reader.finish().map_err(|e| e.to_string())?;
    if let Some(out) = writer {
        return Ok(Some(Pixels::Large {
            w,
            h,
            bands: Mutex::new(out.finish(current_budget)?),
            small,
            step,
        }));
    }
    Ok(if channels == 3 {
        image::RgbImage::from_raw(w, h, data).map(DynamicImage::ImageRgb8)
    } else {
        image::RgbaImage::from_raw(w, h, data).map(DynamicImage::ImageRgba8)
    }
    .map(Pixels::Memory))
}

pub fn decode(path: &Path, progress: Option<&Progress>) -> Result<Pixels, String> {
    let format = reader(path)?.format();
    if format.is_none()
        && let Some(image) = crate::jxl::decode(path)?
    {
        return Ok(Pixels::Memory(image));
    }
    if format.is_none()
        && let Some(data) = crate::jp2::View::open(path)?
    {
        return Ok(Pixels::Jp2 {
            size: data.dimensions(),
            data: Mutex::new(data),
        });
    }
    if format == Some(image::ImageFormat::Tiff) {
        if let Some(data) = TiffView::open(path)? {
            return Ok(Pixels::Tiff {
                size: data.dimensions(),
                data: Mutex::new(data),
            });
        }
    }
    if format == Some(image::ImageFormat::Png) {
        if let Some(image) = scanlines(path, progress, Memory::current().budget(0))? {
            return Ok(image);
        }
    }
    let mut decoder = reader(path)?.into_decoder().map_err(|e| e.to_string())?;
    use image::ImageDecoder;
    // The TIFF fallback holds a decoder buffer and an output image at once.
    // Leave space for color conversion, orientation and compressed input.
    let copies = if format == Some(image::ImageFormat::Tiff) {
        3
    } else if format == Some(image::ImageFormat::Jpeg) {
        2
    } else {
        1
    };
    if decoder.total_bytes().saturating_mul(copies) > Memory::current().decode_budget() as u64
        && decoder.total_bytes() > 32 << 20
    {
        return Err("この形式の画像を展開するメモリが足りません".into());
    }
    let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
    let orientation = decoder.orientation().ok();
    let mut pixels = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    crate::color::apply(&mut pixels, icc.as_deref())?;
    if let Some(o) = orientation {
        pixels.apply_orientation(o);
    }
    Ok(Pixels::Memory(pixels))
}

impl Cache {
    pub fn retain(&self, source: Source, path: &Path) {
        let image = self.0.lock().ok().and_then(|items| {
            items
                .iter()
                .find(|(s, _, _)| *s == source)
                .map(|(_, v, _)| v.clone())
        });
        if let Some(Pixels::Large { bands, small, .. }) = image.as_deref() {
            if let Ok(mut store) = bands.lock() {
                store.retain(path, small)
            }
        }
    }
    pub fn load(&self, gallery: &Gallery, source: Source) -> Result<Arc<Pixels>, String> {
        self.with_progress(gallery, source, None)
    }
    fn with_progress(
        &self,
        gallery: &Gallery,
        source: Source,
        progress: Option<&Progress>,
    ) -> Result<Arc<Pixels>, String> {
        // Serialize misses so concurrent tile requests don't decode the same scroll twice.
        let mut items = self.0.lock().map_err(|_| "画像を取得できません")?;
        if let Some(i) = items
            .iter()
            .position(|(key, _, _)| key == &source && progress.is_none())
        {
            let entry = items.remove(i).ok_or("画像がありません")?;
            let result = entry.1.clone();
            items.push_front(entry);
            return Ok(result);
        }
        let path = gallery::path(gallery, source.id, source.index)?;
        // Gallery IDs change on each open. Reuse a warm decode only after
        // validating the original, including when reopening the same ID.
        let identity = history::Entry::source(&path);
        if identity.is_some() {
            if let Some(i) = items.iter().position(|(_, _, id)| *id == identity) {
                let (_, image, id) = items.remove(i).ok_or("画像がありません")?;
                items.retain(|(s, _, _)| *s != source);
                items.push_front((source, image.clone(), id));
                return Ok(image);
            }
        }
        items.retain(|(s, _, _)| *s != source);
        // Limit only retained, inactive buffers. The active image has no pixel ceiling.
        while items.iter().map(|(_, v, _)| v.len()).sum::<usize>() > 192 * 1024 * 1024
            || items.len() >= 8
        {
            items.pop_back();
        }
        // Android can only display one local source at once. Release previous
        // decodes before checking headroom, not after allocating the next one.
        #[cfg(target_os = "android")]
        items.clear();
        let image = Arc::new(decode(&path, progress)?);
        items.push_front((source, image.clone(), identity));
        Ok(image)
    }
}

#[tauri::command]
pub async fn dimensions(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    progress: tauri::ipc::Channel<u8>,
    preview: tauri::ipc::Channel<Response>,
) -> Result<(u32, u32), String> {
    let generation = cache.1.fetch_add(1, Ordering::Relaxed) + 1;
    let status = Progress {
        percent: progress,
        preview,
        generation,
        active: &cache.1,
    };
    Ok(cache
        .with_progress(&gallery, source, Some(&status))?
        .dimensions())
}

#[derive(Clone, Copy, serde::Deserialize)]
pub struct Region {
    x: u32,
    y: u32,
    w: u32,
    h: u32,
    step: u32,
}

fn validate((width, height): (u32, u32), r: Region) -> Result<(), String> {
    let Region { x, y, w, h, step } = r;
    if !step.is_power_of_two()
        || w == 0
        || h == 0
        || w > 512
        || h > 512
        || x as u64 + (w - 1) as u64 * step as u64 >= width as u64
        || y as u64 + (h - 1) as u64 * step as u64 >= height as u64
    {
        return Err("タイルの範囲が不正です".into());
    }
    Ok(())
}

fn sample(
    image: &impl GenericImageView<Pixel = image::Rgba<u8>>,
    r: Region,
) -> Result<Vec<u8>, String> {
    validate(image.dimensions(), r)?;
    let Region { x, y, w, h, step } = r;
    let mut out = Vec::with_capacity((w * h * 4) as usize);
    for row in 0..h {
        for col in 0..w {
            let px = x + col * step;
            let py = y + row * step;
            if step == 1 {
                out.extend(image.get_pixel(px, py).0);
                continue;
            }
            let mut sum = [0u32; 4];
            // Four samples reduce aliasing without scanning the whole image per frame.
            for dy in [step / 4, step - step / 4 - 1] {
                for dx in [step / 4, step - step / 4 - 1] {
                    let p = image.get_pixel(
                        px.saturating_add(dx).min(image.width() - 1),
                        py.saturating_add(dy).min(image.height() - 1),
                    );
                    for (a, b) in sum.iter_mut().zip(p.0) {
                        *a += b as u32;
                    }
                }
            }
            out.extend(sum.map(|v| (v / 4) as u8));
        }
    }
    Ok(out)
}

// Use binary IPC rather than a JSON array of up to a million integers.
#[tauri::command]
pub async fn metadata_header(
    gallery: State<'_, Gallery>,
    source: Source,
) -> Result<Response, String> {
    use std::io::Read;
    let path = gallery::path(&gallery, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut bytes = Vec::new();
        std::fs::File::open(path)
            .and_then(|file| file.take(1 << 20).read_to_end(&mut bytes))
            .map_err(|e| e.to_string())?;
        Ok(Response::new(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn tile(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    region: Region,
) -> Result<Response, String> {
    let image = cache.load(&gallery, source)?;
    match image.tile(region) {
        Err(_) if matches!(image.as_ref(),Pixels::Large{bands,..} if bands.lock().is_ok_and(|mut b|b.invalidate_restored())) =>
        {
            cache
                .0
                .lock()
                .map_err(|_| STORAGE_ERROR)?
                .retain(|(_, v, _)| !Arc::ptr_eq(v, &image));
            cache
                .load(&gallery, source)?
                .tile(region)
                .map(Response::new)
        }
        result => result.map(Response::new),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn oversized_png_starts_spilling_before_memory_pressure() {
        let mib = 1usize << 20;
        assert!(scan_budget(2048 * mib, 1024 * mib) <= 128 * mib);
        assert_eq!(scan_budget(2048 * mib, 3072 * mib), 3072 * mib);
        assert_eq!(scan_budget(2048 * mib, 0), 0);
        assert_eq!(scan_budget(128 * mib, 200 * mib), 200 * mib);
    }
    #[test]
    fn compressed_png_matches_memory_at_every_pixel() -> Result<(), String> {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("scan.png");
        let rgba = image::RgbaImage::from_fn(257, 11, |x, y| {
            image::Rgba([x as u8, y as u8, 127, (x + y) as u8])
        });
        let rgb = DynamicImage::ImageRgba8(rgba.clone()).to_rgb8();
        for input in [DynamicImage::ImageRgb8(rgb), DynamicImage::ImageRgba8(rgba)] {
            input.save(&path).unwrap();
            let ram = scanlines(&path, None, usize::MAX)?.unwrap();
            let disk = scanlines(&path, None, 0)?.unwrap();
            assert!(matches!(ram, Pixels::Memory(_)));
            assert!(matches!(disk, Pixels::Large { .. }));
            assert_eq!(disk.dimensions(), input.dimensions());
            for (x, y, px) in input.pixels() {
                assert_eq!(disk.read(|img| img.get_pixel(x, y))?, px);
                assert_eq!(ram.read(|img| img.get_pixel(x, y))?, px);
            }
            let region = || Region {
                x: 0,
                y: 0,
                w: 65,
                h: 3,
                step: 4,
            };
            assert_eq!(disk.tile(region())?, ram.tile(region())?);
        }
        Ok(())
    }

    // Invoke separately with a real scan on a disk-backed filesystem.
    #[test]
    #[ignore = "requires HIMOTOKU_SCAN_FIXTURE and space for the compressed scan"]
    fn reopen_scan() -> Result<(), String> {
        let file = std::path::PathBuf::from(std::env::var_os("HIMOTOKU_SCAN_FIXTURE").unwrap());
        let dir = tempfile::tempdir_in(".").unwrap();
        history::init(dir.path().to_path_buf());
        let active = AtomicU64::new(1);
        let p = Progress {
            generation: 1,
            active: &active,
            percent: tauri::ipc::Channel::new(|_| Ok(())),
            preview: tauri::ipc::Channel::new(|_| Ok(())),
        };
        let start = std::time::Instant::now();
        history::identify(&dir.path().join("decoded-v1"), &file).unwrap();
        let original = scanlines(&file, Some(&p), 64 << 20)?.unwrap();
        let (w, h) = original.dimensions();
        let region = Region {
            x: w - 140,
            y: h - 140,
            w: 128,
            h: 128,
            step: 1,
        };
        let expected = original.tile(region)?;
        if let Pixels::Large { bands, small, .. } = &original {
            bands.lock().unwrap().retain(&file, small);
        }
        drop(original);
        let snapshot = std::fs::read_dir(dir.path().join("decoded-v1"))
            .unwrap()
            .flatten()
            .find(|f| f.path().extension().unwrap() == "scan")
            .unwrap();
        eprintln!(
            "cold {:?} cache bytes {}",
            start.elapsed(),
            snapshot.metadata().unwrap().len()
        );
        let start = std::time::Instant::now();
        // A cache hit does not enter the PNG scanline loop.
        active.store(2, Ordering::Relaxed);
        let restored = scanlines(&file, Some(&p), 64 << 20)?.unwrap();
        assert_eq!(expected, restored.tile(region)?);
        eprintln!("warm {:?}", start.elapsed());
        history::forget(&crate::gallery::path_key(&file));
        assert!(!snapshot.path().exists());
        Ok(())
    }
    #[test]
    fn trim_keeps_the_displayed_image() {
        let cache = Cache::default();
        for id in [1, 2, 3] {
            cache.0.lock().unwrap().push_back((
                Source { id, index: 0 },
                Arc::new(Pixels::Memory(DynamicImage::new_rgb8(2, 2))),
                None,
            ));
        }
        cache.request_trim();
        assert!(cache.2.load(Ordering::Acquire));
        assert_eq!(cache.reclaim(false), Some(false));
        let kept = cache.0.lock().unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept.front().unwrap().0.id, 1);
    }
    #[test]
    fn right_edge_and_overflow() {
        let mut image = image::RgbImage::new(200001, 2);
        image.put_pixel(200000, 1, image::Rgb([24, 34, 56]));
        let img = DynamicImage::ImageRgb8(image);
        assert_eq!(
            sample(
                &img,
                Region {
                    x: 200000,
                    y: 1,
                    w: 1,
                    h: 1,
                    step: 1
                }
            )
            .unwrap(),
            [24, 34, 56, 255]
        );
        assert!(
            sample(
                &img,
                Region {
                    x: u32::MAX,
                    y: 0,
                    w: 1,
                    h: 1,
                    step: 1
                }
            )
            .is_err()
        );
    }
}
