use image::{DynamicImage, ImageDecoder};
use jxl_image_rs_integration::JxlDecoder;
use std::{
    fs::File,
    io::{BufRead, BufReader},
    path::Path,
};

// Android imports have no extension. Match both container and naked codestream.
fn open(path: &Path) -> Result<Option<JxlDecoder<BufReader<File>>>, String> {
    let mut input = BufReader::new(File::open(path).map_err(|e| e.to_string())?);
    let start = input.fill_buf().map_err(|e| e.to_string())?;
    if !start.starts_with(b"\xff\x0a") && !start.starts_with(b"\0\0\0\x0cJXL \r\n\x87\n") {
        return Ok(None);
    }
    JxlDecoder::new(input)
        .map(Some)
        .map_err(|e| format!("JPEG XL のヘッダーを読み取れません。{e}"))
}

#[cfg(desktop)]
pub fn size(path: &Path) -> Result<Option<(u32, u32)>, String> {
    Ok(open(path)?.map(|d| d.dimensions()))
}

pub fn decode(path: &Path) -> Result<Option<DynamicImage>, String> {
    let Some(decoder) = open(path)? else {
        return Ok(None);
    };
    let (w, h) = decoder.dimensions();
    // The decoder holds transform planes in addition to the output frame.
    if u64::from(w) * u64::from(h) > crate::jp2::budget() as u64 / 48 {
        return Err("JPEG XL の展開に必要なメモリが足りません".into());
    }
    DynamicImage::from_decoder(decoder)
        .map(Some)
        .map_err(|e| format!("JPEG XL を展開できません。{e}"))
}

#[cfg(desktop)]
pub fn check_save(w: u32, h: u32) -> Result<(), String> {
    if w.max(h) > 65535 {
        return Err("JPEG XL の保存は一辺65535画素までです。範囲を小さくしてください".into());
    }
    if u64::from(w) * u64::from(h) > crate::jp2::budget() as u64 / 48 {
        return Err("JPEG XL の保存に必要なメモリが足りません".into());
    }
    Ok(())
}

#[cfg(desktop)]
pub fn encode(image: DynamicImage, quality: u8) -> Result<Vec<u8>, String> {
    let mut rgba = image.into_rgba8();
    let (w, h) = rgba.dimensions();
    check_save(w, h)?;
    // FMT_ARGB stores straight BGRA bytes. Reuse the export buffer in place.
    for pixel in rgba.pixels_mut() {
        pixel.0.swap(0, 2)
    }
    let surface = gfx::Surface {
        px: rgba.into_raw(),
        w: w as i32,
        h: h as i32,
        stride: (w * 4) as i32,
        fmt: gfx::FMT_ARGB,
        flags: 0,
        opac: 255,
        blend: 0,
    };
    let params = img_jxl::enc::EncParams {
        flags: 0,
        quality: if quality == 0 {
            100
        } else {
            quality.min(99) as u32
        },
        exif: None,
        xmp: None,
        cancel: None,
    };
    img_jxl::enc::encode_ex(&surface, &params)
        .map_err(|code| format!("JPEG XL の保存に失敗しました（{code}）"))
}
