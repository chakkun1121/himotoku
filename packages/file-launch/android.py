from pathlib import Path
import json
import shutil
import re
import xml.etree.ElementTree as ET

root = Path('src-tauri/gen/android/app/src/main')
activity, = root.rglob('MainActivity.kt')
config = json.loads(Path('public/manifest.webmanifest').read_text())
types = list(config['file_handlers'][0]['accept'])
if not types or not all(re.fullmatch(r'[a-z0-9.+-]+/[a-z0-9.+-]+', t) for t in types):
    raise ValueError('Invalid file types')
package = re.search(r'^package (.+)$', activity.read_text(), re.MULTILINE)[1]
template = Path(__file__).with_name('MainActivity.kt.in').read_text()

# Keep Tauri's single activity, with its members grouped by responsibility.
def include_activity_members(match):
    source = Path(__file__).parent / 'android' / (match[1] + '.kt.in')
    return source.read_text().rstrip()

template = re.sub(r'^    // include ([A-Za-z]+)$', include_activity_members, template, flags=re.M)
scheme = 'himotoku-beta' if json.loads(Path('public/version.json').read_text())['channel']=='beta' else 'himotoku'
activity.write_text(template.replace('__PACKAGE__', package).replace('__APP_SCHEME__',scheme)
                    .replace('__MIME_TYPES__', ', '.join(map(json.dumps, types))))
ns = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', ns)
manifest = root / 'AndroidManifest.xml'
doc = ET.parse(manifest)
permission = "android.permission.REQUEST_INSTALL_PACKAGES"
if not any(p.get(f"{{{ns}}}name") == permission for p in doc.findall("uses-permission")):
    doc.getroot().insert(0, ET.Element("uses-permission", {f"{{{ns}}}name":permission}))
# Regeneration of the Android project restores Tauri's launcher resources.
# Use our own resource names for both round and adaptive launchers (API 26+).
res = root / 'res'
for folder in ('mipmap-anydpi-v26', 'drawable-nodpi', 'values'):
    (res / folder).mkdir(parents=True, exist_ok=True)
shutil.copyfile('public/himotoku-512.png', res / 'drawable-nodpi/himotoku_icon.png')
shutil.copyfile(Path(__file__).with_name('himotoku_launcher.xml'),
                res / 'mipmap-anydpi-v26/himotoku_launcher.xml')
(res / 'values/himotoku.xml').write_text(
    '<resources><color name="himotoku_paper">#fcfaf2</color></resources>\n')
for attr in ('icon', 'roundIcon'):
    doc.find('application').set(f'{{{ns}}}{attr}', '@mipmap/himotoku_launcher')
name = f'{{{ns}}}name'
main = doc.find(f"./application/activity[@{name}='.MainActivity']")
if json.loads(Path('public/version.json').read_text())['channel'] == 'beta':
    for element in (doc.find('application'), main):
        element.set(f'{{{ns}}}label', 'himotoku-beta')
main.set(f'{{{ns}}}windowSoftInputMode', 'adjustResize')
# Avoid a fixed manifest orientation: Android should allow resizable windows
# before the Activity has started. Only the single-window phone requests rotation.
attr = f'{{{ns}}}'
main.attrib.pop(attr+'screenOrientation', None)
main.set(attr+'resizeableActivity', 'true')
changes = main.get(attr+'configChanges', '').split('|')
main.set(attr+'configChanges', '|'.join(dict.fromkeys(filter(None, changes + [
    'orientation','screenSize','smallestScreenSize','screenLayout','keyboardHidden','density'
]))))
for action in ('VIEW', 'SEND', 'SEND_MULTIPLE'):
    value = 'android.intent.action.' + action
    for old in main.findall('intent-filter'):
        if old.find(f"action[@{name}='{value}']") is not None:
            main.remove(old)
    intent = ET.SubElement(main, 'intent-filter')
    ET.SubElement(intent, 'action', {name: value})
    ET.SubElement(intent, 'category', {name: 'android.intent.category.DEFAULT'})
    for fmt in types:
        attrs = {f'{{{ns}}}mimeType': fmt}
        if action == 'VIEW':
            attrs[f'{{{ns}}}scheme'] = 'content'
        ET.SubElement(intent, 'data', attrs)
link = ET.SubElement(main, 'intent-filter')
ET.SubElement(link,'action',{name:'android.intent.action.VIEW'})
for category in ('DEFAULT','BROWSABLE'):
    ET.SubElement(link,'category',{name:'android.intent.category.'+category})
ET.SubElement(link,'data',{attr+'scheme':scheme,attr+'host':'open'})
ET.indent(doc)
doc.write(manifest, encoding='utf-8', xml_declaration=True)
