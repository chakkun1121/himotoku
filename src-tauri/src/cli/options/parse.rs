use super::{HELP, Options, OsString, Result};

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
            opts.assign(command, &flag, value)?;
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
