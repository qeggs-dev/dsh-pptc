#Requires -Version 7.0
<#
.SYNOPSIS
    Build the distributable artifacts for @qeggs-dev/dsh-pptc.

.DESCRIPTION
    Produces two files in <plugin>/dist (git-ignored):
      dsh-pptc-<version>.tgz         installable package (npm pack, package.json files list)
      dsh-pptc-skill-<version>.zip   agent-facing skill bundle: SKILL.md,
                                      references/ and plugin/dsh-pptc-<version>.tgz

.EXAMPLE
    pwsh -File packaging/build.ps1
#>
[CmdletBinding()]
param([switch]$KeepStage)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$name = 'dsh-pptc'
$dist = Join-Path $root 'dist'
$manifest = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$version = $manifest.version
if ([string]::IsNullOrWhiteSpace($version)) { throw 'package.json has no version' }

New-Item -ItemType Directory -Force -Path $dist | Out-Null
Get-ChildItem -LiteralPath $dist -File | Where-Object { $_.Name -like "$name-*" } | Remove-Item -Force
Remove-Item -LiteralPath (Join-Path $dist 'stage') -Recurse -Force -ErrorAction SilentlyContinue

# 1. Pack the package with its manifest files list.
Push-Location $root
try {
    # The sandbox cannot write the ambient npm cache; keep it inside the repo.
    $npmCache = Join-Path $root '.tmp\npm-cache'
    New-Item -ItemType Directory -Force -Path $npmCache | Out-Null
    & npm pack --ignore-scripts --cache $npmCache
    if ($LASTEXITCODE -ne 0) { throw "npm pack exited with $LASTEXITCODE" }
} finally { Pop-Location }

$produced = Get-ChildItem -LiteralPath $root -File -Filter '*.tgz' |
    Where-Object { $_.Name -like "*$name*" } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($null -eq $produced) { throw 'npm pack produced no tarball' }
$tarball = Join-Path $dist "$name-$version.tgz"
Move-Item -LiteralPath $produced.FullName -Destination $tarball -Force

# 2. Stage the skill bundle: root SKILL.md, docs as references/, and the tarball.
$bundle = Join-Path $dist "stage\$name"
$refs = Join-Path $bundle 'references'
$pluginDir = Join-Path $bundle 'plugin'
New-Item -ItemType Directory -Force -Path $refs, $pluginDir | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'SKILL.md') -Destination $bundle -Force
foreach ($doc in @('USAGE.md', 'BOUNDARIES.md', 'VERIFICATION.md', 'DEVELOPMENT.md')) {
    Copy-Item -LiteralPath (Join-Path $root "docs\$doc") -Destination (Join-Path $refs $doc) -Force
}
Copy-Item -LiteralPath $tarball -Destination (Join-Path $pluginDir "$name-$version.tgz") -Force

foreach ($required in @('SKILL.md', 'references\USAGE.md', 'references\BOUNDARIES.md', "plugin\$name-$version.tgz")) {
    if (-not (Test-Path -LiteralPath (Join-Path $bundle $required))) { throw "staged bundle missing $required" }
}

# 3. Zip with the bundle directory as archive root.
$zip = Join-Path $dist "$name-skill-$version.zip"
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
Compress-Archive -Path $bundle -DestinationPath $zip -CompressionLevel Optimal
if (-not $KeepStage) { Remove-Item -LiteralPath (Join-Path $dist 'stage') -Recurse -Force }

Get-ChildItem -LiteralPath $dist -File | Sort-Object Name | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    '{0,-40} {1,10:N0} B  sha256 {2}' -f $_.Name, $_.Length, $hash
}
