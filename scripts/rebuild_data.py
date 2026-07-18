#!/usr/bin/env python3
"""Rebuild every generated data artifact, write its manifest, then validate."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import build_data
import generate_fixtures


ROOT = Path(__file__).resolve().parents[1]


def artifact_record(relative_path: str, role: str) -> dict[str, Any]:
    path = ROOT / relative_path
    return {
        "path": relative_path,
        "sha256": build_data.sha256(path),
        "bytes": path.stat().st_size,
        "role": role,
    }


def write_manifest() -> None:
    raw_sources = []
    for source in build_data.RAW_SOURCE_RECORDS:
        path = ROOT / source["path"]
        record = dict(source)
        record["sha256"] = build_data.sha256(path)
        record["bytes"] = path.stat().st_size
        record.pop("expectedSha256")
        raw_sources.append(record)

    derived = [
        artifact_record("data/normalized/la-county-income-limits-2026.json", "private normalized limits"),
        artifact_record("data/normalized/la-county-lihtc-projects.json", "private normalized Discover source"),
        artifact_record("public/data/la-county-income-limits-2026.json", "runtime income-limit data"),
        artifact_record("public/data/la-county-lihtc-projects.json", "runtime Discover data"),
        artifact_record("data/fixtures/gold.json", "private fixture gold set"),
        artifact_record("data/fixtures/catalog.json", "private fixture catalog"),
        artifact_record("public/fixtures/gold.json", "public synthetic demo gold set"),
        artifact_record("public/fixtures/catalog.json", "public synthetic demo catalog"),
    ]
    public_gold = json.loads((ROOT / "public/fixtures/gold.json").read_text(encoding="utf-8"))
    fixture_files = []
    for fixture in public_gold["fixtures"]:
        for role, public_path in (("synthetic PDF", fixture["files"]["pdf"]), ("rendered PNG", fixture["files"]["png"])):
            fixture_files.append(artifact_record(f"public{public_path}", role))

    manifest = {
        "schemaVersion": "1.0.0",
        "transformVersion": build_data.TRANSFORM_VERSION,
        "generatedAt": "2026-07-18T00:00:00Z",
        "rawPolicy": "Original inputs are preserved byte-for-byte in data/raw and excluded from the web runtime.",
        "rawSources": raw_sources,
        "derivedArtifacts": derived,
        "fixtureSet": {
            "version": generate_fixtures.FIXTURE_VERSION,
            "license": "CC0-1.0; generated fictional test data",
            "syntheticOnly": True,
            "count": public_gold["fixtureCount"],
            "categoryCounts": public_gold["categoryCounts"],
            "files": fixture_files,
        },
        "transform": {
            "entrypoint": "python3 scripts/rebuild_data.py",
            "validation": "python3 scripts/validate_data.py",
            "notes": [
                "MTSP CSV is decoded as Windows-1252.",
                "The Regular LA County 60% values are asserted against the reviewed CTCAC 2026 table.",
                "Only an allowlisted, non-ranking subset of LIHTCPUB.xlsx reaches public/data.",
                "LIHTCPUB.accdb and LIHTCPUB_BIN.xlsx never participate in runtime transforms.",
            ],
        },
    }
    build_data.write_json(ROOT / "data/manifest.json", manifest)


def main() -> None:
    build_data.main()
    generate_fixtures.main()
    write_manifest()
    import validate_data

    validate_data.main()


if __name__ == "__main__":
    main()
