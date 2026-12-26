import { editTools, editDrawers } from '../editor-view'
import { textBox } from '../controls'
import { type BackendAdapter } from '../../core'

export function renderShell(root: HTMLElement, backend: BackendAdapter) {
  root.classList.add('himotoku')
  root.innerHTML = `
    <canvas aria-label="絵巻物"></canvas>
    <canvas class="preview" hidden aria-hidden="true"></canvas>
    <div class="navigation" hidden>
      <div class="minimap" tabindex="0" role="slider" aria-label="絵巻のミニマップ" hidden><div class="map-image"><canvas></canvas><i></i></div></div>
      <div class="scrollbar" tabindex="0" role="slider" aria-label="絵巻のスクロールバー" hidden><i></i></div>
    </div>
    <section class="cover">
      <div class="title-block">
      <h1>ひもとく</h1>
      <button class="open"><span>開く</span></button>
      <small>ここに画像をドロップ</small>
      </div>
      <div class="recent-preview" aria-label="最近開いた画像" hidden></div>
    </section>
    <small class="build-label"></small>
    <div class="tools">
    <button class="toggle" aria-expanded="true" aria-label="道具を隠す"><span>&gt;</span></button>
    <nav aria-label="道具">
      <div class="window-controls" hidden>
        <button class="close"><span>閉じる</span></button>
        <button class="maximize"><span>最大化</span></button>
        <button class="minimize"><span>最小化</span></button>
      </div>
      <div class="actions">
      <button class="open"><span>開く</span></button>
      <button class="fullscreen" aria-pressed="false"><span>全画面表示</span></button>
      <button class="next" hidden><span>次へ</span></button>
      <button class="prev" hidden><span>前へ</span></button>
      <button class="reset"><span>巻頭へ</span></button>
      <button class="imageInfo"><span>画像情報</span></button>
      ${editTools}
      <button class="settings" aria-expanded="false"><span>設定</span></button>
      <button class="theme"><span>夜咄</span></button>
      <button class="help" aria-keyshortcuts="F1"><span>手引き</span></button>
      </div>
      <div class="window-grip" hidden>ひもとく</div>
      <div class="tool-hint" aria-hidden="true" hidden></div>
    </nav>
    </div>
    ${editDrawers}
    <section class="options" aria-label="設定" hidden>
      <header><button class="back"><span>戻る</span></button><h2>設定</h2></header>
      <div class="settings-body">
        <section>
          <h3>絵巻の表示</h3>
          <label><input type="checkbox" class="show-progress">左下の進行率</label>
          <label><input type="checkbox" class="show-minimap">ミニマップ</label>
          <label><input type="checkbox" class="show-scrollbar">スクロールバー</label>
          <small>絵巻物モードのときに表示します。</small>
        </section>
        <section>
          <h3>絵巻の判定</h3>
          <div>${textBox('threshold', '横幅と高さの比', 'decimal', 8)}
          <button class="apply"><span>適用</span></button></div>
        </section>
        <section><h3>操作</h3>
          ${backend.appLink ? '<label><input type="checkbox" class="prefer-app">リンクをアプリで開く</label>' : ''}
          <button class="shortcuts" aria-keyshortcuts="?"><span>ショートカット一覧</span></button></section>
        <section>
          <h3>画像キャッシュ</h3>
          <button class="clear-cache"><span>画像キャッシュを消去</span></button>
          <small class="cache-status" role="status">履歴とサムネイルは残ります。</small>
        </section>
        ${
          backend.join
            ? ''
            : `<section class="desktop-tools">
          <h3>デスクトップ版の機能</h3>
          <button class="pc-only"><span>コマンドライン</span></button>
          <button class="pc-only"><span>ExifTool 連携</span></button>
        </section>`
        }
        <small class="build-label"></small>
      </div>
    </section>
    <div class="loading" role="status" hidden></div>
    <output></output>
    <button class="iiif-credit" aria-haspopup="dialog" hidden><span>出典</span></button>
    <div role="alert"></div>`
}
