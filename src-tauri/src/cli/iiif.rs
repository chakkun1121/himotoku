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
use manifest::images;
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

mod info;
mod manifest;
mod render;
