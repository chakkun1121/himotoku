use super::{HELP, Result};
use std::{
    collections::{BTreeMap, BTreeSet},
    ffi::OsString,
};

#[derive(Default)]
pub(super) struct Options {
    pub trim: bool,
    pub detect: bool,
    pub crop: Option<[u32; 4]>,
    pub ratio: Option<[u32; 2]>,
    pub angle: Option<f64>,
    pub lossless: Option<bool>,
    pub quality: Option<u8>,
    pub measure: Option<[f64; 4]>,
    pub pixels_per_cm: Option<f64>,
    pub exclude: BTreeSet<usize>,
    pub auto_pairs: BTreeSet<usize>,
    pub seams: BTreeMap<usize, (i32, i32)>,
    pub worksheet: Option<String>,
    pub color: Option<String>,
    pub opacity: Option<u32>,
    pub brightness: Option<u32>,
    pub contrast: Option<u32>,
    pub saturation: Option<u32>,
    pub paper: Option<String>,
    pub rows: Option<u32>,
    pub overlap: Option<f64>,
    pub height: Option<f64>,
    pub print_scale: Option<f64>,
}
fn numbers<T: std::str::FromStr, const N: usize>(s: &str) -> Result<[T; N]> {
    let v = s
        .split([',', ':'])
        .map(|x| x.parse().map_err(|_| "数値が不正です"))
        .collect::<std::result::Result<Vec<T>, _>>()?;
    Ok(v.try_into().map_err(|_| "数値の個数が不正です")?)
}
impl Options {
    pub fn parse(command: &str, args: Vec<OsString>) -> Result<(Self, Vec<OsString>)> {
        let mut inputs = Vec::new();
        let mut args = args;
        if command == "--measure" {
            args.insert(0, "--measure".into());
        }
        let mut opts = Self {
            trim: matches!(command, "--auto-trim" | "--trim" | "--detect-trim"),
            detect: command == "--detect-trim",
            ..Default::default()
        };
        let mut it = args.into_iter();
        while let Some(arg) = it.next() {
            let flag = arg.to_string_lossy();
            if !flag.starts_with('-') {
                inputs.push(arg);
                continue;
            }
            if flag == "--" {
                inputs.extend(it);
                break;
            }
            if command == "--print-grid" && flag != "--paper" {
                return Err("方眼には用紙のみ指定できます".into());
            }
            if command == "--measure"
                && !matches!(flag.as_ref(), "--measure" | "--px-per-cm" | "--calibrate")
            {
                return Err("測定では倍率の指定だけが使えます".into());
            }
            if opts.detect && !matches!(flag.as_ref(), "--crop" | "--ratio") {
                return Err("候補の確認では範囲と比率だけが指定できます".into());
            }
            if matches!(flag.as_ref(), "--lossless" | "--lossy") {
                if opts.lossless.replace(flag == "--lossless").is_some() {
                    return Err("圧縮方式を一つだけ指定してください".into());
                }
                continue;
            }
            if flag == "--auto-trim" || flag == "--trim" {
                opts.trim = true;
                continue;
            }
            let value = it.next().ok_or(HELP)?.into_string().map_err(|_| HELP)?;
            match flag.as_ref() {
                "--crop" => opts.crop = Some(numbers(&value)?),
                "--ratio" => opts.ratio = Some(numbers(&value)?),
                "--rotate" | "--angle" => opts.angle = Some(value.parse()?),
                "--level" => {
                    let [x, y, u, v]: [f64; 4] = numbers(&value)?;
                    if ![x, y, u, v].into_iter().all(f64::is_finite) || x == u && y == v {
                        return Err("異なる二点を指定してください".into());
                    }
                    opts.angle = Some(((y - v).atan2(u - x).to_degrees() + 270.) % 180. - 90.)
                }
                "--measure" if command == "--measure" && opts.measure.is_none() => {
                    opts.measure = Some(numbers(&value)?)
                }
                "--calibrate" => {
                    let [x, y, u, v]: [f64; 4] = numbers(&value)?;
                    opts.pixels_per_cm = Some((x - u).hypot(y - v));
                }
                "--auto-pair" if command == "--concat" => {
                    opts.auto_pairs.insert(value.parse()?);
                }
                "--px-per-cm" => opts.pixels_per_cm = Some(value.parse()?),
                "--quality" => opts.quality = Some(value.parse()?),
                "--exclude" => {
                    for n in value.split(',') {
                        opts.exclude.insert(n.parse()?);
                    }
                }
                "--seam" => {
                    let [pair, width, dy]: [i32; 3] = numbers(&value)?;
                    if pair < 1 || opts.seams.insert(pair as usize, (width, dy)).is_some() {
                        return Err("区間番号が不正または重複しています".into());
                    }
                }
                "--worksheet" => opts.worksheet = Some(value),
                "--color" => opts.color = Some(value),
                "--opacity" => opts.opacity = Some(value.parse()?),
                "--brightness" => opts.brightness = Some(value.parse()?),
                "--contrast" => opts.contrast = Some(value.parse()?),
                "--saturation" => opts.saturation = Some(value.parse()?),
                "--paper" => opts.paper = Some(value),
                "--rows" => opts.rows = Some(value.parse()?),
                "--overlap-mm" => opts.overlap = Some(value.parse()?),
                "--measured-mm" | "--print-scale" => {
                    let n: f64 = value.parse()?;
                    if !(50.0..=200.).contains(&n) || opts.print_scale.is_some() {
                        return Err(
                            "実測値または補正率を50～200の範囲で一つ指定してください".into()
                        );
                    }
                    opts.print_scale = Some(if flag == "--measured-mm" {
                        100. / n
                    } else {
                        n / 100.
                    });
                }
                "--height-mm" => opts.height = Some(value.parse()?),
                _ => return Err(format!("不明なオプション: {flag}").into()),
            }
        }
        if inputs.is_empty() && command != "--print-grid" {
            return Err(HELP.into());
        }
        if opts.angle.is_some_and(|v| !(-45.0..=45.0).contains(&v))
            || opts.trim && opts.angle.is_some()
        {
            return Err("傾きは±45度以内。自動余白除去と角度指定は併用できません".into());
        }
        if opts
            .pixels_per_cm
            .is_some_and(|n| !n.is_finite() || n <= 0. || opts.measure.is_none())
        {
            return Err("測定時の１㎝あたりの画素数は正の数です".into());
        }
        if opts.quality.is_some_and(|n| !(1..=100).contains(&n)) {
            return Err("品質は1～100です".into());
        }
        Ok((opts, inputs))
    }
}
