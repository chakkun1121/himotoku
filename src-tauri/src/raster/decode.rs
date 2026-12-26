use super::{
    DynamicImage, ImageReader, Limits, Memory, Mutex, Path, Pixels, Progress, TiffView, scanlines,
};

pub fn reader(path: &Path) -> Result<ImageReader<std::io::BufReader<std::fs::File>>, String> {
    let mut reader = ImageReader::open(path)
        .and_then(|r| r.with_guessed_format())
        .map_err(|e| e.to_string())?;
    if reader.format().is_none() {
        use std::io::BufRead;
        let mut input = reader.into_inner();
        let header = input.fill_buf().map_err(|e| e.to_string())?;
        // BigTIFF has a distinct magic number and Android imports have no extension.
        let big = header.starts_with(b"II+\0") || header.starts_with(b"MM\0+");
        reader = ImageReader::new(input);
        if big {
            reader.set_format(image::ImageFormat::Tiff);
        }
    }
    reader.limits(Limits::no_limits());
    Ok(reader)
}

pub fn decode(path: &Path, progress: Option<&Progress>) -> Result<Pixels, String> {
    let format = reader(path)?.format();
    if format.is_none()
        && let Some(image) = crate::jxl::decode(path)?
    {
        return Ok(Pixels::Memory(image));
    }
    if format.is_none()
        && let Some(data) = crate::jp2::View::open(path)?
    {
        return Ok(Pixels::Jp2 {
            size: data.dimensions(),
            data: Mutex::new(data),
        });
    }
    if format == Some(image::ImageFormat::Tiff) {
        if let Some(data) = TiffView::open(path)? {
            return Ok(Pixels::Tiff {
                size: data.dimensions(),
                data: Mutex::new(data),
            });
        }
    }
    if format == Some(image::ImageFormat::Png) {
        if let Some(image) = scanlines(path, progress, Memory::current().budget(0))? {
            return Ok(image);
        }
    }
    let mut decoder = reader(path)?.into_decoder().map_err(|e| e.to_string())?;
    use image::ImageDecoder;
    // The TIFF fallback holds a decoder buffer and an output image at once.
    // Leave space for color conversion, orientation and compressed input.
    let copies = if format == Some(image::ImageFormat::Tiff) {
        3
    } else if format == Some(image::ImageFormat::Jpeg) {
        2
    } else {
        1
    };
    if decoder.total_bytes().saturating_mul(copies) > Memory::current().decode_budget() as u64
        && decoder.total_bytes() > 32 << 20
    {
        return Err("この形式の画像を展開するメモリが足りません".into());
    }
    let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
    let orientation = decoder.orientation().ok();
    let mut pixels = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    crate::color::apply(&mut pixels, icc.as_deref())?;
    if let Some(o) = orientation {
        pixels.apply_orientation(o);
    }
    Ok(Pixels::Memory(pixels))
}
