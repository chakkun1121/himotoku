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

// Eight-bit modular images can use jxl-rs's compact sample buffers.
// Include transform storage and the output frame, not just compressed bytes.
fn decode_bytes(w: u32, h: u32, color: image::ColorType) -> u64 {
    let per_pixel = match color {
        image::ColorType::Rgb8 | image::ColorType::L8 => 32,
        _ => 48,
    };
    (u64::from(w) * u64::from(h)).saturating_mul(per_pixel)
}

pub fn decode(path: &Path) -> Result<Option<DynamicImage>, String> {
    let Some(mut decoder) = open(path)? else {
        return Ok(None);
    };
    let (w, h) = decoder.dimensions();
    let needed = decode_bytes(w, h, decoder.color_type());
    let available = crate::memory::Memory::current().decode_budget() as u64;
    if needed > available {
        return Err(format!(
            "JPEG XL の展開に必要なメモリが足りません（{} × {} 画素、推定 {} MiB、利用可能 {} MiB）",
            w,
            h,
            needed.div_ceil(1 << 20),
            available >> 20
        ));
    }
    let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
    let mut image = DynamicImage::from_decoder(decoder)
        .map_err(|e| format!("JPEG XL を展開できません。{e}"))?;
    crate::color::apply(&mut image, icc.as_deref())?;
    Ok(Some(image))
}

#[cfg(desktop)]
pub fn check_save(w: u32, h: u32) -> Result<(), String> {
    if w.max(h) > 65535 {
        return Err("JPEG XL の保存は一辺65535画素までです。範囲を小さくしてください".into());
    }
    if u64::from(w) * u64::from(h) > crate::memory::Memory::current().budget(0) as u64 / 48 {
        return Err("JPEG XL の保存に必要なメモリが足りません".into());
    }
    Ok(())
}

#[cfg(desktop)]
pub fn encode(image: DynamicImage, quality: u8, exif: &[u8]) -> Result<Vec<u8>, String> {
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
        flags: 64, // jflib IOF_EMBED_EXIF
        quality: if quality == 0 {
            100
        } else {
            quality.min(99) as u32
        },
        exif: Some(exif),
        xmp: None,
        cancel: None,
    };
    img_jxl::enc::encode_ex(&surface, &params)
        .map_err(|code| format!("JPEG XL の保存に失敗しました（{code}）"))
}

// JFLib's std startup code references this Rust-ABI symbol even in a codec-only
// consumer. Tauri and the Rust test harness each provide their own real main.
// Match the no-op entry point supplied by jflib-rt's test_main! macro.
#[cfg(desktop)]
#[unsafe(no_mangle)]
fn jfgui_main() -> i32 {
    0
}

#[cfg(all(test, desktop))]
#[test]
fn desktop_jxl_round_trip() {
    let dir = tempfile::tempdir().unwrap();
    let original = decode(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tests/fixtures/green.jxl")
            .as_path(),
    )
    .unwrap()
    .unwrap();
    let path = dir.path().join("roundtrip.jxl");
    std::fs::write(&path, encode(original.clone(), 0, &[]).unwrap()).unwrap();
    assert_eq!(size(&path).unwrap(), Some((64, 32)));
    assert_eq!(
        decode(&path).unwrap().unwrap().to_rgba8(),
        original.to_rgba8()
    );
}

#[test]
fn decode_accounts_for_sample_depth_and_overflow() {
    use image::ColorType;
    assert_eq!(decode_bytes(4000, 3000, ColorType::Rgb8), 384000000);
    assert_eq!(decode_bytes(4000, 3000, ColorType::Rgba16), 576000000);
    assert_eq!(decode_bytes(u32::MAX, u32::MAX, ColorType::Rgb8), u64::MAX);
}
