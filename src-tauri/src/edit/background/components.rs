use super::{RgbaImage, UNKNOWN, foreground};

pub(super) fn main_sheet(img: &RgbaImage) -> Result<Vec<usize>, String> {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let mut mask = foreground(img);
    let mut pieces = Vec::new();
    let mut queue = Vec::new();
    // Disconnected rulers, colour targets and dust should not set the bounds.
    for seed in 0..mask.len() {
        if !mask[seed] {
            continue;
        }
        mask[seed] = false;
        queue.clear();
        queue.push(seed);
        let mut head = 0;
        while head < queue.len() {
            let i = queue[head];
            head += 1;
            let mut add = |j: usize| {
                if mask[j] {
                    mask[j] = false;
                    queue.push(j)
                }
            };
            if i % w > 0 {
                add(i - 1)
            }
            if i % w + 1 < w {
                add(i + 1)
            }
            if i >= w {
                add(i - w)
            }
            if i + w < w * h {
                add(i + w)
            }
        }
        if queue.len() >= (w * h / 10000).max(4) {
            pieces.push(std::mem::take(&mut queue));
        }
    }
    // Joined pages can have narrow blank gutters. Include neighbouring
    // sheets spanning the same vertical band, but not a separate ruler.
    pieces.sort_unstable_by_key(|p| std::cmp::Reverse(p.len()));
    let mut parts = pieces.into_iter();
    let mut largest = parts.next().ok_or(UNKNOWN)?;
    let extent = |p: &[usize]| {
        (
            p.iter().min().copied().unwrap_or(0) / w,
            p.iter().max().copied().unwrap_or(0) / w + 1,
        )
    };
    let (top, bottom) = extent(&largest);
    let main_area = largest.len();
    for part in parts {
        if part.len() * 5 < main_area {
            break;
        }
        let (a, b) = extent(&part);
        if b.min(bottom).saturating_sub(a.max(top)) * 2 >= (bottom - top).max(b - a) {
            largest.extend(part)
        }
    }
    if largest.len() < (w * h / 50).max(4) {
        return Err(UNKNOWN.into());
    }
    Ok(largest)
}
