// Only run for a selected gallery entry. Never pass user-supplied options,
// load Perl configuration files, or ask for binary previews.
use crate::{gallery, raster::Source};
use std::{
    io::Read,
    path::Path,
    process::{Command, Stdio},
    time::{Duration, Instant},
};

pub(crate) fn extract(path: &Path) -> Result<Option<serde_json::Value>, String> {
    let mut cmd = Command::new("exiftool");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = match cmd
        .args([
            "-config", "", "-j", "-G1:4", "-s", "-struct", "-a", "-u", "--",
        ])
        .arg(path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(child) => child,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    const MAX: u64 = 8 << 20;
    let stdout = child.stdout.take().ok_or("ExifTool の出力がありません")?;
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        stdout.take(MAX + 1).read_to_end(&mut buf)?;
        Ok::<_, std::io::Error>(buf)
    });
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if start.elapsed() < Duration::from_secs(20) => {
                std::thread::sleep(Duration::from_millis(25))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("ExifTool の読み取りを中断しました".into());
            }
        }
    }
    let buf = reader
        .join()
        .map_err(|_| "ExifTool の読み取りに失敗しました")?
        .map_err(|e| e.to_string())?;
    if buf.len() as u64 > MAX {
        return Err("ExifTool の出力が 8 MiB を超えました".into());
    }
    let [tags]: [serde_json::Value; 1] =
        serde_json::from_slice(&buf).map_err(|_| "ExifTool の出力を解析できませんでした")?;
    Ok(Some(tags))
}

#[tauri::command]
pub async fn image_tags(
    state: tauri::State<'_, gallery::Gallery>,
    source: Source,
) -> Result<Option<serde_json::Value>, String> {
    let path = gallery::path(&state, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || extract(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn optional_exiftool_does_not_write_to_the_selected_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("-資料 = 1.jpg");
        image::RgbImage::new(37, 24).save(&path).unwrap();
        let original = std::fs::read(&path).unwrap();
        if let Some(data) = extract(&path).unwrap() {
            assert_eq!(data["File:ImageWidth"], 37);
            assert_eq!(data["File:ImageHeight"], 24);
            assert!(data.get("ExifTool:ExifToolVersion").is_some());
        }
        assert_eq!(original, std::fs::read(&path).unwrap());
    }
}
