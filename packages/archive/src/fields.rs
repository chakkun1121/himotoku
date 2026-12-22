use exif::{Context, Field, In, Tag, Value};
use std::io::Cursor;
pub const APP: &str = "ひもとく";
pub fn read(data: &[u8]) -> Vec<Field> {
    let data = if data.get(4..8) == Some(b"JXL ") {
        crate::boxes::find(data, b"Exif")
            .and_then(|b| {
                let offset = u32::from_be_bytes(b.get(..4)?.try_into().ok()?) as usize;
                b.get(offset.checked_add(4)?..)
            })
            .unwrap_or_default()
    } else if data.get(4..8) == Some(b"jP  ") {
        crate::boxes::find(data, b"uuid")
            .and_then(|b| b.strip_prefix(b"JpgTiffExif->JP2"))
            .map(|b| b.strip_prefix(b"Exif\0\0").unwrap_or(b))
            .unwrap_or_default()
    } else {
        data
    };
    let Ok(tags) = exif::Reader::new().read_from_container(&mut Cursor::new(data)) else {
        return vec![];
    };
    tags.fields().filter(|f| safe(f)).cloned().collect()
}
fn safe(f: &Field) -> bool {
    f.ifd_num == In::PRIMARY
        && match f.tag.context() {
            Context::Tiff => {
                matches!(f.tag.number(),269..=272|282|283|285|296|306|315|316|33432|40091..=40095)
            }
            Context::Exif => !matches!(
                f.tag.number(),
                0x927c | 0xa001..=0xa003 | 0xa005 | 0x9101 | 0x9102 | 0x9214 | 0xa214 | 0xa420
            ),
            Context::Gps => true,
            _ => false,
        }
}
pub fn encode(fields: &[Field], w: u32, h: u32) -> Result<Vec<u8>, exif::Error> {
    let generated = [
        (Tag::Software, Value::Ascii(vec![APP.as_bytes().to_vec()])),
        (Tag::Orientation, Value::Short(vec![1])),
        (Tag::ColorSpace, Value::Short(vec![1])),
        (Tag::PixelXDimension, Value::Long(vec![w])),
        (Tag::PixelYDimension, Value::Long(vec![h])),
    ]
    .map(|(tag, value)| Field {
        tag,
        ifd_num: In::PRIMARY,
        value,
    });
    let mut writer = exif::experimental::Writer::new();
    for f in fields.iter().chain(&generated) {
        writer.push_field(f)
    }
    let mut data = Cursor::new(Vec::new());
    writer.write(&mut data, true)?;
    Ok(data.into_inner())
}
