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
    pub(crate) x: i64,
    pub(crate) y: u32,
    pub(crate) w: u32,
    pub(crate) h: u32,
    pub(crate) angle: f64,
}

#[derive(serde::Deserialize)]
pub struct Layer {
    pub(crate) source: Source,
    pub(crate) x: u32,
    pub(crate) y: u32,
    pub(crate) w: u32,
    pub(crate) h: u32,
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
            if reader.format().is_none()
                && let Some(size) = crate::jxl::size(&path)?.or(crate::jp2::size(&path)?)
            {
                return Ok(size);
            }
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

pub(crate) mod background;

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

// Retain a complete composite only when both it and the decoder working set
// fit. TIFF still uses bounded on-disk strips for efficient later viewing.
fn fits_output(area: Edit, budget: usize) -> bool {
    u64::from(area.w) * u64::from(area.h) <= budget.saturating_sub(16 << 20) as u64 / 8
}
#[test]
fn export_memory_policy() {
    let area = Edit {
        x: 0,
        y: 0,
        w: 10000,
        h: 10000,
        angle: 0.,
    };
    assert!(fits_output(area, 2 << 30));
    assert!(!fits_output(area, 256 << 20));
}

fn tiff_strips<K: tiff::encoder::TiffKind>(
    tags: &crate::export_tags::Tags,
    file: &mut std::fs::File,
    area: Edit,
    mut render: impl FnMut(Edit) -> Result<RgbaImage, String>,
) -> Result<(), String> {
    use std::io::Write;
    let budget = crate::memory::Memory::current().budget(0);
    if area.w as usize > budget / 8 {
        return Err("BigTIFF の１行が大きすぎます".into());
    }
    let rows = ((budget / 8).min(1 << 20) / area.w as usize).clamp(1, 256) as u32;
    let mut out = BufWriter::new(file);
    let err = |e: tiff::TiffError| e.to_string();
    let mut t = tiff::encoder::TiffEncoder::<_, K>::new_generic(&mut out).map_err(err)?;
    let mut image = t
        .new_image::<tiff::encoder::colortype::RGBA8>(area.w, area.h)
        .map_err(err)?;
    tags.tiff(image.encoder()).map_err(|e| e.to_string())?;
    image.rows_per_strip(rows).map_err(err)?;
    let full = if fits_output(area, budget) {
        Some(render(area)?)
    } else {
        None
    };
    for y in (0..area.h).step_by(rows as usize) {
        if let Some(pixels) = &full {
            let stride = area.w as usize * 4;
            image
                .write_strip(
                    &pixels.as_raw()
                        [y as usize * stride..(y + rows.min(area.h - y)) as usize * stride],
                )
                .map_err(err)?;
            continue;
        }
        let pixels = render(Edit {
            y: area.y + y,
            h: rows.min(area.h - y),
            ..area
        })?;
        image.write_strip(pixels.as_raw()).map_err(err)?;
    }
    image.finish().map_err(err)?;
    out.flush().map_err(|e| e.to_string())
}

pub(crate) fn stream_image(
    tags: &crate::export_tags::Tags,
    file: &mut std::fs::File,
    area: Edit,
    format: &str,
    quality: u8,
    mut render: impl FnMut(Edit) -> Result<RgbaImage, String>,
) -> Result<(), String> {
    if format == "btf" {
        return tiff_strips::<tiff::encoder::TiffKindBig>(tags, file, area, render);
    }
    if format == "tiff" {
        if u64::from(area.w) * u64::from(area.h) * 4 > u64::from(u32::MAX) - (16 << 20) {
            return Err("BigTIFF を選んでください".into());
        }
        return tiff_strips::<tiff::encoder::TiffKindStandard>(tags, file, area, render);
    }
    if format == "png" {
        use std::io::Write;
        let budget = crate::memory::Memory::current().budget(0);
        if area.w as usize > budget.max(16 << 20) / 16 {
            return Err("PNG の１行が大きすぎます".into());
        }
        let mut writer = tags.png(file, area.w, area.h).map_err(|e| e.to_string())?;
        let mut stream = writer
            .stream_writer_with_size(128 << 10)
            .map_err(|e| e.to_string())?;
        let rows = if fits_output(area, budget) {
            area.h
        } else {
            (1_048_576 / area.w).clamp(1, 256)
        };
        for y in (0..area.h).step_by(rows as usize) {
            let pixels = render(Edit {
                y: area.y + y,
                h: rows.min(area.h - y),
                ..area
            })?;
            stream
                .write_all(pixels.as_raw())
                .map_err(|e| e.to_string())?;
        }
        stream.finish().map_err(|e| e.to_string())?;
        return writer.finish().map_err(|e| e.to_string());
    }
    if crate::memory::Memory::current().budget(0) < 24 << 20 {
        return Err("JPEG 2000 の保存に必要なメモリが足りません".into());
    }
    himotoku_jp2::native::encode_tiles(
        file,
        area.w,
        area.h,
        (quality != 0).then_some(quality),
        format == "j2k",
        |x, y, w, h| {
            Ok(render(Edit {
                x: area.x + i64::from(x),
                y: area.y + y,
                w,
                h,
                ..area
            })?
            .into_raw())
        },
    )?;
    if format == "jp2" {
        use std::io::{Seek, SeekFrom, Write};
        let data = tags.exif(area.w, area.h).map_err(|e| e.to_string())?;
        file.seek(SeekFrom::End(0))
            .and_then(|_| file.write_all(&((data.len() + 24) as u32).to_be_bytes()))
            .and_then(|_| file.write_all(b"uuidJpgTiffExif->JP2"))
            .and_then(|_| file.write_all(&data))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub(crate) fn encode(
    tags: &crate::export_tags::Tags,
    image: DynamicImage,
    format: &str,
    quality: u8,
    file: std::fs::File,
) -> Result<(), String> {
    use std::io::Write;
    let mut out = BufWriter::new(file);
    let (image_width, image_height) = image.dimensions();
    match format {
        "jpg" => {
            use image::ImageEncoder;
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality);
            encoder
                .set_icc_profile(crate::color::srgb())
                .map_err(|e| e.to_string())?;
            let exif = tags
                .exif(image.width(), image.height())
                .map_err(|e| e.to_string())?;
            if exif.len() > 65527 {
                return Err("JPEG に収まらない EXIF です。PNG を選んでください".into());
            }
            encoder.set_exif_metadata(exif).map_err(|e| e.to_string())?;
            encoder
                .encode_image(&image.into_rgb8())
                .map_err(|e| e.to_string())?;
        }
        "webp" => {
            let rgba = image.into_rgba8();
            let encoded = webp::Encoder::from_rgba(&rgba, rgba.width(), rgba.height())
                .encode_simple(quality == 100, quality as f32)
                .map_err(|e| format!("{e:?}"))?;
            tags.webp(
                &mut out,
                &encoded,
                rgba.width(),
                rgba.height(),
                rgba.pixels().any(|p| p[3] != 255),
            )
            .map_err(|e| e.to_string())?;
        }
        "jxl" => out
            .write_all(&crate::jxl::encode(
                image,
                quality,
                &tags
                    .exif(image_width, image_height)
                    .map_err(|e| e.to_string())?,
            )?)
            .map_err(|e| e.to_string())?,
        "bmp" => image
            .write_to(&mut out, ImageFormat::Bmp)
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
        || edit.x < -i64::from(height.div_ceil(2))
        || edit
            .x
            .checked_add(edit.w.into())
            .is_none_or(|v| v > i64::from(width) + i64::from(height.div_ceil(2)) || v <= 0)
        || edit.x >= i64::from(width)
        || edit.y.checked_add(edit.h).is_none_or(|v| v > height)
    {
        return Err("切り出し範囲が不正です".into());
    }
    if format == "jxl" {
        crate::jxl::check_save(edit.w, edit.h)?;
    }
    if format == "webp" && edit.w.max(edit.h) > 16383 {
        return Err("ＷｅｂＰの一辺は１６３８３画素までです".into());
    }
    if !matches!(
        format.as_str(),
        "png" | "jpg" | "webp" | "tiff" | "btf" | "bmp" | "jxl" | "jp2" | "j2k"
    ) {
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
    let render = |edit: Edit| -> Result<RgbaImage, String> {
        let mut buf = Vec::new();
        let bytes = (edit.w as usize)
            .checked_mul(edit.h as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("画像が大きすぎます")?;
        buf.try_reserve_exact(bytes).map_err(|_| "メモリ不足です")?;
        buf.resize(bytes, 0);
        let mut pixels = RgbaImage::from_raw(edit.w, edit.h, buf).ok_or("メモリ不足です")?;
        for layer in &layers {
            if edit.angle == 0.
                && (i64::from(layer.x) >= edit.x + i64::from(edit.w)
                    || i64::from(layer.x.saturating_add(layer.w)) <= edit.x)
            {
                continue;
            }
            let src = cache.load(&gallery, layer.source)?;
            src.read(|view| {
                paint_layer(
                    &mut pixels,
                    view,
                    layer,
                    edit,
                    (width as f64 / 2., height as f64 / 2.),
                )
            })?;
        }
        Ok(pixels)
    };
    if path.exists() {
        return Err("別のファイル名を指定してください".into());
    }
    let sources = layers
        .iter()
        .map(|l| gallery::path(&gallery, l.source.id, l.source.index))
        .collect::<Result<Vec<_>, _>>()?;
    let tags = crate::export_tags::Tags::read(&sources).map_err(|e| e.to_string())?;
    let mut file = tempfile::Builder::new()
        .suffix(&format!(".{format}"))
        .tempfile_in(path.parent().ok_or("保存先が不正です")?)
        .map_err(|e| e.to_string())?;
    if matches!(format.as_str(), "png" | "tiff" | "btf" | "jp2" | "j2k") {
        stream_image(&tags, file.as_file_mut(), edit, &format, quality, render)?;
    } else {
        if u64::from(edit.w) * u64::from(edit.h)
            > crate::memory::Memory::current().budget(0) as u64 / 12
        {
            return Err("メモリ不足です。PNG または BigTIFF を選んでください".into());
        }
        encode(
            &tags,
            DynamicImage::ImageRgba8(render(edit)?),
            &format,
            quality,
            file.reopen().map_err(|e| e.to_string())?,
        )?;
    }
    tags.publish(file, &path, &format)
        .map_err(|e| e.to_string())?;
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
        let e = background::bounds(&src.to_rgba8(), 7, 5)?;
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
            if matches!(fmt, "png" | "tiff") {
                stream_image(
                    &Default::default(),
                    &mut { file },
                    Edit {
                        x: 0,
                        y: 0,
                        w: 5,
                        h: 3,
                        angle: 0.,
                    },
                    fmt,
                    92,
                    |_| Ok(scene.to_rgba8()),
                )?;
            } else {
                encode(&Default::default(), scene.clone(), fmt, 92, file)?;
            }
            assert_eq!(raster::decode(&path, None)?.dimensions(), (5, 3));
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}
