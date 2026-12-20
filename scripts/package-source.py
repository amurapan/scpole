"""Package source without dependencies, build outputs, credentials or test downloads."""
import os
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
excluded = {'node_modules', '.git', '.tools', '.data', '.signing', '.vercel', 'vendor', 'release', 'dist',
            'reports', 'test-results', 'playwright-report', '.gradle', 'build', 'Pods',
            'DerivedData', '__pycache__'}
(root / 'release').mkdir(exist_ok=True)
version = json.loads((root / 'package.json').read_text())['version']
with ZipFile(root / 'release' / f'Pole-{version}-source.zip', 'w', ZIP_DEFLATED, compresslevel=6) as archive:
    for directory, dirs, files in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in excluded)
        for name in sorted(files):
            path = Path(directory) / name
            rel = path.relative_to(root)
            if (name.startswith('.env') and name != '.env.example') or name in {'local.properties', 'access-token', 'capacitor.config.json', 'capacitor.plugins.json', 'keystore.properties'} or path.suffix in {'.log', '.tsbuildinfo', '.p12', '.jks', '.keystore', '.pem', '.key'}:
                continue
            if str(rel).startswith(('android/app/src/main/assets/public/', 'ios/App/App/public/')):
                continue
            archive.write(path, Path('Pole') / rel)
print(f'release/Pole-{version}-source.zip')
