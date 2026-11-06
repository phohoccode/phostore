"""Independent reader check. Dummy payloads only; archive never touches disk."""
import base64
import io
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = """
import { planZipDelivery } from './packages/fulfillment/dist/index.js';
const parts = planZipDelivery({
  public_code: 'SSZIPREADER', product_title_snapshot: 'Dummy fixture', quantity: 2,
  total_snapshot_vnd: 50000, created_at: '2026-11-07T00:00:00Z',
  delivery_metadata_snapshot: {}
}, ['DUMMY_ONLY_1', JSON.stringify({token: 'DUMMY_ONLY_2'})]);
process.stdout.write(Buffer.from(parts.at(-1).document.content).toString('base64'));
"""
result = subprocess.run(
    ['node', '--input-type=module', '-e', SCRIPT], cwd=ROOT,
    capture_output=True, check=True,
)
with zipfile.ZipFile(io.BytesIO(base64.b64decode(result.stdout))) as archive:
    assert archive.testzip() is None
    assert archive.namelist() == ['README.txt', 'account_01.txt', 'account_02.json']
    assert archive.read('account_01.txt') == b'DUMMY_ONLY_1'
    assert archive.read('account_02.json') == b'{"token":"DUMMY_ONLY_2"}'
    assert all(entry.compress_type == zipfile.ZIP_STORED for entry in archive.infolist())
print('PASS Python zipfile: CRC, exact 3 entries, STORE, dummy TXT/JSON integrity')
