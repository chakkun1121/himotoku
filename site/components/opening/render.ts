import { geom, layout, clamp, seg, T_HOLD } from "./geometry";
import type { createStage } from "./stage";

export function createRenderer(root: HTMLElement, stage: ReturnType<typeof createStage>) {
  const veilL = root.querySelector<HTMLElement>(".veil-l")!;
  const veilR = root.querySelector<HTMLElement>(".veil-r")!;
  const roll = root.querySelector<HTMLElement>(".roll")!;
  const texture = root.querySelector<HTMLElement>(".texture")!;
  const indigo = root.querySelector<HTMLElement>(".indigo")!;
  const cloth = root.querySelector<HTMLElement>(".cloth")!;
  const daisen = root.querySelector<HTMLElement>(".daisen")!;
  const strip = root.querySelector<HTMLElement>(".strip")!;
  const cord = root.querySelector<SVGSVGElement>(".cord")!;
  const cordPaths = Array.from(root.querySelectorAll<SVGPathElement>(".cord-shadow, .cord-braid"));
  const turns = Array.from(root.querySelectorAll<HTMLElement>(".turn"));

  // 画面の大きさは再生中にも変わる（モバイルのアドレスバーの出入り、回転、ウィンドウの変更）。
  // 最初の大きさのままだと、広がった分（主に下）から覆いの外のサイト本体が見えてしまうので、変わるたびに測り直す
  let L = layout(root.clientWidth, root.clientHeight);
  const applyLayout = () => {
    roll.style.width = `${L.rw}px`;
    strip.style.width = `${L.clothW + L.stickW}px`;
    cord.setAttribute("viewBox", `0 0 ${L.W} ${L.H}`);
  };
  applyLayout();

  const render = (t: number) => {
    const g = geom(t, L);
    const { W, clothW, stickW, cordEnd, tieY } = L;

    turns.forEach((el, i) => {
      el.style.opacity = String(1 - g.turnP[i]);
      el.style.transform = `translateX(${(g.turnP[i] * 1.2).toFixed(2)}%)`;
    });

    roll.style.transform = `translate3d(${g.rollX.toFixed(2)}px,0,0)`;
    strip.style.transform = `translate3d(${(g.stickX - clothW).toFixed(2)}px,0,0)`;
    cloth.style.left = `${(clothW - g.cw).toFixed(2)}px`;
    cloth.style.width = `${g.cw.toFixed(2)}px`;

    // 藍の布（左）と白い紙（右）。境目は回転と同じ速さで左へ動く
    indigo.style.width = `${g.xb.toFixed(2)}px`;
    indigo.style.backgroundPosition = `${g.texX.toFixed(2)}px 0, 0 0, 0 0`;
    texture.style.backgroundPositionX = `${g.texX.toFixed(2)}px`;
    daisen.style.transform = `translateX(${g.daisenX.toFixed(2)}px) scaleX(${g.daisenSX.toFixed(4)})`;

    stage.position(g, W);

    // 覆い: 円筒の左と、八双の右だけ。その間と、サイトが出た左の余白は覆う
    veilL.style.width = `${clamp(g.rollX, 0, W).toFixed(2)}px`;
    veilR.style.left = `${clamp(g.stickX + stickW, 0, W).toFixed(2)}px`;

    // 紐: 八双の中ほどに結ばれ、ほどけた分だけ右へ伸びる
    const bx = g.stickX + stickW / 2;
    const endX = bx + (cordEnd - bx) * g.grow;
    const d = `M${bx.toFixed(2)} ${tieY.toFixed(2)} L${endX.toFixed(2)} ${tieY.toFixed(2)}`;
    cordPaths.forEach((p) => p.setAttribute("d", d));
    cord.style.opacity = String(seg(t, T_HOLD, T_HOLD + 100));

    // 軸が出きってから、元の大きさに戻すのと同時にフェード
    root.style.opacity = String(1 - g.r);
  };

  // 大きさが変わったら測り直す（次のフレームの描画から反映）
  const onResize = () => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (w === L.W && h === L.H) return;
    L = layout(w, h);
    applyLayout();
    // スキップ後はサイトを元の位置に戻してあるので、基準だけ測り直す
    stage.measureStage();
  };
  return { render, onResize, daisen };
}

export function waitForLabel(daisen: HTMLElement) {
  const label = daisen.querySelector<HTMLElement>("span")!;
  // 代わりのフォントで解決してしまわないよう、先頭の毛筆の名前だけで読み込みを待つ
  const family = getComputedStyle(label).fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return Promise.race([
    document.fonts.load(`16px "${family}"`, label.textContent ?? ""),
    new Promise((r) => setTimeout(r, 2000)),
  ]);
}
