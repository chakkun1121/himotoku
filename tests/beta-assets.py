"""Simulate incremental beta uploads, retries and the stable release guard offline."""
import os
import subprocess
import tempfile
from pathlib import Path

script = Path(__file__).resolve().parents[1] / "scripts/publish-beta-assets.sh"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    assets = root / "remote"
    packages = root / "packages"
    packages.mkdir()
    (packages / "notes.md").write_text("## 変更点\n\n- 更新通知を改善")
    tag = "v0.7.0-beta.11"
    prefix = "himotoku-beta-" + tag + "-"
    env = dict(os.environ, PATH=tmp+os.pathsep+os.environ["PATH"], GITHUB_REF="refs/heads/dev",
               GITHUB_SHA="abcd", GITHUB_REPOSITORY="test/repo", BETA_TAG=tag, GH_TOKEN="mock")
    gh = root / "gh"
    gh.write_text("""#!/usr/bin/env python3
from pathlib import Path
import hashlib, json, shutil, sys
files = Path('../remote')
args = sys.argv[1:]
if args[0]=='api':
    if '/commits/' in args[1]:
        print('abcd')
    elif not files.exists():
        sys.exit('HTTP 404')
    else:
        print(json.dumps(dict(prerelease=not Path('../stable').exists(),draft=False,assets=[
            dict(name=f.name,state='uploaded',digest='sha256:'+hashlib.sha256(f.read_bytes()).hexdigest())
            for f in files.iterdir()])))
elif args[0]=='release':
    if args[1]=='create':
        assert '--prerelease' in args and '--latest=false' in args
        assert '更新通知を改善' in args[args.index('--notes')+1]
        files.mkdir()
    # Do not stat option values such as a multi-line release description.
    remaining = iter(args[3:])
    for arg in remaining:
        if arg in ('--notes', '--target', '--title'):
            next(remaining)
        elif not arg.startswith('--'):
            shutil.copyfile(arg, files/arg)
else:
    sys.exit(1)
""")
    gh.chmod(0o755)

    def publish(platform, fail=False):
        result = subprocess.run(["bash", script], cwd=root, env=dict(env, PLATFORM=platform))
        assert bool(result.returncode) == fail

    for suffix in ["android-arm64-debug.apk","linux-amd64.AppImage","linux-arm64.AppImage"]:
        (packages / (prefix + suffix)).write_text(suffix)
    publish("extension", fail=True)
    (packages / (prefix + "iiif-ndl.zip")).write_bytes(b"extension")
    publish("extension")
    publish("android")
    publish("windows", fail=True)
    publish("linux")
    first = (assets / "SHA256SUMS").read_text()
    assert len(first.splitlines()) == 4
    publish("android")
    assert (assets / "SHA256SUMS").read_text() == first
    subprocess.run(["sha256sum","-c","SHA256SUMS"],cwd=assets,check=True)
    (root / "stable").touch()
    publish("linux", fail=True)
