"""Scan Docker save tar, including compressed OCI layers. Secrets arrive only in environment."""
import gzip
import io
import json
import os
import sys
import tarfile

needles = [(name, value.encode()) for name, value in json.loads(os.environ['DEPLOY_SCAN_NEEDLES'])]
found = set()
stats = {'membersScanned': 0, 'expandedArchives': 0, 'bytesScanned': 0}


def scan(data, depth=0):
    stats['bytesScanned'] += len(data)
    for name, value in needles:
        if value in data:
            found.add(name)
    if depth > 3:
        return
    if data[:2] == b'\x1f\x8b':
        stats['expandedArchives'] += 1
        scan(gzip.decompress(data), depth + 1)
    elif len(data) > 512 and data[257:262] == b'ustar':
        stats['expandedArchives'] += 1
        with tarfile.open(fileobj=io.BytesIO(data), mode='r:') as archive:
            for member in archive:
                if member.isfile():
                    stats['membersScanned'] += 1
                    scan(archive.extractfile(member).read(), depth + 1)


with tarfile.open(fileobj=sys.stdin.buffer, mode='r|*') as outer:
    for entry in outer:
        if entry.isfile():
            stats['membersScanned'] += 1
            scan(outer.extractfile(entry).read())
print(json.dumps({**stats, 'matchedVariableNames': sorted(found)}))
