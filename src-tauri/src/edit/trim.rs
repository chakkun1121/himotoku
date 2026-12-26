use super::{Cache, Edit, Gallery, Layer, RgbaImage, State, background, raster};

pub(crate) fn sample_buffer(w: u32, h: u32) -> RgbaImage {
    let step = ((w as f64 * h as f64 / 1_000_000.).sqrt())
        .max(w.max(h) as f64 / 8192.)
        .max(1.);
    RgbaImage::new(
        (w as f64 / step).ceil() as u32,
        (h as f64 / step).ceil() as u32,
    )
}

#[tauri::command]
pub async fn auto_trim(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    layers: Vec<Layer>,
) -> Result<Edit, String> {
    let mut size = (0, 0);
    for layer in &layers {
        size.0 = size
            .0
            .max(layer.x.checked_add(layer.w).ok_or("幅が不正です")?);
        size.1 = size
            .1
            .max(layer.y.checked_add(layer.h).ok_or("高さが不正です")?);
    }
    let (w, h) = size;
    if w == 0 || h == 0 {
        return Err("画像がありません".into());
    }
    let mut sample = sample_buffer(w, h);
    for l in layers {
        let image = cache.load(&gallery, l.source)?;
        if let raster::Pixels::Large { small, .. } = image.as_ref() {
            background::sample(&mut sample, small, &l, size);
        } else {
            image.read(|src| background::sample(&mut sample, src, &l, size))?;
        }
    }
    background::bounds(&sample, w, h)
}
