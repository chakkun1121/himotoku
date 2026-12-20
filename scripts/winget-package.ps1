$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
node scripts/winget.mjs
winget validate --manifest winget
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$name = if ($version.Contains('-beta.')) { "himotoku-beta-v$version-winget" } else { 'himotoku-winget' }
Compress-Archive -Path winget/*.yaml -DestinationPath "artifacts/$name.zip" -Force
