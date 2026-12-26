use super::{Edit, File, GenericImageView, Options, Pixel, Result, area, edit, layer};

pub fn export(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    format: &str,
    file: &mut File,
    tags: &crate::export_tags::Tags,
) -> Result<()> {
    let e = area(src, opts, src.dimensions())?;
    write(src, opts, format, file, tags, e)
}

pub(super) fn write(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    format: &str,
    file: &mut File,
    tags: &crate::export_tags::Tags,
    e: Edit,
) -> Result<()> {
    eprintln!("書き出し {}", serde_json::to_string(&e)?);
    let render = |rect: Edit| {
        let mut dst = rect.buffer()?;
        edit::paint_layer(
            &mut dst,
            src,
            &layer(src),
            rect,
            (src.width() as f64 / 2., src.height() as f64 / 2.),
        );
        Ok(dst)
    };
    if format == "pdf" {
        return crate::cli::print::save(file, e, opts, src);
    }
    edit::check_format(e, format)?;
    let quality = if matches!(format, "jp2" | "j2k" | "jxl") && opts.lossless.unwrap_or(true) {
        0
    } else {
        opts.quality.unwrap_or(95)
    };
    Ok(edit::write_image(tags, file, e, format, quality, render)?)
}
