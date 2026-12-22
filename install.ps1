param(
  [string]$Version = $env:BUNQUEUE_DASHBOARD_VERSION,
  [string]$InstallDir = $env:BUNQUEUE_DASHBOARD_INSTALL_DIR,
  [switch]$NoModifyPath,
  [switch]$NoStart,
  [switch]$Uninstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# The built-in progress display makes Windows PowerShell downloads many times slower.
$ProgressPreference = 'SilentlyContinue'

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
    Write-Host "  Removed $TargetBin"
  } else {
    Write-Host "  Nothing to remove at $TargetBin"
  }
  Remove-Item -LiteralPath "$TargetBin.old" -Force -ErrorAction SilentlyContinue
  $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not $NoModifyPath -and $UserPath -and ($UserPath.Split(';') -contains $InstallDir)) {
    $Kept = @($UserPath.Split(';') | Where-Object { $_ -and $_ -ne $InstallDir }) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $Kept, 'User')
    Write-Host "  Removed $InstallDir from your user PATH"
  }
  return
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

function Get-PublishedHash([string]$Path, [string]$Name) {
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$' -and $Matches[2].Trim() -eq $Name) {
      return ([regex]::Match($line, '^[0-9a-fA-F]{64}')).Value.ToLowerInvariant()
    }
  }
  return $null
}

function Get-Sha256([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Expand-Gzip([string]$Source, [string]$Destination) {
  $In = [System.IO.File]::OpenRead($Source)
  try {
    $Gzip = New-Object System.IO.Compression.GZipStream($In, [System.IO.Compression.CompressionMode]::Decompress)
    $Out = [System.IO.File]::Create($Destination)
    try { $Gzip.CopyTo($Out) } finally { $Out.Dispose(); $Gzip.Dispose() }
  } finally {
    $In.Dispose()
  }
}

$StagedBin = $null
$Upgrade = Test-Path -LiteralPath $TargetBin
try {
  $SumsTmp = Join-Path $TempDir 'SHA256SUMS'
  Write-Host ""
  Write-Host "  bunqueue dashboard $Tag"
  Write-Host ""
  Invoke-WebRequest -Uri "$DownloadBase/SHA256SUMS" -OutFile $SumsTmp -UseBasicParsing

  $RawHash = Get-PublishedHash $SumsTmp $Asset
  if ($Upgrade -and $RawHash -and (Get-Sha256 $TargetBin) -eq $RawHash) {
    Write-Host "  $TargetBin is already up to date"
  } else {
    # Releases since 1.7.0 also publish the program compressed, less than half the size.
    $File = "$Asset.gz"
    $ExpectedHash = Get-PublishedHash $SumsTmp $File
    if (-not $ExpectedHash) {
      $File = $Asset
      $ExpectedHash = $RawHash
    }
    if (-not $ExpectedHash) {
      throw "Asset $Asset not found in SHA256SUMS"
    }

    Write-Host "  Downloading for Windows $Arch..."
    $Download = Join-Path $TempDir $File
    Invoke-WebRequest -Uri "$DownloadBase/$File" -OutFile $Download -UseBasicParsing
    $ActualHash = Get-Sha256 $Download
    if ($ActualHash -ne $ExpectedHash) {
      throw "SHA-256 checksum mismatch for $File (expected $ExpectedHash, got $ActualHash)"
    }
    Write-Host "  Checksum verified"

    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    $StagedBin = Join-Path $InstallDir (".bunqueue-dashboard.tmp." + $PID + ".exe")
    if ($File.EndsWith('.gz')) {
      Expand-Gzip $Download $StagedBin
    } else {
      Copy-Item -LiteralPath $Download -Destination $StagedBin -Force
    }
    if ($Upgrade) {
      # A running program cannot be replaced on Windows, but it can be renamed.
      Remove-Item -LiteralPath "$TargetBin.old" -Force -ErrorAction SilentlyContinue
      Move-Item -LiteralPath $TargetBin -Destination "$TargetBin.old" -Force
    }
    Move-Item -LiteralPath $StagedBin -Destination $TargetBin -Force
    $StagedBin = $null
    Remove-Item -LiteralPath "$TargetBin.old" -Force -ErrorAction SilentlyContinue
    Write-Host "  Installed to $TargetBin"
  }

  if (-not $NoModifyPath) {
    $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $Entries = if ($UserPath) { $UserPath.Split(';') | Where-Object { $_ } } else { @() }
    if ($Entries -notcontains $InstallDir) {
      $NewPath = if ($UserPath) { "$UserPath;$InstallDir" } else { $InstallDir }
      [Environment]::SetEnvironmentVariable('Path', $NewPath, 'User')
      Write-Host "  Added $InstallDir to your user PATH"
    }
    if ($env:Path.Split(';') -notcontains $InstallDir) { $env:Path = "$env:Path;$InstallDir" }
    $Command = 'bunqueue-dashboard'
  } else {
    $Command = $TargetBin
  }
} finally {
  if ($StagedBin -and (Test-Path -LiteralPath $StagedBin)) {
    Remove-Item -LiteralPath $StagedBin -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $TempDir) {
    Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Write-Host ""
if ($Upgrade) {
  Write-Host "  Restart the dashboard to use this version: $Command --open"
} elseif ($NoStart -or $env:CI -or [Console]::IsOutputRedirected) {
  Write-Host "  Start it: $Command --open"
} else {
  Write-Host "  Opening the dashboard. Next time run: $Command --open"
  & $TargetBin --open
}
