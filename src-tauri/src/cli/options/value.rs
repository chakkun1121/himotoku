use super::{Options, Result};

fn numbers<T: std::str::FromStr, const N: usize>(s: &str) -> Result<[T; N]> {
    let v = s
        .split([',', ':'])
        .map(|x| x.parse().map_err(|_| "数値が不正です"))
        .collect::<std::result::Result<Vec<T>, _>>()?;
    Ok(v.try_into().map_err(|_| "数値の個数が不正です")?)
}
impl Options {
    pub(super) fn assign(&mut self, command: &str, flag: &str, value: String) -> Result<()> {
        match flag {
            "--crop" => self.crop = Some(numbers(&value)?),
            "--ratio" => self.ratio = Some(numbers(&value)?),
            "--rotate" | "--angle" => self.angle = Some(value.parse()?),
            "--level" => {
                let [x, y, u, v]: [f64; 4] = numbers(&value)?;
                if ![x, y, u, v].into_iter().all(f64::is_finite) || x == u && y == v {
                    return Err("異なる二点を指定してください".into());
                }
                self.angle = Some(((y - v).atan2(u - x).to_degrees() + 270.) % 180. - 90.)
            }
            "--measure" if command == "--measure" && self.measure.is_none() => {
                self.measure = Some(numbers(&value)?)
            }
            "--calibrate" => {
                let [x, y, u, v]: [f64; 4] = numbers(&value)?;
                self.pixels_per_cm = Some((x - u).hypot(y - v));
            }
            "--auto-pair" if command == "--concat" => {
                self.auto_pairs.insert(value.parse()?);
            }
            "--px-per-cm" => self.pixels_per_cm = Some(value.parse()?),
            "--quality" => self.quality = Some(value.parse()?),
            "--exclude" => {
                for n in value.split(',') {
                    self.exclude.insert(n.parse()?);
                }
            }
            "--seam" => {
                let [pair, width, dy]: [i32; 3] = numbers(&value)?;
                if pair < 1 || self.seams.insert(pair as usize, (width, dy)).is_some() {
                    return Err("区間番号が不正または重複しています".into());
                }
            }
            "--worksheet" => self.worksheet = Some(value),
            "--color" => self.color = Some(value),
            "--opacity" => self.opacity = Some(value.parse()?),
            "--brightness" => self.brightness = Some(value.parse()?),
            "--contrast" => self.contrast = Some(value.parse()?),
            "--saturation" => self.saturation = Some(value.parse()?),
            "--paper" => self.paper = Some(value),
            "--rows" => self.rows = Some(value.parse()?),
            "--overlap-mm" => self.overlap = Some(value.parse()?),
            "--measured-mm" | "--print-scale" => {
                let n: f64 = value.parse()?;
                if !(50.0..=200.).contains(&n) || self.print_scale.is_some() {
                    return Err("実測値または補正率を50～200の範囲で一つ指定してください".into());
                }
                self.print_scale = Some(if flag == "--measured-mm" {
                    100. / n
                } else {
                    n / 100.
                });
            }
            "--height-mm" => self.height = Some(value.parse()?),
            _ => return Err(format!("不明なオプション: {flag}").into()),
        }
        Ok(())
    }
}
