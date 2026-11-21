; DARKCORE – Installer-Hooks (NSIS)
; Wird von Tauri beim Bauen des Installers eingebunden.

!macro NSIS_HOOK_PREUNINSTALL
  ; Autostart-Eintrag entfernen, damit nach der Deinstallation nichts mehr
  ; auf eine gelöschte darkcore.exe zeigt. Bei einem Update (gleicher Pfad)
  ; bleibt er erhalten, sonst wäre der Autostart danach aus.
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "DARKCORE"
  ${EndIf}
!macroend
