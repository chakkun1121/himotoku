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
$built = "$release/$product.exe"
if (!(Test-Path $built)) { $built = "$release/himotoku.exe" }
Copy-Item $built $binary
node scripts/windows-arch.mjs $binary $Arch
$stub = 'windows-setup/target/'+$target+'/release'
$manifest = 'windows-setup/Cargo.toml'
cargo build --release --locked --manifest-path $manifest --target $target --bin host
$env:HIMO_HOST = (Resolve-Path "$stub/host.exe").Path
$env:HIMO_APP = (Resolve-Path $binary).Path
cargo build --release --locked --manifest-path $manifest --target $target --bin setup
$exe = Get-Item "$stub/setup.exe"
node scripts/windows-arch.mjs $exe.FullName $Arch
Copy-Item $exe.FullName "artifacts/$prefix-windows-$Arch-setup.exe"
# Never replace a developer's own installation when building locally.
if ($env:GITHUB_ACTIONS -ne 'true') { return }
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Requires a clean Windows runner' }
function ReadUserPath {
  [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment').GetValue('Path',$null,'DoNotExpandEnvironmentNames')
}
function ReadPngDefault {
  [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\Classes\.png','','')
}
$before = ReadUserPath
$png = ReadPngDefault
$result = Start-Process -FilePath $exe.FullName -ArgumentList '/S','/NoAutoUpdate' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "Rust setup failed: $($result.ExitCode)" }
$app = Join-Path $env:LOCALAPPDATA "$product/$product.exe"
if ((Get-Item $app).VersionInfo.ProductVersion -notin @($version, "$version.0")) {
  throw "Unexpected installed version: $((Get-Item $app).VersionInfo.ProductVersion)"
}
$manual = Join-Path $HOME ".config/$($config.identifier)/settings.json"
function ManualOnly {
  (Get-Content -Raw $manual | ConvertFrom-Json).'manual-updates' -eq '1'
}
if (!(ManualOnly)) { throw 'Installer ignored /NoAutoUpdate' }
$result = Start-Process -FilePath $exe.FullName -ArgumentList '/S','/UPDATE','/HIMO' -Wait -PassThru
if ($result.ExitCode -ne 0 -or !(ManualOnly)) { throw 'Background update failed or reset preferences' }
$payload = Join-Path $env:LOCALAPPDATA "$product/v$version/$product.exe"
node scripts/windows-arch.mjs $binary $Arch $payload
if ((Get-FileHash $app).Hash -ne (Get-FileHash $env:HIMO_HOST).Hash) { throw 'Launcher mismatch' }
$ok = Start-Process -FilePath $app -ArgumentList '--version' -Wait -PassThru
if ($ok.ExitCode -ne 0) { throw 'Launcher failed to run CLI' }
$cmd = Start-Process -FilePath $app -ArgumentList '--invalid-test-option' -Wait -PassThru
if ($cmd.ExitCode -eq 0) { throw 'Launcher lost CLI error' }
./scripts/windows-shell.ps1 -Product $product
if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed' }
$uninstaller = Join-Path (Split-Path $app) 'uninstall.exe'
$result = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw "Uninstall failed: $($result.ExitCode)" }
./scripts/windows-shell.ps1 -Product $product -Removed
if ((ReadUserPath) -cne $before) { throw 'User PATH was not restored' }
if ([string](ReadPngDefault) -ne [string]$png) { throw 'PNG default changed on removal' }
if ((Test-Path $payload) -or (Test-Path $app)) { throw 'Installed executables left behind' }
if (!(ManualOnly)) { throw 'Default uninstall deleted preferences' }
./tests/windows-migration.ps1 -Product $product -Setup $exe.FullName -Version $version -Identifier $config.identifier
