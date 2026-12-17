# DARKCORE Demo bauen – für Screenshots, ohne die eigenen Daten zu zeigen.
#
#   .\scripts\demo-build.ps1
#
# Die Demo hat eine eigene Kennung (com.darkcore.demo) und einen eigenen Namen („DARKCORE Demo“):
# - installiert sich NEBEN DARKCORE, mit eigenem Datenordner (%APPDATA%\com.darkcore.demo)
# - legt beim ersten Start Beispieldaten an (Spiele, Spielzeit, Backlog, Ziele, Musik) – siehe src-tauri/src/demo.rs
# - sucht nicht nach Updates und wird NICHT veröffentlicht (kein latest.json, keine Signatur nötig)
# Einstellungen: src-tauri/tauri.demo.conf.json
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
$ErrorActionPreference = "Continue"
npx tauri build --config src-tauri/tauri.demo.conf.json 2>&1 | ForEach-Object { "$_" }
$ok = $LASTEXITCODE -eq 0
$ErrorActionPreference = "Stop"
if (-not $ok) { throw "Build der Demo fehlgeschlagen" }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$installer = Join-Path $root "src-tauri\target\release\bundle\nsis\DARKCORE Demo_${version}_x64-setup.exe"
if (Test-Path $installer) {
    Write-Host "Demo-Installer: $installer" -ForegroundColor Green
} else {
    Write-Warning "Build fertig, aber der Installer liegt nicht unter dem erwarteten Namen. Bitte in src-tauri\target\release\bundle\nsis nachsehen."
}
