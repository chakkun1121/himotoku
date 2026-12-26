use super::{Options, Result, Rgb, Rgba};

pub(super) fn correction(opts: &Options) -> Result<impl Fn(Rgba<u8>) -> Rgb<u8> + use<>> {
    let sheet = opts.worksheet.is_some();
    let mono = match opts.color.as_deref() {
        Some("mono") => true,
        Some("color") => false,
        None => sheet,
        _ => return Err("色は mono または color を指定してください".into()),
    };
    let brightness = opts.brightness.unwrap_or(100);
    let contrast = opts.contrast.unwrap_or(100);
    let opacity = opts.opacity.unwrap_or(if sheet { 70 } else { 100 });
    let saturation = opts.saturation.unwrap_or(if mono { 0 } else { 100 });
    if !(50..=150).contains(&brightness)
        || !(20..=250).contains(&contrast)
        || !(10..=100).contains(&opacity)
        || saturation > 200
    {
        return Err("明るさ、コントラスト、不透明度、彩度の範囲を確認してください".into());
    }
    let b = brightness as f64 / 100.;
    let c = contrast as f64 / 100.;
    let alpha = opacity as f64 / 100.;
    let sat = saturation as f64 / 100.;
    let gain = b * c * alpha;
    let offset = (1. - alpha) * 255. + 127.5 * (1. - c) * alpha * if sheet { b } else { 1. };
    Ok(move |p: Rgba<u8>| {
        let channels: [f64; 3] =
            std::array::from_fn(|k| 255. - (255. - p[k] as f64) * p[3] as f64 / 255.);
        let gray =
            (0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]) * (1. - sat);
        Rgb(channels.map(|v| ((gray + v * sat) * gain + offset).round() as u8))
    })
}
