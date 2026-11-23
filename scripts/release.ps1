# DARKCORE – Neue Version veröffentlichen
# Anleitung: docs/RELEASE.md
#
#   .\scripts\release.ps1 -Notes "Was ist neu?"            # bauen + veröffentlichen
#   .\scripts\release.ps1 -Notes "..." -SkipBuild          # nur veröffentlichen (Build schon fertig)
#   .\scripts\release.ps1 -Notes "..." -DryRun             # nur latest.json erzeugen, nichts hochladen
param(
    [Parameter(Mandatory = $true)] [string]$Notes,
    [switch]$SkipBuild,
    [switch]$DryRun,
    [string]$KeyPath = "$env:USERPROFILE\.tauri\darkcore.key",
    [string]$Repo = "LittleDarkiii/DarkCore-Releases"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# 1. Version prüfen – muss in allen drei Dateien gleich sein
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$tauriVersion = (Get-Content src-tauri\tauri.conf.json -Raw | ConvertFrom-Json).version
$cargoVersion = ((Select-String -Path src-tauri\Cargo.toml -Pattern '^version = "(.+)"' | Select-Object -First 1).Matches[0].Groups[1].Value)
if ($version -ne $tauriVersion -or $version -ne $cargoVersion) {
    throw "Versionen stimmen nicht überein: package.json $version, tauri.conf.json $tauriVersion, Cargo.toml $cargoVersion"
}
$tag = "v$version"
Write-Host "DARKCORE $version wird vorbereitet …" -ForegroundColor Cyan

# 1b. Muss neuer sein als die veröffentlichte Version.
#     Sonst würde die Website eine ältere Version anbieten, und die App fände kein Update.
$latestUrl = "https://github.com/$Repo/releases/latest/download/latest.json"
try {
    $published = (Invoke-RestMethod -Uri $latestUrl -TimeoutSec 15).version
    if ([version]$version -le [version]$published) {
        throw "Version $version ist nicht neuer als die veröffentlichte Version $published. Bitte zuerst die Versionsnummer erhöhen."
    }
    Write-Host "Veröffentlicht ist $published → neu wird $version" -ForegroundColor Gray
} catch [System.Net.WebException] {
    Write-Warning "Konnte die veröffentlichte Version nicht abfragen ($($_.Exception.Message)). Prüfung übersprungen."
}

# 2. Signierter Build
if (-not $SkipBuild) {
    if (-not (Test-Path $KeyPath)) { throw "Signaturschlüssel fehlt: $KeyPath" }
    $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content $KeyPath -Raw
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
    $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
    # npm schreibt Hinweise nach stderr – das ist kein Fehler, entscheidend ist der Exit-Code
    $ErrorActionPreference = "Continue"
    npm run app:build 2>&1 | ForEach-Object { "$_" }
    $ok = $LASTEXITCODE -eq 0
    $ErrorActionPreference = "Stop"
    if (-not $ok) { throw "Build fehlgeschlagen" }
}

# 3. Dateien finden
$bundle = Join-Path $root "src-tauri\target\release\bundle\nsis"
$installerName = "DARKCORE_${version}_x64-setup.exe"
$installer = Join-Path $bundle $installerName
$sigFile = "$installer.sig"
if (-not (Test-Path $installer)) { throw "Installer nicht gefunden: $installer" }
if (-not (Test-Path $sigFile)) { throw "Signatur nicht gefunden: $sigFile (wurde mit Schlüssel gebaut?)" }

# 4. latest.json erzeugen (diese Datei fragt DARKCORE beim Start ab)
$latest = [ordered]@{
    version   = $version
    notes     = $Notes
    pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{
        "windows-x86_64" = [ordered]@{
            signature = (Get-Content $sigFile -Raw).Trim()
            url       = "https://github.com/$Repo/releases/download/$tag/$installerName"
        }
    }
}
$latestPath = Join-Path $bundle "latest.json"
$json = $latest | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($latestPath, $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host "latest.json erstellt: $latestPath" -ForegroundColor Green

if ($DryRun) { Write-Host "Probelauf – nichts hochgeladen."; return }

# 5. GitHub-Release im öffentlichen Repository anlegen
$ErrorActionPreference = "Continue"
# --latest: Dieses Release wird „Latest“. Davon hängen Update-Prüfung der App und Download der Website ab.
gh release create $tag $installer $sigFile $latestPath --repo $Repo --title "DARKCORE $version" --notes $Notes --latest 2>&1 | ForEach-Object { "$_" }
$ok = $LASTEXITCODE -eq 0
$ErrorActionPreference = "Stop"
if (-not $ok) { throw "Veröffentlichen fehlgeschlagen" }
Write-Host "Veröffentlicht: https://github.com/$Repo/releases/tag/$tag" -ForegroundColor Green

# 6. Kontrolle: Sehen App und Website die neue Version? (GitHub braucht manchmal einige Sekunden)
$seen = $null
# Bis zu 2 Minuten warten: GitHub stellt „latest“ manchmal erst nach einer Weile um (1.1.0: etwa 1 Minute)
foreach ($try in 1..12) {
    try { $seen = (Invoke-RestMethod -Uri "$($latestUrl)?t=$try$(Get-Random)" -TimeoutSec 15 -Headers @{ "Cache-Control" = "no-cache" }).version } catch { }
    if ($seen -eq $version) { break }
    Start-Sleep -Seconds 10
}
if ($seen -eq $version) {
    Write-Host "Update-Adresse liefert $version – installierte DARKCORE-Versionen finden das Update." -ForegroundColor Green
    Write-Host "Die Website (https://darkcore-website.vercel.app/#download) zeigt $version spätestens nach etwa 10 Minuten." -ForegroundColor Green
} else {
    Write-Warning "Update-Adresse liefert noch '$seen' statt $version. Bitte auf GitHub prüfen, ob das Release als 'Latest' markiert ist."
}
