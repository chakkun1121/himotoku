import { excludeTools } from './exclude-tool'
import { seamTools } from './seam-tool'
import { ratioPicker } from './ratio-picker'
import { button, slider, textBox } from './controls'

export const editTools = button('combine','連結')+button('editing','編集モード')+button('adjustments','編集道具')+button('cut','確定')+button('confirmEdit','適用')+button('saveEdit','保存')+button('cancelEdit','キャンセル')+button('saving','保存')+button('printing','印刷')
export const editDrawers = `
<aside class="drawer open-panel" aria-label="開く" hidden>
  ${button('local-file','ローカルファイル')}
  <button class="remote"><img src="${import.meta.env.BASE_URL}iiif-logo.png" alt="" width="22" height="19"><span>IIIF</span></button>
  ${button('history','履歴から開く')}
  ${button('native-open','アプリで開く')}
  ${button('close-open','閉じる')}
</aside>
<aside class="drawer history-panel" aria-label="履歴から開く" hidden>
  ${button('back-open','戻る')}
  <span class="empty-history">履歴はありません</span>
  <button class="newer-history" hidden><span>新しい履歴</span></button>
  <div class="recent-list"></div>
  <button class="older-history" hidden><span>古い履歴</span></button>
  ${button('clear-history','履歴を全て削除')}
</aside>
<aside class="drawer remote-panel" hidden>
  ${button('back-remote','戻る')}${textBox('address','画像情報・目録','url')}
  ${button('connect','開く')}${button('native-iiif','アプリで開く')}${button('full','原寸保存')}
  <button class="ndl-example" title="国立国会図書館の百鬼夜行絵巻を開く"><span>例　百鬼夜行絵巻</span><span>国立国会図書館</span></button>
</aside>
<dialog class="printing-panel" aria-label="印刷用 PDF"><div></div></dialog>
<aside class="drawer combine-panel" hidden>
  ${excludeTools}
  ${button('plain','並べる')}${button('align','重なり補正')}${button('separate','解除')}
</aside>
<dialog class="alignDialog" aria-label="重なり補正">
  <strong>重なり補正</strong>
  <section class="alignInfo">処理に時間がかかります。上下の目盛りは自動で照合から外し、画像には残します。</section>
  <section class="alignStatus" role="status"></section>
  ${button('alignStart','開始')}${button('alignCancel','キャンセル')}
</dialog>
<aside class="drawer adjustments-panel" hidden>
  ${button('crop','切り取り')}${button('level','傾き補正')}${button('measure','長さ測定')}
  <section class="levelTools" hidden>
  <small>水平にする二点を選択</small>
  ${textBox('degrees','角度')}
  ${slider('angle','微調整',-5,5,0.01,0)}
  ${button('grid','方眼')}
  </section>
  <section class="cropTools" hidden>
  ${ratioPicker}${button('trim','自動余白除去')}${button('exportSelection','選択範囲を書き出す')}
  <section class="detected" hidden>
    <small>作品の傾きと選択枠を確認</small>
    ${textBox('cropDegrees','角度')}${slider('cropAngle','長方形の傾き補正',-45,45,.01,0)}
    ${button('cropReset','検出前に戻す')}
  </section>
  </section>
  <section class="measureTools" hidden>
    <small class="scaleStatus"></small>
    ${textBox('calibration','１㎝の画素数')}
    ${button('useScale','この二点を１㎝に設定')}
    <strong class="lengthResult" role="status"></strong>
  </section>
  <button class="undo" hidden><span>元に戻す</span></button>
  ${seamTools}
</aside>
<aside class="drawer saving-panel" hidden>
  ${button('format','PNG')}<button class="jp2Mode" hidden title="圧縮方式を切り替える"><span>可逆</span></button><button class="pc-only tiff-save" hidden><span>TIFF 保存</span></button><label class="quality-control" hidden>品質<span class="quality-value"></span>${slider('quality','品質',1,100,1,92)}</label>
  <button class="scene" hidden><span>選択範囲を書き出す</span></button>
  ${button('all','全体保存')}${button('visible','表示範囲')}${button('backEdit','編集に戻る')}
</aside>`
