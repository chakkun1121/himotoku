use super::{Options, Result};
use crate::{
    edit::{self, Edit, Layer},
    memory::Memory,
    raster::Source,
};
use image::{DynamicImage, GenericImageView, Rgba, RgbaImage};
use std::{fs::File, io::Write, path::PathBuf};

pub fn info(paths: Vec<PathBuf>) -> Result<()> {
    if paths.is_empty() {
        return Err("画像を指定してください".into());
    }
    let mut out = std::io::stdout().lock();
    writeln!(out, "[")?;
    for (i, path) in paths.into_iter().enumerate() {
        let path = path.canonicalize()?;
        let reader = crate::raster::reader(&path)?;
        let format = reader.format().map(|f| format!("{f:?}"));
        let (format, (width, height)) = if format.is_none()
            && let Some(size) = crate::jxl::size(&path)?
        {
            (Some("JPEG XL".to_owned()), size)
        } else if format.is_none()
            && let Some(size) = crate::jp2::size(&path)?
        {
            (Some("JPEG 2000".to_owned()), size)
        } else {
            (format, reader.into_dimensions()?)
        };
        let tags = crate::metadata::extract(&path)?;
        if i != 0 {
            writeln!(out, ",")?
        }
        serde_json::to_writer_pretty(
            &mut out,
            &serde_json::json!({
                "path":path, "bytes":path.metadata()?.len(), "width":width,
                "height":height, "format":format, "metadata":tags
            }),
        )?;
    }
    writeln!(out, "]")?;
    Ok(())
}

type Pixel = Rgba<u8>;
fn layer(src: &impl GenericImageView) -> Layer {
    Layer {
        source: Source { id: 0, index: 0 },
        x: 0,
        y: 0,
        w: src.width(),
        h: src.height(),
    }
}
fn area(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    size: (u32, u32),
) -> Result<Edit> {
    let (w, h) = size;
    let mut e = if opts.trim {
        let mut sample = edit::sample_buffer(w, h);
        edit::background::sample(&mut sample, src, &Layer { w, h, ..layer(src) }, (w, h));
        edit::background::bounds(&sample, w, h)?
    } else {
        Edit {
            x: 0,
            y: 0,
            w,
            h,
            angle: opts.angle.unwrap_or(0.),
        }
    };
    if let Some([x, y, w, h]) = opts.crop {
        if w == 0
            || h == 0
            || x.checked_add(w).is_none_or(|n| n > e.w)
            || y.checked_add(h).is_none_or(|n| n > e.h)
        {
            return Err("切り取り範囲が画像外です".into());
        }
        e.x += i64::from(x);
        e.y += y;
        e.w = w;
        e.h = h;
    }
    if let Some([a, b]) = opts.ratio {
        if a == 0 || b == 0 {
            return Err("縦横比は正の整数で指定してください".into());
        }
        let (mut gcd, mut r) = (a, b);
        while r > 0 {
            (gcd, r) = (r, gcd % r)
        }
        let (a, b) = (a / gcd, b / gcd);
        let n = (e.w / a).min(e.h / b);
        if n == 0 {
            return Err("比率に対して範囲が小さすぎます".into());
        }
        e.x += i64::from((e.w - n * a) / 2);
        e.y += (e.h - n * b) / 2;
        e.w = n * a;
        e.h = n * b;
    }
    Ok(e)
}

// Use the same reduced source as the GUI for large compressed scans.
fn local_area(pixels: &crate::raster::Pixels, opts: &Options) -> Result<Edit> {
    let size = pixels.dimensions();
    if let crate::raster::Pixels::Large { small, .. } = pixels {
        return area(small, opts, size);
    }
    pixels.read(|src| area(src, opts, size))?
}

pub fn local(
    pixels: &crate::raster::Pixels,
    opts: &Options,
    format: &str,
    file: &mut File,
) -> Result<()> {
    let e = local_area(pixels, opts)?;
    pixels.read(|src| write(src, opts, format, file, e))?
}

pub fn report(pixels: &crate::raster::Pixels, opts: &Options) -> Result<()> {
    if opts.detect {
        println!("{}", serde_json::to_string(&local_area(pixels, opts)?)?);
    } else {
        let [x, y, u, v] = opts.measure.ok_or("二点を指定してください")?;
        let (w, h) = pixels.dimensions();
        let valid = |x: f64, y: f64| (0.0..=w as f64).contains(&x) && (0.0..=h as f64).contains(&y);
        if !valid(x, y) || !valid(u, v) {
            return Err("測定点が画像外です".into());
        }
        let scale = match opts.pixels_per_cm {
            Some(s) => Some(s),
            None => pixels.read(|v| pitch(v).map(|mm| mm * 10.))?,
        };
        let pixels = (x - u).hypot(y - v);

        println!(
            "{}",
            serde_json::json!({"pixels":pixels,"pixels_per_cm":scale,"cm":scale.map(|s|pixels/s),"estimated":opts.pixels_per_cm.is_none()&&scale.is_some()})
        );
    }
    Ok(())
}

