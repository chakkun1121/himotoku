$ErrorActionPreference = 'Stop'
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
# Resolve the command using the persisted PATH a new terminal receives.
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
$app = (Get-Command himotoku.exe -CommandType Application -ErrorAction Stop).Source
$manifest = Get-Content published-winget/chakkun1121.himotoku.installer.yaml -Raw
$pattern = "(?m)^  - Architecture: $arch\r?\n    InstallerUrl: [^\r\n]+\r?\n    InstallerSha256: ([A-Fa-f0-9]{64})"
if ($manifest -notmatch $pattern) { throw "Missing $arch manifest" }
if ($manifest.Contains('InstallerType: portable')) {
  if ((Get-FileHash $app).Hash -ne $Matches[1]) { throw 'WinGet installed binary mismatch' }
} else {
  ./scripts/windows-shell.ps1
  if ($app -ne (Join-Path $env:LOCALAPPDATA 'himotoku\himotoku.exe')) { throw "Unexpected command: $app" }
  if ($manifest -notmatch '(?m)^PackageVersion: ([\d.]+)') { throw 'Missing version' }
  $version = $Matches[1]
  if ((Get-Item $app).VersionInfo.ProductVersion -notin @($version, "$version.0")) { throw 'Wrong installed version' }
  node scripts/windows-arch.mjs $app $arch
  if ($LASTEXITCODE) { throw 'Wrong installed CPU' }
}
Write-Host "Verified WinGet installation on $arch."
