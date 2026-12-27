param([switch]$Removed,[string]$Product='himotoku')
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA $Product
$app = Join-Path $root "$Product.exe"
$paths = [Environment]::GetEnvironmentVariable('Path','User') -split ';'
$count = @($paths | Where-Object { $_ -eq $root }).Count
if ($count -ne [int](!$Removed)) { throw "Unexpected PATH entries: $count" }

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'DesktopDirectory','Programs') {
  $link = Join-Path ([Environment]::GetFolderPath($folder)) "$Product.lnk"
  if ($Removed) {
    if (Test-Path $link) { throw "Leftover shortcut: $link" }
  } elseif (!(Test-Path $link) -or $shell.CreateShortcut($link).TargetPath -ne $app) {
    throw "Missing or incorrect shortcut: $link"
  }
}
$hkcu = [Microsoft.Win32.Registry]::CurrentUser
foreach ($ext in 'jpg','jpeg','png','webp','gif','tif','tiff','jxl','jp2','j2k','j2c','jpc','jfif','jpe','jpg2','btf','tf8','bigtiff','bmp') {
  $key = $hkcu.OpenSubKey("Software\Classes\.$ext\OpenWithProgids")
  $present = $null -ne $key -and $key.GetValueNames() -contains "$Product.Image"
  if ($key) { $key.Dispose() }
  if ($present -eq [bool]$Removed) { throw "Unexpected OpenWithProgids for .$ext" }
}
foreach ($id in $Product,"$Product.Image","Applications\$Product.exe") {
  $key = $hkcu.OpenSubKey("Software\Classes\$id\shell\open\command")
  if ($Removed) {
    if ($key) { throw "Leftover command: $id" }
  } elseif (!$key -or $key.GetValue('') -ne ('"{0}" "%1"' -f $app)) {
    throw "Wrong command: $id"
  }
  if ($key) { $key.Dispose() }
}

foreach ($name in "Software\chakkun1121\$Product","Software\Microsoft\Windows\CurrentVersion\Uninstall\$Product") {
  $key = $hkcu.OpenSubKey($name)
  $exists = $null -ne $key
  if ($key) { $key.Dispose() }
  if ($exists -eq [bool]$Removed) { throw "Unexpected registry state: $name" }
}
$registered = $hkcu.OpenSubKey('Software\RegisteredApplications').GetValue($Product)
if ([bool]$registered -eq [bool]$Removed) { throw "Unexpected application registration" }