// Match the viewer's ruler vote in packages/core/ruler.ts. One tick is assumed to be 1 mm.
fn pitch(src: &impl GenericImageView<Pixel = Pixel>) -> Option<f64> {
    let step = src.height().div_ceil(2048).next_power_of_two();
    let w = (src.width() / step).min(512);
    let h = src.height() / step / 4;
    if w < 48 {
        return None;
    }
    let x = (src.width() - w * step) / 2;
    for top in [src.height() - h * step, 0] {
        let mut votes = Vec::new();
        for y in 0..h {
            let row: Vec<_> = (0..w)
                .map(|i| src.get_pixel(x + i * step, top + y * step)[0])
                .collect();
            let (lo, hi) = (*row.iter().min()? as u16, *row.iter().max()? as u16);
            if hi - lo < 55 {
                continue;
            }
            let mid = (lo + hi).div_ceil(2) as u8;
            let (mut start, mut last, mut count, mut best, mut pitch) = (0, 0, 0, 0, 0.);
            for i in 1..row.len() {
                if row[i - 1] < mid || row[i] >= mid {
                    continue;
                }
                let gap = i - last;
                if count > 0
                    && gap >= 3
                    && (count == 1
                        || (gap as f64 - (last - start) as f64 / (count - 1) as f64).abs() <= 1.2)
                {
                    count += 1
                } else {
                    count = 1;
                    start = i
                }
                last = i;
                if count >= 16 && count > best {
                    best = count;
                    pitch = (last - start) as f64 / (count - 1) as f64
                }
            }
            if best > 0 {
                votes.push(pitch)
            }
        }
        if votes.len() < 3 {
            continue;
        }
        votes.sort_by(f64::total_cmp);
        let mid = votes[votes.len() / 2];
        let total = votes.len();
        votes.retain(|p| (*p - mid).abs() < mid * 0.04);
        if votes.len() >= 3 && votes.len() * 100 >= total * 65 {
            return Some(votes.iter().sum::<f64>() * step as f64 / votes.len() as f64);
        }
    }
    None
}

pub fn export(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    format: &str,
    file: &mut File,
) -> Result<()> {
    let e = area(src, opts, src.dimensions())?;
    write(src, opts, format, file, e)
}

fn write(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    format: &str,
    file: &mut File,
    e: Edit,
) -> Result<()> {
    eprintln!("書き出し {}", serde_json::to_string(&e)?);
    let render = |rect: Edit| {
        let mut dst = RgbaImage::new(rect.w, rect.h);
        edit::paint_layer(
            &mut dst,
            src,
            &layer(src),
            rect,
            (src.width() as f64 / 2., src.height() as f64 / 2.),
        );
        dst
    };
    if format == "pdf" {
        return super::print::save(file, e, opts, src);
    }
    let budget = Memory::current().budget(0) as u64;
    let quality = if matches!(format, "jp2" | "j2k" | "jxl") && opts.lossless.unwrap_or(true) {
        0
    } else {
        opts.quality.unwrap_or(95)
    };
    if matches!(format, "btf" | "jp2" | "j2k") {
        return Ok(edit::stream_image(file, e, format, quality, |rect| {
            Ok(render(rect))
        })?);
    }
    if format != "png" {
        if format == "jxl" { crate::jxl::check_save(e.w,e.h)?; }
        if format == "webp" && e.w.max(e.h) > 16383 {
            return Err("WebP は一辺16383画素以内です".into());
        }
        if u64::from(e.w) * u64::from(e.h) > budget / 12 {
            return Err("メモリ不足です。PNG を指定してください".into());
        }
        return Ok(edit::encode(
            DynamicImage::ImageRgba8(render(e)),
            format,
            quality,
            file.try_clone()?,
        )?);
    }
    if u64::from(e.w) > budget.max(16 << 20) / 16 {
        return Err("PNG の１行が大きすぎます".into());
    }
    let mut encoder = png::Encoder::new(file, e.w, e.h);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header()?;
    let mut stream = writer.stream_writer_with_size(128 << 10)?;
    let step = (1024 * 1024 / e.w).clamp(1, 256);
    for y in (0..e.h).step_by(step as usize) {
        let strip = render(Edit {
            y: e.y + y,
            h: step.min(e.h - y),
            ..e
        });
        stream.write_all(strip.as_raw())?;
    }
    stream.finish()?;
    writer.finish()?;
    Ok(())
}
