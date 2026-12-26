use super::Path;

type Reader = png::Reader<std::io::BufReader<std::fs::File>>;
pub(super) fn open(path: &Path) -> Result<Option<(Reader, usize)>, String> {
    let input = std::io::BufReader::with_capacity(
        256 * 1024,
        std::fs::File::open(path).map_err(|e| e.to_string())?,
    );
    let mut decoder = png::Decoder::new_with_limits(input, png::Limits { bytes: usize::MAX });
    decoder.set_transformations(png::Transformations::EXPAND);
    let reader = decoder.read_info().map_err(|e| e.to_string())?;
    let info = reader.info();
    if info.interlaced
        || info.bit_depth != png::BitDepth::Eight
        || info
            .exif_metadata
            .as_deref()
            .and_then(image::metadata::Orientation::from_exif_chunk)
            .is_some_and(|o| o.to_exif() != 1)
        || info.animation_control.is_some()
    {
        return Ok(None);
    }
    let channels = match reader.output_color_type().0 {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        _ => return Ok(None),
    };

    Ok(Some((reader, channels)))
}
// Don't fill RAM with the beginning of a scan that cannot fit. Leave room
// for WebKit, the decoder and transient pressure while the writer catches up.
pub(super) fn scan_budget(bytes: usize, available: usize) -> usize {
    if bytes >= 512 << 20 && bytes.saturating_add(512 << 20) > available {
        (available / 8).min(256 << 20)
    } else {
        available
    }
}
