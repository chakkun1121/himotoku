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

use match_score::{estimate, thumbnail};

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

mod band;
mod match_score;
#[cfg(test)]
mod tests;
