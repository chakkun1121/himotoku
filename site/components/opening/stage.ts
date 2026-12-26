import type { geom } from "./geometry";

export function createStage(root: HTMLElement) {
  // サイト本体を 1 つの箱にまとめて縮める（各要素ごとに変形すると基準点がずれるため）
  let stage: HTMLElement | null = null;
  let stageOx = 0;
  let stageOy = 0;
  // 変形前のサイトの右上を測る（縮めて引き出すときの基準）
  const measureStage = () => {
    const s = stage;
    if (!s) return;
    const prev = s.style.transform;
    s.style.transform = "";
    const rect = s.getBoundingClientRect();
    stageOx = rect.right;
    stageOy = rect.top;
    s.style.transform = prev;
  };
  const wrapSite = () => {
    const keep = (el: Element) => el === root || el.id === "scroll-guide" || el.tagName === "SCRIPT";
    const kids = Array.from(document.body.children).filter((el) => !keep(el));
    if (kids.length === 0) return;
    const s = document.createElement("div");
    s.id = "opening-stage";
    // 縦書きなのでサイトの箱は画面より横に長く、右端が先頭。右上を基点にする
    s.style.transformOrigin = "100% 0";
    document.body.insertBefore(s, kids[0]);
    kids.forEach((k) => s.appendChild(k));
    stage = s;
    // 変形前の右上の位置を覚え、サイトの先頭（右端）を表紙の左端に合わせる
    measureStage();
  };
  const unwrapSite = () => {
    const s = stage;
    if (!s) return;
    while (s.firstChild) s.parentNode?.insertBefore(s.firstChild, s);
    s.remove();
    stage = null;
  };

  const reset = () => {
    if (stage) stage.style.transform = "";
  };
  const position = (g: ReturnType<typeof geom>, W: number) => {
    // サイト本体: 右端を表紙の左端に合わせて本紙の範囲（94%）に縮めて引き出し、最後に元へ戻す
    if (stage) {
      stage.style.transform =
        `translate(${(g.tx + g.sc * W - stageOx).toFixed(2)}px, ${(g.ty - stageOy).toFixed(2)}px) scale(${g.sc.toFixed(4)})`;
    }
  };
  return { wrapSite, unwrapSite, measureStage, position, reset };
}
