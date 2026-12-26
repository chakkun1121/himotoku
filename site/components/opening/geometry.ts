// 各段階の終わり（ms）。順に、紐がほどける → 左に寄せる → 引き出す（表紙が右へ完全に出る）
// → 軸が左へ完全に出る → 元の大きさに戻す（同時にフェード）。段階は重ならない。
export const T_HOLD = 600;
const T_UNTIE = 1300;
const T_SHIFT = 1850;
const T_PULL = 4000;
const T_LEFT = 4550;
export const T_END = 5050;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeInOut = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2;
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

export interface Layout {
  W: number;
  H: number;
  rw: number;
  clothW: number;
  stickW: number;
  rollL0: number;
  rollTarget: number;
  shiftDx: number;
  pullS: number;
  leftTravel: number;
  tieY: number;
  cordEnd: number;
}

export function layout(W: number, H: number): Layout {
  const rw = Math.min(H / 7.5, W / 4); // 円筒の幅（回転しても一定）
  const clothW = rw * 1.5; // 表紙の幅
  const stickW = 3; // 八双
  const rollL0 = (W - (rw + clothW + stickW)) / 2; // 最初は中央
  const rollTarget = W * 0.05; // 左に寄せた後の円筒の左端
  return {
    W,
    H,
    rw,
    clothW,
    stickW,
    rollL0,
    rollTarget,
    shiftDx: rollTarget - rollL0,
    // 八双が右の外へ出きる量。表紙の左端が画面右端に来るまで動かす（表紙は八双の左）
    pullS: W + clothW + 3 - (rollTarget + rw + 1.5),
    leftTravel: rollTarget + rw * 1.2, // 円筒が左の外へ出きる量
    tieY: H * 0.5, // 紐を八双に結ぶ高さ
    cordEnd: W + 60, // 紐は右端の外まで続く
  };
}

// 時刻 t での配置。描画（render）と検証は、この関数だけを使う
export function geom(t: number, L: Layout) {
  const { W, H, rw, clothW, rollL0, shiftDx, pullS, leftTravel } = L;
  // 紐のほどけ: 5 本の巻きが外側（上下）から順に緩む（1 本 200ms）
  const order = [4, 0, 3, 1, 2];
  const turnP = [0, 1, 2, 3, 4].map((i) => {
    const s = T_HOLD + order.indexOf(i) * 120;
    return seg(t, s, s + 200);
  });
  const grow = turnP.reduce((a, b) => a + b, 0) / turnP.length;

  const sh = easeInOut(seg(t, T_UNTIE, T_SHIFT)); // 左に寄せる
  const m = easeInOut(seg(t, T_SHIFT, T_PULL)); // 引き出す（表紙と八双が右へ）
  const m2 = easeInOut(seg(t, T_PULL, T_LEFT)); // 軸の退場（左へ）
  const pe = easeInOut(seg(t, T_SHIFT, T_SHIFT + 450)); // 回転（表面の流れ）
  const r = easeOut(seg(t, T_LEFT, T_END)); // 元の大きさに戻す

  const baseX = rollL0 + shiftDx * sh;
  const rollX = baseX - leftTravel * m2;
  const stickX = baseX + rw + 1.5 + pullS * m;
  const cw = clamp(stickX - (baseX + rw) - 1.5, 0, clothW); // 表紙は引き出されてから最大幅まで現れる
  const clothLeft = stickX - cw;

  return {
    rollX,
    stickX,
    cw,
    clothLeft,
    grow,
    turnP,
    m,
    m2,
    pe,
    xb: rw * (1 - pe), // 藍（左）と白い紙（右）の境目
    texX: -(rw * 0.9 * pe + rw * 0.5 * m2), // 表面の流れ（左向き）
    daisenX: -(rw / 2) * Math.sin((Math.PI / 2) * pe),
    daisenSX: Math.cos((Math.PI / 2) * pe),
    sc: 0.94 + 0.06 * r,
    tx: (clothLeft - 0.94 * W) * (1 - r), // サイトの右端を表紙の左端に合わせる
    ty: 0.03 * H * (1 - r),
    r,
  };
}
