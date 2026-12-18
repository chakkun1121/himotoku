use crate::{
    gallery::{self, Gallery},
    raster::{self, Cache, Source},
};
use image::{DynamicImage, GenericImageView, ImageFormat, RgbaImage};
use std::io::BufWriter;
use tauri::State;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Deserialize, serde::Serialize, Clone, Copy)]
pub struct Edit {
    x: u32,
    y: u32,
    w: u32,
    h: u32,
    angle: f64,
}

#[derive(serde::Deserialize)]
pub struct Layer {
    source: Source,
    x: u32,
    y: u32,
    w: u32,
    h: u32,
}

// image::JpegDecoder reads the entire compressed file into a Vec, even
// for dimensions(). Stop at the first scan when laying out a folder.
fn jpeg_size(input: impl std::io::BufRead + std::io::Seek) -> Result<(u32, u32), String> {
    use image::metadata::Orientation;
    use zune_jpeg::{JpegDecoder, zune_core::options::DecoderOptions};
    let options = DecoderOptions::default()
        .set_strict_mode(false)
        .set_max_width(u16::MAX as usize)
        .set_max_height(u16::MAX as usize);
    let mut jpeg = JpegDecoder::new_with_options(input, options);
    jpeg.decode_headers().map_err(|e| e.to_string())?;
    let (w, h) = jpeg.dimensions().ok_or("画像サイズが不明です")?;
    let rotated = jpeg
        .exif()
        .and_then(|data| Orientation::from_exif_chunk(data))
        .is_some_and(|o| o.to_exif() >= 5);
    Ok(if rotated {
        (h as u32, w as u32)
    } else {
        (w as u32, h as u32)
    })
}

#[tauri::command]
pub async fn sizes(
    gallery: State<'_, Gallery>,
    sources: Vec<Source>,
) -> Result<Vec<(u32, u32)>, String> {
    sources
        .into_iter()
        .map(|s| {
            let path = gallery::path(&gallery, s.id, s.index)?;
            let reader = raster::reader(&path)?;
            if reader.format() == Some(ImageFormat::Jpeg) {
                return jpeg_size(reader.into_inner());
            }
            let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
            use image::ImageDecoder;
            let (w, h) = decoder.dimensions();
            Ok(if decoder.orientation().is_ok_and(|o| o.to_exif() >= 5) {
                (h, w)
            } else {
                (w, h)
            })
        })
        .collect()
}

fn bounds(img: &impl GenericImageView<Pixel = image::Rgba<u8>>) -> Result<Edit, String> {
    let (w, h) = img.dimensions();
    let mut x0 = w;
    let mut x1 = 0;
    let mut y0 = h;
    let mut y1 = 0;
    for y in 0..h {
        for x in 0..w {
            if x >= x0 && x < x1 && y >= y0 && y < y1 {
                continue;
            }
            let [r, g, b, a] = img.get_pixel(x, y).0;
            if a > 16 && r.max(g).max(b) > 20 && r.min(g).min(b) < 235 {
                x0 = x0.min(x);
                x1 = x1.max(x + 1);
                y0 = y0.min(y);
                y1 = y1.max(y + 1);
            }
        }
    }
    if x1 <= x0 {
        return Err("余白を判別できません".into());
    }
    Ok(Edit {
        x: x0,
        y: y0,
        w: x1 - x0,
        h: y1 - y0,
        angle: 0.0,
    })
}

#[tauri::command]
pub async fn auto_trim(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
) -> Result<Edit, String> {
    cache.load(&gallery, source)?.read(|view| bounds(view))?
}

