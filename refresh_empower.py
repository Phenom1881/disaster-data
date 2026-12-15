#!/usr/bin/env python3
"""Build a dated HHS emPOWER planning snapshot. Python 3.9+, standard library.

build.py runs this at the end of every weekly data build:
    python3 refresh_empower.py empower.json
HHS updates the layer about monthly. On any failure the last good empower.json
is kept, and an older edition never replaces a newer one.
Test with captured service responses: python3 refresh_empower.py out.json --snapshot /tmp

The 'edited' field is the service data edit date (UTC), not a claims date.
Use HHS state totals directly. County data keyed by *string* FIPS includes
county equivalents. Display 11 as "1 to 11" and never infer suppressed values.
Service subgroups overlap. Never sum them or equate claims with outage counts.

Output arrays begin with the state name for states, or state abbreviation
and local name for counties, followed by the seven counts in METRICS order.
"""
import argparse
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

BASE = ("https://services2.arcgis.com/ZQ4jTQn6k7VPXEwO/arcgis/rest/services/"
        "HHS_emPOWER_REST_Service_Public/FeatureServer")
METRICS = ("Medicare_Benes", "Power_Dependent_Devices_DME",
           "Facility_ESRD_Dialysis_Any_DME", "O2_Services_Any_DME",
           "Home_Health_Services_Any_DME", "AtHome_Hospice_Any_DME",
           "Any_Healthcare_Srvc_Any_DME")
JURISDICTIONS = set("""AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME
MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA
WA WV WI WY AS GU MP PR VI""".split())


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def build(snapshot):
    def read(path, capture, **query):
        if snapshot:
            payload = json.loads((snapshot / capture).read_text(encoding="utf-8-sig"))
        else:
            url = f"{BASE}/{path}?" + urlencode(dict(query, f="json"))
            with urlopen(url, timeout=45) as response:
                payload = json.load(response)
        if "error" in payload:
            raise ValueError(f"{path} returned {payload['error']}")
        return payload

    def metadata(layer):
        return read(str(layer), f"hhs-{layer}.json")

    meta = {n: metadata(n) for n in (2, 3)}
    stamps = {n: m["editingInfo"]["dataLastEditDate"] for n, m in meta.items()}
    dates = {datetime.fromtimestamp(t / 1000, timezone.utc).date().isoformat()
             for t in stamps.values()}
    require(len(dates) == 1, "HHS state and county edits differ in date. Retry later.")

    def rows(layer, fields):
        columns = ("OBJECTID", "State") + fields + METRICS
        info = meta[layer]
        require(set(columns) <= {f["name"] for f in info["fields"]},
                f"Layer {layer} schema changed")
        route = f"{layer}/query"
        # The captured state response is complete and its keys are verified below.
        if snapshot and layer == 3:
            total = len(JURISDICTIONS)
        else:
            total = read(route, "hhs-count.json", where="1=1", returnCountOnly="true")["count"]
        require(total > 0, f"Layer {layer} is empty")
        seen = set()
        page_size = min(2000, info["maxRecordCount"])
        while len(seen) < total:
            capture = "hhs-3-data.json" if layer == 3 else f"hhs-{len(seen)}-page.json"
            page = read(route, capture, where="1=1", outFields=",".join(columns),
                        returnGeometry="false", orderByFields="OBJECTID ASC",
                        resultOffset=len(seen), resultRecordCount=page_size)
            require(page["features"], f"Layer {layer} ended after {len(seen)}/{total} rows")
            for feature in page["features"]:
                row = feature["attributes"]
                oid = row["OBJECTID"]
                require(oid not in seen, f"Layer {layer} repeated object {oid}")
                seen.add(oid)
                yield row
            if not page.get("exceededTransferLimit"):
                break
        require(len(seen) == total, f"Layer {layer} returned {len(seen)}/{total} rows")

    states, counties, prefixes = {}, {}, {}
    for row in rows(3, ("NAME", "State_FIPS_Code")):
        ab, code = row["State"], row["State_FIPS_Code"]
        require(ab not in states and code not in prefixes and re.fullmatch(r"[0-9]{2}", code),
                f"Duplicate or invalid state key {ab} / {code}")
        require(row["NAME"], f"Missing name for state {ab}")
        states[ab] = [row["NAME"]] + counts(row)
        prefixes[code] = ab
    require(set(states) == JURISDICTIONS, f"Review state coverage: {set(states) ^ JURISDICTIONS}")

    for row in rows(2, ("FIPS_Code", "NAMELSAD")):
        ab, name, code = row["State"], row["NAMELSAD"], row["FIPS_Code"]
        if code is None or code == "":
            print(f"Skipped {ab} / {name}: missing FIPS", file=sys.stderr)
            continue
        require(name and re.fullmatch(r"[0-9]{5}", code) and prefixes.get(code[:2]) == ab,
                f"Invalid geography: {ab} / {name} / {code}")
        require(code not in counties, f"Duplicate county FIPS {code}")
        counties[code] = [ab, name] + counts(row)
    require(len(counties) >= 3100, "Incomplete county coverage. Check source geographies.")
    require({f"37{i:03}" for i in range(1, 200, 2)} <= counties.keys(),
            "One or more of North Carolina's 100 county codes are missing")
    if not snapshot:
        for layer, stamp in stamps.items():
            require(metadata(layer)["editingInfo"]["dataLastEditDate"] == stamp,
                    f"Layer {layer} changed during refresh. Retry later.")
    return {"edited": dates.pop(), "states": states, "counties": counties}


def counts(row):
    values = [row[field] for field in METRICS]
    require(all(type(n) is int and (n == 0 or n >= 11) for n in values),
            f"Unexpected count or masking in object {row['OBJECTID']}")
    require(values[1] <= values[0], f"DME count above enrollment in object {row['OBJECTID']}")
    return values


def save(path, data):
    if path.exists():
        previous = json.loads(path.read_text(encoding="utf-8"))
        require(previous["edited"] <= data["edited"], "Refusing to publish an older snapshot")
    tmp = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent,
                                         delete=False) as output:
            tmp = Path(output.name)
            json.dump(data, output, separators=(",", ":"), ensure_ascii=False)
            output.flush()
            os.fsync(output.fileno())
        tmp.chmod(0o644)
        os.replace(tmp, path)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Destination .json in an existing directory")
    parser.add_argument("--snapshot", type=Path, help="Use captured HHS responses offline")
    args = parser.parse_args()
    try:
        data = build(args.snapshot)
        save(args.output, data)
        print(f"{data['edited']} UTC / {len(data['states'])} jurisdictions / "
              f"{len(data['counties'])} counties or equivalents / {args.output}")
    except (OSError, ValueError, TypeError, KeyError, OverflowError) as exc:
        sys.exit(f"emPOWER refresh failed: {exc}")
