!include "${TAURIDIR}\windows\rail.nsh"
!include "${TAURIDIR}\windows\updates.nsh"
!define HIMO_CLASSES "Software\Classes"
!macro HimoKeys
  !define HIMO_CAP "Software\chakkun1121\${PRODUCTNAME}\Capabilities"
!macroend

!macro UserPath ACTION
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\user-path.ps1" -Action ${ACTION} -Product ${PRODUCTNAME}'
  Pop $0
  ${If} $0 != 0
    DetailPrint "User PATH update failed ($0)"
    SetErrorLevel 1
  ${EndIf}
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro ImageType ACTION EXT
  !if "${ACTION}" == "Install"
    WriteRegStr HKCU "${HIMO_CLASSES}\.${EXT}\OpenWithProgids" "${PRODUCTNAME}.Image" ""
    WriteRegStr HKCU "${HIMO_CLASSES}\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
    WriteRegStr HKCU "${HIMO_CAP}\FileAssociations" ".${EXT}" "${PRODUCTNAME}.Image"
  !else
    DeleteRegValue HKCU "${HIMO_CLASSES}\.${EXT}\OpenWithProgids" "${PRODUCTNAME}.Image"
  !endif
!macroend

!macro ImageTypes ACTION
  !insertmacro ImageType ${ACTION} jpg
  !insertmacro ImageType ${ACTION} jpeg
  !insertmacro ImageType ${ACTION} png
  !insertmacro ImageType ${ACTION} webp
  !insertmacro ImageType ${ACTION} gif
  !insertmacro ImageType ${ACTION} tif
  !insertmacro ImageType ${ACTION} tiff
  !insertmacro ImageType ${ACTION} jxl
  !insertmacro ImageType ${ACTION} jp2
  !insertmacro ImageType ${ACTION} jfif
  !insertmacro ImageType ${ACTION} jpe
  !insertmacro ImageType ${ACTION} jpg2
  !insertmacro ImageType ${ACTION} btf
  !insertmacro ImageType ${ACTION} tf8
  !insertmacro ImageType ${ACTION} bigtiff
  !insertmacro ImageType ${ACTION} bmp
  !insertmacro ImageType ${ACTION} j2k
  !insertmacro ImageType ${ACTION} j2c
  !insertmacro ImageType ${ACTION} jpc
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${GetOptions} $InstallerArgs "/NoAutoUpdate" $0
  ${IfNot} ${Errors}
    CreateDirectory "$PROFILE\.config\${BUNDLEID}"
    FileOpen $0 "$PROFILE\.config\${BUNDLEID}\manual-updates" w
    FileClose $0
  ${EndIf}
  ClearErrors
  !insertmacro HimoKeys
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}.Image" "" "${PRODUCTNAME} Image"
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}.Image\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}.Image\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "${HIMO_CLASSES}\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "${HIMO_CAP}" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr HKCU "${HIMO_CAP}" "ApplicationDescription" "${PRODUCTNAME} image viewer"
  WriteRegStr HKCU "Software\RegisteredApplications" "${PRODUCTNAME}" "${HIMO_CAP}"
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}" "" "URL:${PRODUCTNAME}"
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}" "URL Protocol" ""
  WriteRegStr HKCU "${HIMO_CLASSES}\${PRODUCTNAME}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro ImageTypes Install
  !insertmacro UserPath Install
  !undef HIMO_CAP
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro HimoKeys
  ReadRegStr $0 HKCU "${HIMO_CLASSES}\${PRODUCTNAME}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
    DeleteRegKey HKCU "${HIMO_CLASSES}\${PRODUCTNAME}"
  ${EndIf}
  !insertmacro ImageTypes Remove
  DeleteRegValue HKCU "Software\RegisteredApplications" "${PRODUCTNAME}"
  DeleteRegKey HKCU "${HIMO_CAP}"
  DeleteRegKey HKCU "${HIMO_CLASSES}\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey HKCU "${HIMO_CLASSES}\${PRODUCTNAME}.Image"
  !insertmacro UserPath Remove
  !undef HIMO_CAP
!macroend
