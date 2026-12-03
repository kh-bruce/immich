"""Builds the frozen trail snapshot that the server matches GPS tracks against.

  fetch <raw.json>             download the trails and lifts of the area as they were on DATE (Overpass API)
  trim  <raw.json> <out.json.gz>   keep only what the matcher and the map need

The snapshot in server/src/utils/gopro/data/ was built once and is not updated, so that the same video
always gets the same trails. Run this again only to add an area.

trim also applies the hand fixes below (FIXES_ADD, FIXES_NAME): trails the user rode that OpenStreetMap
lacked or left unnamed on DATE. Each one says why.
"""
import gzip
import json
import sys
import time
import urllib.parse
import urllib.request

DATE = "2025-09-01T00:00:00Z"
# south, west, north, east: Whistler Bike Park and the valley trails around it
BBOX = (50.055, -123.09, 50.135, -122.93)
TRAIL_HIGHWAYS = ("path", "track", "cycleway", "bridleway", "footway")
LIFTS = ("chair_lift", "gondola", "mixed_lift", "cable_car", "drag_lift", "t-bar", "platter")
# Ways added to the download, as Overpass returns them. Each needs a reason.
FIXES_ADD = (
    # Filthy Ape (pro line, Bear Cub zone): mapped in OSM after DATE; copied from the 2026-12-02 data.
    {
        "type": "way",
        "id": 1575893905,
        "geometry": [
            {"lat": 50.0849476, "lon": -122.9584412},
            {"lat": 50.084852, "lon": -122.9585406},
            {"lat": 50.0847404, "lon": -122.9587226},
            {"lat": 50.084634, "lon": -122.9587428},
            {"lat": 50.0844912, "lon": -122.9587307},
            {"lat": 50.0843718, "lon": -122.9586498},
            {"lat": 50.0842932, "lon": -122.9586108},
        ],
        "tags": {"highway": "path", "mtb:scale:imba": "5", "name": "Filthy Ape", "network": "Whistler Mountain Bike Park"},
    },
)
# Names given to unnamed ways: way id -> name, and why.
FIXES_NAME = {
    # The lower part of Original Sin, below Pony Trail Road: unnamed in OSM (also in 2026); the user rode it.
    941576440: "Original Sin",
}
ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)


def query():
    box = ",".join(str(v) for v in BBOX)
    highways = "|".join(TRAIL_HIGHWAYS)
    return (
        f'[out:json][timeout:180][date:"{DATE}"];'
        f'(way["highway"~"^({highways})$"]({box});way["aerialway"]({box}););'
        "out tags geom;"
    )


def fetch(out):
    body = urllib.parse.urlencode({"data": query()}).encode()
    for attempt in range(4):
        for url in ENDPOINTS:
            try:
                request = urllib.request.Request(url, data=body, headers={"User-Agent": "trail-snapshot/1.0"})
                with urllib.request.urlopen(request, timeout=240) as response:
                    raw = response.read()
                data = json.loads(raw)
                if not data.get("elements"):
                    raise ValueError("no elements")
                with open(out, "wb") as f:
                    f.write(raw)
                print(f"ok from {url}: {len(data['elements'])} ways, {len(raw)} bytes")
                print("osm3s:", data.get("osm3s"))
                return
            except Exception as error:  # noqa: BLE001
                print(f"failed {url}: {str(error)[:120]}", flush=True)
        time.sleep(20 * (attempt + 1))
    raise SystemExit("every endpoint failed")


def difficulty(tags):
    imba = tags.get("mtb:scale:imba")
    if imba in ("0", "1"):
        return "green"
    if imba == "2":
        return "blue"
    if imba == "3":
        return "black"
    if imba == "4":
        return "double-black"
    if imba == "5":
        return "pro"
    scale = {"0": "green", "1": "green", "2": "blue", "3": "black"}
    return scale.get(tags.get("mtb:scale"), "double-black" if tags.get("mtb:scale") in ("4", "5", "6") else None)


def is_bike(tags):
    return tags.get("bicycle") in ("customers", "designated", "yes", "permissive") or any(
        key.startswith("mtb") for key in tags
    )


def oneway(tags):
    value = tags.get("oneway:bicycle") or tags.get("oneway")
    return 1 if value == "yes" else -1 if value == "-1" else 0


def trim(raw_path, out):
    with open(raw_path, encoding="utf-8") as f:
        raw = json.load(f)
    ids = {element["id"] for element in raw["elements"]}
    if any(way["id"] in ids for way in FIXES_ADD):
        raise SystemExit("a way in FIXES_ADD is already in the download")
    ways = []
    for element in raw["elements"] + list(FIXES_ADD):
        if element["type"] != "way":
            continue
        tags = element.get("tags", {})
        if element["id"] in FIXES_NAME:
            if tags.get("name"):
                raise SystemExit(f"way {element['id']} in FIXES_NAME already has a name")
            tags = {**tags, "name": FIXES_NAME[element["id"]]}
        if tags.get("aerialway") in LIFTS:
            kind, way_type = "lift", tags["aerialway"]
        elif tags.get("highway") in TRAIL_HIGHWAYS:
            kind, way_type = "trail", tags["highway"]
        else:
            continue
        points = [[point["lat"], point["lon"]] for point in element.get("geometry", []) if point]
        if len(points) < 2:
            continue
        ways.append(
            {
                "id": element["id"],
                "kind": kind,
                "type": way_type,
                "name": tags.get("name") or None,
                "difficulty": difficulty(tags) if kind == "trail" else None,
                "oneway": oneway(tags) if kind == "trail" else 0,
                "bike": is_bike(tags),
                "points": points,
            }
        )
    ways.sort(key=lambda way: way["id"])
    snapshot = {
        "source": "OpenStreetMap contributors (ODbL)",
        "date": DATE,
        "bbox": list(BBOX),
        "ways": ways,
    }
    body = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode()
    # mtime=0 keeps the file identical when it is built again from the same download
    with open(out, "wb") as f:
        with gzip.GzipFile(fileobj=f, mode="wb", mtime=0) as z:
            z.write(body)
    named = {way["name"] for way in ways if way["name"]}
    print(f"{len(ways)} ways ({sum(w['kind'] == 'lift' for w in ways)} lifts), {len(named)} names, {len(body)} bytes of JSON")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "fetch":
        fetch(sys.argv[2])
    elif len(sys.argv) == 4 and sys.argv[1] == "trim":
        trim(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit(__doc__)
