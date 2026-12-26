pub(super) fn line(
    samples: &[(f64, f64, f64)],
    count: usize,
    h: u32,
    bottom: bool,
) -> Option<(f64, f64)> {
    let median = |mut xs: Vec<f64>| {
        let k = xs.len() / 2;
        *xs.select_nth_unstable_by(k, f64::total_cmp).1
    };
    // Widely separated pairs reduce quantisation noise on sub-degree tilts.
    let points: Vec<_> = samples
        .iter()
        .map(|&(x, t, b)| (x, if bottom { b } else { t }))
        .collect();
    let mut slopes = Vec::new();
    for (i, &(x, y)) in points.iter().enumerate() {
        for &(u, v) in &points[i + 1..] {
            if u - x > 0.08 {
                slopes.push((v - y) / (u - x))
            }
        }
    }
    if slopes.is_empty() {
        return None;
    }
    let slope = median(slopes);
    let mid = median(points.iter().map(|&(x, y)| y - x * slope).collect());
    let tol = (h as f64 * 0.005).max(1.5);
    let good: Vec<_> = points
        .into_iter()
        .filter(|(x, y)| (y - mid - x * slope).abs() <= tol)
        .collect();
    if good.len() * 2 < count {
        return None;
    }
    let n = good.len() as f64;
    let mx = good.iter().map(|p| p.0).sum::<f64>() / n;
    let my = good.iter().map(|p| p.1).sum::<f64>() / n;
    let slope = good.iter().map(|(x, y)| (x - mx) * (y - my)).sum::<f64>()
        / good.iter().map(|(x, _)| (x - mx).powi(2)).sum::<f64>();
    Some((my - slope * mx, slope))
}
