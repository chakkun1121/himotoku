use super::*;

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
            size(&path)
        })
        .collect()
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

pub(crate) fn size(path: &std::path::Path) -> Result<(u32, u32), String> {
    let reader = raster::reader(path)?;
    if reader.format().is_none() {
        if let Some(size) = crate::jxl::size(path)? {
            return Ok(size);
        }
        if let Some(size) = crate::jp2::size(path)? {
            return Ok(size);
        }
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
}
