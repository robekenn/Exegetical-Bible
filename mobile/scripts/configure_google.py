"""Register native Google return links in existing Capacitor projects; no secrets."""
import argparse
import os
from pathlib import Path
import plistlib
import tempfile
import xml.etree.ElementTree as ET

SCHEME = 'app.exegetical.bible'
ANDROID = 'http://schemas.android.com/apk/res/android'
A = '{' + ANDROID + '}'
ET.register_namespace('android', ANDROID)
ET.register_namespace('tools', 'http://schemas.android.com/tools')


def ios_bytes(raw):
    value = plistlib.loads(raw)
    types = value.setdefault('CFBundleURLTypes', [])
    if not isinstance(types, list):
        raise ValueError('CFBundleURLTypes must be an array')
    for item in types:
        if not isinstance(item, dict) or not isinstance(item.get('CFBundleURLSchemes', []), list):
            raise ValueError('Unexpected URL type; review Info.plist manually')
        if SCHEME in item.get('CFBundleURLSchemes', []):
            return raw
    types.append({'CFBundleURLName': 'Exegetical Google sign-in',
                  'CFBundleURLSchemes': [SCHEME], 'CFBundleTypeRole': 'Editor'})
    return plistlib.dumps(value, sort_keys=False)


def android_bytes(raw):
    parser = ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))
    tree = ET.fromstring(raw, parser=parser)
    matches = [e for e in tree.findall('./application/activity')
               if e.get(A + 'name', '').endswith('.MainActivity')]
    if len(matches) != 1:
        raise ValueError('Expected one MainActivity; review AndroidManifest.xml manually')
    activity = matches[0]
    if activity.get(A + 'launchMode') != 'singleTask' or activity.get(A + 'exported') != 'true':
        raise ValueError('MainActivity must be exported with singleTask launch mode')
    for link in activity.findall('intent-filter'):
        data = link.findall('data')
        if len(data) == 1 and data[0].attrib == {
                A + 'scheme': SCHEME, A + 'host': 'auth', A + 'path': '/callback'}:
            actions = {e.get(A + 'name') for e in link.findall('action')}
            categories = {e.get(A + 'name') for e in link.findall('category')}
            if 'android.intent.action.VIEW' in actions and {
                    'android.intent.category.DEFAULT', 'android.intent.category.BROWSABLE'} <= categories:
                return raw
    link = ET.SubElement(activity, 'intent-filter')
    ET.SubElement(link, 'action', {A + 'name': 'android.intent.action.VIEW'})
    for name in ['DEFAULT', 'BROWSABLE']:
        ET.SubElement(link, 'category', {A + 'name': 'android.intent.category.' + name})
    ET.SubElement(link, 'data', {A + 'scheme': SCHEME, A + 'host': 'auth', A + 'path': '/callback'})
    ET.indent(tree, space='    ')
    return ET.tostring(tree, encoding='utf-8', xml_declaration=True) + b'\n'


def configure(root, dry_run=False):
    candidates = [(root / 'ios/App/App/Info.plist', ios_bytes),
                  (root / 'android/app/src/main/AndroidManifest.xml', android_bytes)]
    # Parse/validate all present projects before touching either one.
    changes = []
    present = 0
    for path, transform in candidates:
        if not path.exists():
            continue
        present += 1
        raw = path.read_bytes()
        replacement = transform(raw)
        if raw != replacement:
            changes.append((path, raw, replacement))
    if not present:
        raise ValueError('No native projects found. Run this on your Mac checkout containing mobile/ios or mobile/android.')
    for path, raw, replacement in changes:
        if dry_run:
            print('Would update ' + str(path))
            continue
        backup = path.with_name(path.name + '.google-auth-backup')
        if not backup.exists():
            backup.write_bytes(raw)
        fd, name = tempfile.mkstemp(dir=path.parent, prefix='.google-auth-')
        try:
            with os.fdopen(fd, 'wb') as output:
                output.write(replacement)
            os.chmod(name, path.stat().st_mode)
            os.replace(name, path)
        finally:
            if os.path.exists(name):
                os.unlink(name)
        print('Updated ' + str(path))
    if not changes:
        print('Google return links are already configured.')
    return len(changes)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project-root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    try:
        configure(args.project_root, args.dry_run)
    except (ValueError, OSError, ET.ParseError, plistlib.InvalidFileException) as error:
        parser.exit(1, 'Google link setup stopped: ' + str(error) + '\n')
