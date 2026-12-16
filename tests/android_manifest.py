"""Run the same Android generation step as CI against a minimal Tauri project."""
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
ns = '{http://schemas.android.com/apk/res/android}'
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    (root / 'packages').symlink_to(repo / 'packages', target_is_directory=True)
    (root / 'public').mkdir()
    (root / 'public/manifest.webmanifest').symlink_to(repo / 'public/manifest.webmanifest')
    src = root / 'src-tauri/gen/android/app/src/main'
    src.mkdir(parents=True)
    (src / 'MainActivity.kt').write_text('package com.chakkun1121.himotoku')
    manifest = src / 'AndroidManifest.xml'
    manifest.write_text("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">
      <application><activity android:name=".MainActivity" android:screenOrientation="sensorLandscape"
        android:configChanges="orientation|screenSize|uiMode"/></application>
    </manifest>""")
    for channel in ['stable', 'beta', 'beta']:
        (root / 'public/version.json').write_text('{"channel":"' + channel + '"}')
        subprocess.run([sys.executable, 'packages/file-launch/android.py'], cwd=root, check=True)
        activity = ET.parse(manifest).find('./application/activity')
        for element in (ET.parse(manifest).find('./application'), activity):
            assert element.get(ns+'label') == ('himotoku-beta' if channel == 'beta' else None)
        assert activity.get(ns+'resizeableActivity') == 'true'
        assert activity.get(ns+'screenOrientation') is None
        assert {'uiMode','screenSize','screenLayout','density'} <= set(activity.get(ns+'configChanges').split('|'))
        assert len(activity.findall('intent-filter')) == 3
        assert '__MIME_TYPES__' not in (src / 'MainActivity.kt').read_text()
