"""Build Shapes' country outlines from Natural Earth 50m admin-0 map units.

Usage: python3 scripts/build-shapes.py ne_50m_admin_0_map_units.geojson

Each country is drawn on the same Mercator grid as Borders (`border-map.json`).
The question outline keeps the main landmass and the parts near it; remote
parts (Alaska, Hawaii, the Canaries, French Guiana) are kept separately so the
answer map can still light them up. Countries that are only a dot or a speck at
game scale are searchable answers but never asked.
"""
import json
import math
import sys
from pathlib import Path

output = Path(__file__).resolve().parents[1] / 'dist/games/data'
borders = {code: name for code, name, _ in json.loads((output / 'borderrot.json').read_text())}

# Display names for countries outside Borders' land graph. Borders' names win.
names = {
    'AG': 'Antigua and Barbuda', 'AU': 'Australia', 'BB': 'Barbados', 'BH': 'Bahrain',
    'BS': 'Bahamas', 'CU': 'Cuba', 'CV': 'Cabo Verde', 'CY': 'Cyprus', 'DM': 'Dominica',
    'FJ': 'Fiji', 'FM': 'Micronesia', 'GD': 'Grenada', 'IS': 'Iceland', 'JM': 'Jamaica',
    'JP': 'Japan', 'KI': 'Kiribati', 'KM': 'Comoros', 'KN': 'Saint Kitts and Nevis',
    'LC': 'Saint Lucia', 'LK': 'Sri Lanka', 'MG': 'Madagascar', 'MH': 'Marshall Islands',
    'MT': 'Malta', 'MU': 'Mauritius', 'MV': 'Maldives', 'NR': 'Nauru', 'NZ': 'New Zealand',
    'PH': 'Philippines', 'PW': 'Palau', 'SB': 'Solomon Islands', 'SC': 'Seychelles',
    'SG': 'Singapore', 'ST': 'São Tomé and Príncipe', 'TO': 'Tonga',
    'TT': 'Trinidad and Tobago', 'TV': 'Tuvalu', 'TW': 'Taiwan', 'VC': 'Saint Vincent and the Grenadines',
    'VU': 'Vanuatu', 'WS': 'Samoa',
}

# How readily a player can name the outline alone: 1 easy, 2 standard, 3 hard.
# Countries absent here are searchable but never asked: microstates, small
# island groups and outlines that read as a blob at game scale.
levels = {
    1: 'AR AU BR CA CL CN CU EG ES FR GB GR IE IN IS IT JP KR MG MX NO NZ PH RU SE SO TR US VN ZA'
       ' IL MN DK TW LK SA ID KP PT NG CZ FI JM'.split(),
    2: 'AF AT BD BE BO BG BY CD CH CO DE DZ EC ET GE HR HU IQ IR KE KZ LY MA MM MY NL NP PE PG PK'
       ' PL PY RO SY TH TZ UA UY VE YE NA HT DO CY PA AO ZM MZ OM LA KH UZ'.split(),
    3: 'AL AM AZ BA BF BJ BT BW BZ CF CG CI CM CR DJ EE ER EH GA GH GN GQ GT GW GY HN JO KG KW'
       ' LB LR LT LV MD ME MK ML MR MW NE NI QA RS RW SD SI SK SL SN SR SS SV TD TG TJ TL'
       ' TM TN UG XK ZW AE BN BI PS TT GM'.split(),
}

# Parts within this share of the main landmass's size join the question outline.
NEAR = 0.15
# Show every part of these countries: an archipelago reads as a whole.
WHOLE = {'ID', 'PH', 'MY', 'JP', 'CA', 'NZ', 'BS', 'GR', 'HR', 'DK', 'EE', 'TL', 'PG'}
# Keep only parts inside a box (west, south, east, north), for the US's contiguous states.
CLIP = {'US': (-130, 20, -60, 50)}


def project(lon, lat):
    lat = max(-85, min(85, lat))
    return lon, -math.degrees(math.asinh(math.tan(math.radians(lat))))


def area(ring):
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]))) / 2


def bounds(points):
    xs, ys = [x for x, _ in points], [y for _, y in points]
    return min(xs), min(ys), max(xs), max(ys)


def gap(a, b):
    """Distance between two bounding boxes; zero when they overlap."""
    dx = max(0, max(a[0], b[0]) - min(a[2], b[2]))
    dy = max(0, max(a[1], b[1]) - min(a[3], b[3]))
    return math.hypot(dx, dy)


