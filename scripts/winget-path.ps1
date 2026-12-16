$ErrorActionPreference = 'Stop'
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
# Resolve the command using the persisted PATH a new terminal receives.
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
$app = (Get-Command himotoku.exe -CommandType Application -ErrorAction Stop).Source
$manifest = Get-Content published-winget/chakkun1121.himotoku.installer.yaml -Raw
$pattern = "(?m)^  - Architecture: $arch\r?\n    InstallerUrl: [^\r\n]+\r?\n    InstallerSha256: ([A-Fa-f0-9]{64})"
if ($manifest -notmatch $pattern) { throw "Missing $arch manifest" }
if ((Get-FileHash $app).Hash -ne $Matches[1]) { throw 'WinGet installed binary mismatch' }
Write-Host "PATH resolved himotoku on $arch and the SHA256 matches."
