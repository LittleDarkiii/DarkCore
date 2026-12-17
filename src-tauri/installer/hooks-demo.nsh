; DARKCORE Demo – Installer-Hooks (NSIS), nur für die Demo-Version (scripts/demo-build.ps1).
; Entfernt beim Deinstallieren nur den Autostart-Eintrag der Demo – der Eintrag der echten App („DARKCORE“) bleibt.

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "DARKCORE Demo"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
