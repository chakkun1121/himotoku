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

#[test]
fn concat_reads_jpeg_headers_and_streams_output() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let out = dir.path().join("joined.png");
    let a = dir.path().join("a.jpg");
    let b = dir.path().join("b.jpg");
    for (path, width) in [(&a, 11), (&b, 23)] {
        image::RgbImage::new(width, 7).save(path)?;
    }
    run(
        "--concat",
        [&out, &a, &b].map(|p| p.as_os_str().to_owned()).into(),
        0,
    )?;
    assert_eq!(image::image_dimensions(out)?, (34, 7));
    Ok(())
}

#[test]
fn worksheet_and_calibration_use_the_same_paper() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let grid = dir.path().join("grid.pdf");
    let sheet = dir.path().join("worksheet.pdf");
    let src = dir.path().join("source.png");
    image::RgbImage::new(8, 8).save(&src)?;
    run(
        "--print-grid",
        vec![grid.clone().into(), "--paper".into(), "A4".into()],
        0,
    )?;
    run(
        "--edit",
        vec![
            sheet.clone().into(),
            src.into(),
            "--worksheet".into(),
            "dots".into(),
        ],
        0,
    )?;
    for path in [grid, sheet] {
        let bytes = std::fs::read(path)?;
        let pdf = String::from_utf8_lossy(&bytes);
        assert!(pdf.contains("/MediaBox [0 0 841.88976 595.27559]"));
        assert!(pdf.ends_with("%%EOF\n"));
    }
    Ok(())
}
