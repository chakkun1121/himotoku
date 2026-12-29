---
layout: ../../layouts/Article.astro
title: 長さを測る
description: 二点間の距離と縮尺の確認
order: 3
screenshot: measure-tool
alt: 編集道具の「傾き補正」の下にある「長さ測定」を赤枠で示した画面
---
右端の鉛筆を押し、赤枠の「長さ測定」を選びます。測りたい場所を拡大して、始点と終点を順に押します。

<figure class="example">
  <a href="/screenshots/measure.jpg" aria-label="測定結果を拡大表示"><img src="/screenshots/measure.jpg" alt="馬の鼻先と尾の付け根を線で結び、右側に距離が129.0pxと表示された画面" width="1120" height="600" /></a>
  <figcaption>『伴大納言絵巻（模本）』<a href="https://colbase.nich.go.jp/collection_items/tnm/A-11871">東京国立博物館蔵・ColBase</a>の画像を一部表示</figcaption>
</figure>

二点を結ぶ線が現れ、右側に距離が表示されます。この例では、馬の鼻先から尾の付け根までの直線距離は１２９画素です。

## 縮尺を合わせる

画像の上下に目盛りを検出すると、一目盛りを１㎜と仮定して長さを推定します。資料を撮影したときの定規と照合してください。

定規上で１㎝離れた二点を選び、「この二点を１㎝に設定」を押します。次に測りたい二点を選びます。１㎝の画素数を直接入力することもできます。撮影時の遠近や紙のゆがみで誤差が生じます。
