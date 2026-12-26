use super::{Edit, RgbaImage, fits_output, tiff_strips};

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
