!define HIMO_CLASSES "Software\Classes"
!define HIMO_CAP "Software\chakkun1121\himotoku\Capabilities"

!macro UserPath ACTION
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\user-path.ps1" -Action ${ACTION}'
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
    WriteRegStr HKCU "${HIMO_CLASSES}\.${EXT}\OpenWithProgids" "himotoku.Image" ""
    WriteRegStr HKCU "${HIMO_CLASSES}\Applications\himotoku.exe\SupportedTypes" ".${EXT}" ""
    WriteRegStr HKCU "${HIMO_CAP}\FileAssociations" ".${EXT}" "himotoku.Image"
  !else
    DeleteRegValue HKCU "${HIMO_CLASSES}\.${EXT}\OpenWithProgids" "himotoku.Image"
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
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "${HIMO_CLASSES}\himotoku.Image" "" "himotoku Image"
  WriteRegStr HKCU "${HIMO_CLASSES}\himotoku.Image\DefaultIcon" "" '"$INSTDIR\himotoku.exe",0'
  WriteRegStr HKCU "${HIMO_CLASSES}\himotoku.Image\shell\open\command" "" '"$INSTDIR\himotoku.exe" "%1"'
  WriteRegStr HKCU "${HIMO_CLASSES}\Applications\himotoku.exe\shell\open\command" "" '"$INSTDIR\himotoku.exe" "%1"'
  WriteRegStr HKCU "${HIMO_CAP}" "ApplicationName" "himotoku"
  WriteRegStr HKCU "${HIMO_CAP}" "ApplicationDescription" "himotoku image viewer"
  WriteRegStr HKCU "Software\RegisteredApplications" "himotoku" "${HIMO_CAP}"
  !insertmacro ImageTypes Install
  !insertmacro UserPath Install
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro ImageTypes Remove
  DeleteRegValue HKCU "Software\RegisteredApplications" "himotoku"
  DeleteRegKey HKCU "${HIMO_CAP}"
  DeleteRegKey HKCU "${HIMO_CLASSES}\Applications\himotoku.exe"
  DeleteRegKey HKCU "${HIMO_CLASSES}\himotoku.Image"
  !insertmacro UserPath Remove
!macroend
