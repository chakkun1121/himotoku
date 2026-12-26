use super::*;

// For conventional 8-bit RGB(A) scans, expose actual decoded scanline progress.
// The image crate handles other color models, EXIF transforms and interlacing.
pub(super) fn scanlines(
    path: &Path,
    progress: Option<&Progress>,
    budget: usize,
) -> Result<Option<Pixels>, String> {
    let Some((mut reader, channels)) = png_input::open(path)? else {
        return Ok(None);
    };
    let info = reader.info();
    let (w, h) = (info.width, info.height);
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
    let step = preview::step(w, h)?;
    let large = |bands, small| Pixels::Large {
        w,
        h,
        bands: Mutex::new(bands),
        small,
        step,
    };
    if let Some(out) = &mut writer {
        let entry = history::Entry::source(path);
        if let Some((bands, small)) = entry
            .as_ref()
            .and_then(|item| item.restore(w, h, channels, step))
        {
            return Ok(Some(large(bands, small)));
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
    let mut preview = preview::Preview::default();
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
                preview.row(p, (w, h), channels, y, pixels)?;
            }
            preview::sample_row(&mut small, channels, step, y, pixels);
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
        return Ok(Some(large(out.finish(current_budget)?, small)));
    }
    Ok(if channels == 3 {
        image::RgbImage::from_raw(w, h, data).map(DynamicImage::ImageRgb8)
    } else {
        image::RgbaImage::from_raw(w, h, data).map(DynamicImage::ImageRgba8)
    }
    .map(Pixels::Memory))
}
