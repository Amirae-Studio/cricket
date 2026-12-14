# Builds the YouTube Playables upload bundle: dist\willow-kings-playable.zip
# (index.html at the root, css\ and js\ next to it; no README, no dev files).
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$stage = Join-Path $root 'dist\bundle'
$zip = Join-Path $root 'dist\willow-kings-playable.zip'

if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force (Join-Path $stage 'css') | Out-Null
New-Item -ItemType Directory -Force (Join-Path $stage 'js') | Out-Null

Copy-Item (Join-Path $root 'css\style.css') (Join-Path $stage 'css')
Get-ChildItem (Join-Path $root 'js') -Filter *.js | Copy-Item -Destination (Join-Path $stage 'js')
New-Item -ItemType Directory -Force (Join-Path $stage 'assets') | Out-Null
Get-ChildItem (Join-Path $root 'assets') -Filter *.webp | Copy-Item -Destination (Join-Path $stage 'assets')

# drop the local cache-busting "?v=N" query strings: the bundle uses plain relative paths
$html = Get-Content (Join-Path $root 'index.html') -Raw -Encoding UTF8
$html = $html -replace '\?v=\d+', ''
[System.IO.File]::WriteAllText((Join-Path $stage 'index.html'), $html, (New-Object System.Text.UTF8Encoding $false))

# write the zip by hand so entry names use forward slashes (Compress-Archive in Windows PowerShell 5.1 writes backslashes)
if (Test-Path $zip) { Remove-Item -Force $zip }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$fs = [System.IO.File]::Open($zip, 'Create')
$archive = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
Get-ChildItem $stage -Recurse -File | ForEach-Object {
  $name = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $name, 'Optimal') | Out-Null
}
$archive.Dispose(); $fs.Dispose()
$kb = [math]::Round((Get-Item $zip).Length / 1KB)
Write-Host "Built $zip ($kb KB)"
