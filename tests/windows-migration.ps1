param([string]$Product,[string]$Setup,[string]$Version)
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
$result = Start-Process $remove -ArgumentList '/S' -Wait -PassThru
if ($result.ExitCode -ne 0 -or (Test-Path $key)) { throw 'Migration cleanup failed' }
if ((Get-Content $userFile) -ne 'original') { throw 'Unrelated file changed' }