fn paint_layer(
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
            let dx = (x + edit.x) as f64 + 0.5 - cx;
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

fn encode(
    image: DynamicImage,
    format: &str,
    quality: u8,
    file: std::fs::File,
) -> Result<(), String> {
    use std::io::Write;
    let mut out = BufWriter::new(file);
    match format {
        "jpg" => image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality)
            .encode_image(&image.into_rgb8())
            .map_err(|e| e.to_string())?,
        "webp" => {
            let rgba = image.into_rgba8();
            let encoded = webp::Encoder::from_rgba(&rgba, rgba.width(), rgba.height())
                .encode_simple(quality == 100, quality as f32)
                .map_err(|e| format!("{e:?}"))?;
            out.write_all(&encoded).map_err(|e| e.to_string())?;
        }
        "png" | "tiff" => image
            .write_to(
                &mut out,
                if format == "png" {
                    ImageFormat::Png
                } else {
                    ImageFormat::Tiff
                },
            )
            .map_err(|e| e.to_string())?,
        _ => return Err("形式が不正です".into()),
    }
    out.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn export_scene(
    window: tauri::Window,
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    layers: Vec<Layer>,
    edit: Edit,
    format: String,
    quality: u8,
) -> Result<bool, String> {
    let width = layers
        .iter()
        .filter_map(|l| l.x.checked_add(l.w))
        .max()
        .unwrap_or(0);
    let height = layers
        .iter()
        .filter_map(|l| l.y.checked_add(l.h))
        .max()
        .unwrap_or(0);
    if !edit.angle.is_finite()
        || edit.w == 0
        || edit.h == 0
        || edit.x.checked_add(edit.w).is_none_or(|v| v > width)
        || edit.y.checked_add(edit.h).is_none_or(|v| v > height)
    {
        return Err("切り出し範囲が不正です".into());
    }
    if format == "webp" && edit.w.max(edit.h) > 16383 {
        return Err("ＷｅｂＰの一辺は１６３８３画素までです".into());
    }
    if !matches!(format.as_str(), "png" | "jpg" | "webp" | "tiff") {
        return Err("形式が不正です".into());
    }
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("画像を保存")
        .set_file_name(format!("himotoku.{format}"))
        .add_filter("画像", &[&format])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut path = file.into_path().map_err(|e| e.to_string())?;
    if path.extension().is_none() {
        path.set_extension(&format);
    }
    let mut buf = Vec::new();
    let bytes = (edit.w as usize)
        .checked_mul(edit.h as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or("画像が大きすぎます")?;
    buf.try_reserve_exact(bytes).map_err(|_| "メモリ不足です")?;
    buf.resize(bytes, 0);
    let mut pixels = RgbaImage::from_raw(edit.w, edit.h, buf).ok_or("メモリ不足です")?;
    for layer in layers {
        if edit.angle == 0.
            && (layer.x >= edit.x + edit.w || layer.x.saturating_add(layer.w) <= edit.x)
        {
            continue;
        }
        let src = cache.load(&gallery, layer.source)?;
        src.read(|view| {
            paint_layer(
                &mut pixels,
                view,
                &layer,
                edit,
                (width as f64 / 2., height as f64 / 2.),
            )
        })?;
    }
    let file = std::fs::File::create_new(&path).map_err(|_| "別のファイル名を指定してください")?;
    if let Err(error) = encode(DynamicImage::ImageRgba8(pixels), &format, quality, file) {
        let _ = std::fs::remove_file(path);
        return Err(error);
    }
    Ok(true)
}

#[test]
fn jpeg_layout_stops_before_pixel_data() {
    let mut bytes = std::io::Cursor::new(Vec::new());
    DynamicImage::new_rgb8(1024, 768)
        .write_to(&mut bytes, ImageFormat::Jpeg)
        .unwrap();
    bytes.set_position(0);
    assert_eq!(jpeg_size(&mut bytes).unwrap(), (1024, 768));
    assert!(bytes.position() < bytes.get_ref().len() as u64 / 2);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn joined_png_preserves_both_measuring_strips() {
        let mut dest = RgbaImage::new(18, 11);
        let edit = Edit {
            x: 0,
            y: 0,
            w: 18,
            h: 11,
            angle: 0.,
        };
        for (index, x, y) in [(0, 8, 0), (1, 0, 1)] {
            let src = RgbaImage::from_fn(10, 10, |u, v| {
                let ink = if (v == 0 || v == 9) && u % 2 == 0 {
                    0
                } else {
                    255
                };
                image::Rgba([ink, ink, ink, 255])
            });
            paint_layer(
                &mut dest,
                &src,
                &Layer {
                    source: Source { id: 1, index },
                    x,
                    y,
                    w: 10,
                    h: 10,
                },
                edit,
                (9., 5.5),
            );
        }
        let mut png = std::io::Cursor::new(Vec::new());
        dest.write_to(&mut png, ImageFormat::Png).unwrap();
        let saved = image::load_from_memory(png.get_ref()).unwrap();
        assert_eq!(saved.dimensions(), (18, 11));
        for (x, y) in [(0, 1), (0, 10), (12, 0), (12, 9)] {
            assert_eq!(saved.get_pixel(x, y).0, [0, 0, 0, 255]);
            assert_eq!(saved.get_pixel(x + 1, y).0, [255, 255, 255, 255]);
        }
    }

    #[test]
    fn render_and_save() -> Result<(), String> {
        let mut img = RgbaImage::from_pixel(7, 5, image::Rgba([255, 255, 255, 255]));
        for y in 1..4 {
            for x in 1..6 {
                img.put_pixel(x, y, image::Rgba([80, 90, 100, 255]));
            }
        }
        let src = DynamicImage::ImageRgba8(img);
        let e = bounds(&src)?;
        assert_eq!((e.x, e.y, e.w, e.h), (1, 1, 5, 3));
        let mut dest = RgbaImage::new(e.w, e.h);
        paint_layer(
            &mut dest,
            &src,
            &Layer {
                source: Source { id: 1, index: 0 },
                x: 0,
                y: 0,
                w: 7,
                h: 5,
            },
            e,
            (3.5, 2.5),
        );
        assert!(dest.pixels().all(|p| p.0 == [80, 90, 100, 255]));
        let scene = DynamicImage::ImageRgba8(dest);
        for fmt in ["png", "webp", "jpg", "tiff"] {
            let path =
                std::env::temp_dir().join(format!("himotoku-export-{}.{fmt}", std::process::id()));
            let file = std::fs::File::create_new(&path).map_err(|e| e.to_string())?;
            encode(scene.clone(), fmt, 92, file)?;
            assert_eq!(raster::decode(&path, None)?.dimensions(), (5, 3));
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}
