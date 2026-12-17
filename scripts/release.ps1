# DARKCORE – Neue Version veröffentlichen
# Anleitung: docs/RELEASE.md
#
#   .\scripts\release.ps1 -Notes 'Neu: …' -NotesEn 'New: …' -DryRun   # bauen, Changelog-Eintrag anlegen, nichts hochladen
#   .\scripts\release.ps1 -SkipBuild                                  # veröffentlichen (Texte aus dem Changelog)
#
# Die Texte stehen in website/assets/changelog.json (eine Quelle für Website, GitHub und App-Update-Hinweis).
# Fehlt dort ein Eintrag für die Version, legt das Skript ihn aus -Notes (Deutsch) und -NotesEn (Englisch) an.
# Umlaute und „…“ sind erlaubt – Text in einfache Anführungszeichen '…' setzen. Mehrere Punkte mit „ | “ trennen.
param(
    [string]$Notes,
    [string]$NotesEn,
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
        $msg = "Version $version ist nicht neuer als die veröffentlichte Version $published. Bitte zuerst die Versionsnummer erhöhen."
        # Probelauf darf trotzdem laufen (z. B. um die Texte zu prüfen) – hochgeladen wird dabei nichts
        if ($DryRun) { Write-Warning $msg } else { throw $msg }
    }
    Write-Host "Veröffentlicht ist $published → neu wird $version" -ForegroundColor Gray
} catch [System.Net.WebException] {
    Write-Warning "Konnte die veröffentlichte Version nicht abfragen ($($_.Exception.Message)). Prüfung übersprungen."
}

# 1c. Texte aus dem Changelog der Website (Deutsch + Englisch, UTF-8)
$utf8 = New-Object System.Text.UTF8Encoding $false
$changelogPath = Join-Path $root "website\assets\changelog.json"
$changelogText = [System.IO.File]::ReadAllText($changelogPath, $utf8)
$entry = ($changelogText | ConvertFrom-Json).versions | Where-Object { $_.version -eq $version } | Select-Object -First 1
if (-not $entry) {
    if (-not $Notes -or -not $NotesEn) {
        throw "Kein Changelog-Eintrag für $version in website\assets\changelog.json. Bitte dort ergänzen oder -Notes (Deutsch) und -NotesEn (Englisch) angeben."
    }
    # Neuen Eintrag oben einfügen – die übrige Datei bleibt unverändert (keine Neuformatierung)
    $split = { param($t) @($t -split '\s*\|\s*' | ForEach-Object { $_.Trim() } | Where-Object { $_ }) }
    $q = { param($t) ($t | ConvertTo-Json -Compress) }
    $de = (& $split $Notes | ForEach-Object { "        " + (& $q $_) }) -join ",`n"
    $en = (& $split $NotesEn | ForEach-Object { "        " + (& $q $_) }) -join ",`n"
    $block = "`"versions`": [`n    {`n      `"version`": `"$version`",`n      `"date`": `"$((Get-Date).ToString('yyyy-MM-dd'))`",`n      `"de`": [`n$de`n      ],`n      `"en`": [`n$en`n      ]`n    },"
    $newText = $changelogText -replace '"versions":\s*\[', $block.Replace('$', '$$')
    $parsed = $newText | ConvertFrom-Json  # bricht ab, falls die Datei kaputt wäre – dann bleibt die alte stehen
    [System.IO.File]::WriteAllText($changelogPath, $newText, $utf8)
    $entry = $parsed.versions | Where-Object { $_.version -eq $version } | Select-Object -First 1
    Write-Host "Changelog-Eintrag für $version angelegt (website\assets\changelog.json) – bitte mit committen." -ForegroundColor Yellow
} elseif ($Notes -or $NotesEn) {
    Write-Warning "Für $version gibt es schon einen Changelog-Eintrag – -Notes/-NotesEn werden ignoriert."
}
# App-Update-Hinweis (latest.json): beide Sprachen in einer Zeile wie bisher; GitHub: Abschnitte je Sprache
# Punkte zu Sätzen verbinden (fehlt am Ende ein Satzzeichen, kommt ein Punkt dazu)
$sentences = { param($list) (@($list) | ForEach-Object { if ($_ -match '[.!?…]$') { $_ } else { "$_." } }) -join " " }
$appNotes = (& $sentences $entry.de) + " / " + (& $sentences $entry.en)
$ghNotes = "**Deutsch**`n`n" + ((@($entry.de) | ForEach-Object { "- $_" }) -join "`n") + "`n`n**English**`n`n" + ((@($entry.en) | ForEach-Object { "- $_" }) -join "`n")
Write-Host "Neu in $version`: $(@($entry.de) -join ' ')" -ForegroundColor Gray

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
    notes     = $appNotes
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
[System.IO.File]::WriteAllText($latestPath, $json, $utf8)
Write-Host "latest.json erstellt: $latestPath" -ForegroundColor Green

if ($DryRun) { Write-Host "Probelauf – nichts hochgeladen."; return }

# 5. GitHub-Release im öffentlichen Repository anlegen
$ErrorActionPreference = "Continue"
# --latest: Dieses Release wird „Latest“. Davon hängen Update-Prüfung der App und Download der Website ab.
# Notizen über eine UTF-8-Datei statt als Befehlszeilen-Text – so kommen Umlaute und „…“ sicher an
$notesFile = Join-Path $bundle "release-notes.md"
[System.IO.File]::WriteAllText($notesFile, $ghNotes, $utf8)
gh release create $tag $installer $sigFile $latestPath --repo $Repo --title "DARKCORE $version" --notes-file $notesFile --latest 2>&1 | ForEach-Object { "$_" }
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
