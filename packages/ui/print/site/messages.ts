// From emakimono/src/i18n/split/ja.ts via scripts/sync-print.mjs
const ja = {
  tabPrint: "通常分割印刷",
  tabWorksheet: "調査用ワークシート",
  paperSize: "用紙サイズ",
  orientation: "用紙の向き",
  landscape: "横",
  portrait: "縦",
  customSize: "カスタムサイズ",
  // 長さの単位 u は日本語版では常に "mm"（英語版は inch に切り替えられる）
  unitSwitch: "単位",
  customWidth: (u: string) => `幅（${u}）`,
  customHeight: (u: string) => `高さ（${u}）`,
  customHint: (min: number, max: number, u: string) =>
    `${min}${u}以上${max}${u}以下で指定します。幅が高さより大きければ横向きになります。`,
  rows: "段数",
  rowsHelp: "1枚の紙を何段に分けて印刷するか指定します。",
  rowsOption: (n: number) => `${n}段`,
  rowHeight: (h: string, u: string) => `現在の設定での1段の高さ: ${h} ${u}`,
  sizeMode: "印刷サイズモード",
  sizeFit: "段の高さに合わせる（自動縮尺）",
  sizeReal: "実寸大を指定する",
  realHeight: (u: string) => `作品の実際の高さ（${u}）`,
  scaleOffset: "サイズ微調整 （%）",
  applyFilter: "画像を補正する",
  brightness: "明るさ",
  contrast: "コントラスト",
  saturate: "彩度",
  overlap: (u: string) => `のりしろ幅 （${u}）`,

  // ワークシート設定
  wsFixed: (image: number, memo: number, u: string) =>
    `※固定構成: 定形の用紙は横向き / 画像の高さ${image}${u}固定 / 上下${memo}${u}メモ領域`,
  wsImage: "画像の表現",
  wsColor: "カラー",
  wsMono: "白黒（モノクロ）",
  wsTone: "画像のトーン・書き込み調整",
  wsBrightness: "明るさ（全体）",
  wsContrast: "コントラスト（線の明瞭化）",
  wsStandard: "標準",
  wsOpacity: "鉛筆書き込み用の薄さ（透明度）",
  wsOpacityTip:
    "【状態不良時のおすすめ】まず上のコントラストを150%〜200%に上げて細い線をハッキリ浮かせてから、このスライダーを50%〜70%に下げると、「線はよく見えるのに全体は淡くて鉛筆メモの邪魔にならない」という絶妙なワークシートに仕上がります。",
  wsMemo: "上下メモ欄のスタイル",
  wsMemoBlank: "無地（余白）",
  wsMemoDots: (gap: number, u: string) => `等間隔の点（${gap}${u}ドット方眼）`,
}
export const useSplitMessages=()=>ja
