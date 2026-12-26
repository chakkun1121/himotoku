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
