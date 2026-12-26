import { T_END, clamp } from "./geometry";
import { createStage } from "./stage";
import { createRenderer, waitForLabel } from "./render";

const SEEN_KEY = "emaki-opening-seen";
const SKIP_MS = 350;

const markSeen = () => {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* 保存できなくても表示は進める */
  }
};

export function play(root: HTMLElement) {
  const stage = createStage(root);
  const { render, onResize, daisen } = createRenderer(root, stage);
  let done = false;
  let raf = 0;
  let t0 = 0;
  let ready = false;
  let skipAt: number | null = null;

  const onSkip = () => {
    if (skipAt !== null) return;
    skipAt = performance.now();
    // スキップしたらサイトはすぐ元の位置・大きさに戻し、覆いだけをフェードさせる
    stage.reset();
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    onSkip();
  };
  const onTouchMove = (e: TouchEvent) => e.preventDefault();
  const events = new AbortController();
  const opts: AddEventListenerOptions = { passive: false, signal: events.signal };

  const resizeObserver = new ResizeObserver(onResize);

  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    events.abort();
    markSeen();
    stage.unwrapSite();
    document.documentElement.classList.remove("emaki-opening");
    root.remove();
  };

  const loop = (now: number) => {
    if (skipAt !== null) {
      const f = clamp((now - skipAt) / SKIP_MS);
      root.style.opacity = String(1 - f);
      if (f >= 1) return finish();
    } else if (!ready) {
      render(0);
    } else {
      const t = now - t0;
      if (t >= T_END) return finish();
      render(Math.max(0, t));
    }
    raf = requestAnimationFrame(loop);
  };

  // 再生を始めた時点で記録する（途中で再読み込みしても二度目は出ない）
  markSeen();

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return;
  }

  resizeObserver.observe(root);
  window.addEventListener("wheel", onWheel, opts);
  window.addEventListener("touchmove", onTouchMove, opts);
  window.addEventListener("pointerdown", onSkip, opts);
  window.addEventListener("keydown", onSkip, opts);

  stage.wrapSite();
  render(0);
  raf = requestAnimationFrame(loop);

  // 題簽の毛筆が読み込まれてから文字を出して再生を始める（遅いときは 2 秒で諦めて進める）
  const start = () => {
    if (ready) return;
    ready = true;
    root.classList.add("ready");
    // フェードインの分（0.3 秒）だけ待ってから時間を進める
    t0 = performance.now() + 300;
  };
  waitForLabel(daisen).then(start, start);
}
