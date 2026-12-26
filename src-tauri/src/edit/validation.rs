use super::{Edit, Layer};

pub(super) fn validate(layers: &[Layer], edit: Edit, format: &str) -> Result<(u32, u32), String> {
    let width = layers
        .iter()
        .filter_map(|l| l.x.checked_add(l.w))
        .max()
        .unwrap_or(0);
    let height = layers
        .iter()
        .filter_map(|l| l.y.checked_add(l.h))
        .max()
        .unwrap_or(0);
    if !edit.angle.is_finite()
        || edit.w == 0
        || edit.h == 0
        || edit.x < -i64::from(height.div_ceil(2))
        || edit
            .x
            .checked_add(edit.w.into())
            .is_none_or(|v| v > i64::from(width) + i64::from(height.div_ceil(2)) || v <= 0)
        || edit.x >= i64::from(width)
        || edit.y.checked_add(edit.h).is_none_or(|v| v > height)
    {
        return Err("切り出し範囲が不正です".into());
    }
    check_format(edit, format)?;
    Ok((width, height))
}

pub(crate) fn check_format(edit: Edit, format: &str) -> Result<(), String> {
    if format == "jxl" {
        crate::jxl::check_save(edit.w, edit.h)?;
    }
    if format == "webp" && edit.w.max(edit.h) > 16383 {
        return Err("ＷｅｂＰの一辺は１６３８３画素までです".into());
    }
    if !matches!(
        format,
        "png" | "jpg" | "webp" | "tiff" | "btf" | "bmp" | "jxl" | "jp2" | "j2k"
    ) {
        return Err("形式が不正です".into());
    }
    Ok(())
}
