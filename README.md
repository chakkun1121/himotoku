# himotoku（ひもとく）

手元の画像や博物館のデジタルアーカイブを、絵巻の右端から左へ読み進められる画像ビューアーです。

[Web 版を開く](https://himotoku.chakkun1121.com/app/) ・ [通常版とベータ版をダウンロード](https://himotoku.chakkun1121.com/download/) ・ [インストールと更新](docs/INSTALL.md)

[Chrome 向け拡張機能「ひもとくで開く」](extension/README.md)は、タブで開いた JSON を配信元にかかわらず判定し、IIIF の目録と画像情報だけをひもとくで開きます。

作品画像は付属しません。絵巻を探す方は [紐解く絵巻物](https://emakimono.chakkun1121.com/) をご覧ください。

![鳥獣戯画で兎と蛙の相撲を鑑賞する画面とミニマップ](docs/screenshots/viewer.jpg)

画面内の作品は東京国立博物館蔵『鳥獣戯画（模本）』です。[ColBase の公開画像](https://colbase.nich.go.jp/collection_items/tnm/A-1530)の一部を表示しています。

## はじめに

「開く」から「ローカルファイル」「IIIF」「履歴から開く」を選びます。IIIF 対応の資料は、目録（Manifest）または画像情報（info.json）の URL を貼り付けてください。Web 版は [IIIF のリンクから直接開く](docs/USAGE.md#iiif-と印刷)こともできます。「開く」→「アプリで開く」で通常版・ベータ版それぞれのアプリへ渡せます。

[国立国会図書館『百鬼夜行絵巻』で IIIF を試す](https://himotoku.chakkun1121.com/app/?iiif=https%3A%2F%2Fdl.ndl.go.jp%2Fapi%2Fiiif%2F2541003%2Fmanifest.json%23himotoku-example)

| やりたいこと | 操作 |
| --- | --- |
| キーボード操作を見る | `?` または「設定」→「ショートカット一覧」 |
| 絵巻を読み進める | ドラッグ、スワイプ、またはホイールを下に回す |
| 拡大・縮小する | ピンチ、または Ctrl ＋ ホイール。単体画像はホイールだけでも操作可能 |
| 上下に移動する | Shift ＋ ホイール |
| 全体を見る | `0` キーまたは二本指で縮小 |
| 拡大と初期倍率の切り替え | 画像をダブルタップ。絵巻は高さ合わせに戻ります |
| 左下の％を隠す | 「設定」→「絵巻の表示」→「左下の進行率」をオフ |
| 同じフォルダーの画像を送る | デスクトップ版では ← で次へ、→ で前へ |
| 全画面で見る | 右の全画面ボタンまたは `F11`。右クリックか長押しでメニューを表示 |
| 読んでいる位置を確認する | 「設定」でミニマップやスクロールバーをオンにする |

デスクトップ版では「連結」→「並べる」で分割画像を一続きに表示できます。撮影範囲が重なるときは「重なり補正」を選びます。右の鉛筆で「切り取り」「傾き補正」「長さ測定」を選べます。「切り取り」で囲んだ場面は切り取り道具の「選択範囲を書き出す」で別の画像にできます。

![切り取りで縦横比を指定して場面を選んだ画面](docs/screenshots/crop.jpg)

画面内の作品は東京国立博物館蔵『伴大納言絵巻（模本）』です。[ColBase の公開画像](https://colbase.nich.go.jp/collection_items/tnm/A-11871)の一部を表示しています。

[詳しい操作と履歴](docs/USAGE.md) ・ [画像キャッシュの消去](docs/USAGE.md#再表示用の画像キャッシュ) ・ [画像情報](docs/USAGE.md#画像情報) ・ [長さ測定](docs/USAGE.md#長さを測る) ・ [連結と編集](docs/USAGE.md#連結と編集) ・ [IIIF と印刷](docs/USAGE.md#iiif-と印刷) ・ [コマンドライン](docs/USAGE.md#コマンドライン)

## 端末による機能の違い

JPEG（JFIF を含む）・JPEG 2000・JPEG XL・PNG・WebP・GIF・BMP・TIFF（BigTIFF を含む） の閲覧、IIIF、履歴、画像情報の表示と検索、長さ測定、範囲選択と書き出しは各版で使えます。デスクトップ版は Linux・Windows 向けです。macOS 版は未公証・実機未検証のため参考配布です。iPhone・iPad では Web 版と、利用者による署名が必要な試験用 IPA を用意しています。

| 機能 | デスクトップ版 | Android 版 | Web 版・PWA |
| --- | --- | --- | --- |
| 画像送り | 同じフォルダー内、または選択した画像 | 選択・共有した画像 | 選択した画像 |
| ローカル画像のメタデータ | [ExifTool](docs/INSTALL.md#メタデータの読み取り) があれば連携、なければ内蔵解析 | 内蔵解析 | 内蔵解析 |
| [JPEG XL の可逆・非可逆保存](docs/USAGE.md#jpeg-xl) | 対応 | 対応 | 対応 |
| [JPEG 2000 の可逆・非可逆保存](docs/USAGE.md#jpeg-2000) | 対応 | 対応 | 対応 |
| BMP 保存 | 対応 | 対応 | 対応 |
| TIFF・BigTIFF 保存・自動余白除去 | 対応 | 非対応 | 非対応 |
| 測定用の目盛りの自動検出 | ローカル画像 | タイル表示を除くローカル画像 | タイル表示を除くローカル画像 |
| 大きな PNG のメモリ管理 | OS の空きメモリを監視 | 空きメモリと OS の解放通知を利用 | 一定量を超えるとブラウザー内に一時保存 |
| ローカル画像の連結・重なり補正 | 対応 | 非対応 | 非対応 |
| コマンドラインで開く・ダウンロード・連結・編集・計測・PDF 作成 | 対応 | 非対応 | 非対応 |
| ファイルアプリから開く | 対応 | 開く・共有 | インストール済みで対応ブラウザーのみ |

Android・Web 版では、灰色のボタンを押すとデスクトップ版の入手方法を確認できます。大きな TIFF の制限は[操作ガイド](docs/USAGE.md#tiff-を開く)をご覧ください。

画像の保存時は、対応するメタデータを引き継ぎます。連結時は共通項目を画像に、原本別の情報を隣の JSON に保存します。[色管理と保存時の注意点](docs/USAGE.md#保存時の色とメタデータ)をご覧ください。

「画像情報」（ⓘ）では読み取れた非バイナリの項目を表示します。内蔵解析は先頭 1 MiB が対象です。資料の後方にあるタグやメーカー独自の情報まで調べるには、デスクトップ版で ExifTool を併用してください。IIIF では配信元が目録に掲載した情報を表示します。

## 端末別のインストール

- Linux は [APT](docs/INSTALL.md#apt-でのインストールと更新) または [install.sh と AppImage](docs/INSTALL.md#linux-用インストーラーと-appimage)。APT の通常版は `himotoku`、ベータ版は `himotoku-beta` です。
- [Windows と WinGet](docs/INSTALL.md#windows-と-winget) ・ [macOS](docs/INSTALL.md#macos)
- [Android](docs/INSTALL.md#android) ・ [iPhone・iPad](docs/INSTALL.md#iphoneipad) ・ [Web 版](docs/INSTALL.md#web-版)

## Windows での動作確認にご協力ください

[ベータ版](docs/INSTALL.md#windows-ベータ版の導入と更新)で大きな画像を開き、左右の移動、拡大・縮小、全画面の切り替えを試した結果を[こちら](https://github.com/chakkun1121/himotoku/issues/new?template=windows-rendering.md)でお知らせください。問題なく動いた環境の報告も歓迎します。作品の画像や非公開の資料を送る必要はありません。

## 困ったとき

起動画面の左下と「設定」でバージョンを確認できます。ベータ版にはコミット番号も表示されます。

[大きな PNG を開く](docs/USAGE.md#大きな-png-を開く) ・ [Linux で負荷が高いとき](docs/USAGE.md#linux-で負荷が高いとき) ・ [異常終了時のログ](docs/USAGE.md#linux-で異常終了したときのログ)

---

[開発・テスト・配布の手順](docs/DEVELOPMENT.md) ・ [設計仕様](docs/SPEC.md)
