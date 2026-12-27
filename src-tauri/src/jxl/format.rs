use image::ColorType as C;
use jxl::api::{
    Endianness, ExtraChannel, JxlBasicInfo, JxlBitDepth, JxlColorType as Channel,
    JxlDataFormat as Format,
};

pub(super) fn output(info: &JxlBasicInfo, gray: bool) -> (C, Channel, Format) {
    let alpha = info
        .extra_channels
        .iter()
        .any(|c| c.ec_type == ExtraChannel::Alpha);
    let endianness = Endianness::native();
    let (format, types) = match info.bit_depth {
        JxlBitDepth::Int {
            bits_per_sample: 0..=8,
        } => (
            Format::U8 { bit_depth: 8 },
            [C::L8, C::La8, C::Rgb8, C::Rgba8],
        ),
        JxlBitDepth::Int { .. } => (
            Format::U16 {
                bit_depth: 16,
                endianness,
            },
            [C::L16, C::La16, C::Rgb16, C::Rgba16],
        ),
        JxlBitDepth::Float { .. } => (
            Format::F32 { endianness },
            [C::Rgb32F, C::Rgba32F, C::Rgb32F, C::Rgba32F],
        ),
    };
    let color = types[2 * usize::from(!gray) + usize::from(alpha)];
    let color_type = match color.channel_count() {
        1 => Channel::Grayscale,
        2 => Channel::GrayscaleAlpha,
        3 => Channel::Rgb,
        _ => Channel::Rgba,
    };
    (color, color_type, format)
}
