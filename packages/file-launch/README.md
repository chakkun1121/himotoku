# ファイル起動と共有

`platform(isTauri())` は `desktop`、`android`、`web` を返します。アプリの読み込み関数とデスクトップ側の購読処理を `listenForFiles` に渡します。返り値を await すると、画面を破棄する際の解除関数が得られます。

```ts
const dispose = await listenForFiles({
  platform: platform(isTauri()),
  open: load => showWithProgress(load),
  files: files => openSelection(files),
  desktop: open => listen('image-dropped', () => open(loadNativeSelection))
})
```

`open` は読み込み開始・終了や例外表示を担当し、その内側で `load()` を呼びます。ブラウザーと Android では `files` に複数の File が届きます。デスクトップではアプリ固有のネイティブ参照を使えます。コマンドライン起動時の引数処理と URL の解釈は呼び出し側で行います。

- `public/manifest.webmanifest` の `file_handlers[0].accept` と `orientation` が Android の登録元です。Tauri Android 初期化後に `python3 packages/file-launch/android.py` を実行します。生成先の MainActivity を置き換えるため、既存のカスタマイズがある場合はテンプレートへ移します。
- PWA の共有には `share_target` と `share-worker.js` を使います。`scripts/pwa.ts` のように許可形式の配列 `acceptedTypes` を定義してワーカーに含めます。共有先はスコープ直下の `share`、フォームのファイル欄は `images` です。共有したファイルはメモリ内に最大60秒だけ保持し、一度受け取ると破棄します。
