use super::{HELP, Operation, Options, Path, PathBuf, Result, iiif, join, print, process, raster};

pub(super) fn save(
    operation: Operation,
    mut out: PathBuf,
    paths: Vec<PathBuf>,
    opts: Options,
) -> Result<()> {
    let grid = operation == Operation::Grid;
    let download = operation == Operation::Download;
    let joining = operation.joins();
    if out.file_name().is_none() {
        return Err(HELP.into());
    }
    if out.extension().is_none() {
        out.set_extension(if grid { "pdf" } else { "png" });
    }
    let ext = out
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let format = match ext.as_str() {
        "jpeg" | "jpe" | "jfif" => "jpg",
        "jpg2" => "jp2",
        "bigtiff" | "tf8" | "btf" => "btf",
        "bmp" => "bmp",
        "tif" => "tiff",
        "j2c" | "jpc" => "j2k",
        "png" | "webp" | "jpg" | "tiff" | "jp2" | "j2k" | "jxl" | "pdf" => &ext,
        _ => return Err("未対応の保存形式です".into()),
    };
    if matches!(format, "jp2" | "j2k" | "jxl") {
        if opts.lossless.unwrap_or(true) && opts.quality.is_some() {
            return Err("JPEG 2000・JPEG XL の品質指定には --lossy が必要です".into());
        }
    } else if opts.lossless.is_some() {
        return Err("--lossless と --lossy は JPEG 2000・JPEG XL 専用です".into());
    } else if opts.quality.is_some() && !matches!(format, "jpg" | "webp") {
        return Err("品質は JPEG・WebP・非可逆の JPEG 2000・JPEG XL で指定できます".into());
    }
    if format != "pdf"
        && (grid
            || opts.print_scale.is_some()
            || opts.worksheet.is_some()
            || opts.color.is_some()
            || opts.opacity.is_some()
            || opts.brightness.is_some()
            || opts.contrast.is_some()
            || opts.saturation.is_some()
            || opts.paper.is_some()
            || opts.rows.is_some()
            || opts.overlap.is_some()
            || opts.height.is_some())
    {
        return Err("印刷設定はPDF専用です".into());
    }
    if out.try_exists()? {
        return Err(format!("保存先が既にあります: {}", out.display()).into());
    }
    let dir = out
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let tags = if download || format == "pdf" {
        crate::export_tags::Tags::default()
    } else {
        crate::export_tags::Tags::read(&paths)?
    };
    let mut file = tempfile::Builder::new()
        .suffix(&format!(".{format}"))
        .tempfile_in(dir)?;
    if grid {
        print::grid(file.as_file_mut(), &opts)?;
    } else if joining || download {
        let surface = if download {
            iiif::download(paths[0].to_str().ok_or(HELP)?)?
        } else {
            join::join(&paths, operation == Operation::Join, &opts)?
        };
        if format == "png"
            && !opts.trim
            && opts.crop.is_none()
            && opts.angle.is_none()
            && opts.ratio.is_none()
        {
            surface.save(file.as_file_mut(), &tags)?;
        } else {
            surface.view(|v| process::export(v, &opts, format, file.as_file_mut(), &tags))?;
        }
    } else {
        let pixels = raster::decode(&paths[0], None)?;
        process::local(&pixels, &opts, format, file.as_file_mut(), &tags)?;
    }
    tags.publish(file, &out, format)?;
    eprintln!("保存しました: {}", out.display());
    Ok(())
}
