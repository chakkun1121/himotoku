use super::{HELP, Operation, Options, OsString, PathBuf, Result, expand, output, process, raster};

pub(super) fn run(command: &str, mut args: Vec<OsString>, index: usize) -> Result<()> {
    let operation = match command {
        "-h" | "--help" => {
            println!("{HELP}");
            return Ok(());
        }
        "-V" | "--version" => {
            println!("himotoku {}", env!("CARGO_PKG_VERSION"));
            return Ok(());
        }
        "--info" => return process::info(expand(args.into_iter())?),
        "--detect-trim" | "--measure" => Operation::Report,
        "--auto-trim" | "--trim" | "--edit" => Operation::Edit,
        "-j" | "--join" => Operation::Join,
        "--concat" => Operation::Concat,
        "--print-grid" => Operation::Grid,
        "-d" | "--download" => Operation::Download,
        _ => return Err(format!("不明なオプション: {command}\n{HELP}").into()),
    };
    let report = operation == Operation::Report;
    let name = if report {
        None
    } else {
        if index >= args.len() || args[index].to_string_lossy().starts_with('-') {
            return Err(HELP.into());
        }
        Some(args.remove(index))
    };
    let (opts, inputs) = Options::parse(command, args)?;
    let download = operation == Operation::Download;
    let joining = operation.joins();
    if !joining && (!opts.exclude.is_empty() || !opts.seams.is_empty()) {
        return Err("画像の除外と区間指定は連結時のみです".into());
    }
    let mut paths = if download {
        inputs.into_iter().map(PathBuf::from).collect()
    } else {
        expand(inputs.into_iter())?
    };
    let grid = operation == Operation::Grid;
    if grid && !paths.is_empty() {
        return Err("方眼に入力画像は不要です".into());
    }
    if !grid && !joining && paths.len() != 1 {
        return Err("入力を１件指定してください".into());
    }
    if opts.exclude.iter().any(|&n| n == 0 || n > paths.len()) {
        return Err("除外番号が範囲外です".into());
    }
    paths = paths
        .into_iter()
        .enumerate()
        .filter_map(|(i, p)| (!opts.exclude.contains(&(i + 1))).then_some(p))
        .collect();
    if opts.seams.keys().any(|&n| n >= paths.len())
        || opts
            .auto_pairs
            .iter()
            .any(|n| *n == 0 || *n >= paths.len() || opts.seams.contains_key(n))
    {
        return Err("区間番号が範囲外です".into());
    }
    if report {
        let pixels = raster::decode(&paths[0], None)?;
        return process::report(&pixels, &opts);
    }
    output::save(operation, PathBuf::from(name.ok_or(HELP)?), paths, opts)
}
