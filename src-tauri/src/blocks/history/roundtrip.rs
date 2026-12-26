use super::*;

#[test]
fn scan_cache_round_trip_rejects_changed_or_damaged_data() -> Result<(), String> {
    let temp = tempfile::tempdir().unwrap();
    let mut entry = Entry {
        dest: temp.path().join("test.scan"),
        stamp: 123,
    };
    update(
        temp.path(),
        &[Record {
            key: "source".into(),
            stamp: 123,
            digest: "test".into(),
        }],
    )
    .unwrap();
    let small = image::RgbaImage::from_pixel(129, 9, image::Rgba([9, 8, 7, 6]));
    for budget in [usize::MAX, 64 * 1025 * 3] {
        let mut writer = Writer::new(1025, 3)?;
        writer.entry = Some(entry.clone());
        for y in 0..65 {
            writer.push(&vec![y; 1025 * 3], budget)?;
        }
        let mut bands = writer.finish(budget)?;
        assert!(!entry.dest.exists());
        bands.publish(&entry, &small);
        if budget == usize::MAX {
            assert!(!entry.dest.exists());
            continue;
        }
        drop(bands);
        let (mut disk, preview) = entry.restore(1025, 65, 3, 8).unwrap();
        assert_eq!(preview, small);
        assert_eq!(disk.pixel(1024, 64)?.0, [64, 64, 64, 255]);
        drop(disk);
        let bytes = fs::read(&entry.dest).unwrap();
        let mut damaged = bytes.clone();
        damaged[0] ^= 1;
        fs::write(&entry.dest, &damaged).unwrap();
        let (mut bad, _) = entry.restore(1025, 65, 3, 8).unwrap();
        assert!(bad.pixel(0, 0).is_err());
        assert!(bad.invalidate_restored());
        drop(bad);
        fs::write(&entry.dest, &bytes[..bytes.len() - 1]).unwrap();
        assert!(entry.restore(1025, 65, 3, 8).is_none());
        fs::write(&entry.dest, &bytes).unwrap();
        entry.stamp += 1;
        assert!(entry.restore(1025, 65, 3, 8).is_none());
        assert!(!entry.dest.exists());
    }
    Ok(())
}
