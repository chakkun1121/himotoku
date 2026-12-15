use crate::gallery::{self, Gallery};
use image::{DynamicImage, GenericImageView, ImageReader, Limits};
use std::{
    collections::VecDeque,
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::{State, ipc::Response};

#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct Source {
    pub id: u64,
    pub index: usize,
}

#[derive(Default)]
pub struct Cache(Mutex<VecDeque<(Source, Arc<DynamicImage>)>>);

pub fn reader(path: &Path) -> Result<ImageReader<std::io::BufReader<std::fs::File>>, String> {
    let mut reader = ImageReader::open(path)
        .and_then(|r| r.with_guessed_format())
        .map_err(|e| e.to_string())?;
    reader.limits(Limits::no_limits());
    Ok(reader)
}

// For conventional 8-bit RGB(A) scans, expose actual decoded scanline progress.
// The image crate handles other color models, EXIF transforms and interlacing.
fn scanlines(
    path: &Path,
    progress: &tauri::ipc::Channel<u8>,
) -> Result<Option<DynamicImage>, String> {
    let input = std::io::BufReader::with_capacity(
        256 * 1024,
        std::fs::File::open(path).map_err(|e| e.to_string())?,
    );
    let mut reader = png::Decoder::new_with_limits(input, png::Limits { bytes: usize::MAX })
        .read_info()
        .map_err(|e| e.to_string())?;
    let info = reader.info();
    if info.interlaced
        || info.bit_depth != png::BitDepth::Eight
        || info.exif_metadata.is_some()
        || info.trns.is_some()
        || info.animation_control.is_some()
    {
        return Ok(None);
    }
    let (w, h) = (info.width, info.height);
    let channels = match info.color_type {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        _ => return Ok(None),
    };
    let mut data = Vec::new();
    data.try_reserve_exact(reader.output_buffer_size().ok_or("メモリ不足です")?)
        .map_err(|_| "メモリ不足です")?;
    let mut last = 0;
    for y in 1..=h {
        let row = reader
            .next_row()
            .map_err(|e| e.to_string())?
            .ok_or("画像が不完全です")?;
        data.extend_from_slice(row.data());
        let percent = (y as u64 * 100 / h as u64) as u8;
        if percent > last {
            let _ = progress.send(percent);
            last = percent;
        }
    }
    reader.finish().map_err(|e| e.to_string())?;
    Ok(if channels == 3 {
        image::RgbImage::from_raw(w, h, data).map(DynamicImage::ImageRgb8)
    } else {
        image::RgbaImage::from_raw(w, h, data).map(DynamicImage::ImageRgba8)
    })
}

pub fn decode(
    path: &Path,
    progress: Option<&tauri::ipc::Channel<u8>>,
) -> Result<DynamicImage, String> {
    if let Some(channel) = progress {
        if reader(path)?.format() == Some(image::ImageFormat::Png) {
            if let Some(image) = scanlines(path, channel)? {
                return Ok(image);
            }
        }
    }
    let mut decoder = reader(path)?.into_decoder().map_err(|e| e.to_string())?;
    use image::ImageDecoder;
    let orientation = decoder.orientation().ok();
    let mut pixels = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    if let Some(o) = orientation {
        pixels.apply_orientation(o);
    }
    Ok(pixels)
}

impl Cache {
    pub fn load(&self, gallery: &Gallery, source: Source) -> Result<Arc<DynamicImage>, String> {
        self.with_progress(gallery, source, None)
    }
    fn with_progress(
        &self,
        gallery: &Gallery,
        source: Source,
        progress: Option<&tauri::ipc::Channel<u8>>,
    ) -> Result<Arc<DynamicImage>, String> {
        // Serialize misses so concurrent tile requests don't decode the same scroll twice.
        let mut items = self.0.lock().map_err(|_| "画像を取得できません")?;
        if let Some(i) = items.iter().position(|(key, _)| key == &source) {
            let entry = items.remove(i).ok_or("画像がありません")?;
            let result = entry.1.clone();
            items.push_front(entry);
            return Ok(result);
        }
        let path = gallery::path(gallery, source.id, source.index)?;
        // Limit only retained, inactive buffers. The active image has no pixel ceiling.
        while items.iter().map(|(_, v)| v.as_bytes().len()).sum::<usize>() > 192 * 1024 * 1024
            || items.len() >= 8
        {
            items.pop_back();
        }
        let image = Arc::new(decode(&path, progress)?);
        items.push_front((source, image.clone()));
        Ok(image)
    }
}

#[tauri::command]
pub async fn dimensions(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    progress: tauri::ipc::Channel<u8>,
) -> Result<(u32, u32), String> {
    Ok(cache
        .with_progress(&gallery, source, Some(&progress))?
        .dimensions())
}

#[derive(serde::Deserialize)]
pub struct Region {
    x: u32,
    y: u32,
    w: u32,
    h: u32,
    step: u32,
}

fn sample(image: &DynamicImage, r: Region) -> Result<Vec<u8>, String> {
    let Region { x, y, w, h, step } = r;
    if !step.is_power_of_two()
        || w == 0
        || h == 0
        || w > 512
        || h > 512
        || x as u64 + (w - 1) as u64 * step as u64 >= image.width() as u64
        || y as u64 + (h - 1) as u64 * step as u64 >= image.height() as u64
    {
        return Err("タイルの範囲が不正です".into());
    }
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

#[tauri::command]
pub async fn tile(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    region: Region,
) -> Result<Response, String> {
    let image = cache.load(&gallery, source)?;
    sample(&image, region).map(Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;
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
