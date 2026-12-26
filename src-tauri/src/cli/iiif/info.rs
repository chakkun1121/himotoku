use super::{Image, Result, Url, Value, dimension, id, items, url};

pub(super) fn flexible(v: &Value) -> bool {
    let profile = items(&v["profile"])
        .first()
        .and_then(Value::as_str)
        .unwrap_or("");
    matches!(
        profile.trim_end_matches(".json").rsplit('/').next(),
        Some("level1" | "level2")
    )
}
impl Image {
    pub(super) fn parse(info: &Value, root: &Url) -> Result<Self> {
        let w = dimension(&info["width"]).ok_or("幅が不正です")?;
        let h = dimension(&info["height"]).ok_or("高さが不正です")?;
        let base = match id(info) {
            Some(s) => url(root, s)?.to_string(),
            None => root.as_str().trim_end_matches("/info.json").to_string(),
        };
        let v3 =
            info["type"] == "ImageService3" || info["@context"].to_string().contains("/image/3/");
        let tile = &info["tiles"][0];
        let full = !flexible(info)
            && (tile.is_null()
                || tile["scaleFactors"]
                    .as_array()
                    .is_some_and(|a| !a.contains(&Value::from(1))));
        let (tw, th) = if flexible(info) {
            let area = dimension(&info["maxArea"]).unwrap_or(1024 * 1024);
            let tw = dimension(&info["maxWidth"])
                .unwrap_or(1024)
                .min(1024)
                .min((area as f64).sqrt() as u32);
            (tw, dimension(&info["maxHeight"]).unwrap_or(tw).min(tw))
        } else if full {
            (w, h)
        } else {
            let tw = dimension(&tile["width"]).ok_or("タイル寸法が不正です")?;
            (tw, dimension(&tile["height"]).unwrap_or(tw))
        };
        if tw as u64 * th as u64 > 16 * 1024 * 1024 {
            return Err("原寸タイルの取得に対応していない巨大画像です".into());
        }
        Ok(Self {
            base: base.trim_end_matches('/').into(),
            w,
            h,
            tw,
            th,
            v3,
            full,
        })
    }
}
