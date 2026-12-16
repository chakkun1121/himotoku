// Single coarse-to-fine normalized correlation pass, without deep rechecks.
use crate::{
    gallery::Gallery,
    raster::{Cache, Source},
};
use image::{GenericImageView, GrayImage, Luma};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{Manager, ipc::Channel};

#[derive(Default)]
pub struct Alignment(AtomicU64);

#[derive(serde::Serialize)]
pub struct Aligned {
    sizes: Vec<(u32, u32)>,
    seams: Vec<(u32, i32)>,
}

#[derive(Clone, Copy)]
struct Band {
    start: u32,
    end: u32,
}

impl Band {
    // Look for several rows of contrasting ticks spread across a light or
    // dark strip. Only the correlation samples change, never the source bounds.
    fn detect(img: &GrayImage) -> Self {
        let (w, h) = img.dimensions();
        let ticks = |y: u32| {
            let row = &img.as_raw()[y as usize * w as usize..][..w as usize];
            let light = row.iter().filter(|&&p| p > 180).count();
            let dark = row.iter().filter(|&&p| p < 75).count();
            if light.max(dark) * 2 < row.len() {
                return false;
            }
            let mut edges = 0;
            let mut spans = 0u8;
            for (x, p) in row.windows(2).enumerate() {
                if p[0].abs_diff(p[1]) > 40 {
                    edges += 1;
                    spans |= 1 << (8 * x / row.len());
                }
            }
            edges >= 12 && edges * 100 >= row.len() * 15 && spans.count_ones() >= 6
        };
        let inset = |bottom: bool| {
            let mut run = 0;
            for i in (0..h / 4).rev() {
                if ticks(if bottom { h - 1 - i } else { i }) {
                    run += 1;
                    if run == 3 {
                        return (i + 3 + h / 40).min(h / 4);
                    }
                } else {
                    run = 0
                }
            }
            0
        };
        Self {
            start: inset(false),
            end: h - inset(true),
        }
    }
    fn common(self, other: Self) -> Self {
        Self {
            start: self.start.max(other.start),
            end: self.end.min(other.end),
        }
    }
}

fn thumbnail(img: &impl GenericImageView<Pixel = image::Rgba<u8>>, h: u32) -> GrayImage {
    let w = ((img.width() as f64 * h as f64 / img.height() as f64).round() as u32).max(1);
    GrayImage::from_fn(w, h, |x, y| {
        let [r, g, b, _] = img
            .get_pixel(
                (x as u64 * img.width() as u64 / w as u64) as u32,
                (y as u64 * img.height() as u64 / h as u64) as u32,
            )
            .0;
        Luma([((r as u32 * 77 + g as u32 * 150 + b as u32 * 29) >> 8) as u8])
    })
}

fn score(left: &GrayImage, right: &GrayImage, overlap: u32, dy: i32, n: u32, band: Band) -> f64 {
    let mut a = 0.;
    let mut b = 0.;
    let mut ab = 0.;
    let mut aa = 0.;
    let mut bb = 0.;
    let height = band.end - band.start;
    let mut count = 0.;
    for j in 1..n {
        let y = band.start + j * height / n;
        let ry = y as i32 + dy;
        if ry < band.start as i32 || ry >= band.end as i32 {
            continue;
        }
        for i in 0..n {
            let x = i * overlap / n;
            let p = left.get_pixel(left.width() - overlap + x, y)[0] as f64;
            let q = right.get_pixel(x, ry as u32)[0] as f64;
            a += p;
            b += q;
            aa += p * p;
            bb += q * q;
            ab += p * q;
            count += 1.;
        }
    }
    let norm: f64 = (count * aa - a * a) * (count * bb - b * b);
    if norm <= 0. {
        return -1.;
    }
    (count * ab - a * b) / norm.sqrt() - 2. / overlap as f64
}

fn estimate(left: &GrayImage, right: &GrayImage, band: Band) -> (u32, i32) {
    let max = left.width().min(right.width()).saturating_sub(1);
    let mut best = (0.25, 0, 0);
    let shift = (left.height() / 100).max(1) as i32;
    for w in (6..=max).step_by(2) {
        for dy in (-shift..=shift).step_by(2) {
            let s = score(left, right, w, dy, 16, band);
            if s > best.0 {
                best = (s, w, dy)
            }
        }
    }
    let (_, width, y) = best;
    if width == 0 {
        return (0, 0);
    }
    best = (0.25, 0, 0);
    for w in width.saturating_sub(3).max(1)..=(width + 3).min(max) {
        for dy in y - 2..=y + 2 {
            let s = score(left, right, w, dy, 48, band);
            if s > best.0 {
                best = (s, w, dy)
            }
        }
    }
    (best.1, best.2)
}

