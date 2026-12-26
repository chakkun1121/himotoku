use super::*;

#[test]
fn rotated_paper_ignores_disconnected_ruler() {
    for tilt in [-11.5_f64, 0., 4.8] {
        let (s, c) = tilt.to_radians().sin_cos();
        let img = RgbaImage::from_fn(600, 400, |x, y| {
            let (u, v) = (x as f64 - 299.5, y as f64 - 199.5);
            if (u * c + v * s).abs() < 210. && (v * c - u * s).abs() < 105. {
                Rgba([235, 207, 150, 255])
            } else if (8..16).contains(&y) && x > 50 && x < 550 {
                Rgba([0, 0, 0, 255])
            } else {
                Rgba([92 + (x % 6) as u8, 108, 121, 255])
            }
        });
        let e = bounds(&img, 1200, 800).unwrap();
        assert!((e.angle + tilt).abs() < 0.1);
        assert!(e.x.abs_diff(180) <= 3 && e.y.abs_diff(190) <= 3);
        assert!(e.w.abs_diff(840) <= 6 && e.h.abs_diff(420) <= 6);
    }
}
#[test]
fn keeps_adjacent_pages_across_blank_gutters() {
    let mut dst = RgbaImage::new(300, 100);
    let paper = RgbaImage::from_fn(150, 100, |x, y| {
        if (10..140).contains(&x) && (15..90).contains(&y) {
            Rgba([200, 180, 156, 255])
        } else {
            Rgba([10, 10, 10, 255])
        }
    });
    for x in [0, 150] {
        let l = Layer {
            source: crate::raster::Source { id: 1, index: 0 },
            x,
            y: 0,
            w: 150,
            h: 100,
        };
        sample(&mut dst, &paper, &l, (300, 100));
    }
    let e = bounds(&dst, 300, 100).unwrap();
    assert_eq!((e.x, e.y, e.w, e.h, e.angle), (10, 15, 280, 75, 0.));
}
#[test]
fn ambiguous_background_is_not_cropped() {
    assert!(bounds(&RgbaImage::new(30, 20), 30, 20).is_err());
    assert!(bounds(&RgbaImage::from_pixel(30, 20, Rgba([240; 4])), 30, 20).is_err());
}
