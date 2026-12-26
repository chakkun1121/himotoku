// Desktop batch commands run before Tauri creates a WebView or connects to a display.
mod iiif;
mod options;
mod print;
mod process;
mod surface;
use crate::{align::Matcher, edit, gallery::supported, raster};
use options::Options;
use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};
use surface::Surface;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const HELP: &str = "himotoku [画像 ... | IIIF-URL]
himotoku -d 出力.png IIIF-URL        全画像を原寸で右から左へ保存
himotoku -j 出力.png 画像 ...    重なり補正して連結
himotoku --concat 出力.png 画像 ...  補正なしで並べる
himotoku --print-grid 方眼.pdf [--paper A4]  印刷補正用の10cm方眼を保存
himotoku --edit 出力 画像 [設定]    範囲と形式を指定して保存
himotoku --auto-trim 出力 画像     傾きと余白を自動補正
himotoku --detect-trim 画像        補正候補を JSON で確認
himotoku --info 画像 ...           画像情報とメタデータを JSON で表示
himotoku --measure X,Y,X2,Y2 画像 [--px-per-cm 数値]   距離を JSON で表示
保存形式は png、jpg、webp、bmp、tiff、btf、jp2、j2k、jxl、pdf。設定は出力名の後に指定します。
  --auto-trim | --rotate 度 | --level X,Y,X2,Y2
  --lossless | --lossy [--quality 1～100]   JPEG 2000・JPEG XL は既定で可逆
  --crop X,Y,幅,高さ   --ratio 横:縦   --quality 1～100 (JPEG/WebP)
  --calibrate X,Y,X2,Y2   この二点を１㎝とする（測定用）
  --auto-pair 区間   --concat で指定した区間だけ自動補正
  --exclude 番号,番号   --seam 区間,重なり幅,上下差 (連結時、右から1始まり)
  --paper A4|A3|B4|B5|A4P|A3P|B4P|B5P|幅x高さ   --rows 段数   --overlap-mm のりしろ   --height-mm 高さ
  --measured-mm 実測値 または --print-scale 補正率（%）   実寸印刷・ワークシート用
  --worksheet dots|blank [--color mono|color] [--opacity 10～100]
  --brightness 50～150 --contrast 20～250 --saturation 0～200（通常印刷のみ）
-j は --join、-d は --download と同じです。ファイル名は自然順。* と ? に対応。既存ファイルは上書きしません。";

pub use args::{expand, handled};
use run::run;
#[derive(Clone, Copy, PartialEq)]
enum Operation {
    Grid,
    Download,
    Join,
    Concat,
    Edit,
    Report,
}
impl Operation {
    fn joins(self) -> bool {
        matches!(self, Self::Join | Self::Concat)
    }
}
mod args;
mod join;
mod output;
mod run;
#[cfg(test)]
mod tests;
