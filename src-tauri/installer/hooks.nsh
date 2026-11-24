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

!macro NSIS_HOOK_POSTINSTALL
  ; Windows speichert Programmsymbole zwischen. Ohne diesen Hinweis zeigt die
  ; Desktop-Verknüpfung nach einem Update (z. B. neues Logo) oft noch das alte Symbol.
  ; SHCNE_ASSOCCHANGED (0x08000000) lässt den Explorer alle Symbole neu laden.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
