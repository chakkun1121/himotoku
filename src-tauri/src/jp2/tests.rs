use himotoku_jp2::{decode, encode};

#[test]
fn tiled_file_supports_sparse_regions_and_edge_tiles() {
    let tmp = tempfile::NamedTempFile::new().unwrap();
    let mut file = tmp.reopen().unwrap();
    himotoku_jp2::native::encode_tiles(&mut file, 1031, 527, None, false, |x, y, w, h| {
        let mut pixels = Vec::new();
        for j in y..y + h {
            for i in x..x + w {
                pixels.extend_from_slice(&[i as u8, j as u8, 137, 255])
            }
        }
        Ok(pixels)
    })
    .unwrap();
    let mut view = super::View::open(tmp.path()).unwrap().unwrap();
    assert_eq!(view.dimensions(), (1031, 527));
    assert!(view.tile_with_limit(0, 0, 512, 512, 1, 0).is_err());
    assert_eq!(
        view.tile_with_limit(0, 0, 512, 512, 1, 2 << 20).unwrap(),
        view.tile_with_limit(0, 0, 512, 512, 1, 32 << 20).unwrap()
    );
    assert_eq!(view.tile(1030, 526, 1, 1, 1).unwrap(), [6, 14, 137, 255]);
    assert_eq!(
        view.tile(511, 511, 2, 1, 1).unwrap(),
        [255, 255, 137, 255, 0, 255, 137, 255]
    );
    for step in [2, 4, 8, 16, 32, 64, 256] {
        let data = view
            .tile(
                0,
                0,
                1031u32.div_ceil(step).min(512),
                527u32.div_ceil(step),
                step,
            )
            .unwrap();
        // Lower resolution wavelet levels include rounding from the
        // reversible color transform. Full resolution above must match exactly.
        assert!(
            data.chunks_exact(4)
                .all(|p| p[2].abs_diff(137) <= 3 && p[3] == 255)
        );
    }
    assert!(view.blocks.is_empty());
    assert_eq!(view.pixel(1029, 526).unwrap().0, [5, 14, 137, 255]);
    view.trim();
    assert!(view.blocks.is_empty());
}

#[test]
fn supplied_jp2_scan() {
    let path = std::env::var_os("HIMOTOKU_JP2_FIXTURE")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../tests/fixtures/large-green.jp2")
        });
    let mut view = super::View::open(path.as_ref()).unwrap().unwrap();
    let (w, h) = view.dimensions();
    for step in [8, 4, 1, 16, 128] {
        let x = (w.saturating_sub(1) / step / 512) * step * 512;
        let tw = (w - x).div_ceil(step);
        let th = h.div_ceil(step).min(512);
        let now = std::time::Instant::now();
        let tile = view.tile(x, 0, tw, th, step).unwrap();
        let cold = now.elapsed();
        assert!(tile.chunks_exact(4).any(|p| p[3] != 0));
        let start = std::time::Instant::now();
        let repeated = view.tile(x, 0, tw, th, step).unwrap();
        let warm = start.elapsed();
        eprintln!("{w} x {h} step={step} first={cold:?} repeat={warm:?}");
        assert_eq!(repeated, tile);
        view.trim();
        let key = [x, 0, tw, th, step];
        assert!(view.recent.lookup(key, usize::MAX).is_none());
    }
}

#[test]
fn jp2_and_codestream_round_trip_and_limits() {
    let pixels = [32, 192, 64, 255, 254, 77, 0, 128, 3, 1, 4, 0];
    for raw in [true, false] {
        let encoded = encode(&pixels, 3, 1, None, raw, 1 << 20).unwrap();
        let header = decode(&encoded, 0).unwrap();
        assert_eq!((header.width, header.height), (3, 1));
        assert!(header.rgba.is_empty());
        assert!(decode(&encoded, 1).is_err());
        assert!(decode(&encoded[..12], 1 << 20).is_err());
        assert_eq!(decode(&encoded, 1 << 20).unwrap().rgba, pixels);
        for quality in [0, 101] {
            assert!(encode(&pixels, 3, 1, Some(quality), raw, 1 << 20).is_err());
        }
    }
}
