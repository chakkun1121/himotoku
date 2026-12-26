use super::{Edit, GenericImageView, Layer, RgbaImage, Source};

pub(crate) fn paint_layer(
    dst: &mut RgbaImage,
    src: &impl GenericImageView<Pixel = image::Rgba<u8>>,
    layer: &Layer,
    edit: Edit,
    center: (f64, f64),
) {
    let (sin, cos) = edit.angle.to_radians().sin_cos();
    let (cx, cy) = center;
    let (sx, sy) = (
        src.width() as f64 / layer.w as f64,
        src.height() as f64 / layer.h as f64,
    );
    // Inverse mapping, with the same pixel centers and rotation pivot as the canvas.
    for y in 0..edit.h {
        let dy = (y + edit.y) as f64 + 0.5 - cy;
        let left = layer.x as f64;
        let right = left + layer.w as f64;
        let ox = cx + sin * dy + cos * (edit.x as f64 + 0.5 - cx);
        let (start, end) = if cos.abs() > 1e-8 {
            let a = (left - ox) / cos;
            let b = (right - ox) / cos;
            (
                (a.min(b).floor() as u32).min(edit.w),
                (b.max(a).ceil() as u32).saturating_add(1).min(edit.w),
            )
        } else {
            (0, edit.w)
        };
        for x in start..end {
            let dx = x as f64 + edit.x as f64 + 0.5 - cx;
            let u = ox + cos * x as f64 - left;
            let v = cy - sin * dx + cos * dy - layer.y as f64;
            if u < 0.0 || v < 0.0 || u >= layer.w as f64 || v >= layer.h as f64 {
                continue;
            }
            let px = (u * sx - 0.5).clamp(0., (src.width() - 1) as f64);
            let py = (v * sy - 0.5).clamp(0., (src.height() - 1) as f64);
            let pixel = if edit.angle == 0. && sx == 1. && sy == 1. {
                src.get_pixel(px as u32, py as u32)
            } else {
                image::imageops::interpolate_bilinear(src, px as f32, py as f32)
                    .unwrap_or_else(|| src.get_pixel(px as u32, py as u32))
            };
            dst.put_pixel(x, y, pixel);
        }
    }
}

// Render a bounded strip for CLI exports, using the editor's sampling rules.
pub(crate) fn strip(src: &crate::raster::View, w: u32, h: u32, y: u32, rows: u32) -> RgbaImage {
    let mut dst = RgbaImage::new(w, rows);
    let layer = Layer {
        source: Source { id: 0, index: 0 },
        x: 0,
        y: 0,
        w,
        h,
    };
    paint_layer(
        &mut dst,
        src,
        &layer,
        Edit {
            x: 0,
            y,
            w,
            h: rows,
            angle: 0.,
        },
        (0., 0.),
    );
    dst
}
