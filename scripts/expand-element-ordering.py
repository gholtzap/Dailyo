"""Add measured element comparisons using the NIH PubChem periodic-table feed."""
import json
import re
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = root / '.cache/bank-expansion/pubchem-elements.json'
url = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON'
if not cache.exists():
    cache.write_bytes(urllib.request.urlopen(url, timeout=30).read())
table = json.loads(cache.read_text())['Table']
elements = [dict(zip(table['Columns']['Column'], row['Cell'])) for row in table['Row']]
names = set('Hydrogen Helium Lithium Beryllium Boron Carbon Nitrogen Oxygen Fluorine Neon Sodium Magnesium Aluminium Silicon Phosphorus Sulfur Chlorine Argon Potassium Calcium Titanium Chromium Manganese Iron Cobalt Nickel Copper Zinc Gallium Germanium Arsenic Selenium Bromine Krypton Rubidium Strontium Zirconium Molybdenum Palladium Silver Cadmium Tin Iodine Xenon Cesium Barium Tungsten Platinum Gold Mercury Lead Bismuth Uranium'.split())
metrics = [
 ('AtomicWeight', 'Elements by atomic weight', 'relative atomic mass'),
 ('Electronegativity', 'Elements by electronegativity', 'Pauling scale'),
 ('AtomicRadius', 'Elements by van der Waals atomic radius', 'pm'),
 ('IonizationEnergy', 'Elements by first ionization energy', 'eV'),
 ('ElectronAffinity', 'Elements by electron affinity', 'eV'),
 ('BoilingPoint', 'Elements by boiling point', 'K'),
 ('Density', 'Solid and liquid elements by density', 'g/cm³'),
]
path = root / 'dist/games/data/orderrot.json'
rows = json.loads(path.read_text())
known = {row['id'] for row in rows}
for key, name, unit in metrics:
    identity = 'element-' + re.sub(r'(?<!^)(?=[A-Z])', '-', key).lower()
    values = set()
    items = []
    for element in elements:
        if element['Name'] not in names or not element[key]:
            continue
        # Helium's melting point and carbon's phase diagram require qualifiers;
        # these are not used as ordinary boiling-point comparisons here.
        if key == 'BoilingPoint' and element['Name'] in ['Carbon', 'Arsenic']:
            continue
        if key == 'Density' and element['Name'] in {'Hydrogen', 'Helium', 'Nitrogen', 'Oxygen', 'Fluorine', 'Neon', 'Chlorine', 'Argon', 'Krypton', 'Xenon'}:
            continue
        try:
            value = float(element[key])
        except ValueError:
            continue
        if value in values:
            continue
        values.add(value)
        items.append(dict(id=element['Symbol'].lower(), name=element['Name'], value=value))
    assert len(items) >= 8, (key, len(items))
    result = dict(id=identity, name=name, unit=unit, source='https://pubchem.ncbi.nlm.nih.gov/periodic-table/', items=items)
    if identity in known:
        rows[next(i for i, row in enumerate(rows) if row['id'] == identity)] = result
    else:
        rows.append(result)
# A separate, physically consistent comparison of melting points of common metals.
metal_names = set('Lithium Sodium Magnesium Aluminium Potassium Calcium Titanium Chromium Manganese Iron Cobalt Nickel Copper Zinc Gallium Silver Cadmium Tin Cesium Barium Tungsten Platinum Gold Mercury Lead Bismuth Uranium'.split())
identity = 'metal-melting-points'
if identity not in known:
    items = [dict(id=e['Symbol'].lower(), name=e['Name'], value=float(e['MeltingPoint'])) for e in elements if e['Name'] in metal_names and e['MeltingPoint']]
    assert len({r['value'] for r in items}) == len(items)
    rows.append(dict(id=identity, name='Metals by melting point', unit='K', source='https://pubchem.ncbi.nlm.nih.gov/periodic-table/', items=items))
path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
(root / 'scripts/ordering-element-sources.json').write_text(json.dumps(dict(source=url, columns=table['Columns']['Column'], elements=[e for e in elements if e['Name'] in names]), indent=2) + '\n')
print(len(rows), 'ordering categories after element comparisons')
