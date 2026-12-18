# himotoku（ひもとく）

絵巻を右端から読むための縦書きビューワー。Linux・Windows・macOS 版では同じフォルダーの JPEG・PNG・WebP・GIF・TIFF を自然順に閲覧できます。Rust で原寸展開し、表示範囲のタイルを描画します。

[アプリを開く](https://himotoku.chakkun1121.com/app/) ・ [ダウンロード](https://himotoku.chakkun1121.com/download/) ・ [Windows と WinGet](#windows-と-winget) ・ [APT](#apt-でのインストールと更新) ・ [macOS](#macos) ・ [スマートフォン](#スマートフォンで開く)

手元の画像や博物館などの IIIF 対応資料を開くアプリです。作品画像は提供していません。絵巻を探す方は [紐解く絵巻物](https://emakimono.chakkun1121.com/) をご覧ください。

通常版と、試験公開時に提供するベータ版があります。[ベータ版の公開状況](https://himotoku.chakkun1121.com/download/#beta) はダウンロードページで確認できます。APT では通常版が `himotoku`、ベータ版が `himotoku-beta` です。

## Linux 用インストーラーと AppImage

APT で更新する場合は [APT の手順](#apt-でのインストールと更新) だけを使います。[install.sh](https://github.com/chakkun1121/himotoku/releases/latest/download/install.sh) は Linux の x86_64 と ARM64 を自動判別します。`curl`、`gpg`、`gpgv`、`sha256sum` が必要です。

```sh
curl -fL https://github.com/chakkun1121/himotoku/releases/latest/download/install.sh -o install.sh &&
sh install.sh
```

署名とハッシュの検証後、sudo で管理者権限を求めます。許可されれば `/usr/local`、権限が得られなければ `~/.local` にインストールし、アプリ一覧と画像の「別のアプリで開く」に登録します。最初から自分だけに入れるには `sh install.sh --user` を使います。端末を開き直すと `himotoku` で起動できます。更新時は同じ方法で再実行してください。

直接起動する場合は [ダウンロードページ](https://himotoku.chakkun1121.com/download/#linux) から x86_64 用の `himotoku-amd64.AppImage` または ARM64 用の `himotoku-arm64.AppImage` を取得し、保存先で以下を実行します。ARM64 ではファイル名の `amd64` を `arm64` に置き換えてください。

```sh
chmod +x himotoku-amd64.AppImage
./himotoku-amd64.AppImage
```

FUSE が使えないときは `APPIMAGE_EXTRACT_AND_RUN=1 ./himotoku-amd64.AppImage` で一時展開して起動できます。

## 大きな PNG を開く

- Linux では OS の空きメモリと cgroup の使用上限を確認し、余裕があれば原寸データを RAM に保持します。読み込み中と表示中に空きが減ると、使っていないキャッシュを破棄し、必要に応じて原寸の一部を可逆圧縮して一時ファイルへ移します。保存先は `$XDG_CACHE_HOME`（通常は `~/.cache`）です。
- Android ではファイルアプリやアプリ内の選択画面で開いた PNG を専用キャッシュに取り込み、Rust 側で処理します。メモリ解放通知と空き容量の監視を併用し、原寸データの RAM 保持量を最大 64 MiB に抑えます。描画用バッファや WebView などのメモリは別途必要です。
- PWA では行単位で展開し、圧縮したタイルが一定量を超えるとブラウザーの専用ストレージ（OPFS）を使います。対応ブラウザーと十分な空き容量が必要です。
- 通常の非インターレース 8 ビット RGB・RGBA PNG が対象です。圧縮率によって一時ファイルの大きさは変わります。EXIF 付き、インターレースなど別の方式の読み込み、原寸の編集・書き出しには十分なメモリが必要です。

## 起動画面と履歴

起動画面は CSS で和紙の質感を付けています。背景画像や印は表示しません。「開く」から「ローカルファイル」「IIIF」「履歴から開く」を選べます。最近開いた画像は起動画面の左側にも画面幅に応じて最大3件まで表示します。サムネイルを押すと、その画像を開きます。

履歴はこの端末に最大12件保存します。削除は「開く」→「履歴から開く」で、1件ずつ、または全件を選べます。元の画像は消えません。共有端末では利用後に履歴を消してください。

- デスクトップ版はファイルの場所、Android 版は読み取り権限のある文書への参照を使います。ファイルを移動した場合やアクセス許可が切れた場合は、改めて選んでください。
- Web 版はファイルアプリから開いた画像で利用可能な場合はファイルへの参照を記録します。参照を保存できない場合はブラウザー内に 4 MiB 以下のローカル画像のコピーを保存します。大きな画像は再選択が必要になることがあります。
- IIIF は目録または画像情報の URL を記録し、再び開いたときに配信元から読み込みます。履歴のサムネイルには表示済みの画像を使います。

## 操作

バージョンは起動画面の左下と、右端の歯車を開いた「設定」に表示されます。正式版は `v0.3.0`、ベータ版は `ベータ版 v0.4.0~beta.1` のように表示します。手元の通常ビルドでは「開発版」とビルド元の短いコミット番号を表示します。

幅が高さの8倍未満の画像は、道具を除く領域に余白を取って全体表示します。8倍以上の絵巻は高さを合わせて右端から表示します。デスクトップ版では右端に開いたファイル名が表示されます。

右端のアイコンにポインターを重ねると機能名が表示されます。デスクトップ版の上から三つは「閉じる」「最大化／元に戻す」「最小化」です。ファイル名やその周囲の余白をドラッグするとウィンドウを移動できます。高さが足りない場合は道具のアイコンをスクロールできます。

「開く」→「ローカルファイル」またはドロップで画像を選びます。左矢印・空白キーで進み、右矢印で戻ります。

- 単体画像では同じフォルダーの画像を 1、2、10 の順に切り替えます。上ホイールで拡大、下ホイールで縮小します。
- 絵巻では下ホイールで左へ進み、上ホイールで右へ戻ります。
- 二本指のピンチで拡大・縮小します。「設定」→「全体表示」または `0` キーで長い絵巻も両端まで表示できます。
- 右の全画面ボタンまたは `F11` で全画面にし、`Esc` や同じボタンで解除できます。道具バーは全画面に入ると畳まれ、右下の「<」で戻せます。Android では端からスワイプするとシステムバーが一時表示され、戻る操作で全画面を解除できます。
- 歯車で設定画面に移動します。「戻る」で読み進めた位置と倍率を保って鑑賞に戻ります。「ミニマップ」「スクロールバー」は独立して切り替えられ、初期値は両方オフです。絵巻の下側に表示され、タップやドラッグで移動できます。右端が巻頭です。
- 単体画像は拡大前でもマウスの左ボタンでドラッグして上下左右に動かせます。離した位置で止まり、0 キーで中央に戻ります。絵巻のドラッグやタッチ操作には慣性が付きます。＋／－または Ctrl とホイールで拡大縮小し、Home で初期表示に戻ります。右端の「>」で道具を隠し、「<」か Esc で再表示できます。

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

## macOS

v0.3.0 から [Apple Silicon・Intel 共通版](https://himotoku.chakkun1121.com/download/#mac) を配布します。Finder の「このアプリケーションで開く」、ドラッグ＆ドロップ、同一フォルダー内の画像送り、連結はデスクトップ版の機能を使用します。

macOS で Xcode のコマンドラインツール、Rustup、Bun を用意し、リポジトリ直下で以下を実行します。

```sh
bun install --frozen-lockfile
bun run build:macos
```

`artifacts/himotoku-macos-universal.zip` にアプリを格納します。開発用のアドホック署名で、Apple の Developer ID 署名と公証はありません。ダウンロードしたアプリは macOS のセキュリティ設定により起動できない場合があります。

## Windows と WinGet

v0.3.0 から ARM64 にも対応し、 CPU ごとに `himotoku-windows-x64-setup.exe` と `himotoku-windows-arm64-setup.exe` を配布します。

[最新版の x64 インストーラー](https://github.com/chakkun1121/himotoku/releases/latest/download/himotoku-windows-x64-setup.exe) を実行すると現在のユーザー用にインストールされます。Windows のコード署名証明書は付いていません。起動はスタートメニューから行えます。

WinGet 版はポータブル形式です。WinGet が `himotoku` コマンドを登録し、必要に応じてユーザーの PATH を更新します。Windows Terminal を開き直して次のように確認できます。

```powershell
Get-Command himotoku
himotoku "C:\画像\第一巻.png"
```

v0.3.0 から共通の WinGet マニフェストで x64 と ARM64 を自動選択します。画像の関連付けやスタートメニューへの登録が必要なら上記インストーラーを選んでください。両方の導入は不要です。

WinGet の公式カタログで `winget search --id chakkun1121.himotoku -e --source winget` に表示されるようになったら、以下でインストール・更新できます。

```powershell
winget install --id chakkun1121.himotoku -e --source winget
winget upgrade --id chakkun1121.himotoku -e --source winget
```

### カタログ掲載前に WinGet を使う場合

[ローカルマニフェスト](https://learn.microsoft.com/windows/package-manager/winget/install#local-install) が無効の場合のみ、管理者の PowerShell で `winget settings --enable LocalManifestFiles` を実行します。次に通常の PowerShell で次のコマンドを実行します。インストーラーは WinGet が取得して SHA-256 を照合します。

```powershell
$dir = Join-Path $env:TEMP (New-Guid).ToString()
Invoke-WebRequest https://github.com/chakkun1121/himotoku/releases/latest/download/himotoku-winget.zip -OutFile "$dir.zip"
Expand-Archive "$dir.zip" -DestinationPath $dir
winget install --manifest $dir
```

このリポジトリを取得済みの場合は、保存済みの [v0.2.0 用マニフェスト](manifests/c/chakkun1121/himotoku/0.2.0) を直接指定できます。リポジトリのルートで `winget install --manifest .\manifests\c\chakkun1121\himotoku\0.2.0` を実行します。フォークは不要です。新しい正式版のマニフェストは各 GitHub Release の `himotoku-winget.zip` に含まれます。

今回だけ有効にした場合は、管理者の PowerShell で `winget settings --disable LocalManifestFiles` を実行すると元に戻せます。

Windows 上でのビルドには Visual Studio の C++ デスクトップ開発環境、WebView2、Rust MSVC と Bun を使います。`bun install --frozen-lockfile`、`bun run build:windows` の順に実行すると `src-tauri/target/release/bundle/nsis/` にインストーラーができます。

## APT でのインストールと更新

| 配布元 | パッケージ・起動コマンド | 登録するファイル |
| --- | --- | --- |
| `main` の正式リリース | `himotoku` | `himotoku.sources` |
| `dev` のベータ版 | `himotoku-beta` | `himotoku.sources` |

配布元の登録は一度だけです。両方を同じ PC にインストールでき、安定版だけを使っている環境にベータ版が自動で入ることはありません。

### 安定版の初回インストール

Ubuntu・Debian 系の amd64・arm64、APT 2.4 以降が対象です。`dpkg --print-architecture` で `amd64` または `arm64` と表示されることを確認してください。`curl` がない場合は先に `sudo apt install curl` を実行します。

署名の検証に使う公開鍵を含む設定ファイルを一度だけ登録します。

```sh
curl -fsSL https://himotoku.chakkun1121.com/himotoku.sources -o himotoku.sources
sudo install -m 0644 himotoku.sources /etc/apt/sources.list.d/himotoku.sources
sudo apt update
sudo apt install himotoku
```

公開鍵のフィンガープリントは `EFCE F87F CA60 055A DD66 EF27 72CD F154 C2AE A947` です。

アプリ一覧の「ひもとく」から起動できます。端末から画像を開く場合は `himotoku "/画像のパス/第一巻.png"` のように指定します。

### ベータ版のインストールと更新

すでに `himotoku.sources` を登録している場合は次のコマンドだけでベータ版を追加できます。ベータ版だけを使う場合は、初回インストール手順の最後のコマンドを `sudo apt install himotoku-beta` に置き換えます。

```sh
sudo apt update
sudo apt install himotoku-beta
```

アプリ一覧の「himotoku-beta」または `himotoku-beta` で起動します。通常版と設定やキャッシュを分けて使えます。`sudo apt update` の後に `sudo apt install --only-upgrade himotoku-beta` で更新できます。

ベータ版だけを削除するには以下を実行します。

```sh
sudo apt remove himotoku-beta
```

### Linux で異常終了したときのログ

ベータ版を端末から次のように起動すると、標準出力とエラー出力をホームフォルダーに日時付きで保存できます。通常版の場合は `himotoku-beta` を `himotoku` に置き換えてください。

```sh
himotoku-beta 2>&1 | tee "$HOME/himotoku-beta-$(date +%Y%m%d-%H%M%S).log"
```

`WebKit ExceededMemoryLimit` は表示プロセスのメモリ上限超過を示します。`WebKit Crashed` だけでは原因を特定できません。OS がアプリ全体を終了した場合など、アプリ側に記録が残らないこともあります。

systemd を使っている場合は、落ちた端末で次のコマンドを実行し、発生時刻付近の記録を確認してください。再起動前の記録は `-b` を `-b -1` に変更して調べます。

```sh
journalctl -b --no-pager | grep -Ei 'himotoku|WebKitWebProcess|oom-kill|out of memory|killed process|segfault' | tail -50
```

ログを共有する際は、ユーザー名、ファイルのパス、URL などを伏せてください。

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

## コマンドライン

Linux・Windows・macOS 共通です。以下は通常版のコマンド名です。APT のベータ版では `himotoku-beta` に読み替えてください。Windows のポータブル版は実行ファイルのパス、macOS はアプリ内の実行ファイル（例 `/Applications/himotoku.app/Contents/MacOS/himotoku`）を指定できます。実行ファイルのあるディレクトリを PATH に加えれば、そのファイル名で呼び出せます。

### 閲覧

```sh
himotoku "第一巻/*.jpg"
himotoku 01.png 03.png 10.png
```

複数枚を指定すると、指定した画像だけを1つのウィンドウで開き、左右キーで移動できます。1枚の場合は同じフォルダーの画像も閲覧できます。`*` や `?` を引用符で囲むとアプリが展開します。シェルが展開した複数のファイル名も受け付けます。

### ウィンドウを開かずに保存

```sh
himotoku -d 全体.png "https://emuseum.nich.go.jp/iiifapi/100958000/manifest.json"
himotoku --join 補正済み.png "第一巻/*.jpg"
himotoku --concat 並べた結果.png "第一巻/*.jpg"
himotoku --help
```

- `-d`（`--download`）は IIIF Presentation 2・3 の目録または Image API の `info.json` を読み込み、原寸のタイルを保存します。複数ページは先頭を右端にして、縮小せず上揃えで並べます。高さが足りない部分は透明になります。原寸を提供しない配信元ではエラーになります。資料の利用条件に従ってください。
- `--join`（`-j`）は画面版と同じ重なり補正を実行します。`--concat` は補正を省きます。どちらもファイル名の自然順で先頭を右端に置き、先頭の高さにそろえます。2枚以上を指定してください。
- 出力は PNG です。拡張子を省略すると `.png` を付けます。既存のファイルは上書きしません。進捗とエラーは標準エラー出力に表示し、成功時は終了コード 0、失敗時は 1 を返します。Windows で GUI 実行ファイルの終了を明示的に待つには PowerShell の `Start-Process -Wait -PassThru` が使えます。

## 連結と編集

デスクトップ版の「連結」で「並べる」を選ぶと、フォルダーの画像を自然順で右から左へ仮想連結します。「重なり補正」は対象枚数を確認して「開始」を押すと、縮小した画像で継ぎ目を調べます。照合中は処理済み枚数が表示され、途中でキャンセルできます。上下の目盛りを検出した場合は位置合わせの計算から外します。プレビューや保存画像の上下は切り落としません。全解像度での再検索は行いません。「編集」の継ぎ目番号は右から数えます。重なり幅と上下差を画素単位で指定して「補正適用」を押してください。上下のずれで生じた余白は切り抜きで調整できます。

右バーの鉛筆を押すと編集モードに入り、画像の右側に編集道具の場所を確保します。編集中は IIIF 読み込みや画像切り替えを隠します。道具を開き直すにはスライダーのアイコンを押します。右バーのチェック（Web 版の「適用」）またはフロッピー（アプリ版の「保存」）で確定します。Web 版では適用後に保存ボタンでファイルに書き出せます。キャンセルで編集開始前の画像と表示位置に戻ります。

「二点水平」は画像の水平にしたい線の両端を選びます。「範囲指定」で画像をドラッグし、「選択範囲を書き出す」を押すと、その部分だけを別ファイルに保存します。画像自体を切り抜くには「切り抜く」を押します。縦横比は自由、1:1、4:5、9:16、16:9、4:3、3:4、3:2、2:3 から選べます。編集結果はメモリ内のプレビューで、画像を切り替えると破棄されます。「保存」で形式ボタンを押すと PNG、WebP、JPEG、非圧縮 TIFF の順に切り替わります。連結後の「全体保存」で一枚に結合します。既存ファイルは上書きしません。WebP は一辺 16,383 px までです。

## IIIF と印刷

「開く」→「[IIIF](https://iiif.io/get-involved/outreach-materials/)」から Presentation 2・3 の目録または Image API の info.json を指定します。デスクトップ版では引数でも開けます。

```sh
himotoku 'https://emuseum.nich.go.jp/iiifapi/100958000/manifest.json'
```

Linux 版は起動時の空きメモリが 1.5 GiB または OS 用の予約量のどちらかを下回ると、WebKit の DMA-BUF 描画を自動で無効にします。環境変数での明示的な指定を優先します。

Linux で高解像度の画面を使っていて IIIF 表示時にメモリ消費が大きい場合は、次のコマンドで今回の起動だけ WebKit の DMA-BUF 描画を無効にできます。効果は GPU やドライバーによって異なります。通常の起動方法に戻すと設定も元に戻ります。

```sh
WEBKIT_DISABLE_DMABUF_RENDERER=1 himotoku 'https://emuseum.nich.go.jp/iiifapi/100951000/manifest.json'
```

ほかの作業に CPU を残したいときは、systemd のユーザーセッションが使える Linux で、今回起動するアプリと子プロセスの CPU 時間を合わせて論理 CPU 1.5 個分までに制限できます。操作が重く感じる場合は上限を緩めてください。

```sh
systemd-run --user --scope -p CPUQuota=150% env WEBKIT_DISABLE_DMABUF_RENDERER=1 himotoku
```

画像は WebView から直接取得するため配信元の CORS 設定が必要です。デスクトップ版は Chrome 互換の UA に himotoku とバージョンを併記します。複数の画像サービスは目録の順に右から左へ並べ、先頭の高さに合わせます。「原寸保存」は PNG に結合します。高さが異なる画像はリサイズされます。

「印刷」では A4／A3、向き、段数、のりしろ、印刷時の高さを指定します。既存 Astro サイトの分割アルゴリズムを `packages/core/printing.ts` に切り出しています。PDF は右端から順に生成し、各領域は最大 300 dpi で画像化します。

## テスト

`bun install --frozen-lockfile` で依存関係を用意してから実行します。

- `bun test` で画像の操作や配布処理などの共通ロジックを確認します。
- `bun run test:browser` で PWA をビルドし、一時的なローカルサーバーと画面付きの Google Chrome で操作を確認します。Node.js 22 以降と Chrome が必要です。起動済みのテスト用 Chrome に接続する場合は、環境変数 `HIMOTOKU_CDP_URL` に接続先を指定します。
- `cargo test --release --locked --lib --manifest-path src-tauri/Cargo.toml` で Rust の画像処理やメモリ管理を確認します。
- `python3 tests/android_manifest.py` で Android の設定生成を確認します。
- [Android emulator](.github/workflows/android-emulator.yml) は Android 15 の Pixel 6 エミュレーターにテスト専用の x86_64 APK をインストールして、横向き起動、全画面、右バーの開閉位置とタップ、戻るキーを確認します。スクリーンショットは Actions に1日保存します。手動実行のほか、`dev` でこのワークフローか `tests/android-emulator.sh`、`tests/android-emulator.mjs` を変更したときに実行します。配布用の ARM64 APK やベータ版は公開しません。

## 配布用のビルド

### Linux

`bun run build:linux` で実行環境の CPU 向けに deb と AppImage の両方を作成します。`bun run build:deb` で `src-tauri/target/release/bundle/deb/` にパッケージを作成します。`.deb` は実行ファイルを `/usr/bin` に配置し、画像の「別のアプリで開く」に登録します。ユーザー単位で同じビルドを使う場合は `./scripts/install-linux.sh --from-release` を実行します。両方インストールすると通常はユーザー版が優先されます。

`dpkg-dev` のある環境で `./scripts/apt-index.sh` を実行すると、`artifacts/apt/` にパッケージと APT 用索引を作ります。GitHub Actions は専用の ASCII 形式の秘密鍵を Secret `APT_SIGNING_KEY` から受け取り、`scripts/sign-apt.sh` で署名した InRelease とパッケージを同じリリースに公開します。

### PWA

ベータ版は `bun run build:pwa-beta` で `dist/app-beta/` に生成できます。通常版と一緒に確認するときは `bun run build:pwa` の後に実行します。インストール先、サービスワーカー、キャッシュは通常版と分かれます。`dev` ではビルド結果を Actions の `web-preview` に30日間保存します。Pages は `main` の公開時に、最新の成功したベータ版の成果物があれば `/app-beta/` に含めます。

`bun run build:pwa` の直後に `dist/` 全体を HTTPS または localhost で配信します。他のビルドを行うと dist は再生成されます。初回のキャッシュ完了後はローカル画像をオフラインでも閲覧できます。IIIF 配信元への接続には通信が必要です。

デスクトップの File Handling API 対応ブラウザーで PWA をインストールすると、OS の「このアプリで開く」から JPEG・PNG・WebP・GIF を渡せます。初回にファイルへのアクセス許可が求められる場合があります。既定の画像アプリは変更しません。フォルダー内のほかの画像を見るには一緒に選択してください。

ファイル選択やドロップで複数枚を指定すると、選択した画像の間を自然順に移動できます。大きな非インターレースの 8 ビット RGB・RGBA PNG は対応ブラウザーで行ごとに展開し、タイルに分けます。それ以外はブラウザーの画像形式やサイズの制限を受けます。フォルダー自動取得、重なり補正、原寸の編集書き出しにはデスクトップ版を使います。

### Android

JDK、Android SDK・NDK、Rustup を用意し、`JAVA_HOME`、`ANDROID_HOME`、`NDK_HOME` を設定します。SDK と NDK は利用規約を確認し同意した環境で使用してください。`bun run build:android` は Tauri の Android プロジェクトを初期化し、ARM64 のデバッグ用 APK を `artifacts/` に出力します。PNG の読み込みには Linux と共通の Rust 処理を使います。

## GitHub での配布

開発ブランチは `dev` です。`main` に変更を反映すると [GitHub Actions](https://github.com/chakkun1121/himotoku/actions/workflows/release.yml) がビルドとテストを実行します。すべて成功すると [Releases](https://github.com/chakkun1121/himotoku/releases) に `v0.1.1` のようなバージョンタグで Linux amd64・arm64 の deb と AppImage、install.sh、Windows x64・ARM64 のインストーラーと共通の WinGet 用 ZIP、macOS Universal 版、Android ARM64 のデバッグ APK、署名付きの SHA256SUMS を公開します。デバッグ APK は動作確認用で、ビルド間で署名鍵の継続性は保証されません。

[説明](https://himotoku.chakkun1121.com/) ・ [ブラウザーで開く](https://himotoku.chakkun1121.com/app/) ・ [ダウンロード](https://himotoku.chakkun1121.com/download/)

配布ファイルが揃ってから、正式版の版番号でリンクを生成した `dist/` を GitHub Pages に反映します。サービスワーカーは画面とアプリの資材をキャッシュから読み込みます。新しい一式の取得と検証に成功すると次回の起動で切り替わります。作業中の画像を自動で再読み込みしません。PWA は GitHub Pages のみで配信します。公開元は `main` で、GitHub Actions の `github-pages` 環境からデプロイします。ソースの変更は `dev` で行ってください。

### 版番号の決め方

前回の正式版以降のコミットがすべて `fix: 修正内容` または `fix(対象): 修正内容` なら、パッチを上げます（例 `v0.2.0` → `v0.2.1`）。新機能や仕様変更などを含むときはマイナーを上げます（例 `v0.2.1` → `v0.3.0`）。メジャーは明示的に指定した場合だけ変更します。予定の正式版は `node scripts/release-version.mjs` で確認できます。

### ベータ版を公開する

`dev` への push で[ベータ版のワークフロー](.github/workflows/beta.yml) が動きます。テストと全環境のビルドが成功すると、GitHub Releases のプレリリースと APT の `himotoku-beta` を更新します。連続した push は待機中の最新版を優先します。

次の通常版が `0.4.0` の場合、ベータ版の表示と APT の番号は `0.4.0~beta.1`、`0.4.0~beta.2` の順です。Git タグとファイル名は `v0.4.0-beta.1` の形式です。GitHub では Linux amd64・arm64 の AppImage、Windows x64・ARM64 のポータブル版、macOS Universal 版、Android ARM64 のデバッグ APK を配布します。通常版の公開と GitHub Pages の更新は `main` で行います。

### iPhone・iPad

iOS・iPadOS では Safari で [Web 版](https://himotoku.chakkun1121.com/app/) を開き、共有メニューの「ホーム画面に追加」で使います。署名付き IPA は配布しません。画像はアプリ内の「開く」→「ローカルファイル」で選択してください。PWA ではフォルダー連結や OS 全体のメモリ監視は利用できません。

### スマートフォンで開く

Android のスマホ単独表示は横向きで起動し、左右の回転に対応します。マルチウィンドウと大画面では横向き固定を解除し、ウィンドウの大きさに合わせて描画します。ファイルアプリで画像を選び、「アプリで開く」または「共有」からひもとくを選択します。複数枚の場合は「共有」を使います。対象は JPEG・PNG・WebP・GIF です。Android プロジェクト生成時に Python 3.9 以降で受信設定を適用します。

インストールした PWA は対応ブラウザーで横向き表示を要求します。Android の対応ブラウザーでは共有先にひもとくが表示されます。OS、ブラウザー、画面サイズ、分割画面などにより向きの指定やファイルの受け取りが制限される場合があります。
