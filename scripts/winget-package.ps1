$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
node scripts/winget.mjs
winget validate --manifest winget
Compress-Archive -Path winget/*.yaml -DestinationPath artifacts/himotoku-winget.zip -Force
