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
    icon = repo / 'public/himotoku-512.png'
    (root / 'public/himotoku-512.png').symlink_to(icon)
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
        permissions = [e.get(ns+'name') for e in ET.parse(manifest).findall('uses-permission')]
        assert permissions.count('android.permission.REQUEST_INSTALL_PACKAGES') == 1
        kotlin = (src / 'MainActivity.kt').read_text()
        assert 'setFilterById(id)' in kotlin
        assert 'DownloadManager.STATUS_SUCCESSFUL -> installUpdate(id)' in kotlin
        assert 'getUriForDownloadedFile(id)' in kotlin
        assert 'canRequestPackageInstalls()' in kotlin
        assert 'ACTION_MANAGE_UNKNOWN_APP_SOURCES' in kotlin
        assert 'Intent.FLAG_GRANT_READ_URI_PERMISSION' in kotlin
        assert 'super.onResume()\n        resumeUpdate()' in kotlin
        assert 'removeCallbacks(checkUpdate)' in kotlin
        application = ET.parse(manifest).find('application')
        for key in ('icon', 'roundIcon'):
            assert application.get(ns+key) == '@mipmap/himotoku_launcher'
        assert (src / 'res/drawable-nodpi/himotoku_icon.png').read_bytes() == icon.read_bytes()
        assert ET.parse(src / 'res/mipmap-anydpi-v26/himotoku_launcher.xml').getroot().tag == 'adaptive-icon'
        activity = ET.parse(manifest).find('./application/activity')
        for element in (ET.parse(manifest).find('./application'), activity):
            assert element.get(ns+'label') == ('himotoku-beta' if channel == 'beta' else None)
        assert activity.get(ns+'resizeableActivity') == 'true'
        assert activity.get(ns+'screenOrientation') is None
        assert {'uiMode','screenSize','screenLayout','density'} <= set(activity.get(ns+'configChanges').split('|'))
        assert len(activity.findall('intent-filter')) == 4
        scheme = 'himotoku-beta' if channel == 'beta' else 'himotoku'
        for intent in activity.findall('intent-filter'):
            if intent.find(f"category[@{ns}name='android.intent.category.BROWSABLE']") is not None:
                assert intent.find('data').get(ns+'scheme') == scheme
                assert intent.find('data').get(ns+'host') == 'open'
                assert 'link?.scheme == "'+scheme+'"' in (src / 'MainActivity.kt').read_text()
                continue
            assert {'image/tiff','image/jxl','image/jp2','image/j2c','image/bmp'} <= {data.get(ns+'mimeType') for data in intent.findall('data')}
        assert '__MIME_TYPES__' not in (src / 'MainActivity.kt').read_text()
