# ひもとくの開発

[README](../README.md) ・ [設計仕様](SPEC.md) ・ [配布版のインストール](INSTALL.md)

リポジトリ直下で作業します。必要に応じて `dev` から作業ブランチを切り、履歴を直線に保って取り込みます。変更は `dev` にまとめ、push 前にローカルで検証します。

## 環境構築

Bun と Rust stable を使用します。Ubuntu の主な依存パッケージは以下です。

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev
bun install
bun test
bun run build
bun run tauri dev
```

プロジェクト専用の VM では開発パッケージをユーザー領域に展開しています。新しいシェルではビルド前に次を実行してください。

```sh
. "$HOME/.local/share/himotoku-dev/env"
bun run tauri build --debug --no-bundle
./src-tauri/target/debug/himotoku
```

Web 版だけを確認する場合は `bun run dev` で起動します。

- `packages/core` は座標と慣性の計算、バックエンドの型定義を持ちます。
- `packages/ui` の `mount(root, backend)` は表示を組み立て、後片付け用の関数を返します。
- `src/adapters` でブラウザーと Tauri の処理を切り替えます。
- 衡山毛筆フォントは隣接プロジェクト `emakimono/src/assets/fonts` のものを使用しています。WebKitGTK 用の句読点と長音符は同書体の縦書き字形です。元フォントを更新するときは `uv run --with fonttools python scripts/vertical-mark.py` で再生成します。

## テスト

`bun install --frozen-lockfile` で依存関係を用意してから実行します。

- `bun test` で画像の操作や配布処理などの共通ロジックを確認します。
- `bun run components` で部品見本を開きます。Vite でアプリと同じ TypeScript と CSS を直接読み込みます。縦横比、スライダー、数値欄、URL 欄、ボタンを個別に選び、夜間配色でも確認できます。`tests/components/gallery.ts` の `stories` に表示用 HTML と必要な初期化関数を追加できます。
- `bun run test:components` で部品単位の Chrome 操作テストを実行します。縦横比のダイアログはスマホ縦・横と PC の画面サイズで確認します。
- `bun run test:browser` で PWA をビルドし、一時的なローカルサーバーと画面付きの Google Chrome で操作を確認します。Node.js 22 以降と Chrome が必要です。起動済みのテスト用 Chrome に接続する場合は、環境変数 `HIMOTOKU_CDP_URL` に接続先を指定します。
- デスクトップ版の起動確認は `bun run build` の後に `node scripts/check-desktop.mjs --debug` を実行します。Linux は `xvfb` と `xauth` が必要です。通常版とベータ版の CI ではビルド済みの画面を使い、リリース設定で同じ検査を行います。配布アプリに自動操作は入りません。
- `cargo test --release --locked --lib --manifest-path src-tauri/Cargo.toml` で Rust の画像処理やメモリ管理を確認します。
- `python3 tests/android_manifest.py` で Android の設定生成を確認します。
- Android 17 の操作試験は Linux/KVM 上で実行します。Android SDK にエミュレーターと `system-images;android-37.0;google_apis;x86_64` を用意し、`bash tests/android-vm.sh path/to/test.apk` に x86_64 用 APK を渡します。操作試験の対象は [設計仕様の第5節](SPEC.md) を参照してください。

### 色変換とメタデータ

`src-tauri/src/color.rs` と `packages/archive/src/` を共有します。変更時は WebAssembly を再生成し、生成物もコミットします。Pillow と ExifTool がある環境では、次のテストで ExifTool を使う場合と使わない場合を両方確認できます。最後の引数に Adobe RGB などの RGB ICC ファイルを追加すれば、LittleCMS の変換値とも比較できます。

```sh
rustup target add wasm32-wasip1
packages/archive/build-wasm.sh
cargo build --locked --manifest-path src-tauri/Cargo.toml
python3 tests/archive_export.py src-tauri/target/debug/himotoku
```

## 配布用のビルド

### Linux

`bun run build:linux` で実行環境の CPU 向けに deb と AppImage の両方を作成します。`bun run build:deb` で `src-tauri/target/release/bundle/deb/` にパッケージを作成します。`.deb` は実行ファイルを `/usr/bin` に配置し、画像の「別のアプリで開く」に登録します。ユーザー単位で同じビルドを使う場合は `./scripts/install-linux.sh --from-release` を実行します。両方インストールすると通常はユーザー版が優先されます。

`dpkg-dev` のある環境で `./scripts/apt-index.sh` を実行すると、`artifacts/apt/` にパッケージと APT 用索引を作ります。GitHub Actions は専用の ASCII 形式の秘密鍵を Secret `APT_SIGNING_KEY` から受け取り、`scripts/sign-apt.sh` で署名した InRelease とパッケージを同じリリースに公開します。

#### Linux へのユーザー単位のインストール

上記のビルド環境と `desktop-file-utils` を用意し、`./scripts/install-linux.sh` を実行します。リリース版を `~/.local/bin/himotoku` に置き、必要な場合だけシェルに PATH を設定します。新しく端末を開くと次のように使えます。

```sh
himotoku
himotoku "目無経 第一巻.png"
himotoku /home/ubuntu/Pictures/scroll.jpg
```

ファイルアプリでは画像を右クリックし、「別のアプリで開く」から「ひもとく (himotoku)」を選びます。既定のアプリは変更しません。

### Windows

[正式版を出す前の Windows VM テスト](WINDOWS-TEST.md)

Windows のセットアップ、起動、削除は `windows-setup/` の Rust プログラムが担当します。`setup.rc` は縦書きのダイアログです。導入と削除の確認時だけ、毛筆フォントをメモリから読み込みます。表示文字を変更したら `uv run --with fonttools python scripts/setup-font.py` で `windows-setup/setup.ttf` を再生成します。側面の画像は `node scripts/installer-art.mjs` で再生成できます。

Windows で Visual Studio の C++ デスクトップ開発環境、WebView2、Rust MSVC、Bun、Node.js と PowerShell 7 を用意し、`bun install --frozen-lockfile` と `./scripts/windows.ps1` を実行します。`bun run build:windows` は本体のみを生成します。スクリプトは続けて起動用の EXE と本体をセットアップに埋め込み、`artifacts/` に配布ファイルを作ります。バージョン・配布種別・拡張子は Tauri の設定を共有します。

GitHub ホストランナーでのみインストール試験を行います。両 CPU で無人導入、設定の維持、上書き、コマンドの終了コード、シェル登録、アンインストールを検査します。`tests/windows-migration.ps1` では旧形式の登録情報と空白を含むパスを使い、削除後に利用者のファイルが残ることを確認します。

Wine ではテスト専用の初期化済み `WINEPREFIX` を指定して `xvfb-run -a bash tests/windows-dialog.sh /path/to/setup.exe himotoku-beta` を実行します。通常版では末尾を `himotoku` にします。xdotool で Enter・Esc・中止・設定と履歴を残す削除・消す削除を検証します。

### macOS

通常版とベータ版の Actions は Rust の版と Cargo の依存関係を基に、ホスト用ツールと Apple Silicon・Intel 用のコンパイル結果をキャッシュします。初回は両方をビルドします。アプリ本体の結合、署名と検証は毎回実行します。macOS だけの確認には手動実行の `check-macos.yml` を使います。

macOS で Xcode のコマンドラインツール、Rustup、Bun を用意し、リポジトリ直下で以下を実行します。

```sh
bun install --frozen-lockfile
bun run build:macos
```

`artifacts/himotoku-macos-universal.zip` にアプリを格納します。開発用のアドホック署名で、Apple の Developer ID 署名と公証はありません。ダウンロードしたアプリは macOS のセキュリティ設定により起動できない場合があります。

### IIIF 用 Chrome 拡張機能

[導入手順と対象範囲](../extension/README.md)に沿って試せます。Actions では版番号を設定した後に `node scripts/extension.mjs` を実行します。通常版は `artifacts/himotoku-iiif.zip`、ベータ版は `artifacts/himotoku-beta-vX.Y.Z-beta.N-iiif.zip` です。Chrome の数値版番号の四番目にベータ番号を入れ、表示用の `version_name` に元の版番号を残します。

`bun test tests/extension.test.ts` は両方の ZIP をメモリ上で展開し、権限、転送条件、通常版とベータ版の起動先を確認します。`node tests/extension-browser.mjs` は作成した ZIP をテスト専用の Chromium に読み込み、複数の配信元からの転送と原文表示を検証します。通信はテスト内で完結します。必要に応じて環境変数 `CHROME_FOR_TESTING` に Chrome for Testing の実行ファイルを指定します。

ベータ版の拡張機能は検証後すぐに配布します。起動先の `/app-beta/` は次回の Pages 公開まで前回の配信内容です。

### PWA

ベータ版は `bun run build:pwa-beta` で `dist/app-beta/` に生成できます。通常版と一緒に確認するときは `bun run build:pwa` の後に実行します。インストール先、サービスワーカー、キャッシュは通常版と分かれます。`dev` ではビルド結果を Actions の `web-preview` に30日間保存します。Pages は `main` の公開時に、最新の成功したベータ版の成果物があれば `/app-beta/` に含めます。

`bun run build:pwa` の直後に `dist/` 全体を HTTPS または localhost で配信します。他のビルドを行うと dist は再生成されます。初回のキャッシュ完了後はローカル画像をオフラインでも閲覧できます。IIIF 配信元への接続には通信が必要です。

### Android

JDK、Android SDK・NDK、Python 3.9 以降、Rustup を用意し、`JAVA_HOME`、`ANDROID_HOME`、`NDK_HOME` を設定します。SDK と NDK は利用規約を確認し同意した環境で使用してください。`bun run build:android` は Tauri の Android プロジェクトを初期化し、ARM64 のデバッグ用 APK を `artifacts/` に出力します。PNG の読み込みには Linux と共通の Rust 処理を使います。

## GitHub での配布

開発ブランチは `dev` です。`main` に変更を反映すると [GitHub Actions](https://github.com/chakkun1121/himotoku/actions/workflows/release.yml) がビルドとテストを実行します。すべて成功すると [Releases](https://github.com/chakkun1121/himotoku/releases) に `v0.1.1` のようなバージョンタグで Linux amd64・arm64 の deb と AppImage、install.sh、Windows x64・ARM64 のインストーラーと共通の WinGet 用 ZIP、macOS Universal 版、Android ARM64 のデバッグ APK、署名付きの SHA256SUMS を公開します。配布 APK は通常版もベータ版も GitHub Actions 内でビルドし、専用の固定鍵で署名します。開発 VM の起動や、push する PC への鍵の配置は不要です。

`scripts/sign-android.sh` は署名ステップだけに渡される Secret `ANDROID_SIGNING_BUNDLE` を一時ディレクトリで展開し、終了時に削除します。復旧に備え、鍵とパスワードのバックアップはリポジトリ外で安全に保管してください。Secret の形式は1行目がパスワード、2行目が別名 `himotoku` の PKCS#12 を Base64 化した値です。再生成すると既存ユーザーが上書きできなくなります。署名後に証明書の SHA-256 と `versionCode`（1000000 + 各配布ワークフローの実行番号）を照合します。ワークフローを作り直すときも公開済みの番号を下回らないようにしてください。

[説明](https://himotoku.chakkun1121.com/) ・ [ブラウザーで開く](https://himotoku.chakkun1121.com/app/) ・ [ダウンロード](https://himotoku.chakkun1121.com/download/)

配布ファイルが揃ってから、正式版の版番号でリンクを生成した `dist/` を GitHub Pages に反映します。サービスワーカーは画面とアプリの資材をキャッシュから読み込みます。新しい一式の取得と検証に成功すると次回の起動で切り替わります。作業中の画像を自動で再読み込みしません。PWA は GitHub Pages のみで配信します。公開元は `main` で、GitHub Actions の `github-pages` 環境からデプロイします。ソースの変更は `dev` で行ってください。

### 版番号の決め方

前回の正式版以降のコミットがすべて `fix: 修正内容` または `fix(対象): 修正内容` なら、パッチを上げます（例 `v0.2.0` → `v0.2.1`）。新機能や仕様変更などを含むときはマイナーを上げます（例 `v0.2.1` → `v0.3.0`）。メジャーは明示的に指定した場合だけ変更します。予定の正式版は `node scripts/release-version.mjs` で確認できます。

### ベータ版を公開する

`dev` への push で[ベータ版のワークフロー](../.github/workflows/beta.yml) が動きます。テストと全環境のビルドが成功すると、GitHub Releases のプレリリースと APT の `himotoku-beta` を更新します。連続した push は順番に処理し、各 push の最終コミットごとに1版を公開します。

次の通常版が `0.4.0` の場合、ベータ版の表示と APT の番号は `0.4.0~beta.1`、`0.4.0~beta.2` の順です。Git タグとファイル名は `v0.4.0-beta.1` の形式です。GitHub では Linux amd64・arm64 の AppImage、Windows x64・ARM64 のインストーラーとポータブル版、macOS Universal 版、Android ARM64 のデバッグ APK を配布します。通常版の公開と GitHub Pages の更新は `main` で行います。

## 案内サイトとヘルプ

`bun run build:pwa` はビューワーを Vite で、トップ・ダウンロード・手引きを Astro で生成し、配信用の `dist/` にまとめます。手引きは `site/pages/help/` に Markdown を追加します。`view.md` をひな形にし、ファイル名を記事の URL、`title` を見出し、`description` を目次の説明、`order` を表示順に使います。目次とオフライン用のキャッシュには自動で加わります。

日本語の組版は姉妹サイト「紐解く絵巻物」の `global.css` と `ja.css`、初回の演出は `OpeningScroll.astro` を移植しています。移植元は `0f56f4c0` です。両リポジトリは独立してビルドできます。作例は `docs/screenshots/` で README と共用し、`site/components/Example.astro` と README に所蔵先と画像の出典を明記します。

## WinGet 公式カタログへの提出

正式版は `main` の `release.yml` が公開後に `winget-submit.yml` を呼び出します。`dev` の `beta.yml` はマニフェストの検証と配布までを行います。ベータ版の Microsoft への提出は版番号を指定して手動で行います。対象版の ZIP から YAML を3つ取り出し、x64 と ARM64 のセットアップ版の URL と SHA-256 を検査します。フォークの `himotoku-<版番号>` ブランチに追加し、Microsoft の `winget-pkgs` に PR を作ります。通常版の ID は `chakkun1121.himotoku`、ベータ版は `chakkun1121.himotoku.Beta` です。旧ポータブル版は提出しません。

- `WINGET_DEPLOY_KEY` はフォークに書き込める SSH 秘密鍵です。
- `WINGET_PR_TOKEN` は PR 確認・作成用の GitHub トークンです。有効期限前に更新します。

どちらも `chakkun1121/himotoku` の Actions Secrets に置きます。期限切れなどで失敗した場合は、Actions で失敗したジョブを再実行します。「Submit WinGet manifest」が既定ブランチに入った後は、手動提出時に最新正式版なら `main`、ベータ版なら `dev` を選び、公開済みの版番号を先頭の v を除いて指定します。既存ブランチの内容が異なる場合は処理が止まります。閉じた PR も含め、同じブランチの PR を重複作成しません。提出後は Microsoft の検証結果を確認してください。初回の CLA 同意を求められた場合は本人が行います。

既定ブランチへの反映前でも、ベータ版は次のコマンドで手動提出できます。実行すると Microsoft への公開 PR を作成するので、提出する版だけを指定してください。`submit_beta` を省略した場合はインストール試験だけを実行します。

```sh
gh workflow run winget-test.yml --repo chakkun1121/himotoku --ref dev -f submit_beta=0.6.0-beta.10
```

`python3 tests/winget-submit.py` で外部へ送信せずに模擬リポジトリと模擬 API を使って確認できます。


### macOS のビルド時間

ベータ版の macOS ジョブは `CARGO_PROFILE_RELEASE_LTO=off` でリンク時最適化を省きます。正式版は ThinLTO を維持し、キャッシュを分けます。どちらも Apple Silicon と Intel の実行ファイルを含む Universal 版を作り、Rust テスト、両アーキテクチャの確認、署名検証を実行します。

## 印刷コンポーネントの同期

「紐解く絵巻物」の `src/pages/split` から印刷設定、ワークシート設定、用紙選択、寸法入力と依存する設定を取り込みます。初回の取り込み元は `chakkun1121/emakimono` の `0f56f4c0` です。更新時はリポジトリのルートで `node scripts/sync-print.mjs ../emakimono` を実行し、`packages/ui/print/site` の差分を確認します。通常のビルドは隣のリポジトリを必要としません。

印刷画面の外枠と PDF 処理は `packages/ui/print`、分割計算は `packages/core/printing.ts` にあります。印刷ボタンを押したときに React と設定画面を読み込みます。表示の確認には `bun run test:browser`、CLI の確認には `python3 tests/desktop_cli.py src-tauri/target/debug/himotoku` を使います。

### リリースノート

コミット本文に「変更点: Windows で更新の準備ができたら、左上から再起動できるようになりました。」のように、対象と利用者への影響を一行ずつ書きます。`scripts/release-notes.mjs` は公開済みの版を基準にこの行を抽出し、記載がないコミットは件名を使います。正式版の初回掲載時に過去の説明を訂正する場合は `scripts/release-corrections.json` にコミット ID と修正後の文を記載します。
