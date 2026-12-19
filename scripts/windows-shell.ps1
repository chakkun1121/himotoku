param([switch]$Removed)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'himotoku'
$app = Join-Path $root 'himotoku.exe'
$paths = [Environment]::GetEnvironmentVariable('Path','User') -split ';'
$count = @($paths | Where-Object { $_ -eq $root }).Count
if ($count -ne [int](!$Removed)) { throw "Unexpected PATH entries: $count" }

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'DesktopDirectory','Programs') {
  $link = Join-Path ([Environment]::GetFolderPath($folder)) 'himotoku.lnk'
  if ($Removed) {
    if (Test-Path $link) { throw "Leftover shortcut: $link" }
  } elseif (!(Test-Path $link) -or $shell.CreateShortcut($link).TargetPath -ne $app) {
    throw "Missing or incorrect shortcut: $link"
  }
}
$hkcu = [Microsoft.Win32.Registry]::CurrentUser
foreach ($ext in 'jpg','jpeg','png','webp','gif','tif','tiff') {
  $key = $hkcu.OpenSubKey("Software\Classes\.$ext\OpenWithProgids")
  $present = $null -ne $key -and $key.GetValueNames() -contains 'himotoku.Image'
  if ($present -eq [bool]$Removed) { throw "Unexpected OpenWithProgids for .$ext" }
}
foreach ($id in 'himotoku.Image','Applications\himotoku.exe') {
  $key = $hkcu.OpenSubKey("Software\Classes\$id\shell\open\command")
  if ($Removed) {
    if ($key) { throw "Leftover command: $id" }
  } elseif (!$key -or $key.GetValue('') -ne ('"{0}" "%1"' -f $app)) {
    throw "Wrong command: $id"
  }
}
