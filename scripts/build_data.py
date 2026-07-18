#!/usr/bin/env python3
"""Build the small, reviewable runtime datasets from the preserved HUD sources.

The script deliberately uses only the Python standard library.  That keeps the
hackathon build reproducible on a clean machine and avoids loading the Access or
BIN workbooks into the application runtime.
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
NORMALIZED_DIR = ROOT / "data" / "normalized"
PUBLIC_DATA_DIR = ROOT / "public" / "data"

TRANSFORM_VERSION = "realdoor-data-v1.0.0"
MTSP_FILENAME = "MTSP-Data-FY26(MTSP2026).csv"
LIHTC_FILENAME = "LIHTCPUB.xlsx"
EXPECTED_MTSP_SHA256 = "a00b447d800b583839d51601085bf9b09e7a5644d687ccf8b6fd1006b495dec1"
EXPECTED_LIMITS_60 = [69_960, 79_980, 89_940, 99_960, 107_940, 115_920, 123_900, 132_000]
EXPECTED_LA_PROJECTS = 1_179
EFFECTIVE_DATE = "2026-05-01"

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

RAW_SOURCE_RECORDS = [
    {
        "path": "data/raw/MTSP-Data-FY26(MTSP2026).csv",
        "expectedSha256": EXPECTED_MTSP_SHA256,
        "source": "https://www.huduser.gov/portal/datasets/mtsp.html",
        "publisher": "U.S. Department of Housing and Urban Development",
        "license": "U.S. Government work; source attribution retained",
        "runtimeUse": "build input only",
    },
    {
        "path": "data/raw/LIHTCPUB.xlsx",
        "expectedSha256": "fd0b1775793be2c9c36e2cc045ee7bc616294754d85c6c3045352e9bc83936cd",
        "source": "https://www.huduser.gov/portal/datasets/lihtc.html",
        "publisher": "U.S. Department of Housing and Urban Development",
        "license": "U.S. Government work; source attribution retained",
        "runtimeUse": "build input only",
    },
    {
        "path": "data/raw/LIHTCPUB_BIN.xlsx",
        "expectedSha256": "d694fab25752a5ad03be6c8bf5ab44330d4bb3ecb9c94b3e469e128cdd33da81",
        "source": "https://www.huduser.gov/portal/datasets/lihtc.html",
        "publisher": "U.S. Department of Housing and Urban Development",
        "license": "U.S. Government work; source attribution retained",
        "runtimeUse": "excluded from runtime and transforms",
    },
    {
        "path": "data/raw/LIHTCPUB.accdb",
        "expectedSha256": "a85c833f58f688f71dbf10db424c6860142ef8b711b5e8e2ad3fca963858468f",
        "source": "https://www.huduser.gov/portal/datasets/lihtc.html",
        "publisher": "U.S. Department of Housing and Urban Development",
        "license": "U.S. Government work; source attribution retained",
        "runtimeUse": "excluded from runtime and transforms",
    },
    {
        "path": "data/raw/LIHTC Data Dictionary 2024.pdf",
        "expectedSha256": "24563cd784ae770c16d0483ae8b446a50dfb154fbc4b9af307ec39ab4e39a95f",
        "source": "https://www.huduser.gov/portal/datasets/lihtc.html",
        "publisher": "U.S. Department of Housing and Urban Development",
        "license": "U.S. Government work; source attribution retained",
        "runtimeUse": "documentation only",
    },
]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, value: Any, *, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as output:
        json.dump(
            value,
            output,
            ensure_ascii=False,
            indent=None if compact else 2,
            separators=(",", ":") if compact else None,
            sort_keys=False,
        )
        output.write("\n")


def verify_raw_sources() -> None:
    for record in RAW_SOURCE_RECORDS:
        path = ROOT / record["path"]
        if not path.is_file():
            raise FileNotFoundError(f"Missing preserved source: {path}")
        actual = sha256(path)
        if actual != record["expectedSha256"]:
            raise RuntimeError(
                f"Source hash mismatch for {path.name}: expected "
                f"{record['expectedSha256']}, found {actual}"
            )


def build_income_limits() -> dict[str, Any]:
    mtsp_path = RAW_DIR / MTSP_FILENAME
    if sha256(mtsp_path) != EXPECTED_MTSP_SHA256:
        raise RuntimeError("MTSP source does not match the reviewed Windows-1252 file")

    match: dict[str, str] | None = None
    with mtsp_path.open("r", encoding="cp1252", newline="") as source:
        reader = csv.DictReader(source)
        for row in reader:
            if row.get("fips") == "0603799999":
                if match is not None:
                    raise RuntimeError("More than one Los Angeles County MTSP row found")
                match = row

    if match is None:
        raise RuntimeError("Los Angeles County MTSP row 0603799999 was not found")

    limits = [int(match[f"Lim60_26p{size}"]) for size in range(1, 9)]
    if limits != EXPECTED_LIMITS_60:
        raise RuntimeError(
            "Build stopped: HUD MTSP values no longer match the reviewed CTCAC "
            f"2026 Regular 60% table. Found {limits!r}."
        )
    if match.get("HERA_Lim_type26") != "Regular":
        raise RuntimeError("Build stopped: Los Angeles row is not the Regular limit type")

    return {
        "schemaVersion": "1.0.0",
        "transformVersion": TRANSFORM_VERSION,
        "scenarioId": "juniper-court-la-2026-40-60",
        "scenarioLabel": "Juniper Court — synthetic LA County 40-60 scenario",
        "syntheticScenario": True,
        "geography": {
            "fips": match["fips"],
            "county": "Los Angeles County",
            "state": "CA",
            "hudAreaCode": match["hud_area_code"],
            "hudAreaName": match["hud_area_name"],
        },
        "programYear": 2026,
        "limitType": "Regular",
        "areaMedianIncome": int(match["median2026"]),
        "incomeElection": "40-60",
        "incomePercent": 60,
        "effectiveDate": EFFECTIVE_DATE,
        "placedInServiceDate": "2026-06-15",
        "householdIncomeLimits": [
            {"householdSize": size, "amount": amount, "currency": "USD"}
            for size, amount in enumerate(limits, start=1)
        ],
        "fourPersonDemoAmount": 99_960,
        "source": {
            "dataset": "HUD FY 2026 Multifamily Tax Subsidy Project income limits",
            "rawPath": f"data/raw/{MTSP_FILENAME}",
            "rawSha256": EXPECTED_MTSP_SHA256,
            "encoding": "Windows-1252",
            "verifiedAgainst": {
                "title": "CTCAC 2026 Income Limits (effective May 1, 2026)",
                "url": "https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20INCOME%20Limits%205-1-26%2B.pdf",
            },
        },
    }


def column_number(reference: str) -> int:
    letters_match = re.match(r"[A-Z]+", reference)
    if not letters_match:
        raise ValueError(f"Invalid cell reference: {reference}")
    result = 0
    for character in letters_match.group(0):
        result = result * 26 + (ord(character) - ord("A") + 1)
    return result - 1


def shared_strings(archive: zipfile.ZipFile) -> list[str]:
    result: list[str] = []
    with archive.open("xl/sharedStrings.xml") as source:
        for event, element in ET.iterparse(source, events=("end",)):
            if element.tag == f"{NS}si":
                result.append("".join(node.text or "" for node in element.iter(f"{NS}t")))
                element.clear()
    return result


def cell_text(cell: ET.Element, strings: list[str]) -> str:
    value = cell.find(f"{NS}v")
    if value is not None and value.text is not None:
        if cell.get("t") == "s":
            return strings[int(value.text)]
        return value.text
    inline = cell.find(f"{NS}is")
    if inline is not None:
        return "".join(node.text or "" for node in inline.iter(f"{NS}t"))
    return ""


def workbook_rows(path: Path) -> Iterable[dict[str, str]]:
    with zipfile.ZipFile(path) as archive:
        strings = shared_strings(archive)
        headers: dict[int, str] = {}
        with archive.open("xl/worksheets/sheet1.xml") as source:
            for _event, row in ET.iterparse(source, events=("end",)):
                if row.tag != f"{NS}row":
                    continue
                values = {
                    column_number(cell.get("r", "")): cell_text(cell, strings)
                    for cell in row.findall(f"{NS}c")
                }
                if not headers:
                    headers = {column: value for column, value in values.items()}
                else:
                    yield {
                        headers[column]: value
                        for column, value in values.items()
                        if column in headers and value != ""
                    }
                row.clear()


def integer_or_none(value: str | None) -> int | None:
    if value is None or value.strip() == "":
        return None
    return int(float(value))


def float_or_none(value: str | None) -> float | None:
    if value is None or value.strip() == "":
        return None
    return round(float(value), 6)


def normalized_zip(value: str | None) -> str | None:
    if not value:
        return None
    main = value.strip().split("-", 1)[0]
    if re.fullmatch(r"\d+(?:\.0+)?", main):
        main = str(int(float(main)))
    return main.zfill(5)


def build_discover_projects() -> dict[str, Any]:
    projects: list[dict[str, Any]] = []
    for row in workbook_rows(RAW_DIR / LIHTC_FILENAME):
        fips = row.get("fips2020", "").strip().upper()
        if not fips.startswith("06037"):
            continue
        latitude = float_or_none(row.get("latitude"))
        longitude = float_or_none(row.get("longitude"))
        if latitude is None or longitude is None:
            raise RuntimeError(f"LA project {row.get('hud_id')} has no map coordinates")
        projects.append(
            {
                "id": row.get("hud_id", "").strip(),
                "name": row.get("project", "Untitled project").strip(),
                "address": row.get("proj_add", "").strip() or None,
                "city": row.get("proj_cty", "").strip().title() or None,
                "state": "CA",
                "zip": normalized_zip(row.get("proj_zip")),
                "latitude": latitude,
                "longitude": longitude,
                "totalUnits": integer_or_none(row.get("n_units")),
                "lowIncomeUnits": integer_or_none(row.get("li_units")),
                "bedroomInventory": {
                    "studio": integer_or_none(row.get("n_0br")),
                    "one": integer_or_none(row.get("n_1br")),
                    "two": integer_or_none(row.get("n_2br")),
                    "three": integer_or_none(row.get("n_3br")),
                    "fourPlus": integer_or_none(row.get("n_4br")),
                },
                "placedInServiceYear": integer_or_none(row.get("yr_pis")),
                "availability": "Unknown",
                "waitlist": "Unknown",
                "currentRent": "Unknown",
            }
        )

    projects.sort(key=lambda item: (item["name"].casefold(), item["id"]))
    if len(projects) != EXPECTED_LA_PROJECTS:
        raise RuntimeError(
            f"Build stopped: expected {EXPECTED_LA_PROJECTS} Los Angeles County "
            f"projects, found {len(projects)}"
        )

    return {
        "schemaVersion": "1.0.0",
        "transformVersion": TRANSFORM_VERSION,
        "county": "Los Angeles County",
        "state": "CA",
        "projectCount": len(projects),
        "ranking": "none",
        "availabilityNotice": (
            "Vacancy, waitlist status, and current rent are not present in the HUD "
            "source and are shown as Unknown. Contact each property directly."
        ),
        "source": {
            "dataset": "HUD Low-Income Housing Tax Credit Database, 2024 release",
            "rawPath": "data/raw/LIHTCPUB.xlsx",
            "rawSha256": RAW_SOURCE_RECORDS[1]["expectedSha256"],
            "filter": "fips2020 begins with 06037",
            "excludedInputs": ["LIHTCPUB.accdb", "LIHTCPUB_BIN.xlsx"],
        },
        "projects": projects,
    }


def main() -> None:
    verify_raw_sources()
    income_limits = build_income_limits()
    discover_projects = build_discover_projects()

    write_json(NORMALIZED_DIR / "la-county-income-limits-2026.json", income_limits)
    write_json(PUBLIC_DATA_DIR / "la-county-income-limits-2026.json", income_limits)
    write_json(NORMALIZED_DIR / "la-county-lihtc-projects.json", discover_projects)
    write_json(PUBLIC_DATA_DIR / "la-county-lihtc-projects.json", discover_projects, compact=True)

    print(
        "Built LA County data: "
        f"{len(income_limits['householdIncomeLimits'])} household limits; "
        f"{discover_projects['projectCount']} discover projects."
    )


if __name__ == "__main__":
    main()
