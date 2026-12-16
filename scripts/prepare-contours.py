#!/usr/bin/env python3
"""Build the local Khao Lak contour preview from the pinned mitrearth KMZ.

Requires Shapely 2. Run from the repository root.
"""
import argparse
import collections
import gzip
import hashlib
import json
import re
from pathlib import Path
from xml.etree.ElementTree import iterparse
from zipfile import ZipFile

from shapely.geometry import LineString, box

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA = "373047188238b4f1ec37e25e52290bc1383fb064fa9bca97318a11813f16dd01"
SOURCE_ID = "1d8TJ7aoeU1oMrIXvyvUAvRYUh3hyFo40"
EXPECTED = [set(range(10, 101, 10)), set(range(20, 101, 10)), set(range(10, 101, 10))]


def elevation(name, attribute):
    match = re.fullmatch(r"(-?\d+) m", name or "")
    if not match or name != attribute or int(match[1]) % 10:
        raise ValueError(f"Invalid or conflicting 10 m elevation: {name!r} / {attribute!r}")
    return int(match[1])


def line_parts(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "LineString":
        yield geometry
    elif geometry.geom_type in {"MultiLineString", "GeometryCollection"}:
        for part in geometry.geoms:
            yield from line_parts(part)


def rounded(coords):
    return [[round(x, 6), round(y, 6)] for x, y in coords]


def convert(path, footprint, routes):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SOURCE_SHA:
        raise ValueError(f"Unexpected contour edition: SHA-256 {digest}")

    features, labels, crossings = [], [], [collections.Counter() for _ in routes]
    hit_sources = 0
    with ZipFile(path) as bundle, bundle.open("doc.kml") as xml:
        for _, placemark in iterparse(xml, events=("end",)):
            if not placemark.tag.endswith("}Placemark"):
                continue
            hit = False
            for coordinates in placemark.findall(".//{*}LineString/{*}coordinates"):
                source = LineString([tuple(map(float, item.split(",")[:2])) for item in coordinates.text.split()])
                for part in line_parts(source.intersection(footprint)):
                    hit = True
                    name = placemark.findtext("{*}name")
                    value = placemark.findtext(".//{*}SimpleData[@name='Elevation']")
                    if value is None:
                        value = placemark.findtext(".//{*}SimpleData[@name='ELEVATION']")
                    # This edition stores attributes in the KML description table.
                    if value is None:
                        table = placemark.findtext("{*}description") or ""
                        match = re.search(r"<td>ELEVATION</td>\s*<td>(-?\d+ m)</td>", table, re.I)
                        value = match[1] if match else None
                    level = elevation(name, value)
                    original_hits = [part.intersects(route) for route in routes]
                    # Retain source vertices where the line meets a mapped route.
                    display = part if any(original_hits) else part.simplify(0.00004, preserve_topology=True)
                    points = rounded(display.coords)
                    display = LineString(points)
                    if [display.intersects(route) for route in routes] != original_hits:
                        # Preserve the original positions if rounding or simplification changes a crossing.
                        points = [list(point) for point in part.coords]
                        display = part
                    for result, intersects in zip(crossings, original_hits):
                        if intersects:
                            result[level] += 1
                    properties = {"elevation": level, "sourceId": placemark.attrib["id"]}
                    features.append({"type": "Feature", "properties": properties,
                                     "geometry": {"type": "LineString", "coordinates": points}})
                    if level != 0 and level % 50 == 0 and display.length >= 0.008:
                        labels.append((display.length, display.interpolate(0.5, normalized=True), properties))
            hit_sources += hit
            placemark.clear()

    if hit_sources != 847 or [set(result) for result in crossings] != EXPECTED:
        raise ValueError(f"Study coverage or route crossings differ: {hit_sources}, {crossings}")

    used = []
    for _, position, properties in sorted(labels, key=lambda row: row[0], reverse=True):
        if any(position.distance(anchor) < 0.010 for anchor in used) or any(route.distance(position) < 0.0007 for route in routes):
            continue
        used.append(position)
        features.append({"type": "Feature", "properties": properties,
                         "geometry": {"type": "Point", "coordinates": rounded(position.coords)[0]}})
    return {"type": "FeatureCollection", "features": features}, crossings, hit_sources, len(used)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kmz", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "src/generated/khao-lak-contours-10m.geojson")
    args = parser.parse_args()
    grid = json.loads((ROOT / "public/data/terrain.json").read_text())
    routes = json.loads((ROOT / "public/data/rehearsal-routes.json").read_text())["routes"]
    data, crossings, sources, labels = convert(
        args.kmz, box(grid["west"], grid["south"], grid["east"], grid["north"]),
        [LineString(route["coordinates"]) for route in routes],
    )
    raw = json.dumps(data, separators=(",", ":")).encode()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(raw)
    print(json.dumps({"sourceId": SOURCE_ID, "sourceSha256": SOURCE_SHA,
                      "assetSha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                      "gzipBytes": len(gzip.compress(raw)), "sourceLinesInStudy": sources,
                      "clippedParts": len(data["features"]) - labels, "indexLabels": labels,
                      "routeCrossings": dict(zip((route["name"] for route in routes), crossings))}, indent=2))


if __name__ == "__main__":
    main()
