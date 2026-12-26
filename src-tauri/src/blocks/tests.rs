use super::*;

#[cfg(target_os = "linux")]
#[test]
fn never_spill_to_shared_memory() {
    let path = std::path::PathBuf::from("/dev/shm");
    if rustix::fs::statfs(&path).is_ok_and(|fs| fs.f_type as u32 == 0x01021994) {
        assert!(spill_file([path]).is_err());
    }
}

#[test]
fn bands_migrate_without_changing_pixels() -> Result<(), String> {
    let mut writer = Writer::new(2051, 3)?;
    let row = |y: usize| {
        (0..2051 * 3)
            .map(|x| (x + 31 * y) as u8)
            .collect::<Vec<_>>()
    };
    for y in 0..133 {
        writer.push(&row(y), usize::MAX)?;
    }
    let mut image = writer.finish(usize::MAX)?;
    assert!(image.disk.is_none());
    let start = image.resident();
    assert!(image.spill_one()?);
    assert!(image.resident() < start);
    for _ in 0..3 {
        for y in [0, 1, 63, 64, 127, 128, 132] {
            for x in [0, 1023, 1024, 2047, 2048, 2050] {
                assert_eq!(&image.pixel(x, y)?.0[..3], &row(y)[x * 3..x * 3 + 3]);
            }
        }
        image.trim();
        image.spill_one()?;
    }
    assert_eq!(image.resident(), 0);
    Ok(())
}