def simplify(points, tolerance):
    if len(points) < 4:
        return points
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        (x1, y1), (x2, y2) = points[start], points[end]
        dx, dy = x2 - x1, y2 - y1
        length = dx * dx + dy * dy
        furthest, distance = -1, tolerance ** 2
        for i in range(start + 1, end):
            px, py = points[i]
            t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / length)) if length else 0
            d = (px - x1 - t * dx) ** 2 + (py - y1 - t * dy) ** 2
            if d > distance:
                furthest, distance = i, d
        if furthest >= 0:
            keep.add(furthest)
            stack += [(start, furthest), (furthest, end)]
    result = [points[i] for i in sorted(keep)]
    return result if len(set(result)) >= 3 else points


def path(polygons, tolerance):
    rings = []
    for polygon in polygons:
        for ring in polygon:
            outline = simplify(ring + [ring[0]], tolerance)[:-1]
            outline = list(dict.fromkeys((round(x, 2), round(y, 2)) for x, y in outline))
            if len(outline) >= 3:
                rings.append('M' + 'L'.join(f'{x:g},{y:g}' for x, y in outline) + 'Z')
    return ''.join(rings)


def country_code(props):
    if props['GU_A3'] == 'SOL':
        return 'SO'
    if props['GU_A3'] == 'CYN':
        return 'CY'
    code = props['ISO_A2_EH']
    # Home parts plus the integral units Natural Earth splits off.
    if props['HOMEPART'] == 1 or props['GU_A3'] in {'TZZ', 'PNB', 'GAZ', 'WEB', 'PAZ', 'PMD', 'ACA', 'ACB'}:
        return code
    return ''


parts = {}
# The answer map's land: every map unit, coarsely, so it costs little to send.
world = []
for feature in json.loads(Path(sys.argv[1]).read_text())['features']:
    geometry = feature['geometry']
    if feature['properties']['ISO_A2_EH'] != 'AQ':
        polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
        rings = [[project(lon, lat) for lon, lat in polygon[0][:-1]] for polygon in polygons]
        outline = path([[ring] for ring in rings if area(ring) > 0.05], 0.1)
        if outline:
            world.append(outline)
    code = country_code(feature['properties'])
    if not code or code in {'-99', 'AQ'} or (code not in borders and code not in names):
        continue
    geometry = feature['geometry']
    polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
    for polygon in polygons:
        rings = [[project(lon, lat) for lon, lat in ring[:-1]] for ring in polygon]
        parts.setdefault(code, []).append(rings)

countries = []
shapes = []
asked = {code: level for level, codes in levels.items() for code in codes}
assert len(asked) == sum(map(len, levels.values())), 'A country has two levels'
for code in sorted(parts):
    polygons = parts[code]
    countries.append([code, borders.get(code) or names[code]])
    if code not in asked:
        continue
    main = max(polygons, key=lambda p: area(p[0]))
    cx = sum(bounds(main[0])[i] for i in (0, 2)) / 2
    # Bring parts across the date line next to the main landmass (Chukotka, Fiji).
    shifted = []
    for polygon in polygons:
        box = bounds(polygon[0])
        shift = min((-360, 0, 360), key=lambda s: abs((box[0] + box[2]) / 2 + s - cx))
        shifted.append([[(x + shift, y) for x, y in ring] for ring in polygon])
    main_box = bounds(max(shifted, key=lambda p: area(p[0]))[0])
    size = max(main_box[2] - main_box[0], main_box[3] - main_box[1])
    near, remote = [], []
    kept = [main_box]
    # Grow outward from the main landmass so island chains stay together.
    pending = sorted(shifted, key=lambda p: gap(bounds(p[0]), main_box))
    changed = True
    while changed:
        changed = False
        for polygon in list(pending):
            box = bounds(polygon[0])
            clip = CLIP.get(code)
            if clip:
                west, south, east, north = clip
                y_north, y_south = project(0, north)[1], project(0, south)[1]
                inside = west <= (box[0] + box[2]) / 2 <= east and y_north <= (box[1] + box[3]) / 2 <= y_south
                if not inside:
                    continue
            if code in WHOLE or any(gap(box, other) <= NEAR * size for other in kept):
                near.append(polygon)
                kept.append(box)
                pending.remove(polygon)
                changed = True
    remote = pending
    frame = bounds([point for polygon in near for point in polygon[0]])
    tolerance = max(0.01, max(frame[2] - frame[0], frame[3] - frame[1]) / 600)
    shapes.append([code, asked[code], path(near, tolerance), path(remote, tolerance * 2)])

missing = set(asked) - {code for code, *_ in shapes}
assert not missing, f'No outline for {sorted(missing)}'
text = json.dumps({'countries': countries, 'shapes': shapes, 'world': world}, ensure_ascii=False, separators=(',', ':')) + '\n'
(output / 'shaperot.json').write_text(text)
print(f'Shapes: {len(countries)} countries, {len(shapes)} outlines, {len(text.encode())} bytes')
