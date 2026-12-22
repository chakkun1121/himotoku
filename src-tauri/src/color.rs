// Use the same working space for tiles, thumbnails, print and edited pixels.
// Keep the transform per decoder and bound scratch space even on very wide rows.
use moxcms::{ColorProfile, DataColorSpace, Layout, Transform8BitExecutor, Transform16BitExecutor};
use std::sync::Arc;
pub enum Transform {
    Eight(Arc<Transform8BitExecutor>),
    Sixteen(Arc<Transform16BitExecutor>),
    None,
}
pub fn srgb() -> Vec<u8> {
    let mut srgb = ColorProfile::new_srgb();
    if let Some(cicp) = &mut srgb.cicp {
        cicp.full_range = true;
        cicp.matrix_coefficients = moxcms::MatrixCoefficients::Identity;
    }
    let mut data = srgb.encode().expect("built-in sRGB profile");
    // moxcms sets the ICC header timestamp during encode, regardless of
    // creation_date_time. Use the profile revision date for reproducible files.
    data[24..36].copy_from_slice(&[7, 234, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    data
}
impl Transform {
    pub fn new(icc: Option<&[u8]>, channels: usize, bits: u8) -> Result<Self, String> {
        let Some(bytes) = icc else {
            return Ok(Self::None);
        };
        let layout = match channels {
            3 => Layout::Rgb,
            4 => Layout::Rgba,
            _ => return Ok(Self::None),
        };
        let profile = ColorProfile::new_from_slice(bytes)
            .map_err(|e| format!("ICC プロファイルが不正です。{e}"))?;
        if profile.color_space != DataColorSpace::Rgb {
            return Ok(Self::None);
        }
        // JPEG XL synthesizes its own sRGB matrix. Re-applying a rounded
        // matrix can move dark channel values by one code point per export.
        if profile.cicp.is_some_and(|c| {
            matches!(c.color_primaries, moxcms::CicpColorPrimaries::Bt709)
                && matches!(
                    c.transfer_characteristics,
                    moxcms::TransferCharacteristics::Srgb
                )
        }) {
            return Ok(Self::None);
        }
        let target = ColorProfile::new_srgb();
        if bits == 16 {
            profile
                .create_transform_16bit(layout, &target, layout, Default::default())
                .map(Self::Sixteen)
        } else {
            profile
                .create_transform_8bit(layout, &target, layout, Default::default())
                .map(Self::Eight)
        }
        .map_err(|e| format!("ICC 色変換ができません。{e}"))
    }
    pub fn bytes(&self, data: &mut [u8]) -> Result<(), String> {
        if let Self::Eight(t) = self {
            convert(t.as_ref(), data)?
        }
        Ok(())
    }
    pub fn words(&self, data: &mut [u16]) -> Result<(), String> {
        if let Self::Sixteen(t) = self {
            convert(t.as_ref(), data)?
        }
        Ok(())
    }
}
fn convert<T: Copy + Default>(
    t: &dyn moxcms::TransformExecutor<T>,
    data: &mut [T],
) -> Result<(), String> {
    let mut tmp = vec![T::default(); data.len().min(49152)];
    for chunk in data.chunks_mut(49152) {
        let out = &mut tmp[..chunk.len()];
        t.transform(chunk, out).map_err(|e| e.to_string())?;
        chunk.copy_from_slice(out);
    }
    Ok(())
}
#[cfg(not(target_arch = "wasm32"))]
pub fn apply(image: &mut image::DynamicImage, icc: Option<&[u8]>) -> Result<(), String> {
    use image::DynamicImage::*;
    match image {
        ImageRgb8(p) => Transform::new(icc, 3, 8)?.bytes(p),
        ImageRgba8(p) => Transform::new(icc, 4, 8)?.bytes(p),
        ImageRgb16(p) => Transform::new(icc, 3, 16)?.words(p),
        ImageRgba16(p) => Transform::new(icc, 4, 16)?.words(p),
        _ => Ok(()),
    }
}
#[test]
fn p3_to_srgb_keeps_alpha() {
    let p3 = ColorProfile::new_display_p3().encode().unwrap();
    let mut rgba = [180, 90, 80, 42];
    Transform::new(Some(&p3), 4, 8)
        .unwrap()
        .bytes(&mut rgba)
        .unwrap();
    assert!(rgba[0] > 180 && rgba[1] < 90 && rgba[2] < 80, "{rgba:?}");
    assert_eq!(rgba[3], 42);
}

#[test]
fn exported_srgb_is_an_identity() {
    assert!(matches!(
        Transform::new(Some(&srgb()), 4, 8).unwrap(),
        Transform::None
    ));
}
