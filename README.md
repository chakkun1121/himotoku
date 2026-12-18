# himotoku（ひもとく）

手元の画像や博物館のデジタルアーカイブを、絵巻の右端から左へ読み進められる画像ビューアーです。

[Web 版を開く](https://himotoku.chakkun1121.com/app/) ・ [通常版とベータ版をダウンロード](https://himotoku.chakkun1121.com/download/) ・ [インストールと更新](docs/INSTALL.md)

作品画像は付属しません。絵巻を探す方は [紐解く絵巻物](https://emakimono.chakkun1121.com/) をご覧ください。

## はじめに

デスクトップ版では JPEG・PNG・WebP・GIF・TIFF を開けます。

「開く」から「ローカルファイル」「IIIF」「履歴から開く」を選びます。IIIF 対応の資料は、目録（Manifest）または画像情報（info.json）の URL を貼り付けてください。

| やりたいこと | 操作 |
| --- | --- |
| 絵巻を読み進める | ドラッグ、スワイプ、またはホイールを下に回す |
| 拡大・縮小する | ピンチ、または Ctrl ＋ ホイール。単体画像はホイールだけでも操作可能 |
| 全体を見る | 「設定」→「全体表示」または `0` キー |
| 同じフォルダーの画像を送る | デスクトップ版では ← で次へ、→ で前へ |
| 全画面で見る | 右の全画面ボタンまたは `F11`。右下の「<」で道具を再表示 |
| 読んでいる位置を確認する | 「設定」でミニマップやスクロールバーをオンにする |

デスクトップ版では「連結」→「並べる」で分割画像を一続きに表示できます。撮影範囲が重なるときは「重なり補正」を選びます。右の鉛筆から範囲を選んで書き出せます。

[詳しい操作と履歴](docs/USAGE.md) ・ [画像情報](docs/USAGE.md#画像情報) ・ [長さ測定](docs/USAGE.md#長さを測る) ・ [連結と編集](docs/USAGE.md#連結と編集) ・ [IIIF と印刷](docs/USAGE.md#iiif-と印刷) ・ [コマンドライン](docs/USAGE.md#コマンドライン)

## 端末別のインストール

- Linux は [APT](docs/INSTALL.md#apt-でのインストールと更新) または [install.sh と AppImage](docs/INSTALL.md#linux-用インストーラーと-appimage)。APT の通常版は `himotoku`、ベータ版は `himotoku-beta` です。
- [Windows と WinGet](docs/INSTALL.md#windows-と-winget) ・ [macOS](docs/INSTALL.md#macos)
- [Android](docs/INSTALL.md#android) ・ [iPhone・iPad](docs/INSTALL.md#iphoneipad) ・ [Web 版](docs/INSTALL.md#web-版)

## 困ったとき

起動画面の左下と「設定」でバージョンを確認できます。ベータ版にはコミット番号も表示されます。

[大きな PNG を開く](docs/USAGE.md#大きな-png-を開く) ・ [Linux で負荷が高いとき](docs/USAGE.md#linux-で負荷が高いとき) ・ [異常終了時のログ](docs/USAGE.md#linux-で異常終了したときのログ)

---

[開発・テスト・配布の手順](docs/DEVELOPMENT.md) ・ [プロジェクトの仕様と作業ルール](AGENT.md)
