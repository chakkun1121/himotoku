"""Exercise WinGet submission against two local repositories, without credentials."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

script = Path(__file__).resolve().parents[1] / "scripts/winget-submit.sh"


def exercise(tmp, beta):
    package = "chakkun1121.himotoku" + (".Beta" if beta else "")
    version = "0.6.0-beta.1" if beta else "0.6.0"
    prefix = f"himotoku-beta-v{version}" if beta else "himotoku"
    directory = f"manifests/c/{package.replace('.', '/')}/{version}"
    branch = f"himotoku-{version}"
    root = Path(tmp)
    os.chdir(root)
    env = dict(os.environ, VERSION=version, RUNNER_TEMP=tmp, GITHUB_OUTPUT=str(root / "output"),
               PATH=tmp + os.pathsep + os.environ["PATH"], GIT_CONFIG_GLOBAL=str(root / "gitconfig"),
               GIT_ALLOW_PROTOCOL="file", WINGET_DEPLOY_KEY="mock", GH_TOKEN="mock")
    def run(*args, fail=False, **overrides):
        result = subprocess.run(args, env={**env, **overrides}, text=True, capture_output=True)
        assert bool(result.returncode) == fail, (args, result.stdout, result.stderr)
        return result.stdout.strip()

    run("git", "init", "-q", "--object-format=sha1", "-b", "master", "upstream")
    (root / "upstream/existing").write_text("Keep this file")
    run("git", "-C", "upstream", "add", "existing")
    run("git", "-C", "upstream", "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-qm", "initial")
    run("git", "clone", "--bare", "upstream", "fork")
    for name, url in [("upstream", "https://github.com/microsoft/winget-pkgs.git"),
                      ("fork", "git@github.com:chakkun1121/winget-pkgs.git")]:
        run("git", "config", "--global", f"url.{(root/name).as_uri()}.insteadOf", url)
        run("git", "-C", name, "config", "uploadpack.allowFilter", "true")

    fake = root / "gh"
    fake.write_text("""#!/bin/bash
set -eu
case "$*" in
  'api repos/chakkun1121/himotoku/releases/latest '*) echo v0.6.0 ;;
  'release view v0.6.0-beta.1 '*) echo true ;;
  'release view '*) echo false ;;
  'release download '*) cp "$RUNNER_TEMP"/*.{zip,exe} "$RUNNER_TEMP/winget-submit/" ;;
  'api --method GET repos/microsoft/winget-pkgs/pulls '*) if [[ -f "$RUNNER_TEMP/pr" ]]; then echo existing; fi ;;
  'api --method POST repos/microsoft/winget-pkgs/pulls '*) echo "$*" >> "$RUNNER_TEMP/pr" ;;
  *) exit 1 ;;
esac
""")
    fake.chmod(0o700)
    with zipfile.ZipFile(f"{prefix}-winget.zip", "w") as archive:
        header = f"PackageIdentifier: {package}\nPackageVersion: {version}\n"
        archive.writestr(package + ".yaml", header)
        archive.writestr(package + ".locale.ja-JP.yaml", header)
        manifest = header + "InstallerType: nullsoft\nInstallers:\n"
        for arch in ["x64", "arm64"]:
            name = f"{prefix}-windows-{arch}-setup.exe"
            Path(name).write_bytes(arch.encode())
            digest = hashlib.sha256(arch.encode()).hexdigest().upper()
            manifest += (f"  - Architecture: {arch}\n"
                         f"    InstallerUrl: https://github.com/chakkun1121/himotoku/releases/download/v{version}/{name}\n"
                         f"    InstallerSha256: {digest}\n")
        archive.writestr(package + ".installer.yaml", manifest)

    run(script, "prepare", VERSION="0.6.0-beta.0", fail=True)
    run(script, "prepare", VERSION="0.6.0-beta.2", fail=True)
    run(script, "prepare", VERSION="0.5.0")
    assert not Path("output").exists()
    Path(name).write_bytes(b"mismatch")
    run(script, "prepare", fail=True)
    Path(name).write_bytes(arch.encode())
    run(script, "prepare")
    assert Path("output").read_text().strip() == "ready=true"
    run(script, "push")
    run(script, "push")
    assert not (root / "winget-submit/key").exists()
    diff = run("git", "-C", "fork", "diff", "--name-only", "master", branch).splitlines()
    assert len(diff) == 3 and all(path.startswith(directory + "/") for path in diff)
    run(script, "submit")
    run(script, "submit")
    pr = Path("pr").read_text()
    assert pr.count("POST") == 1 and "head=chakkun1121:" + branch in pr
    assert package + " " + version in pr
    print(f"PASS: {package} versions, hashes, fork-only changes and repeat submission")


for beta in (False, True):
    with tempfile.TemporaryDirectory() as tmp:
        try:
            exercise(tmp, beta)
        finally:
            os.chdir(script.parents[1])
