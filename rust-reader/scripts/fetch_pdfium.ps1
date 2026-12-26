# Downloads PDFium for Windows x64 and copies pdfium.dll next to the release executable.
# Usage (from the repository root, after `cargo build --release` in rust-reader):
#   powershell -ExecutionPolicy Bypass -File rust-reader/scripts/fetch_pdfium.ps1

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$crateDir = Join-Path $repoRoot "rust-reader"
$exeDir = Join-Path $crateDir "target\release"

$zipPath = Join-Path $env:TEMP "pdfium-windows-x64.zip"
$extractDir = Join-Path $env:TEMP "pdfium-windows-x64"
$url = "https://github.com/bblanchon/pdfium-binaries/releases/latest/download/pdfium-windows-x64.zip"

Write-Host "Downloading PDFium from $url"
Invoke-WebRequest -Uri $url -OutFile $zipPath

Write-Host "Extracting to $extractDir"
if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $extractDir)

$dll = Join-Path $extractDir "bin\pdfium.dll"
if (-not (Test-Path $dll)) { throw "pdfium.dll not found in the downloaded archive" }

New-Item -ItemType Directory -Force -Path $exeDir | Out-Null
Copy-Item $dll (Join-Path $exeDir "pdfium.dll") -Force

Write-Host "Done. pdfium.dll copied to $exeDir"
Write-Host "You can now run: $exeDir\bookme-reader.exe"
