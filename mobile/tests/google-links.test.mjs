import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/configure_google.py',import.meta.url));
test('platform setup preserves existing links, is idempotent, backs up originals and validates both projects before writing',()=>{
 execFileSync('python3',['-c',String.raw`
import importlib.util, pathlib, tempfile, plistlib, xml.etree.ElementTree as ET
spec=importlib.util.spec_from_file_location('setup', ${JSON.stringify(script)})
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as directory:
 root=pathlib.Path(directory)
 ios=root/'ios/App/App/Info.plist';ios.parent.mkdir(parents=True)
 android=root/'android/app/src/main/AndroidManifest.xml';android.parent.mkdir(parents=True)
 original=plistlib.dumps({'CFBundleURLTypes':[{'CFBundleURLSchemes':['existing']}], 'CFBundleName':'App'})
 ios.write_bytes(original)
 android.write_text('<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application><activity android:name=".MainActivity" android:launchMode="singleTask" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/></intent-filter></activity></application></manifest>')
 assert m.configure(root, True)==2 and ios.read_bytes()==original
 assert m.configure(root)==2
 first=(ios.read_bytes(),android.read_bytes())
 assert m.configure(root)==0 and first==(ios.read_bytes(),android.read_bytes())
 assert ios.with_name('Info.plist.google-auth-backup').read_bytes()==original
 assert plistlib.loads(ios.read_bytes())['CFBundleURLTypes'][0]['CFBundleURLSchemes']==['existing']
 tree=ET.fromstring(android.read_bytes());assert len(tree.findall('./application/activity/intent-filter'))==2
 data=tree.find('./application/activity/intent-filter/data');assert data.get(m.A+'path')=='/callback'
 ios.write_bytes(original);android.write_text('<broken')
 try: m.configure(root)
 except ET.ParseError: pass
 else: raise AssertionError('Malformed manifest was accepted')
 assert ios.read_bytes()==original
with tempfile.TemporaryDirectory() as directory:
 try: m.configure(pathlib.Path(directory))
 except ValueError: pass
 else: raise AssertionError('Missing projects were accepted')
 `],{stdio:'pipe'});
});
