#!/usr/bin/env python3
"""Fail-fast validation for source integrity, derived data, and fixture gold."""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

from build_data import (
    EXPECTED_LA_PROJECTS,
    EXPECTED_LIMITS_60,
    RAW_SOURCE_RECORDS,
    ROOT,
    sha256,
)
from generate_fixtures import ALLOWLISTS


SAFE_PROJECT_KEYS = {
    "id",
    "name",
    "address",
    "city",
    "state",
    "zip",
    "latitude",
    "longitude",
    "totalUnits",
    "lowIncomeUnits",
    "bedroomInventory",
    "placedInServiceYear",
    "availability",
    "waitlist",
    "currentRent",
}


def load_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as source:
        return json.load(source)


def png_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as source:
        signature = source.read(24)
    if signature[:8] != b"\x89PNG\r\n\x1a\n":
        raise AssertionError(f"Not a PNG: {path}")
    return struct.unpack(">II", signature[16:24])


def validate_raw() -> None:
    for record in RAW_SOURCE_RECORDS:
        path = ROOT / record["path"]
        assert path.is_file(), f"Missing raw source: {path}"
        assert sha256(path) == record["expectedSha256"], f"Raw source changed: {path}"


def validate_income_limits() -> None:
    data = load_json(ROOT / "data/normalized/la-county-income-limits-2026.json")
    values = [item["amount"] for item in data["householdIncomeLimits"]]
    assert values == EXPECTED_LIMITS_60
    assert data["effectiveDate"] == "2026-05-01"
    assert data["limitType"] == "Regular"
    assert data["fourPersonDemoAmount"] == 99_960


def validate_projects() -> None:
    data = load_json(ROOT / "public/data/la-county-lihtc-projects.json")
    assert data["projectCount"] == EXPECTED_LA_PROJECTS
    assert len(data["projects"]) == EXPECTED_LA_PROJECTS
    names = [(item["name"].casefold(), item["id"]) for item in data["projects"]]
    assert names == sorted(names), "Discover projects must be A–Z and unranked"
    for project in data["projects"]:
        assert set(project) == SAFE_PROJECT_KEYS, f"Unexpected runtime project field: {set(project) - SAFE_PROJECT_KEYS}"
        assert project["availability"] == "Unknown"
        assert project["waitlist"] == "Unknown"
        assert project["currentRent"] == "Unknown"
        assert isinstance(project["latitude"], (int, float))
        assert isinstance(project["longitude"], (int, float))


def validate_fixtures() -> None:
    gold = load_json(ROOT / "public/fixtures/gold.json")
    catalog = load_json(ROOT / "public/fixtures/catalog.json")
    assert gold["fixtureCount"] == 24
    assert catalog["fixtureCount"] == 24
    assert gold["categoryCounts"] == {
        "payStub": 12,
        "benefitLetter": 6,
        "verificationOfEmployment": 3,
        "adversarialOrIncomplete": 3,
    }
    ids = {fixture["id"] for fixture in gold["fixtures"]}
    assert len(ids) == 24
    assert {"pay-stub-01", "benefit-letter-01", "voe-01", "prompt-injection-01"} <= ids

    for fixture in gold["fixtures"]:
        pdf_path = ROOT / "public" / fixture["files"]["pdf"].lstrip("/")
        png_path = ROOT / "public" / fixture["files"]["png"].lstrip("/")
        assert pdf_path.is_file() and png_path.is_file()
        assert b"SYNTHETIC - NOT REAL" in pdf_path.read_bytes()
        assert sha256(pdf_path) == fixture["files"]["pdfSha256"]
        assert sha256(png_path) == fixture["files"]["pngSha256"]
        width, height = png_dimensions(png_path)
        assert (width, height) == (1224, 1584), (fixture["id"], width, height)

        token_map = {token["id"]: token for token in fixture["tokens"]}
        assert len(token_map) == len(fixture["tokens"])
        allowlist = set(ALLOWLISTS[fixture["kind"]])
        assert set(fixture["absentFields"]) <= allowlist
        for field in fixture["fields"]:
            assert field["name"] in allowlist, f"Non-allowlisted field {field['name']}"
            assert field["evidenceTokenIds"], f"Field without evidence: {field['id']}"
            for token_id in field["evidenceTokenIds"]:
                assert token_id in token_map, f"Unknown evidence token: {token_id}"
                assert token_map[token_id]["text"] == field["value"], f"Evidence/value mismatch: {field['id']}"
            assert field["source"]["page"] == 1
            box = field["source"]["bbox"]
            for key in ("x", "y", "width", "height"):
                assert 0 <= box[key] <= 1, f"Unnormalized {key}: {field['id']}"
            assert box["x"] + box["width"] <= 1.000001
            assert box["y"] + box["height"] <= 1.000001
        for conflict in fixture["conflicts"]:
            assert conflict["field"] in allowlist
            assert conflict["expectedStatus"] == "abstain"
            assert len(conflict["candidates"]) >= 2


def validate_manifest() -> None:
    manifest = load_json(ROOT / "data/manifest.json")
    assert manifest["transformVersion"] == "realdoor-data-v1.0.0"
    for record in manifest["rawSources"]:
        path = ROOT / record["path"]
        assert sha256(path) == record["sha256"]
    for record in manifest["derivedArtifacts"]:
        path = ROOT / record["path"]
        assert sha256(path) == record["sha256"]


def main() -> None:
    validate_raw()
    validate_income_limits()
    validate_projects()
    validate_fixtures()
    validate_manifest()
    print("Data validation passed: raw hashes, 8 limits, 1,179 projects, 24 fixtures.")


if __name__ == "__main__":
    main()
