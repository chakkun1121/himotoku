from pathlib import Path
import shutil
import xml.etree.ElementTree as ET

root = Path('src-tauri/gen/android/app/src/main')
activity, = root.rglob('MainActivity.kt')
shutil.copyfile('android/MainActivity.kt', activity)
ns = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', ns)
manifest = root / 'AndroidManifest.xml'
doc = ET.parse(manifest)
name = f'{{{ns}}}name'
main = doc.find(f"./application/activity[@{name}='.MainActivity']")
main.set(f'{{{ns}}}screenOrientation', 'sensorLandscape')
for action in ('VIEW', 'SEND', 'SEND_MULTIPLE'):
    value = 'android.intent.action.' + action
    for old in main.findall('intent-filter'):
        if old.find(f"action[@{name}='{value}']") is not None:
            main.remove(old)
    intent = ET.SubElement(main, 'intent-filter')
    ET.SubElement(intent, 'action', {name: value})
    ET.SubElement(intent, 'category', {name: 'android.intent.category.DEFAULT'})
    for fmt in ('jpeg', 'png', 'webp', 'gif'):
        attrs = {f'{{{ns}}}mimeType': 'image/' + fmt}
        if action == 'VIEW':
            attrs[f'{{{ns}}}scheme'] = 'content'
        ET.SubElement(intent, 'data', attrs)
ET.indent(doc)
doc.write(manifest, encoding='utf-8', xml_declaration=True)
