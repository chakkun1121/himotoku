param(
  [Parameter(Mandatory)][ValidateSet('Install','Remove')][string]$Action,
  [Parameter(Mandatory)][ValidateSet('himotoku','himotoku-beta')][string]$Product
)
$ErrorActionPreference = 'Stop'
$hkcu = [Microsoft.Win32.Registry]::CurrentUser
$key = $hkcu.CreateSubKey('Environment')
$owner = $hkcu.CreateSubKey("Software\chakkun1121\$Product")
try {
  # Keep literal %USERPROFILE% etc., the original registry type and unrelated entries.
  $raw = $key.GetValue('Path', $null, 'DoNotExpandEnvironmentNames')
  $kind = if ($null -eq $raw) { 'ExpandString' } else { $key.GetValueKind('Path') }
  $parts = [string]$raw -split ';'
  if ($Action -eq 'Install') {
    foreach ($part in $parts) {
      if ([Environment]::ExpandEnvironmentVariables($part.Trim('"')).TrimEnd('\') -eq $PSScriptRoot) { return }
    }
    $path = if ($raw) { "$raw;$PSScriptRoot" } else { $PSScriptRoot }
    $key.SetValue('Path', $path, $kind)
    $owner.SetValue('AddedPath', $PSScriptRoot)
  } elseif ($owner.GetValue('AddedPath') -eq $PSScriptRoot) {
    $index = [Array]::LastIndexOf($parts, $PSScriptRoot)
    if ($index -ge 0) {
      $keep = [Collections.Generic.List[string]]::new([string[]]$parts)
      $keep.RemoveAt($index)
      if ($keep.Count) { $key.SetValue('Path', ($keep -join ';'), $kind) }
      else { $key.DeleteValue('Path') }
    }
    $owner.DeleteValue('AddedPath')
  }
} finally {
  $key.Dispose()
  $owner.Dispose()
}