#[derive(Default)]
pub(crate) struct Matcher {
    previous: Option<(GrayImage, Band)>,
}

impl Matcher {
    pub fn push(
        &mut self,
        image: &crate::raster::Pixels,
        height: u32,
    ) -> Result<Option<(u32, i32)>, String> {
        let small = image.read(|view| thumbnail(view, 400))?;
        let band = Band::detect(&small);
        let seam = if let Some((right, other)) = self.previous.take() {
            let scale = height as f64 / 400.;
            let (w, dy) = estimate(&small, &right, band.common(other));
            Some((
                (w as f64 * scale).round() as u32,
                (dy as f64 * scale).round() as i32,
            ))
        } else {
            None
        };
        self.previous = Some((small, band));
        Ok(seam)
    }
}

#[tauri::command]
pub fn cancel_align(state: tauri::State<'_, Alignment>) {
    state.0.fetch_add(1, Ordering::Relaxed);
}

#[tauri::command]
pub async fn align(
    app: tauri::AppHandle,
    sources: Vec<Source>,
    progress: Channel<usize>,
) -> Result<Option<Aligned>, String> {
    let generation = app.state::<Alignment>().0.fetch_add(1, Ordering::Relaxed) + 1;
    // Decoding and matching must not occupy a Tauri async worker or the UI thread.
    tauri::async_runtime::spawn_blocking(move || {
        let gallery = app.state::<Gallery>();
        let cache = app.state::<Cache>();
        let state = app.state::<Alignment>();
        let mut matcher = Matcher::default();
        let mut sizes = Vec::new();
        let mut seams = Vec::new();
        for source in sources {
            if state.0.load(Ordering::Relaxed) != generation {
                return Ok(None);
            }
            let image = cache.load(&gallery, source)?;
            sizes.push(image.dimensions());
            if state.0.load(Ordering::Relaxed) != generation {
                return Ok(None);
            }
            if let Some(seam) = matcher.push(&image, sizes[0].1)? {
                seams.push(seam);
            }
            progress.send(sizes.len()).map_err(|e| e.to_string())?;
        }
        Ok(Some(Aligned { sizes, seams }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detects_known_seam() {
        let src = GrayImage::from_fn(360, 200, |x, y| {
            Luma([((x * 43 + y * 17 + x * y * 29) % 251) as u8])
        });
        let l = image::imageops::crop_imm(&src, 0, 0, 200, 200).to_image();
        let r = image::imageops::crop_imm(&src, 160, 0, 200, 200).to_image();
        assert_eq!(estimate(&l, &r, Band::detect(&l)), (40, 0));
    }

    #[test]
    fn rulers_cannot_override_the_artwork() {
        // The artwork overlaps by 40 px with a 2 px vertical shift. The two
        // measuring strips are locked to the camera and suggest a false seam.
        let make = |dx: u32, dy: u32| {
            GrayImage::from_fn(200, 400, |x, y| {
                if !(40..360).contains(&y) {
                    return Luma([if (x % 8) < 6 { 255 } else { 0 }]);
                }
                let (x, y) = (x + dx, y + dy);
                Luma([110 + ((x * 43 + y * 17 + x * y * 29) % 251 / 11) as u8])
            })
        };
        let left = make(0, 2);
        let right = make(160, 0);
        assert_ne!(
            estimate(&left, &right, Band { start: 0, end: 400 }),
            (40, 2)
        );
        assert_eq!(
            estimate(
                &left,
                &right,
                Band::detect(&left).common(Band::detect(&right))
            ),
            (40, 2)
        );
        let mut single = left.clone();
        for y in 0..40 {
            for x in 0..200 {
                single.put_pixel(x, y, Luma([255]))
            }
        }
        let band = Band::detect(&single);
        assert_eq!(band.start, 0);
        assert!(band.end <= 360);
        assert_eq!(single.dimensions(), (200, 400));
    }
    #[test]
    fn artwork_without_ticks_keeps_the_full_height() {
        let scene = GrayImage::from_fn(420, 400, |x, y| {
            Luma([if (130..180).contains(&y) && x % 8 < 2 {
                0
            } else {
                225
            }])
        });
        let band = Band::detect(&scene);
        assert_eq!((band.start, band.end), (0, 400));
        let mut flipped = image::imageops::flip_vertical(&scene);
        for y in 10..18 {
            for x in 0..420 {
                if x % 8 < 2 {
                    flipped.put_pixel(x, y, Luma([0]))
                }
            }
        }
        let top = Band::detect(&flipped);
        assert!(top.start >= 18);
        assert_eq!(top.end, 400);
    }
}
