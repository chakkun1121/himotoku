param(
  [ValidateSet('arm64','x64')][string]$Arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant(),
  [switch]$PortableOnly
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Arch = $Arch.ToLowerInvariant()
$cpu = if ($Arch -eq 'arm64') { 'aarch64' } else { 'x86_64' }
$target = "$cpu-pc-windows-msvc"
$hostTarget = ((rustc -vV | Select-String '^host: ').Line -split ' ')[1]
$release = 'src-tauri/target/release'
$targetArgs = @()
if ($hostTarget -ne $target) {
  rustup target add $target
  $targetArgs = @('--target', $target)
  $release = "src-tauri/target/$target/release"
}
cargo test --locked --release --lib --manifest-path src-tauri/Cargo.toml @targetArgs
if ($PortableOnly) {
  bun run tauri build --no-bundle @targetArgs
} else {
  bun run build:windows @targetArgs
}

New-Item -ItemType Directory -Force artifacts | Out-Null
$binary = "artifacts/himotoku-windows-$Arch.exe"
Copy-Item "$release/himotoku.exe" $binary
node scripts/windows-arch.mjs $binary $Arch
if (!$PortableOnly) {
  $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
  $setup = @(Get-ChildItem "$release/bundle/nsis/himotoku_${version}_*-setup.exe" |
    Where-Object { $_.BaseName -in @("himotoku_${version}_${Arch}-setup", "himotoku_${version}_${cpu}-setup") })
  if ($setup.Count -ne 1) { throw "Expected a $version $Arch installer" }
  $exe = $setup[0]
  Copy-Item $exe.FullName "artifacts/himotoku-windows-$Arch-setup.exe"
  # NSIS itself can be x86. Check the installed payload, not the bootstrapper.
  function ReadUserPath {
    [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment').GetValue('Path',$null,'DoNotExpandEnvironmentNames')
  }
  function ReadPngDefault {
    [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\Classes\.png','','')
  }
  $before = ReadUserPath
  $png = ReadPngDefault
  $result = Start-Process -FilePath $exe.FullName -ArgumentList '/S' -Wait -PassThru
  if ($result.ExitCode -ne 0) { throw "NSIS failed: $($result.ExitCode)" }
  $app = Join-Path $env:LOCALAPPDATA 'himotoku/himotoku.exe'
  if ((Get-Item $app).VersionInfo.ProductVersion -notin @($version, "$version.0")) {
    throw "Unexpected installed version: $((Get-Item $app).VersionInfo.ProductVersion)"
  }
  node scripts/windows-arch.mjs $binary $Arch $app
  ./scripts/windows-shell.ps1
  if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed' }
  $uninstaller = Join-Path (Split-Path $app) 'uninstall.exe'
  $result = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($result.ExitCode -ne 0) { throw "Uninstall failed: $($result.ExitCode)" }
  ./scripts/windows-shell.ps1 -Removed
  if ((ReadUserPath) -cne $before) { throw 'User PATH was not restored' }
  if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed on removal' }
}
