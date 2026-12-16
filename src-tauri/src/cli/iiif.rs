use super::{Result, Surface};
use serde_json::Value;
use std::time::Duration;
use tauri::Url;
use ureq::Agent;

fn url(base: &Url, value: &str) -> Result<Url> {
    let u = base.join(value)?;
    if !matches!(u.scheme(), "http" | "https") || u.password().is_some() || !u.username().is_empty()
    {
        return Err("IIIF の URL が不正です".into());
    }
    Ok(u)
}
fn get(agent: &Agent, url: &Url, limit: u64) -> Result<Vec<u8>> {
    let mut response = agent.get(url.as_str()).call()?;
    Ok(response
        .body_mut()
        .with_config()
        .limit(limit)
        .read_to_vec()?)
}
fn id(v: &Value) -> Option<&str> {
    v["id"].as_str().or_else(|| v["@id"].as_str())
}
fn items(v: &Value) -> &[Value] {
    match v {
        Value::Null => &[],
        Value::Array(a) => a,
        _ => std::slice::from_ref(v),
    }
}
fn dimension(v: &Value) -> Option<u32> {
    u32::try_from(v.as_u64()?).ok().filter(|n| *n > 0)
}
struct Image {
    base: String,
    w: u32,
    h: u32,
    tw: u32,
    th: u32,
    v3: bool,
    full: bool,
}
fn flexible(v: &Value) -> bool {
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
    fn parse(info: &Value, root: &Url) -> Result<Self> {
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
    fn render(&self, agent: &Agent, out: &mut Surface, left: u32) -> Result<()> {
        let mut done = 0u64;
        let count = self.w.div_ceil(self.tw) as u64 * self.h.div_ceil(self.th) as u64;
        for y in (0..self.h).step_by(self.th as usize) {
            for x in (0..self.w).step_by(self.tw as usize) {
                let (w, h) = (self.tw.min(self.w - x), self.th.min(self.h - y));
                let region = if self.full {
                    if self.v3 {
                        "full/max".into()
                    } else {
                        "full/full".into()
                    }
                } else {
                    format!(
                        "{x},{y},{w},{h}/{w},{}",
                        if self.v3 {
                            h.to_string()
                        } else {
                            String::new()
                        }
                    )
                };
                let address = Url::parse(&format!("{}/{region}/0/default.jpg", self.base))?;
                let data = get(agent, &address, 32 << 20)?;
                let mut reader =
                    image::ImageReader::new(std::io::Cursor::new(data)).with_guessed_format()?;
                let mut limits = image::Limits::default();
                limits.max_image_width = Some(w);
                limits.max_image_height = Some(h);
                reader.limits(limits);
                let tile = reader.decode()?.into_rgba8();
                if tile.dimensions() != (w, h) {
                    return Err("原寸タイルを取得できません".into());
                }
                out.put(left + x, y, &tile)?;
                done += 1;
                eprint!("\rタイル {done}/{count}");
            }
        }
        eprintln!();
        Ok(())
    }
}

fn metadata(agent: &Agent, root: &Url) -> Result<Value> {
    Ok(serde_json::from_slice(&get(agent, root, 16 << 20)?)?)
}

fn images(agent: &Agent, root: &Url) -> Result<Vec<Image>> {
    let doc = metadata(agent, root)?;
    if doc["width"].is_number() && doc["items"].is_null() {
        return Ok(vec![Image::parse(&doc, root)?]);
    }
    let canvases = items(&doc["items"]).iter().chain(
        items(&doc["sequences"])
            .iter()
            .flat_map(|s| items(&s["canvases"])),
    );
    let mut images = Vec::new();
    for canvas in canvases {
        let annotations = items(&canvas["images"]).iter().chain(
            items(&canvas["items"])
                .iter()
                .flat_map(|p| items(&p["items"])),
        );
        let (body, service) = annotations
            .flat_map(|a| items(a.get("body").unwrap_or(&a["resource"])))
            .find_map(|body| {
                items(&body["service"])
                    .iter()
                    .find(|s| id(s).is_some())
                    .map(|s| (body, s))
            })
            .ok_or_else(|| format!("{} ページ目の画像サービスがありません", images.len() + 1))?;
        let base = id(service)
            .unwrap()
            .trim_end_matches('/')
            .trim_end_matches("/info.json");
        let info_url = url(root, &format!("{base}/info.json"))?;
        let info = if flexible(service)
            && id(body).is_some_and(|s| s.starts_with(&format!("{base}/full/full/0/")))
            && dimension(&body["width"]).is_some()
            && dimension(&body["height"]).is_some()
        {
            let mut info = service.clone();
            info["width"] = body["width"].clone();
            info["height"] = body["height"].clone();
            info["id"] = Value::String(url(root, base)?.to_string());
            info
        } else {
            metadata(agent, &info_url)?
        };
        images.push(Image::parse(&info, &info_url)?);
    }
    if images.is_empty() {
        return Err("IIIF の画像がありません".into());
    }
    Ok(images)
}

pub(super) fn download(address: &str) -> Result<Surface> {
    let root = url(&Url::parse(address)?, address)?;
    let agent:Agent=Agent::config_builder().timeout_global(Some(Duration::from_secs(60)))
        .user_agent(concat!("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 himotoku/",env!("CARGO_PKG_VERSION")))
        .build().into();
    let images = images(&agent, &root)?;
    let mut left = images
        .iter()
        .try_fold(0u32, |width, img| width.checked_add(img.w))
        .ok_or("連結幅が大きすぎます")?;
    let mut out = Surface::new(left, images.iter().map(|img| img.h).max().unwrap())?;
    for (i, img) in images.iter().enumerate() {
        eprintln!("画像 {}/{} ({}×{})", i + 1, images.len(), img.w, img.h);
        left -= img.w;
        img.render(&agent, &mut out, left)?;
    }
    Ok(out)
}
