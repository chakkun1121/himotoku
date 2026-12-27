# インストールと更新

[ひもとくの使い方](../README.md) ・ [ダウンロードページ](https://himotoku.chakkun1121.com/download/)

通常版は安定した版を使いたい方、ベータ版は新機能や修正を先に試したい方向けです。

- Linux は [APT](#apt-でのインストールと更新) または [インストーラーと AppImage](#linux-用インストーラーと-appimage)
- [Windows と WinGet](#windows-と-winget) ・ [macOS](#macos)
- [Android](#android) ・ [iPhone・iPad](#iphoneipad) ・ [Web 版](#web-版)

## デスクトップの設定

Windows・Linux・macOS の鑑賞設定、印刷補正、起動時の更新確認は通常版で `$HOME/.config/com.chakkun1121.himotoku/settings.json`、ベータ版で `$HOME/.config/com.chakkun1121.himotokubeta/settings.json` に保存します。Linux で絶対パスの `XDG_CONFIG_HOME` があれば `$HOME/.config` の代わりに使います。旧版の設定は初回起動時に移行します。履歴と画像キャッシュは含みません。

### 別の PC へ移す

両方の PC でひもとくを閉じ、上記の `settings.json` だけをコピー先の同じ場所に置いてください。通常版とベータ版の間でもコピーできます。コピー先で設定ファイルがまだなければ、先に一度起動して終了してください。次の起動から反映されます。

夜咄、ミニマップ、スクロールバー、進行率、絵巻物の判定基準、印刷の寸法補正、更新設定を引き継ぎます。プリンターが変わったら寸法を再確認してください。Linux の軽量描画と Windows の更新の自動ダウンロードは、対応する OS でのみ有効です。他の OS に移しても値は保持します。継続的に同期する場合は、ファイル同期ツールで `settings.json` だけを共有し、同時編集を避けてください。

## 更新のお知らせ

起動画面と設定の「更新をダウンロード」から、使用中の通常版またはベータ版に対応するファイルを直接取得できます。更新方法は下記のとおりです。

- Android は APK をアプリ専用フォルダーに保存し、完了するとシステムの更新確認画面を開きます。初回に許可を求められたら「この提供元のアプリを許可」をオンにして、ひもとくに戻り「更新」を押してください。キャンセルした場合は「更新をダウンロード」をもう一度押すと、取得済みの APK から再開できます。旧版でダウンロード後に何も起きない場合は、ファイルアプリの「ダウンロード」から APK を開いてください。
- Windows のセットアップ版（WinGet を含む）は起動時と起動中の約 1 時間ごとに確認します。回線の制限がある場合や判定できない場合は左上に通知し、取得を保留します。「今すぐ取得」で手動で進められます。
  - 準備ができたら左上の「再起動して更新」で適用します。編集中は先に作業を終えてください。「あとで」を選んだ場合は設定から再開できます。通常終了だけでは更新しません。Windows の確認画面が出る場合があります。
  - 設定の「更新を自動ダウンロード」をオフにすると、手動の「更新を準備」で取得できます。確認そのものは「起動時と一時間ごとに確認」で停止できます。アプリ終了後に常駐しません。
  - ポータブル版は単体の EXE を取得して自分で置き換えます。
- macOS は Universal 版の ZIP、Linux AppImage は使用中の CPU 向けの AppImage をブラウザーで取得します。
- iPhone・iPad のアプリ版は未署名 IPA をブラウザーで取得します。インストールには別途署名が必要です。

確認結果は1時間保存します。設定の「更新」で起動時の確認を無効にしたり、「今すぐ確認」で再確認したりできます。画像やファイル名は送信しません。オフラインでも画像を開けます。

- Linux の deb 版は「設定」→「更新」に APT の案内を表示します。アプリから更新を確認する通信は行いません。
- macOS ではアプリを終了し、新しい ZIP を展開して同じ種類のアプリを置き換えます。
- Android では新しい APK を開きます。旧署名からの移行については [Android](#android) を参照してください。アンインストールするとアプリ内の履歴や設定が失われるためご注意ください。
- [Web 版](#web-版)は更新を自動取得し、次回起動時に反映します。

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

### 更新

通常の `sudo apt update` と `sudo apt upgrade` で更新されます。ひもとくだけ更新する場合は以下を実行します。

```sh
sudo apt update
sudo apt install --only-upgrade himotoku
apt-cache policy himotoku
```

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

## Windows と WinGet

v0.3.0 から ARM64 にも対応し、 CPU ごとに `himotoku-windows-x64-setup.exe` と `himotoku-windows-arm64-setup.exe` を配布します。

[最新版の x64 インストーラー](https://github.com/chakkun1121/himotoku/releases/latest/download/himotoku-windows-x64-setup.exe) を実行すると現在のユーザー用にインストールされます。Windows のコード署名証明書は付いていません。起動はスタートメニューから行えます。

インストーラーで更新の自動ダウンロードをオフにした場合、その選択を `settings.json` に取り込みます。PATH と「プログラムから開く」などの Windows への登録にはユーザーのレジストリを使います。

Rust 製セットアップでは、左側の「導入」を押します。「更新を自動で取得」は新規導入時にオンです。上書き更新ではこれまでの選択を引き継ぎます。既存のセットアップ版は、ひもとくを終了してから同じ配布種別の新しいセットアップを実行すると、元の場所で更新できます。起動用の EXE とショートカットの場所は変わりません。

### Windows からの削除

「インストールされているアプリ」から削除するとき、初期状態では設定と履歴を残します。消したい場合は「設定と履歴も削除」にチェックを入れて「削除」を押します。端末内の当該版の設定、最近開いた画像の履歴、サムネイル、画像の展開キャッシュを削除します。原画像は残ります。

どちらの場合も、ひもとくが登録した PATH、ショートカット、ファイル・URL の関連付けとインストール情報を削除します。通常版とベータ版は個別に処理します。無人削除では `uninstall.exe /S` で設定と履歴を保持します。`uninstall.exe /S /Purge` では確認なしで設定と履歴も削除します。

アプリの表示には Microsoft Edge WebView2 ランタイムが必要です。セットアップには同梱していません。入っていない端末では [Microsoft の配布ページ](https://developer.microsoft.com/microsoft-edge/webview2/) から導入してください。

### PowerShell でのインストール

ダウンロード済みのセットアップ EXE があるフォルダーで実行します。次の例は x64 用です。ARM64 やベータ版では、ファイル名を取得したものに合わせてください。

```powershell
Start-Process -FilePath .\himotoku-windows-x64-setup.exe -ArgumentList '/S' -Wait -PassThru
```

`/S` は画面を出さずにインストールします。終了コード 0 が成功です。更新の自動ダウンロードを無効にして導入するには引数を `-ArgumentList '/S','/NoAutoUpdate'` に変更します。既存のアプリを更新するときは先に編集を保存してアプリを終了してください。

### WinGet でのインストール

v0.5.0 までの WinGet 版はポータブル形式で、ショートカットや画像の関連付けは登録されません。現在は WinGet も上記と同じセットアップ版を使用します。旧ポータブル版から移行するときは、先に `winget uninstall --id chakkun1121.himotoku -e` で旧版を削除してください。

新しい WinGet 版ではデスクトップとスタートメニューにショートカットが作成されます。JPEG、PNG、WebP、GIF、TIFF の「プログラムから開く」に追加され、既定のアプリは変わりません。ユーザーの PATH にも登録されます。Windows Terminal を開き直して次のように確認できます。

```powershell
Get-Command himotoku
himotoku "C:\画像\第一巻.png"
```

v0.3.0 から共通の WinGet マニフェストで x64 と ARM64 を自動選択します。両方の導入は不要です。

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

このリポジトリを取得済みの場合は、保存済みの [v0.2.0 用マニフェスト](../manifests/c/chakkun1121/himotoku/0.2.0) を直接指定できます。リポジトリのルートで `winget install --manifest .\manifests\c\chakkun1121\himotoku\0.2.0` を実行します。フォークは不要です。新しい正式版のマニフェストは各 GitHub Release の `himotoku-winget.zip` に含まれます。

今回だけ有効にした場合は、管理者の PowerShell で `winget settings --disable LocalManifestFiles` を実行すると元に戻せます。

### Windows ベータ版の導入と更新

[Releases](https://github.com/chakkun1121/himotoku/releases) で Windows 版を配布している最新のベータ版を開きます。一覧の先頭に古い版があることもあるので、ファイル名の版番号を確認してください。末尾が `windows-x64-setup.exe` または `windows-arm64-setup.exe` のファイルを実行します。上書き更新も同じ手順です。以前のポータブル版は自動で置き換わりません。通常版と並べて使えます。コマンド名は `himotoku-beta` です。

WinGet を使う場合の ID は `chakkun1121.himotoku.Beta` です。ベータ版は手動で申請した版だけが審査対象です。最新のベータ版は GitHub のプレリリースから入手できます。掲載後は次のコマンドで検索、インストール、更新できます。

```powershell
winget search --id chakkun1121.himotoku.Beta -e --source winget
winget install --id chakkun1121.himotoku.Beta -e --source winget
winget upgrade --id chakkun1121.himotoku.Beta -e --source winget
```

公式カタログ掲載前は上記のローカルマニフェストを有効にし、通常の PowerShell で次のコードを実行します。毎回、公開済みのベータ版の中から、WinGet マニフェストが揃った最新版を取得します。

```powershell
$release = Invoke-RestMethod 'https://api.github.com/repos/chakkun1121/himotoku/releases?per_page=100' |
  ForEach-Object { $_ } | Where-Object {
    $tag = $_.tag_name
    $_.prerelease -and !$_.draft -and $tag -match '^v\d+\.\d+\.\d+-beta\.[1-9]\d*$' -and
      ($_.assets | Where-Object { $_.name -eq "himotoku-beta-$tag-winget.zip" -and $_.state -eq 'uploaded' })
  } | Sort-Object { [version]($_.tag_name.Substring(1) -replace '-beta\.', '.') } -Descending |
  Select-Object -First 1
$tag = $release.tag_name
if (!$tag) { throw 'ベータ版が見つかりません' }
$dir = Join-Path $env:TEMP "himotoku-beta-$tag-winget"
Invoke-WebRequest "https://github.com/chakkun1121/himotoku/releases/download/$tag/himotoku-beta-$tag-winget.zip" -OutFile "$dir.zip"
Expand-Archive "$dir.zip" -DestinationPath $dir -Force
winget install --manifest $dir
```

更新時はひもとくを終了し、上の最後の行を `winget upgrade --manifest $dir` に変えて実行します。新しい版の通知から直接 GitHub の配布ページも開けます。

## macOS

macOS は [Apple Silicon・Intel 共通版](https://himotoku.chakkun1121.com/download/#mac) を参考配布しています。実機での動作は未確認です。Finder の「このアプリケーションで開く」、ドラッグ＆ドロップ、同一フォルダー内の画像送り、連結はデスクトップ版の機能を使用します。

ダウンロードした ZIP を展開し、アプリケーションフォルダーに移します。開発用のアドホック署名で、Apple の Developer ID 署名と公証はありません。macOS のセキュリティ設定により起動できない場合があります。

## Android

ダウンロードページで ARM64 用の APK を選び、端末で開いてインストールします。動作確認用のデバッグ APK です。ベータ版は v0.6.0-beta.3 から、通常版は v0.5.0 の次のリリースから署名鍵を固定します。以後、同じ種類の新しい APK を開くと上書き更新できます。

**旧版から初めて固定署名の版に移るとき**は署名が異なるため、以前の APK を一度アンインストールしてからインストールします。履歴・設定・アプリ内のデータは消えるため、必要な編集結果などを先にアプリ外へ保存してください。

Android のスマホ単独表示は横向きで起動し、左右の回転に対応します。マルチウィンドウと大画面では横向き固定を解除し、ウィンドウの大きさに合わせて描画します。ファイルアプリで画像を選び、「アプリで開く」または「共有」からひもとくを選択します。複数枚の場合は「共有」を使います。対象は JPEG・PNG・WebP・GIF・TIFF です。

## iPhone・iPad

iOS・iPadOS 16 以降向けです。通常版は `himotoku-ios-unsigned.ipa`、ベータ版は `himotoku-beta-v…-ios-unsigned.ipa` です。初回はベータ版から提供します。どちらもアプリに閲覧画面を同梱しています。ファイルは「開く」から選択します。

**IPA は未署名で、ダウンロードしただけではインストールできません。** 個人端末向けに署名する場合は次の手順で進めてください。

1. [AltStore Classic の導入手順](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows)に従い、PC に AltServer、端末に AltStore Classic を用意します。
2. 端末で [GitHub Releases](https://github.com/chakkun1121/himotoku/releases) から目的の版の `ios-unsigned.ipa` で終わるファイルを「ファイル」に保存します。
3. AltServer に接続できる状態で AltStore Classic の「My Apps」から「＋」を押して IPA を選び、自分のアカウントで署名してインストールします。更新時も同じ配布種別を選びます。
4. 無料アカウントでは[署名期限と更新方法](https://faq.altstore.io/altstore-classic/your-altstore)を確認してください。7日ごとに更新が必要です。端末への導入は実機未検証です。

iOS・iPadOS では Safari で [Web 版](https://himotoku.chakkun1121.com/app/) を開き、共有メニューの「ホーム画面に追加」で使います。署名付き IPA は配布しません。画像はアプリ内の「開く」→「ローカルファイル」で選択してください。PWA ではフォルダー連結や OS 全体のメモリ監視は利用できません。

## Web 版

[Web 版](https://himotoku.chakkun1121.com/app/) を開き、対応ブラウザーのメニューからインストールします。初回のキャッシュ完了後はローカル画像をオフラインでも閲覧できます。更新の取得と検証が終わると次回の起動で切り替わります。

デスクトップの File Handling API 対応ブラウザーで PWA をインストールすると、OS の「このアプリで開く」から JPEG・PNG・WebP・GIF・TIFF を渡せます。初回にファイルへのアクセス許可が求められる場合があります。既定の画像アプリは変更しません。フォルダー内のほかの画像を見るには一緒に選択してください。

ファイル選択やドロップで複数枚を指定すると、選択した画像の間を自然順に移動できます。大きな非インターレースの 8 ビット RGB・RGBA PNG は対応ブラウザーで行ごとに展開し、タイルに分けます。それ以外はブラウザーの画像形式やサイズの制限を受けます。フォルダー自動取得、重なり補正、原寸の編集書き出しにはデスクトップ版を使います。

インストールした PWA は対応ブラウザーで横向き表示を要求します。Android の対応ブラウザーでは共有先にひもとくが表示されます。OS、ブラウザー、画面サイズ、分割画面などにより向きの指定やファイルの受け取りが制限される場合があります。

## メタデータの読み取り

デスクトップ版の[画像情報](USAGE.md#画像情報)で詳細なタグを読むには、アプリから `exiftool` コマンドを実行できるようにします。Debian・Ubuntu の deb では `libimage-exiftool-perl` を推奨パッケージに指定しています。すでにひもとくを導入済みの場合など、画像情報に「ExifTool 未検出」と表示されるときは次のコマンドで追加できます。

```sh
sudo apt install libimage-exiftool-perl
```

ほかのデスクトップ環境では [ExifTool](https://exiftool.org/) を導入し、`exiftool`（Windows では `exiftool.exe`）に PATH を通してからアプリを起動します。ダイアログの検索欄の下に使用中の解析方法が表示されます。
