// Desktop batch commands run before Tauri creates a WebView or connects to a display.
mod iiif;
mod options;
mod print;
mod process;
mod surface;
use crate::{align::Matcher, edit, gallery::EXTENSIONS, raster};
use options::Options;
use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};
use surface::Surface;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const HELP: &str = "himotoku [画像 ... | IIIF-URL]
himotoku -d 出力.png IIIF-URL        全画像を原寸で右から左へ保存
himotoku -j 出力.png 画像 ...    重なり補正して連結
himotoku --concat 出力.png 画像 ...  補正なしで並べる
himotoku --print-grid 方眼.pdf [--paper A4]  印刷補正用の10cm方眼を保存
himotoku --edit 出力 画像 [設定]    範囲と形式を指定して保存
himotoku --auto-trim 出力 画像     傾きと余白を自動補正
himotoku --detect-trim 画像        補正候補を JSON で確認
himotoku --info 画像 ...           画像情報とメタデータを JSON で表示
himotoku --measure X,Y,X2,Y2 画像 [--px-per-cm 数値]   距離を JSON で表示
保存形式は png、jpg、webp、bmp、tiff、btf、jp2、j2k、jxl、pdf。設定は出力名の後に指定します。
  --auto-trim | --rotate 度 | --level X,Y,X2,Y2
  --lossless | --lossy [--quality 1～100]   JPEG 2000・JPEG XL は既定で可逆
  --crop X,Y,幅,高さ   --ratio 横:縦   --quality 1～100 (JPEG/WebP)
  --calibrate X,Y,X2,Y2   この二点を１㎝とする（測定用）
  --auto-pair 区間   --concat で指定した区間だけ自動補正
  --exclude 番号,番号   --seam 区間,重なり幅,上下差 (連結時、右から1始まり)
  --paper A4|A3|B4|B5|A4P|A3P|B4P|B5P|幅x高さ   --rows 段数   --overlap-mm のりしろ   --height-mm 高さ
  --measured-mm 実測値 または --print-scale 補正率（%）   実寸印刷・ワークシート用
  --worksheet dots|blank [--color mono|color] [--opacity 10～100]
  --brightness 50～150 --contrast 20～250 --saturation 0～200（通常印刷のみ）
-j は --join、-d は --download と同じです。ファイル名は自然順。* と ? に対応。既存ファイルは上書きしません。";

pub fn expand(args: impl Iterator<Item = OsString>) -> std::result::Result<Vec<PathBuf>, String> {
    let mut paths = Vec::new();
    for arg in args {
        let path = PathBuf::from(arg);
        let pattern = path.to_str().filter(|s| s.contains(['*', '?', '[']));
        if path.is_file() || pattern.is_none() {
            paths.push(path);
            continue;
        }
        let start = paths.len();
        for entry in glob::glob(pattern.unwrap()).map_err(|e| e.to_string())? {
            let file = entry.map_err(|e| e.to_string())?;
            if file.is_file()
                && file
                    .extension()
                    .and_then(|s| s.to_str())
                    .is_some_and(|s| EXTENSIONS.iter().any(|ext| s.eq_ignore_ascii_case(ext)))
            {
                paths.push(file);
            }
        }
        if paths.len() == start {
            return Err(format!("該当する画像がありません: {}", path.display()));
        }
    }
    if paths.len() > 1 {
        for path in &mut paths {
            if !path.is_file() {
                return Err(format!("画像が見つかりません: {}", path.display()));
            }
            *path = path.canonicalize().map_err(|e| e.to_string())?;
        }
        paths.sort_by(|a, b| {
            natord::compare(
                &a.file_name().unwrap_or_default().to_string_lossy(),
                &b.file_name().unwrap_or_default().to_string_lossy(),
            )
            .then(a.cmp(b))
        });
        paths.dedup();
    }
    Ok(paths)
}

pub fn batch() -> Option<Result<()>> {
    let mut args: Vec<_> = std::env::args_os().skip(1).collect();
    let index = args.iter().position(|a| {
        let text = a.to_string_lossy();
        text.starts_with('-') && !(cfg!(target_os = "macos") && text.starts_with("-psn_"))
    })?;
    #[cfg(windows)]
    // The release binary uses the Windows GUI subsystem. Reuse the shell, if any.
    unsafe {
        use windows_sys::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
        AttachConsole(ATTACH_PARENT_PROCESS);
    }
    let command = args.remove(index);
    Some(run(&command.to_string_lossy(), args, index))
}

