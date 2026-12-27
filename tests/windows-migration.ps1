param([string]$Product,[string]$Setup,[string]$Version,[string]$Identifier)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Requires a clean Windows runner' }

# Simulate the previous setup layout, including its quoted location and unquoted /D argument.
$folder = Join-Path $env:RUNNER_TEMP "Old $Product"
$app = Join-Path $folder "$Product.exe"
$remove = Join-Path $folder 'uninstall.exe'
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$Product"
if ((Test-Path $folder) -or (Test-Path $key)) { throw 'Existing installation' }
New-Item -ItemType Directory $folder | Out-Null
New-Item $key | Out-Null
Set-ItemProperty $key InstallLocation ('"{0}"' -f $folder)
Set-ItemProperty $key DisplayVersion '0.1.0'
Set-Content $app 'previous binary'
Set-Content $remove 'previous uninstaller'
$userFile = Join-Path $folder 'original.jpg'
Set-Content $userFile 'original'
$result = Start-Process $Setup -ArgumentList '/S','/UPDATE','/HIMO',"/D=$folder" -Wait -PassThru
if ($result.ExitCode -ne 0) { throw 'Migration failed' }
if ((Get-ItemProperty $key).DisplayVersion -ne $Version) { throw 'Wrong migrated version' }
if (!(Test-Path "$folder/v$Version/$Product.exe")) { throw 'Missing versioned application' }
$legacy = "Software\himotoku\$Product"
$old = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($legacy)
$old.SetValue('', $folder)
$old.Dispose()
$recent = "$env:APPDATA/$Identifier/recent"
$private = @("$recent/0123456789abcdef.json","$env:LOCALAPPDATA/$Identifier/EBWebView/Default/history","$env:LOCALAPPDATA/$Identifier/decoded-v1/sample.scan")
foreach ($file in $private) {
  New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null
  Set-Content $file $userFile
}
Set-Content "$recent/keep.jpg" 'original'
$result = Start-Process $remove -ArgumentList '/S','/Purge' -Wait -PassThru
foreach ($file in $private + @("$HOME/.config/$Identifier/settings.json","HKCU:\$legacy")) {
  if (Test-Path $file) { throw "Leftover data: $file" }
}
if (!(Test-Path "$recent/keep.jpg")) { throw 'Unrelated file in recent directory removed' }
if ($result.ExitCode -ne 0 -or (Test-Path $key)) { throw 'Migration cleanup failed' }
if ((Get-Content $userFile) -ne 'original') { throw 'Unrelated file changed' }
