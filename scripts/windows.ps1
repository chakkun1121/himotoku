param(
  [ValidateSet('arm64','x64')][string]$Arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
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
$config = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
$product = $config.productName
$version = $config.version
$prefix = if ($product -eq 'himotoku-beta') { "$product-v$version" } else { $product }
bun run build:windows @targetArgs

New-Item -ItemType Directory -Force artifacts | Out-Null
$binary = "artifacts/$prefix-windows-$Arch.exe"
Copy-Item "$release/$product.exe" $binary
node scripts/windows-arch.mjs $binary $Arch
$setup = @(Get-ChildItem "$release/bundle/nsis/${product}_${version}_*-setup.exe" |
  Where-Object { $_.BaseName -in @("${product}_${version}_${Arch}-setup", "${product}_${version}_${cpu}-setup") })
if ($setup.Count -ne 1) { throw "Expected a $version $Arch installer" }
$exe = $setup[0]
Copy-Item $exe.FullName "artifacts/$prefix-windows-$Arch-setup.exe"
# NSIS itself can be x86. Check the installed payload, not the bootstrapper.
function ReadUserPath {
  [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment').GetValue('Path',$null,'DoNotExpandEnvironmentNames')
}
function ReadPngDefault {
  [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\Classes\.png','','')
}
$before = ReadUserPath
$png = ReadPngDefault
$result = Start-Process -FilePath $exe.FullName -ArgumentList '/S','/NoAutoUpdate' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "NSIS failed: $($result.ExitCode)" }
$app = Join-Path $env:LOCALAPPDATA "$product/$product.exe"
if ((Get-Item $app).VersionInfo.ProductVersion -notin @($version, "$version.0")) {
  throw "Unexpected installed version: $((Get-Item $app).VersionInfo.ProductVersion)"
}
$manual = Join-Path $HOME ".config/$($config.identifier)/manual-updates"
if (!(Test-Path $manual)) { throw 'Installer ignored /NoAutoUpdate' }
$result = Start-Process -FilePath $exe.FullName -ArgumentList '/S','/UPDATE','/HIMO' -Wait -PassThru
if ($result.ExitCode -ne 0 -or !(Test-Path $manual)) { throw 'Background update failed or reset preferences' }
node scripts/windows-arch.mjs $binary $Arch $app
./scripts/windows-shell.ps1 -Product $product
if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed' }
$uninstaller = Join-Path (Split-Path $app) 'uninstall.exe'
$result = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "Uninstall failed: $($result.ExitCode)" }
./scripts/windows-shell.ps1 -Product $product -Removed
if ((ReadUserPath) -cne $before) { throw 'User PATH was not restored' }
if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed on removal' }
