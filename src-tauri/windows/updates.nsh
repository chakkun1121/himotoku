!define MUI_HEADERIMAGE_RIGHT
!define MUI_TEXTCOLOR 372A25
!define MUI_BGCOLOR FFFFFF
!define MUI_INSTFILESPAGE_PROGRESSBAR colored
!include nsDialogs.nsh

; Avoid the default silent installer's forced shutdown while any copy is open.
!macro NSIS_HOOK_PREINSTALL
  ${GetOptions} $InstallerArgs "/HIMO" $0
  ${IfNot} ${Errors}
    StrCpy $1 100
    waitForExit:
      System::Call 'kernel32::CreateFileW(w "$INSTDIR\${MAINBINARYNAME}.exe", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0'
      ${If} $0 P<> -1
        System::Call 'kernel32::CloseHandle(p r0)'
      ${Else}
        Sleep 200
        IntOp $1 $1 - 1
        IntCmp $1 0 0 0 waitForExit
        Abort
      ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

; Keep Tauri's existing launch and desktop shortcut choices on the finish page.
!macro NSIS_HOOK_PREFINISHPAGE
  Page custom HimoUpdates HimoSaveUpdates

Var HimoCheckbox
LangString HimoTitle 1041 "更新の設定"
LangString HimoTitle 1033 "Updates"
LangString HimoAuto 1041 "バックグラウンドで更新を準備する"
LangString HimoAuto 1033 "Prepare updates in the background"
LangString HimoInfo 1041 "新版を自動で取得し、アプリの終了時に適用します。$\r$\n$\r$\nアプリの設定からいつでも変更できます。"
LangString HimoInfo 1033 "Download new versions automatically and install them when you close the app.$\r$\n$\r$\nYou can change this in Settings."

Function HimoUpdates
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "$(HimoTitle)" "${PRODUCTNAME}"
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateCheckbox} 8u 12u 218u 22u "$(HimoAuto)"
  Pop $HimoCheckbox
  ${IfNot} ${FileExists} "$PROFILE\.config\${BUNDLEID}\manual-updates"
    ${NSD_Check} $HimoCheckbox
  ${EndIf}
  ${NSD_CreateLabel} 20u 38u 205u 78u "$(HimoInfo)"
  Pop $0
  InitPluginsDir
  File /oname=$PLUGINSDIR\updates.bmp "${TAURIDIR}\windows\updates.bmp"
  ${NSD_CreateBitmap} 80% 0 20% 100% ""
  Pop $0
  ${NSD_SetImage} $0 "$PLUGINSDIR\updates.bmp" $R5
  nsDialogs::Show
  ${NSD_FreeImage} $R5
FunctionEnd

Function HimoSaveUpdates
  ${NSD_GetState} $HimoCheckbox $0
  ${If} $0 == ${BST_CHECKED}
    Delete "$PROFILE\.config\${BUNDLEID}\manual-updates"
  ${Else}
    CreateDirectory "$PROFILE\.config\${BUNDLEID}"
    FileOpen $0 "$PROFILE\.config\${BUNDLEID}\manual-updates" w
    FileClose $0
  ${EndIf}
FunctionEnd
!macroend
