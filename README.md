# himotoku（ひもとく）

絵巻を右端から読むための縦書きビューワー。Linux 版では同じフォルダーの JPEG・PNG・WebP・GIF・TIFF を自然順に閲覧できます。Rust で原寸展開し、表示範囲のタイルを描画します。Linux では、展開後のサイズが利用可能メモリの 3 分の 1 を超える通常の 8 ビット RGB・RGBA PNG を、原寸のまま一時ファイルに展開します。保存先は `$XDG_CACHE_HOME`（未設定なら `~/.cache`）です。空き容量は幅 × 高さ × 3 バイト（RGBA は 4 バイト）に加えて 256 MiB が必要です。一時ファイルは画像のキャッシュ解放時またはアプリ終了時に消えます。インターレースや EXIF 付きの PNG など、ほかの形式の読み込みと編集結果の書き出しには十分なメモリが必要です。

[Ubuntu・Debian でのインストールと更新](#apt-でのインストールと更新)

## 起動画面の絵を差し替える

Linux 版では `~/.config/com.chakkun1121.himotoku/` に **startup.png** という名前で画像を置き、アプリを再起動します。`XDG_CONFIG_HOME` を指定している場合は、その下の同名フォルダーを使います。再ビルドは不要です。

- `startup.png`、`startup.jpg`、`startup.jpeg`、`startup.webp`、`startup.svg` の順に最初の一枚を読みます。拡張子は小文字にしてください。
- 画像は中央を基準に画面を覆うため、ウィンドウの縦横比に応じて端が切れます。中央には題字とボタンが重なります。
- 画像をフォルダーから移すと、次回起動時に標準の背景へ戻ります。
- 標準では起動背景に画像を使いません。Web 版を自分でビルドする場合は、任意の画像を `public/startup.png` に置き、`packages/ui/viewer.css` の `.himotoku` に `--startup-image: url("/startup.png");` を指定できます。

## 操作

幅が高さの8倍未満の画像は、道具を除く領域に余白を取って全体表示します。8倍以上の絵巻は高さを合わせて右端から表示します。デスクトップ版では右端に開いたファイル名が表示されます。

右端のアイコンにポインターを重ねると機能名が表示されます。デスクトップ版の上から三つは「閉じる」「最大化／元に戻す」「最小化」です。ファイル名やその周囲の余白をドラッグするとウィンドウを移動できます。高さが足りない場合は道具のアイコンをスクロールできます。

「絵巻を開く」またはドロップで画像を選びます。左矢印・空白キーで進み、右矢印で戻ります。

- 単体画像では同じフォルダーの画像を 1、2、10 の順に切り替えます。上ホイールで拡大、下ホイールで縮小します。
- 絵巻では下ホイールで左へ進み、上ホイールで右へ戻ります。
- 二本指のピンチで拡大・縮小します。「設定」→「全体表示」または `0` キーで長い絵巻も両端まで表示できます。
- ドラッグやスワイプで慣性移動、＋／－または Ctrl とホイールで拡大縮小、Home で初期表示に戻ります。右端の「>」で道具を隠し、「<」か Esc で再表示できます。

## 開発

Bun と Rust stable を使用します。Ubuntu の主な依存パッケージは以下です。

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev
bun install
bun test
bun run build
bun run tauri dev
```

この VM では開発パッケージをユーザー領域に展開しています。新しいシェルではビルド前に次を実行してください。

```sh
. "$HOME/.local/share/himotoku-dev/env"
bun run tauri build --debug --no-bundle
./src-tauri/target/debug/himotoku
```

Web 版だけを確認する場合は `bun run dev` で起動します。

- `packages/core` は座標と慣性の計算、バックエンドの型定義を持ちます。
- `packages/ui` の `mount(root, backend)` は表示を組み立て、後片付け用の関数を返します。
- `src/adapters` でブラウザーと Tauri の処理を切り替えます。
- 衡山毛筆フォントは隣接プロジェクト `emakimono/src/assets/fonts` のものを使用しています。

## APT でのインストールと更新

### 初回インストール

Ubuntu・Debian 系の amd64、APT 2.4 以降が対象です。`dpkg --print-architecture` で `amd64` と表示されることを確認してください。`curl` がない場合は先に `sudo apt install curl` を実行します。

署名の検証に使う公開鍵を含む設定ファイルを一度だけ登録します。

```sh
curl -fsSL https://himotoku.chakkun1121.com/himotoku.sources -o himotoku.sources
sudo install -m 0644 himotoku.sources /etc/apt/sources.list.d/himotoku.sources
sudo apt update
sudo apt install himotoku
```

公開鍵のフィンガープリントは `EFCE F87F CA60 055A DD66 EF27 72CD F154 C2AE A947` です。

アプリ一覧の「ひもとく」から起動できます。端末から画像を開く場合は `himotoku "/画像のパス/第一巻.png"` のように指定します。

### 手動インストール版から移行する場合

以前に `./scripts/install-linux.sh` で入れた場合は、APT 版をインストールして `/usr/bin/himotoku` が起動することを確認してから、古い実行ファイルとアプリ一覧の登録を退避します。画像や設定はそのまま残ります。

```sh
desktop="${XDG_DATA_HOME:-$HOME/.local/share}/applications/com.chakkun1121.himotoku.desktop"
if [ -x /usr/bin/himotoku ]; then
  backup=$(mktemp -d "$HOME/himotoku-backup.XXXXXX") && {
    [ ! -f "$HOME/.local/bin/himotoku" ] || mv "$HOME/.local/bin/himotoku" "$backup/"
    [ ! -f "$desktop" ] || mv "$desktop" "$backup/"
    echo "退避先 $backup"
    hash -r
  }
fi
command -v himotoku
```

最後に `/usr/bin/himotoku` と表示されれば切り替え完了です。必要に応じてファイルアプリの「別のアプリで開く」で「ひもとく」を選び直してください。

### 更新

通常の `sudo apt update` と `sudo apt upgrade` で更新されます。ひもとくだけ更新する場合は以下を実行します。

```sh
sudo apt update
sudo apt install --only-upgrade himotoku
apt-cache policy himotoku
```

## Linux へのユーザー単位のインストール

上記のビルド環境と `desktop-file-utils` を用意し、`./scripts/install-linux.sh` を実行します。リリース版を `~/.local/bin/himotoku` に置き、必要な場合だけシェルに PATH を設定します。新しく端末を開くと次のように使えます。

```sh
himotoku
himotoku "目無経 第一巻.png"
himotoku /home/ubuntu/Pictures/scroll.jpg
```

ファイルアプリでは画像を右クリックし、「別のアプリで開く」から「ひもとく (himotoku)」を選びます。既定のアプリは変更しません。

## 連結と編集

Linux 版の「連結」で「並べる」を選ぶと、フォルダーの画像を自然順で右から左へ仮想連結します。「重なり補正」は縮小した画像で相関を調べ、全解像度での再検索は行いません。「編集」の継ぎ目番号は右から数えます。重なり幅と上下差を画素単位で指定して「補正適用」を押してください。上下のずれで生じた余白は切り抜きで調整できます。

「二点水平」は画像の水平にしたい線の両端を選びます。「編集」から「範囲指定」を選んでドラッグすると、選んだ部分を切り抜きます。「編集」の「範囲を書き出す」では表示を変えずに選択部分だけを保存できます。編集結果はメモリ内のプレビューで、画像を切り替えると破棄されます。「保存」で形式ボタンを押すと PNG、WebP、JPEG、非圧縮 TIFF の順に切り替わります。連結後の「全体保存」で一枚に結合します。既存ファイルは上書きしません。WebP は一辺 16,383 px までです。

## IIIF と印刷

[IIIF 公式ロゴ](https://iiif.io/get-involved/outreach-materials/) のボタンから Presentation 2・3 の目録または Image API の info.json を指定します。Linux では引数でも開けます。

```sh
himotoku 'https://emuseum.nich.go.jp/iiifapi/100958000/manifest.json'
```

画像は WebView から直接取得するため配信元の CORS 設定が必要です。デスクトップ版は Chrome 互換の UA に himotoku とバージョンを併記します。複数の画像サービスは目録の順に右から左へ並べ、先頭の高さに合わせます。「原寸保存」は PNG に結合します。高さが異なる画像はリサイズされます。

「印刷」では A4／A3、向き、段数、のりしろ、印刷時の高さを指定します。既存 Astro サイトの分割アルゴリズムを `packages/core/printing.ts` に切り出しています。PDF は右端から順に生成し、各領域は最大 300 dpi で画像化します。

## 配布用のビルド

### Linux

`bun run build:deb` で `src-tauri/target/release/bundle/deb/` にパッケージを作成します。`.deb` は実行ファイルを `/usr/bin` に配置し、画像の「別のアプリで開く」に登録します。ユーザー単位で同じビルドを使う場合は `./scripts/install-linux.sh --from-release` を実行します。両方インストールすると通常はユーザー版が優先されます。

`dpkg-dev` のある環境で `./scripts/apt-index.sh` を実行すると、`artifacts/apt/` にパッケージと APT 用索引を作ります。GitHub Actions は専用の ASCII 形式の秘密鍵を Secret `APT_SIGNING_KEY` から受け取り、`scripts/sign-apt.sh` で署名した InRelease とパッケージを同じリリースに公開します。

### PWA

`bun run build:pwa` の直後に `dist/` 全体を HTTPS または localhost で配信します。他のビルドを行うと dist は再生成されます。初回のキャッシュ完了後はローカル画像をオフラインでも閲覧できます。IIIF 配信元への接続には通信が必要です。

デスクトップの File Handling API 対応ブラウザーで PWA をインストールすると、OS の「このアプリで開く」から JPEG・PNG・WebP・GIF を渡せます。初回にファイルへのアクセス許可が求められる場合があります。既定の画像アプリは変更しません。フォルダー内のほかの画像を見るには一緒に選択してください。

ファイル選択やドロップで複数枚を指定すると、選択した画像の間を自然順に移動できます。大きな非インターレースの 8 ビット RGB・RGBA PNG は対応ブラウザーで行ごとに展開し、タイルに分けます。それ以外はブラウザーの画像形式やサイズの制限を受けます。フォルダー自動取得、重なり補正、原寸の編集書き出しにはデスクトップ版を使います。

### Android

JDK、Android SDK・NDK、Rustup を用意し、`JAVA_HOME`、`ANDROID_HOME`、`NDK_HOME` を設定します。SDK と NDK は利用規約を確認し同意した環境で使用してください。`bun run build:android` は Tauri の Android プロジェクトを初期化し、ARM64 のデバッグ用 APK を `artifacts/` に出力します。画像処理は Web 版と同じ方式です。

## GitHub での配布

開発ブランチは `dev` です。`main` に変更を反映すると [GitHub Actions](https://github.com/chakkun1121/himotoku/actions/workflows/release.yml) がビルドとテストを実行します。すべて成功すると [Releases](https://github.com/chakkun1121/himotoku/releases) に `v0.1.1` のようなバージョンタグで Linux amd64 の deb、PWA の ZIP、Android ARM64 のデバッグ APK、照合用の SHA256SUMS を公開します。デバッグ APK は動作確認用で、ビルド間で署名鍵の継続性は保証されません。

[ブラウザーで開く](https://himotoku.chakkun1121.com/)

PWA のテストとビルドが成功した時点で、ほかのプラットフォームを待たずに配布用 ZIP の内容を GitHub Pages に反映します。公開元は `main` で、GitHub Actions の `github-pages` 環境からデプロイします。ソースの変更は `dev` で行ってください。

### スマートフォンで開く

Android 版は起動時に横向きになり、端末を反対側に傾けると上下が入れ替わります。ファイルアプリで画像を選び、「アプリで開く」または「共有」からひもとくを選択します。複数枚の場合は「共有」を使います。対象は JPEG・PNG・WebP・GIF です。Android プロジェクト生成時に Python 3.9 以降で受信設定を適用します。

インストールした PWA は対応ブラウザーで横向き表示を要求します。Android の対応ブラウザーでは共有先にひもとくが表示されます。OS、ブラウザー、画面サイズ、分割画面などにより向きの指定やファイルの受け取りが制限される場合があります。
