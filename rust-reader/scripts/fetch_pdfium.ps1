# Downloads PDFium for Windows x64 and copies pdfium.dll next to the release executable.
# Usage (from the repository root, after `cargo build --release` in rust-reader):
#   powershell -ExecutionPolicy Bypass -File rust-reader/scripts/fetch_pdfium.ps1

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$crateDir = Join-Path $repoRoot "rust-reader"
$exeDir = Join-Path $crateDir "target\release"

$tgzPath = Join-Path $env:TEMP "pdfium-win-x64.tgz"
$extractDir = Join-Path $env:TEMP "pdfium-win-x64"
$url = "https://github.com/bblanchon/pdfium-binaries/releases/latest/download/pdfium-win-x64.tgz"

Write-Host "Downloading PDFium from $url"
Invoke-WebRequest -Uri $url -OutFile $tgzPath

Write-Host "Extracting to $extractDir"
if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $extractDir | Out-Null
tar -xzf $tgzPath -C $extractDir
if ($LASTEXITCODE -ne 0) { throw "tar extraction failed" }

$dll = Join-Path $extractDir "bin\pdfium.dll"
if (-not (Test-Path $dll)) { throw "pdfium.dll not found in the downloaded archive" }

New-Item -ItemType Directory -Force -Path $exeDir | Out-Null
Copy-Item $dll (Join-Path $exeDir "pdfium.dll") -Force

Write-Host "Done. pdfium.dll copied to $exeDir"
Write-Host "You can now run: $exeDir\bookme-reader.exe"
