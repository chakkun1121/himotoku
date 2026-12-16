$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
cargo test --locked --release --lib --manifest-path src-tauri/Cargo.toml
bun run build:windows
$exe = @(Get-ChildItem src-tauri/target/release/bundle/nsis/*-setup.exe)
if ($exe.Count -ne 1) { throw 'Expected one NSIS installer' }
New-Item -ItemType Directory -Force artifacts | Out-Null
Copy-Item $exe[0].FullName artifacts/himotoku-windows-x64-setup.exe
Copy-Item src-tauri/target/release/himotoku.exe artifacts/himotoku-windows-x64.exe
node scripts/winget.mjs
if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
  winget validate --manifest winget
}
Compress-Archive -Path winget/*.yaml -DestinationPath artifacts/himotoku-winget.zip -Force

# Exercise the same silent installer used by WinGet on the disposable runner.
$result = Start-Process -FilePath $exe[0].FullName -ArgumentList '/S' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "NSIS failed: $($result.ExitCode)" }
$app = Join-Path $env:LOCALAPPDATA 'himotoku/himotoku.exe'
if (!(Test-Path $app)) { throw 'Installed executable not found' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ((Get-Item $app).VersionInfo.ProductVersion -notin @($version, "$version.0")) {
  throw "Unexpected installed version: $((Get-Item $app).VersionInfo.ProductVersion)"
}
