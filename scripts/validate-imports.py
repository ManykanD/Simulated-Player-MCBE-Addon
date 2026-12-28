#!/usr/bin/env python3
"""Validate every relative JavaScript import against exact repository path casing."""

import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JS_ROOTS = (ROOT / "Simulated Player BP", ROOT / "Simulated Player RP")
IMPORT_RE = re.compile(
    r"""(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"']+)["']"""
)

all_files = {
    p.relative_to(ROOT).as_posix()
    for root in JS_ROOTS
    for p in root.rglob("*")
    if p.is_file()
}
errors = []

for root in JS_ROOTS:
    for source in root.rglob("*.js"):
        rel_source = source.relative_to(ROOT).as_posix()
        source_dir = posixpath.dirname(rel_source)
        text = source.read_text(encoding="utf-8")
        for specifier in IMPORT_RE.findall(text):
            if not specifier.startswith("."):
                continue
            target = posixpath.normpath(posixpath.join(source_dir, specifier))
            candidates = [target]
            if not posixpath.splitext(target)[1]:
                candidates.extend((target + ".js", target + ".json", target + "/index.js"))
            if not any(candidate in all_files for candidate in candidates):
                errors.append(f"{rel_source}: unresolved relative import {specifier!r} (resolved to {target})")

if errors:
    print("Relative import validation failed:")
    for error in errors:
        print(f"  - {error}")
    sys.exit(1)

print("All relative JavaScript imports resolve with exact path casing.")
