use super::*;

impl Tags {
    fn enrich(&self, path: &Path, format: &str) -> Result<()> {
        let Some(first) = &self.first else {
            return Ok(());
        };
        if !matches!(format, "png" | "jpg" | "webp" | "tiff" | "jp2" | "jxl") {
            return Ok(());
        }
        if self.common.is_empty() {
            return Ok(());
        }
        let mut cmd = Command::new("exiftool");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        cmd.args([
            "-config",
            "",
            "-overwrite_original_in_place",
            "-api",
            "LargeFileSupport=1",
            "-charset",
            "exif=UTF8",
        ]);
        if !self.common.is_empty() {
            cmd.arg("-TagsFromFile").arg(first);
            for key in self.common.keys() {
                cmd.arg(format!("-{key}"));
            }
        }
        cmd.arg(format!("-XMP-xmp:CreatorTool={APP}"));
        if !matches!(format, "jp2" | "jxl") {
            cmd.arg(format!("-IFD0:Software={APP}"));
        }
        let output = cmd.arg("--").arg(path).output()?;
        if !output.status.success() {
            return Err(format!(
                "メタデータを書き込めません。{}",
                String::from_utf8_lossy(&output.stderr)
            )
            .into());
        }
        Ok(())
    }
    pub fn publish(&self, file: NamedTempFile, out: &Path, format: &str) -> Result<()> {
        let sidecar = if self.sources.len() > 1
            || (!self.sources.is_empty() && matches!(format, "bmp" | "j2k" | "btf" | "jp2" | "jxl"))
        {
            let mut name = out.as_os_str().to_owned();
            name.push(".json");
            if Path::new(&name).try_exists()? {
                return Err(
                    "同名のメタデータ JSON が既にあります。別の保存名を指定してください".into(),
                );
            }
            let mut json_file = NamedTempFile::new_in(file.path().parent().unwrap())?;
            serde_json::to_writer_pretty(
                &mut json_file,
                &json!({"software":APP,"sources":self.sources}),
            )?;
            json_file.flush()?;
            Some((name, json_file))
        } else {
            None
        };
        self.enrich(file.path(), format)?;
        let sidecar = if let Some((name, json_file)) = sidecar {
            Some(
                json_file
                    .into_temp_path()
                    .persist_noclobber(&name)
                    .map(|_| PathBuf::from(name))?,
            )
        } else {
            None
        };
        if let Err(e) = file.persist_noclobber(out) {
            if let Some(p) = sidecar {
                let _ = std::fs::remove_file(p);
            }
            return Err(e.into());
        }
        Ok(())
    }
}
