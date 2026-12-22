// A single export policy for desktop editing and batch conversion. Never copy
// offsets, previews, source dimensions, orientation or the pre-conversion ICC.
use exif::{Context, Field, Value};
use serde_json::{Value as Json, json};
use std::{
    collections::BTreeMap,
    fs::File,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::Command,
};
use tempfile::NamedTempFile;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Default)]
pub struct Tags {
    fields: Vec<Field>,
    common: BTreeMap<String, Json>,
    sources: Vec<Json>,
    first: Option<PathBuf>,
}
#[path = "../../packages/archive/src/fields.rs"]
mod fields;
use fields::APP;
// TIFF text fields are NUL terminated. Preserve the source byte encoding,
// including UTF-8 and legacy camera strings, without lossy ASCII conversion.
struct TiffText<'a>(&'a [u8]);
impl tiff::encoder::TiffValue for TiffText<'_> {
    const BYTE_LEN: u8 = 1;
    const FIELD_TYPE: tiff::tags::Type = tiff::tags::Type::ASCII;
    fn count(&self) -> usize {
        self.0.len() + 1
    }
    fn data(&self) -> std::borrow::Cow<'_, [u8]> {
        let mut b = self.0.to_vec();
        b.push(0);
        b.into()
    }
}
fn native(path: &Path) -> Result<Vec<Field>> {
    let mut data = Vec::new();
    File::open(path)?.take(8 << 20).read_to_end(&mut data)?;
    Ok(fields::read(&data))
}
fn copyable(k: &str, v: &Json) -> bool {
    let Some((group, key)) = k.split_once(':') else {
        return false;
    };
    if !k
        .bytes()
        .all(|c| c.is_ascii_alphanumeric() || b":_-".contains(&c))
        || key.contains(':')
        || v.as_str().is_some_and(|s| s.starts_with("(Binary data "))
    {
        return false;
    }
    if group == "IFD0" {
        return matches!(
            key,
            "Artist"
                | "Copyright"
                | "DocumentName"
                | "ImageDescription"
                | "Make"
                | "Model"
                | "DateTime"
                | "ModifyDate"
                | "HostComputer"
                | "XResolution"
                | "YResolution"
                | "ResolutionUnit"
                | "XPTitle"
                | "XPComment"
                | "XPAuthor"
                | "XPKeywords"
                | "XPSubject"
        );
    }
    (group.starts_with("XMP-") || matches!(group, "IPTC" | "GPS" | "ExifIFD" | "Photoshop" | "PNG"))
        && !matches!(
            key,
            "CreatorTool"
                | "Software"
                | "ProcessingSoftware"
                | "Orientation"
                | "ImageWidth"
                | "ImageHeight"
                | "ImageLength"
                | "ExifImageWidth"
                | "ExifImageHeight"
                | "PixelXDimension"
                | "PixelYDimension"
                | "ColorSpace"
                | "ICCProfile"
                | "ColorType"
                | "Compression"
                | "Filter"
                | "Interlace"
                | "BitDepth"
                | "Gamma"
                | "SRGBRendering"
                | "BitsPerSample"
                | "SamplesPerPixel"
                | "PhotometricInterpretation"
                | "PlanarConfiguration"
                | "ImageUniqueID"
                | "ComponentsConfiguration"
                | "SubjectArea"
                | "SubjectLocation"
                | "PixelsPerUnitX"
                | "PixelsPerUnitY"
                | "PixelUnits"
                | "ThumbnailImage"
                | "PreviewImage"
                | "Thumbnails"
                | "HistorySoftwareAgent"
        )
}
impl Tags {
    pub fn read(paths: &[PathBuf]) -> Result<Self> {
        let mut tags = Self::default();
        for (i, path) in paths.iter().enumerate() {
            let fields = native(path)?;
            let mut data = crate::metadata::extract(path)?.unwrap_or(Json::Null);
            if let Some(map) = data.as_object_mut() {
                map.retain(|k, _| {
                    k != "SourceFile" && !k.starts_with("System:") && !k.starts_with("ExifTool:")
                });
                if i == 0 {
                    tags.first = Some(path.canonicalize()?);
                    tags.common = map
                        .iter()
                        .filter(|(k, v)| copyable(k, v))
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect();
                } else {
                    tags.common.retain(|k, v| map.get(k) == Some(v));
                }
            } else {
                tags.common.clear();
                data = Json::Object(
                    fields
                        .iter()
                        .map(|f| (f.tag.to_string(), json!(f.display_value().to_string())))
                        .collect(),
                );
            }
            if i == 0 {
                tags.fields = fields
            } else {
                tags.fields.retain(|f| {
                    fields.iter().any(|g| {
                        g.tag == f.tag && format!("{:?}", g.value) == format!("{:?}", f.value)
                    })
                });
            }
            tags.sources.push(json!({"file":path.file_name().unwrap_or_default().to_string_lossy(),"metadata":data}));
        }
        Ok(tags)
    }
    pub fn exif(&self, w: u32, h: u32) -> Result<Vec<u8>> {
        Ok(fields::encode(&self.fields, w, h)?)
    }
    pub fn png<W: Write>(&self, out: W, w: u32, h: u32) -> Result<png::Writer<W>> {
        let mut info = png::Info::with_size(w, h);
        info.color_type = png::ColorType::Rgba;
        info.bit_depth = png::BitDepth::Eight;
        info.icc_profile = Some(crate::color::srgb().into());
        info.exif_metadata = Some(self.exif(w, h)?.into());
        let mut encoder = png::Encoder::with_info(out, info)?;
        encoder.set_compression(png::Compression::Fast);
        Ok(encoder.write_header()?)
    }
    // ExifTool also handles XMP, IPTC, structured fields and native TIFF tags.
    // Select keys only, never put metadata values into command-line arguments.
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
impl Tags {
    pub fn webp(
        &self,
        output: &mut impl Write,
        encoded: &[u8],
        width: u32,
        height: u32,
        alpha: bool,
    ) -> Result<()> {
        fn chunk(out: &mut impl Write, id: &[u8; 4], bytes: &[u8]) -> std::io::Result<()> {
            out.write_all(id)?;
            out.write_all(&(bytes.len() as u32).to_le_bytes())?;
            out.write_all(bytes)?;
            if bytes.len() % 2 != 0 {
                out.write_all(&[0])?;
            }
            Ok(())
        }
        let icc = crate::color::srgb();
        let exif = self.exif(width, height)?;
        let payload = encoded
            .get(
                if encoded.get(12..16) == Some(b"VP8X") {
                    30
                } else {
                    12
                }..,
            )
            .ok_or("WebP が不正です")?;
        let len = 4
            + 18
            + 8
            + icc.len().next_multiple_of(2)
            + payload.len()
            + 8
            + exif.len().next_multiple_of(2);
        output.write_all(b"RIFF")?;
        output.write_all(&u32::try_from(len)?.to_le_bytes())?;
        output.write_all(b"WEBP")?;
        let mut header = [0u8; 10];
        header[0] = 0x28 | if alpha { 0x10 } else { 0 };
        header[4..7].copy_from_slice(&(width - 1).to_le_bytes()[..3]);
        header[7..].copy_from_slice(&(height - 1).to_le_bytes()[..3]);
        chunk(output, b"VP8X", &header)?;
        chunk(output, b"ICCP", &icc)?;
        output.write_all(payload)?;
        chunk(output, b"EXIF", &exif)?;
        Ok(())
    }
    pub fn tiff<W: Write + std::io::Seek, K: tiff::encoder::TiffKind>(
        &self,
        dir: &mut tiff::encoder::DirectoryEncoder<W, K>,
    ) -> Result<()> {
        use tiff::tags::Tag as T;
        dir.write_tag(T::IccProfile, crate::color::srgb().as_slice())?;
        dir.write_tag(T::Orientation, 1u16)?;
        for f in &self.fields {
            if f.tag.context() == Context::Tiff
                && let Value::Ascii(values) = &f.value
                && let Some(v) = values.first()
                && !v.contains(&0)
            {
                dir.write_tag(T::from_u16_exhaustive(f.tag.number()), TiffText(v))?;
            }
        }
        dir.write_tag(T::Software, TiffText(APP.as_bytes()))?;
        dir.write_tag(T::from_u16_exhaustive(700),r#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="ひもとく"/></rdf:RDF></x:xmpmeta>"#.as_bytes())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use exif::{In, Tag};
    #[test]
    fn rewritten_exif_preserves_attribution_and_updates_geometry() -> Result<()> {
        let tags = Tags {
            fields: vec![Field {
                tag: Tag::Artist,
                ifd_num: In::PRIMARY,
                value: Value::Ascii(vec![b"Museum".to_vec()]),
            }],
            ..Default::default()
        };
        let data = tags.exif(71, 37)?;
        let result = exif::Reader::new().read_raw(data)?;
        let field = |tag| &result.get_field(tag, In::PRIMARY).unwrap().value;
        assert_eq!(field(Tag::PixelXDimension).get_uint(0), Some(71));
        assert_eq!(field(Tag::PixelYDimension).get_uint(0), Some(37));
        assert_eq!(field(Tag::Orientation).get_uint(0), Some(1));
        assert!(matches!(field(Tag::Software),Value::Ascii(v) if v[0]==APP.as_bytes()));
        assert!(matches!(field(Tag::Artist),Value::Ascii(v) if v[0]==b"Museum"));
        Ok(())
    }
    #[test]
    fn existing_sidecar_prevents_partial_save() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let sidecar = dir.path().join("joined.png.json");
        std::fs::write(&sidecar, b"original")?;
        let out = dir.path().join("joined.png");
        let tags = Tags {
            sources: vec![json!({}), json!({})],
            ..Default::default()
        };
        assert!(
            tags.publish(NamedTempFile::new_in(dir.path())?, &out, "png")
                .is_err()
        );
        assert!(!out.exists());
        assert_eq!(std::fs::read(sidecar)?, b"original");
        Ok(())
    }
}
