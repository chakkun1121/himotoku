use image::DynamicImage;

pub fn check_save(w: u32, h: u32) -> Result<(), String> {
    if w.max(h) > 65535 {
        return Err("JPEG XL の保存は一辺65535画素までです。範囲を小さくしてください".into());
    }
    if u64::from(w) * u64::from(h) > crate::memory::Memory::current().budget(0) as u64 / 48 {
        return Err("JPEG XL の保存に必要なメモリが足りません".into());
    }
    Ok(())
}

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
#[unsafe(no_mangle)]
fn jfgui_main() -> i32 {
    0
}
