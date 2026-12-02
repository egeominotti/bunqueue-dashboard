param(
  [string]$Version = $env:BUNQUEUE_DASHBOARD_VERSION,
  [string]$InstallDir = $env:BUNQUEUE_DASHBOARD_INSTALL_DIR,
  [switch]$NoModifyPath,
  [switch]$Uninstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'egeominotti/bunqueue-dashboard'
$ReleaseBase = if ($env:BUNQUEUE_DASHBOARD_RELEASE_BASE_URL) {
  $env:BUNQUEUE_DASHBOARD_RELEASE_BASE_URL.TrimEnd('/')
} else {
  "https://github.com/$Repo/releases"
}

$IsLocalTestBase = ($ReleaseBase -match '^http://(127\.0\.0\.1|localhost)(:[0-9]{1,5})?(/|$)') -and ($ReleaseBase -notmatch '@')
if (-not ($ReleaseBase -match '^https://') -and -not $IsLocalTestBase) {
  throw "Release base URL must use https:// (got: $ReleaseBase)"
}

if (-not $InstallDir) {
  $InstallDir = Join-Path $HOME '.local\bin'
}

$TargetBin = Join-Path $InstallDir 'bunqueue-dashboard.exe'

if ($Uninstall) {
  if (Test-Path -LiteralPath $TargetBin) {
    Remove-Item -LiteralPath $TargetBin -Force
    Write-Host "Removed $TargetBin"
  } else {
    Write-Host "Nothing to remove at $TargetBin"
  }
  exit 0
}

$TagPattern = '^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z._-]+)?$'

function Assert-ValidTag([string]$Candidate) {
  if ($Candidate -notmatch $TagPattern) {
    throw "Invalid release tag: $Candidate"
  }
}

function Resolve-LatestTag([string]$BaseUrl) {
  $request = [System.Net.HttpWebRequest]::Create("$BaseUrl/latest")
  $request.Method = 'HEAD'
  $request.AllowAutoRedirect = $false
  $request.Timeout = 15000
  try {
    $response = $request.GetResponse()
  } catch [System.Net.WebException] {
    $response = $_.Exception.Response
    if (-not $response) { throw }
  }
  try {
    $location = $response.Headers['Location']
  } finally {
    $response.Close()
  }
  if (-not $location -or $location -notmatch '/releases/tag/([^?#]+)(?:[?#].*)?$') {
    throw "Could not resolve latest release tag from $BaseUrl/latest"
  }
  $resolved = $Matches[1]
  Assert-ValidTag $resolved
  return $resolved
}

$Arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($Arch -ne 'x64' -and $Arch -ne 'arm64') {
  throw "Unsupported Windows architecture: $Arch. Supported: x64."
}

if ($Version) {
  $Tag = if ($Version.StartsWith('v')) { $Version } else { "v$Version" }
  Assert-ValidTag $Tag
} else {
  $Tag = Resolve-LatestTag $ReleaseBase
}

$Asset = "bunqueue-dashboard-$Tag-windows-x64.exe"
$DownloadBase = "$ReleaseBase/download/$Tag"
$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("bunqueue-dashboard-install-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

$StagedBin = $null
try {
  $BinTmp = Join-Path $TempDir $Asset
  $SumsTmp = Join-Path $TempDir 'SHA256SUMS'

  Write-Host "Downloading $Asset ($Tag)..."
  Invoke-WebRequest -Uri "$DownloadBase/$Asset" -OutFile $BinTmp -UseBasicParsing
  Invoke-WebRequest -Uri "$DownloadBase/SHA256SUMS" -OutFile $SumsTmp -UseBasicParsing

  $ExpectedHash = $null
  foreach ($line in Get-Content -LiteralPath $SumsTmp) {
    if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
      if ($Matches[2].Trim() -eq $Asset) {
        $ExpectedHash = $Matches[1].ToLowerInvariant()
        break
      }
    }
  }
  if (-not $ExpectedHash) {
    throw "Asset $Asset not found in SHA256SUMS"
  }

  $ActualHash = (Get-FileHash -LiteralPath $BinTmp -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($ActualHash -ne $ExpectedHash) {
    throw "SHA-256 checksum mismatch for $Asset (expected $ExpectedHash, got $ActualHash)"
  }

  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  $StagedBin = Join-Path $InstallDir (".bunqueue-dashboard.tmp." + $PID + ".exe")
  Copy-Item -LiteralPath $BinTmp -Destination $StagedBin -Force
  Move-Item -LiteralPath $StagedBin -Destination $TargetBin -Force
  $StagedBin = $null

  Write-Host "Installed bunqueue-dashboard $Tag to $TargetBin"

  if (-not $NoModifyPath) {
    $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $Entries = if ($UserPath) { $UserPath.Split(';') | Where-Object { $_ } } else { @() }
    if ($Entries -notcontains $InstallDir) {
      $NewPath = if ($UserPath) { "$UserPath;$InstallDir" } else { $InstallDir }
      [Environment]::SetEnvironmentVariable('Path', $NewPath, 'User')
      Write-Host "Added $InstallDir to your user PATH. Open a new terminal and run: bunqueue-dashboard --open"
    } else {
      Write-Host "Run: bunqueue-dashboard --open"
    }
  } else {
    Write-Host "Run: $TargetBin --open"
  }
} finally {
  if ($StagedBin -and (Test-Path -LiteralPath $StagedBin)) {
    Remove-Item -LiteralPath $StagedBin -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $TempDir) {
    Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
