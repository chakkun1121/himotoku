use super::{DynamicImage, Edit, RgbaImage, encode, stream_image};
impl Edit {
    pub(crate) fn buffer(self) -> Result<RgbaImage, String> {
        let mut buf = Vec::new();
        let bytes = (self.w as usize)
            .checked_mul(self.h as usize)
            .and_then(|n| n.checked_mul(4))
            .ok_or("画像が大きすぎます")?;
        buf.try_reserve_exact(bytes).map_err(|_| "メモリ不足です")?;
        buf.resize(bytes, 0);
        RgbaImage::from_raw(self.w, self.h, buf).ok_or_else(|| "メモリ不足です".into())
    }
}

/// Keep the CLI and desktop editor on the same streaming and memory policy.
pub(crate) fn write_image(
    tags: &crate::export_tags::Tags,
    file: &mut std::fs::File,
    edit: Edit,
    format: &str,
    quality: u8,
    render: impl Fn(Edit) -> Result<RgbaImage, String>,
) -> Result<(), String> {
    if matches!(format, "png" | "tiff" | "btf" | "jp2" | "j2k") {
        return stream_image(tags, file, edit, format, quality, render);
    }
    if u64::from(edit.w) * u64::from(edit.h)
        > crate::memory::Memory::current().budget(0) as u64 / 12
    {
        return Err("メモリ不足です。PNG または BigTIFF を選んでください".into());
    }
    encode(
        tags,
        DynamicImage::ImageRgba8(render(edit)?),
        format,
        quality,
        file.try_clone().map_err(|e| e.to_string())?,
    )
}
