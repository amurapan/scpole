"""Package source without dependencies, build outputs, credentials or test downloads."""
import os
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
excluded = {'node_modules', '.git', '.tools', '.data', '.signing', 'vendor', 'release', 'dist',
            'test-results', 'playwright-report', '.gradle', 'build', 'Pods',
            'DerivedData', '__pycache__'}
(root / 'release').mkdir(exist_ok=True)
with ZipFile(root / 'release' / 'Pole-1.1.0-source.zip', 'w', ZIP_DEFLATED, compresslevel=6) as archive:
    for directory, dirs, files in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in excluded)
        for name in sorted(files):
            path = Path(directory) / name
            rel = path.relative_to(root)
            if name in {'.env', 'local.properties', 'access-token'} or path.suffix in {'.log', '.tsbuildinfo'}:
                continue
            if str(rel).startswith(('android/app/src/main/assets/', 'ios/App/App/public/')):
                continue
            archive.write(path, Path('Pole') / rel)
print('release/Pole-1.1.0-source.zip')
