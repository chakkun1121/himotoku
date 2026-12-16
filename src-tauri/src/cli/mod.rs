// Desktop batch commands run before Tauri creates a WebView or connects to a display.
mod iiif;
mod surface;
use crate::{align::Matcher, edit, gallery::EXTENSIONS, raster};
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
        "-j" | "--join" | "--concat" | "-d" | "--download" => {}
        _ => return Err(format!("不明なオプション: {command}\n{HELP}").into()),
    }
    if index >= args.len()
        || args
            .iter()
            .any(|arg| arg.to_string_lossy().starts_with('-'))
    {
        return Err(HELP.into());
    }
    let mut out = PathBuf::from(args.remove(index));
    if out.file_name().is_none() {
        return Err(HELP.into());
    }
    if out.extension().is_none() {
        out.set_extension("png");
    }
    if !out
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("png"))
    {
        return Err("出力形式は PNG を指定してください".into());
    }
    if out.try_exists()? {
        return Err(format!("保存先が既にあります: {}", out.display()).into());
    }
    let dir = out
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    let surface = match command {
        "-d" | "--download" if args.len() == 1 => iiif::download(args[0].to_str().ok_or(HELP)?)?,
        "-d" | "--download" => return Err(HELP.into()),
        _ => join(&expand(args.into_iter())?, command != "--concat")?,
    };
    surface.save(file.as_file_mut())?;
    file.persist_noclobber(&out)?;
    eprintln!("保存しました: {}", out.display());
    Ok(())
}

fn join(paths: &[PathBuf], correct: bool) -> Result<Surface> {
    if paths.len() < 2 {
        return Err("連結には画像を2枚以上指定してください".into());
    }
    let mut matcher = Matcher::default();
    let mut layout = Vec::new();
    let (mut width, mut y, mut min, mut max) = (0u32, 0i64, 0i64, 0i64);
    let mut height = 0;
    for (i, path) in paths.iter().enumerate() {
        eprintln!(
            "{} {}/{} {}",
            if correct {
                "重なり補正"
            } else {
                "寸法確認"
            },
            i + 1,
            paths.len(),
            path.display()
        );
        let (w, h, seam) = if correct {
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
            let mut decoder = raster::reader(path)?.into_decoder()?;
            let (w, h) = decoder.dimensions();
            if decoder.orientation().is_ok_and(|o| o.to_exif() >= 5) {
                (h, w, (0, 0))
            } else {
                (w, h, (0, 0))
            }
        };
        if i == 0 {
            height = h;
        }
        let scaled = ((w as f64 * height as f64 / h as f64).round() as u32).max(1);
        width = width
            .checked_add(scaled - seam.0.min(scaled - 1))
            .ok_or("連結幅が大きすぎます")?;
        y += i64::from(seam.1);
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
