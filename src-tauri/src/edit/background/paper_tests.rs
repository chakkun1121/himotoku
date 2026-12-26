use super::*;

#[test]
fn straightens_sub_degree_paper_before_cutting_shadow_and_ruler() {
    for tilt in [-0.64_f64, -0.12, 0., 0.09, 0.51] {
        let img = RgbaImage::from_fn(1800, 520, |x, y| {
            let v = y as f64 - (x as f64 - 900.) * tilt.to_radians().tan();
            Rgba(if (60.0..410.0).contains(&v) {
                [194, 180, 137, 255]
            } else if (46.0..425.0).contains(&v) {
                [145, 145, 136, 255]
            } else if (430..442).contains(&y) {
                [18, 18, 18, 255]
            } else if (448..485).contains(&y) && x < 470 {
                [230, 23, 15, 255]
            } else {
                [171, 172, 164, 255]
            })
        });
        let e = bounds(&img, 1800, 520).unwrap();
        assert!((e.angle + tilt).abs() < 0.04, "{tilt} {}", e.angle);
        assert!(e.y.abs_diff(60) <= 2 && e.h.abs_diff(350) <= 6);
    }
}

#[test]
fn trims_mount_past_thin_ties_but_keeps_cover_and_bowed_ends() {
    for (left, right) in [(160u32, 1200u32), (0, 1040), (110, 1090)] {
        let img = RgbaImage::from_fn(1200, 600, |x, y| {
            let bulge = 18u32.saturating_sub(y.abs_diff(215) / 4);
            let inside = (left.saturating_sub(bulge)..right + bulge).contains(&x);
            Rgba(if (70..490).contains(&y) && inside {
                if x < left + 25 {
                    [60, 70, 80, 255]
                } else {
                    [196, 179, 136, 255]
                }
            } else if (278..294).contains(&y) || (538..560).contains(&y) {
                [68, 48, 28, 255]
            } else {
                [170, 171, 165, 255]
            })
        });
        let e = bounds(&img, 1200, 600).unwrap();
        let end = e.x + e.w as i64;
        assert!((i64::from(left) - 32..=i64::from(left.saturating_sub(18))).contains(&e.x));
        assert!((i64::from((right + 18).min(1200))..=i64::from(right) + 32).contains(&end));
        assert!(e.y <= 70 && e.y + e.h >= 490 && e.y + e.h < 538);
    }
}

#[test]
fn bowed_edges_stay_inside_the_selection() {
    let img = RgbaImage::from_fn(1200, 600, |x, y| {
        let t = 70 - 24u32.saturating_sub(x.abs_diff(300));
        let b = 490 + 18u32.saturating_sub(x.abs_diff(900));
        Rgba(if (t..b).contains(&y) {
            [196, 179, 136, 255]
        } else if (535..558).contains(&y) && x < 255 {
            [240, 64, 24, 255]
        } else {
            [170, 171, 165, 255]
        })
    });
    let e = bounds(&img, 1200, 600).unwrap();
    assert!(e.y <= 46 && e.y + e.h >= 508 && e.y + e.h < 535);
    assert!(e.x <= 0 && e.w >= 1200);
}
