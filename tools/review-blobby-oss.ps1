[CmdletBinding(DefaultParameterSetName = 'Refresh')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Refresh')][string]$InstalledBridge,
    [Parameter(Mandatory, ParameterSetName = 'Launch')][string]$OssRepo,
    [Parameter(Mandatory, ParameterSetName = 'Launch')][string]$SourceUserDataDir,
    [Parameter(Mandatory, ParameterSetName = 'Launch')][string]$SourceSharedDataDir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$bridge = Join-Path $root 'extension'
if ($PSCmdlet.ParameterSetName -eq 'Refresh') {
    $installed = (Resolve-Path -LiteralPath $InstalledBridge).Path
    $manifest = Get-Content -LiteralPath (Join-Path $installed 'package.json') -Raw | ConvertFrom-Json
    if ($manifest.publisher -ne 'chryw' -or $manifest.name -ne 'blobby-bridge') {
        throw "Not a Blobby Bridge installation: $installed"
    }
} else {
    $oss = (Resolve-Path -LiteralPath $OssRepo).Path
    $launcher = Join-Path $oss 'scripts\code-oss-launcher\launch.ts'
    if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { throw "Managed Code OSS launcher not found: $launcher" }
    $sourceProfile = (Resolve-Path -LiteralPath $SourceUserDataDir).Path
    $sourceShared = (Resolve-Path -LiteralPath $SourceSharedDataDir).Path
}

$plugin = Join-Path $root 'extension\tamagotchi-plugin\com.github.copilot\extensions\tamagotchi'
$discovery = Join-Path $root '.github\extensions'
$entry = Join-Path $discovery 'blobby-tamagotchi'
$existing = Get-Item -LiteralPath $entry -ErrorAction SilentlyContinue
if ($existing -and ($existing.LinkType -ne 'Junction' -or $existing.Target -ne $plugin)) {
    throw "Tamagotchi discovery points somewhere else: $entry"
}

& python -B (Join-Path $root 'extension\tamagotchi-plugin\prepare.py')
if ($LASTEXITCODE -ne 0) { throw 'Blobby art preparation failed.' }
if (-not $existing) {
    New-Item -ItemType Directory -Force -Path $discovery | Out-Null
    New-Item -ItemType Junction -Path $entry -Target $plugin | Out-Null
}

if ($PSCmdlet.ParameterSetName -eq 'Refresh') {
    $runtime = @('package.json', 'blobby.svg', 'blobby-house-color-theme.json', 'extension.cjs', 'house.cjs',
        'pet.cjs', 'room.cjs', 'save.cjs', 'shell.cjs', 'sources.cjs', 'backdrop')
    foreach ($name in $runtime) {
        Copy-Item -LiteralPath (Join-Path $bridge $name) -Destination $installed -Recurse -Force
    }
    Write-Output 'Refreshed Blobby. Reload the existing OSS window when ready; no new window was opened.'
    return
}

$arguments = @('--repo', $oss, '--skip-prelaunch', '--agents', '--reuse', '--session-title', 'Blobby OSS review',
    '--source-user-data-dir', $sourceProfile, '--', "--extensionDevelopmentPath=$bridge", $root)
$previousReview = $env:BLOBBY_OSS_REVIEW
$previousShared = $env:CODE_OSS_DEV_AUTHED_SHARED_DATA_DIR
try {
    $env:BLOBBY_OSS_REVIEW = '1'
    $env:CODE_OSS_DEV_AUTHED_SHARED_DATA_DIR = $sourceShared
    & node $launcher @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Blobby OSS review launch failed.' }
} finally {
    $env:BLOBBY_OSS_REVIEW = $previousReview
    $env:CODE_OSS_DEV_AUTHED_SHARED_DATA_DIR = $previousShared
}