fn run(command: &str, mut args: Vec<OsString>, index: usize) -> Result<()> {
    match command {
        "-h" | "--help" => {
            println!("{HELP}");
            return Ok(());
        }
        "-V" | "--version" => {
            println!("himotoku {}", env!("CARGO_PKG_VERSION"));
            return Ok(());
        }
        "--info" => return process::info(expand(args.into_iter())?),
        "--detect-trim" | "--measure" | "--auto-trim" | "--trim" | "--edit" | "-j" | "--join"
        | "--print-grid" | "--concat" | "-d" | "--download" => {}
        _ => return Err(format!("不明なオプション: {command}\n{HELP}").into()),
    }
    let report = matches!(command, "--detect-trim" | "--measure");
    let name = if report {
        None
    } else {
        if index >= args.len() || args[index].to_string_lossy().starts_with('-') {
            return Err(HELP.into());
        }
        Some(args.remove(index))
    };
    let (opts, inputs) = Options::parse(command, args)?;
    let download = matches!(command, "-d" | "--download");
    let joining = matches!(command, "-j" | "--join" | "--concat");
    if !joining && (!opts.exclude.is_empty() || !opts.seams.is_empty()) {
        return Err("画像の除外と区間指定は連結時のみです".into());
    }
    let mut paths = if download {
        inputs.into_iter().map(PathBuf::from).collect()
    } else {
        expand(inputs.into_iter())?
    };
    let grid = command == "--print-grid";
    if grid && !paths.is_empty() {
        return Err("方眼に入力画像は不要です".into());
    }
    if !grid && !joining && paths.len() != 1 {
        return Err("入力を１件指定してください".into());
    }
    if opts.exclude.iter().any(|&n| n == 0 || n > paths.len()) {
        return Err("除外番号が範囲外です".into());
    }
    paths = paths
        .into_iter()
        .enumerate()
        .filter_map(|(i, p)| (!opts.exclude.contains(&(i + 1))).then_some(p))
        .collect();
    if opts.seams.keys().any(|&n| n >= paths.len())
        || opts
            .auto_pairs
            .iter()
            .any(|n| *n == 0 || *n >= paths.len() || opts.seams.contains_key(n))
    {
        return Err("区間番号が範囲外です".into());
    }
    if report {
        let pixels = raster::decode(&paths[0], None)?;
        return process::report(&pixels, &opts);
    }
    let mut out = PathBuf::from(name.ok_or(HELP)?);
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
            join(&paths, command != "--concat", &opts)?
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

fn join(paths: &[PathBuf], correct: bool, opts: &Options) -> Result<Surface> {
    if paths.len() < 2 {
        return Err("連結には画像を2枚以上指定してください".into());
    }
    let mut matcher = Matcher::default();
    let mut layout = Vec::new();
    let (mut width, mut y, mut min, mut max) = (0u32, 0i64, 0i64, 0i64);
    let mut height = 0;
    let mut previous = 0;
    for (i, path) in paths.iter().enumerate() {
        let auto = correct || opts.auto_pairs.contains(&i);
        // Only decode the two neighbours of a requested seam for correlation.
        let match_page = auto || opts.auto_pairs.contains(&(i + 1));
        if !auto {
            matcher = Matcher::default()
        }
        eprintln!(
            "{} {}/{} {}",
            if match_page {
                "重なり補正"
            } else {
                "寸法確認"
            },
            i + 1,
            paths.len(),
            path.display()
        );
        let (w, h, seam) = if match_page {
            let pixels = raster::decode(path, None)?;
            let (w, h) = pixels.dimensions();
            (
                w,
                h,
                matcher
                    .push(&pixels, if i == 0 { h } else { height })?
                    .unwrap_or_default(),
            )
        } else {
            use image::ImageDecoder;
            let reader = raster::reader(path)?;
            if reader.format().is_none()
                && let Some((w, h)) = crate::jxl::size(path)?.or(crate::jp2::size(path)?)
            {
                (w, h, (0, 0))
            } else {
                let mut decoder = reader.into_decoder()?;
                let (w, h) = decoder.dimensions();
                if decoder.orientation().is_ok_and(|o| o.to_exif() >= 5) {
                    (h, w, (0, 0))
                } else {
                    (w, h, (0, 0))
                }
            }
        };
        if i == 0 {
            height = h;
        }
        let scaled = ((w as f64 * height as f64 / h as f64).round() as u32).max(1);
        let (overlap, dy) = if let Some(&(overlap, dy)) = opts.seams.get(&i) {
            if overlap.unsigned_abs() >= scaled.min(previous) || dy.unsigned_abs() >= height {
                return Err("区間の調整量が画像サイズ以上です".into());
            }
            (i64::from(overlap), dy)
        } else {
            (i64::from(seam.0.min(scaled - 1)), seam.1)
        };
        previous = scaled;
        if i > 0 {
            eprintln!("区間 {i} 重なり {overlap} 上下差 {dy}")
        }
        width = width
            .checked_add(u32::try_from(i64::from(scaled) - overlap)?)
            .ok_or("連結幅が大きすぎます")?;
        y += i64::from(dy);
        min = min.min(y);
        max = max.max(y);
        layout.push((width, y, scaled));
    }
    let mut out = Surface::new(width, (max - min + i64::from(height)).try_into()?)?;
    for (i, (right, top, w)) in layout.into_iter().enumerate() {
        eprintln!("合成 {}/{}", i + 1, paths.len());
        let pixels = raster::decode(&paths[i], None)?;
        let step = (1024 * 1024 / w).clamp(1, 256);
        pixels.read(|src| -> Result<()> {
            for y in (0..height).step_by(step as usize) {
                let strip = edit::strip(src, w, height, y, step.min(height - y));
                out.put(width - right, (top - min) as u32 + y, &strip)?;
            }
            Ok(())
        })??;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wildcard_selection_is_natural_and_deduplicated() -> Result<()> {
        let dir = tempfile::tempdir()?;
        for name in ["a10.jpg", "a2.jpg", "other.jpg", "a.txt"] {
            std::fs::write(dir.path().join(name), [])?;
        }
        let names = expand(
            ["a*", "a2.jpg"]
                .map(|name| dir.path().join(name).into_os_string())
                .into_iter(),
        )?;
        assert_eq!(names.len(), 2);
        assert!(names[0].ends_with("a2.jpg"));
        assert!(names[1].ends_with("a10.jpg"));
        Ok(())
    }

    #[test]
    fn invalid_outputs_never_start_processing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("existing.png");
        std::fs::write(&path, b"original").unwrap();
        for out in [&path, &dir.path().join("other.jpg")] {
            assert!(run("-d", vec![out.as_os_str().into(), "invalid".into()], 0).is_err());
        }
        assert_eq!(std::fs::read(path).unwrap(), b"original");
    }
}
