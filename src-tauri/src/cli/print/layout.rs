use super::{Edit, Options, Result, grid, paper};

pub(super) struct Layout {
    pub rows: usize,
    pub cells: usize,
    pub nx: usize,
    pub ny: usize,
    pub pw: f64,
    pub ph: f64,
    pub band: f64,
    pub overlap: f64,
    pub width: f64,
    pub height: f64,
    pub margin: f64,
    pub scale: f64,
    pub guides: String,
}
impl Layout {
    pub fn new(opts: &Options, e: Edit) -> Result<Self> {
        let sheet = opts.worksheet.is_some();
        let dots = match opts.worksheet.as_deref() {
            Some("dots") => true,
            Some("blank") | None => false,
            _ => return Err("メモ欄は dots または blank を指定してください".into()),
        };
        let (pw, ph) = paper(opts)?;
        if opts.print_scale.is_some() && !sheet && opts.height.is_none() {
            return Err("通常印刷の補正には --height-mm を指定してください".into());
        }
        let correction = opts.print_scale.unwrap_or(1.);
        if sheet && (opts.rows.is_some() || opts.saturation.is_some()) {
            return Err("ワークシートは1段固定です。彩度は --color で指定してください".into());
        }
        if !sheet && (opts.opacity.is_some() || opts.color.is_some()) {
            return Err("--color、--opacity はワークシート専用です".into());
        }
        let rows = opts.rows.unwrap_or(1) as usize;
        if !(1..=32).contains(&rows) {
            return Err("段数は1～32です".into());
        }
        let band = ph / rows as f64;
        let overlap = opts.overlap.unwrap_or(if sheet { 5. } else { 0. }) * correction;
        let height = opts.height.unwrap_or(if sheet { 100. } else { band }) * correction;
        if !(0.0..=band.min(pw) - 1.).contains(&overlap) || !height.is_finite() || height <= 0. {
            return Err("印刷高さまたはのりしろが不正です".into());
        }
        if sheet && height >= ph {
            return Err("画像の高さは用紙の高さより小さくしてください".into());
        }
        let margin = if sheet { (ph - height) / 2. } else { 0. };
        let scale = height / e.h as f64;
        let width = scale * e.w as f64;
        let nx = (width / (pw - overlap)).ceil() as usize;
        let ny = if height <= band + 0.01 {
            1
        } else {
            (height / (band - overlap)).ceil() as usize
        };
        let cells = nx.saturating_mul(ny);
        if !(1..=100000).contains(&cells) {
            return Err("印刷範囲を分けてください".into());
        }

        let guides = grid::guides(dots, correction, margin, pw, ph);
        Ok(Self {
            rows,
            cells,
            nx,
            ny,
            pw,
            ph,
            band,
            overlap,
            width,
            height,
            margin,
            scale,
            guides,
        })
    }
}
