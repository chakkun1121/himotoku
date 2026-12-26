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
use filter::{copyable, native};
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
}
mod filter;
mod formats;
mod publish;
#[cfg(test)]
mod tests;
