use super::{BufWriter, DynamicImage, GenericImageView, ImageFormat};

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
