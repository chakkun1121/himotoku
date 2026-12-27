; Keep NSIS's native button IDs, default action and keyboard navigation.
LangString ^NextBtn 1041 "次$\r$\nへ"
LangString ^BackBtn 1041 "戻$\r$\nる"
LangString ^CancelBtn 1041 "中$\r$\n止"
LangString ^CloseBtn 1041 "閉$\r$\nじ$\r$\nる"
LangString ^InstallBtn 1041 "導$\r$\n入"
LangString HimoFinish 1041 "完$\r$\n了"
LangString HimoFinish 1033 "Finish"
!define MUI_FINISHPAGE_BUTTON "$(HimoFinish)"
!define MUI_CUSTOMFUNCTION_GUIINIT HimoRail

!macro HimoMoveButton BUTTON
  System::Call 'user32::GetWindowLongW(p ${BUTTON}, i -16)i.r6'
  IntOp $6 $6 | 0x2000 ; BS_MULTILINE
  System::Call 'user32::SetWindowLongW(p ${BUTTON}, i -16, i r6)'
  System::Call 'user32::MoveWindow(p ${BUTTON}, i r0, i r4, i r2, i r3, i 1)'
  IntOp $4 $4 + $3
  IntOp $4 $4 + $5
!macroend

Function HimoRail
  ${If} $LANGUAGE != 1041
    Return
  ${EndIf}
  System::Store S
  ; Preserve the entire page area. Size the extra rail from the scaled dialog.
  System::Call '*(i,i,i,i)p.r7'
  System::Call 'user32::GetClientRect(p $HWNDPARENT,p r7)'
  System::Call '*$7(i,i,i.r0,i.r1)'
  IntOp $2 $1 / 8
  IntOp $5 $1 / 40
  IntOp $3 $1 / 3
  IntOp $3 $3 - $5
  IntOp $3 $3 - $5
  IntOp $4 $5 * 2
  IntOp $0 $0 + $4
  System::Call 'user32::GetWindowRect(p $HWNDPARENT,p r7)'
  System::Call '*$7(i.r6,i.r8,i.r9,i.r1)'
  System::Free $7
  IntOp $9 $9 - $6
  IntOp $9 $9 + $2
  IntOp $9 $9 + $4
  IntOp $9 $9 + $5
  IntOp $1 $1 - $8
  System::Call 'user32::SetWindowPos(p $HWNDPARENT,p 0,i 0,i 0,i r9,i r1,i 6)'
  !insertmacro HimoMoveButton $mui.Button.Next
  !insertmacro HimoMoveButton $mui.Button.Back
  !insertmacro HimoMoveButton $mui.Button.Cancel
  System::Store L
FunctionEnd

LangString HimoWelcome 1041 "このユーザー用に $(^Name) をインストールします。$\r$\n$\r$\nスタートメニューと画像の「プログラムから開く」に追加します。既定の画像アプリは変わりません。$\r$\n$\r$\n続けるには右の「次へ」を押してください。"
LangString HimoWelcome 1033 "Install $(^Name) for your account.$\r$\n$\r$\nThe app will appear in Start and Open with. Your default image viewer will stay the same."
!define MUI_WELCOMEPAGE_TEXT "$(HimoWelcome)"
