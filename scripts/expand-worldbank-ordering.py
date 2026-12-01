"""Append distinct, dated country comparisons from the World Bank Indicators API.

Frozen values, units and provenance are bundled; gameplay never calls the API.
Existing categories remain unchanged. Run again to reproduce from cached data.
"""
import concurrent.futures
import json
import math
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/bank-expansion/worldbank'
CACHE.mkdir(parents=True, exist_ok=True)
YEAR = 2022
COUNTRIES = 'USA CAN MEX BRA ARG CHL COL PER GBR FRA DEU ESP ITA PRT NLD BEL CHE AUT SWE NOR DNK FIN POL CZE GRC IRL ISL ROU UKR RUS TUR EGY MAR DZA KEN NGA GHA ETH ZAF AUS NZL JPN KOR CHN IND PAK BGD IDN MYS THA VNM PHL SGP SAU ARE ISR JOR IRN KAZ'.split()
METRICS = [
 ('SP.POP.TOTL', 'Population', 'people'),
 ('EN.POP.DNST', 'Population density', 'people per km² of land'),
 ('SP.URB.TOTL.IN.ZS', 'Urban population share', '% of population'),
 ('AG.LND.TOTL.K2', 'Land area', 'km²'),
 ('AG.LND.FRST.ZS', 'Forest cover', '% of land area'),
 ('AG.LND.AGRI.ZS', 'Agricultural land share', '% of land area'),
 ('AG.LND.ARBL.ZS', 'Arable land share', '% of land area'),
 ('ER.H2O.INTR.PC', 'Renewable internal freshwater per person', 'm³ per person'),
 ('ER.H2O.FWTL.ZS', 'Freshwater withdrawals relative to internal resources', '%'),
 ('SP.DYN.LE00.IN', 'Life expectancy at birth', 'years'),
 ('SP.DYN.TFRT.IN', 'Fertility rate', 'births per woman'),
 ('SP.DYN.CBRT.IN', 'Crude birth rate', 'births per 1000 people'),
 ('SP.DYN.CDRT.IN', 'Crude death rate', 'deaths per 1000 people'),
 ('SP.POP.65UP.TO.ZS', 'Population aged 65 and over', '% of population'),
 ('SP.POP.0014.TO.ZS', 'Population aged 0 to 14', '% of population'),
 ('SP.POP.GROW', 'Annual population growth', '%'),
 ('NY.GDP.MKTP.CD', 'GDP', 'current US dollars'),
 ('NY.GDP.PCAP.CD', 'GDP per person', 'current US dollars per person'),
 ('NY.GDP.MKTP.KD.ZG', 'Annual real GDP growth', '%'),
 ('NV.SRV.TOTL.ZS', 'Services share of GDP', '% of GDP'),
 ('NV.IND.MANF.ZS', 'Manufacturing share of GDP', '% of GDP'),
 ('NV.AGR.TOTL.ZS', 'Agriculture, forestry and fishing share of GDP', '% of GDP'),
 ('NE.EXP.GNFS.ZS', 'Exports of goods and services relative to GDP', '% of GDP'),
 ('NE.IMP.GNFS.ZS', 'Imports of goods and services relative to GDP', '% of GDP'),
 ('IT.NET.USER.ZS', 'Internet use', '% of population'),
 ('EG.ELC.ACCS.ZS', 'Access to electricity', '% of population'),
 ('EG.ELC.RNEW.ZS', 'Renewable electricity production share', '% of electricity output'),
 ('EG.FEC.RNEW.ZS', 'Renewable energy consumption share', '% of final energy consumption'),
 ('EG.USE.PCAP.KG.OE', 'Energy use per person', 'kg of oil equivalent per person'),
 ('EN.ATM.PM25.MC.M3', 'Mean annual PM2.5 exposure', 'micrograms per m³'),
 ('IS.RRS.TOTL.KM', 'Rail network length', 'route-km'),
 ('GB.XPD.RSDV.GD.ZS', 'Research and development spending', '% of GDP'),
 ('SP.POP.SCIE.RD.P6', 'Researchers per million people', 'researchers per million people'),
 ('ER.LND.PTLD.ZS', 'Protected terrestrial area share', '% of land area'),
 ('ER.MRN.PTMR.ZS', 'Protected marine area share', '% of territorial waters'),
 ('ST.INT.ARVL', 'International tourism arrivals', 'arrivals'),
 ('IS.AIR.DPRT', 'Registered carrier aircraft departures', 'departures'),
 ('IS.AIR.PSGR', 'Registered carrier air passengers', 'passengers carried'),
 ('IS.SHP.GOOD.TU', 'Container port traffic', '20-foot equivalent units'),
 ('SH.H2O.BASW.ZS', 'At least basic drinking-water access', '% of population'),
 ('SH.STA.BASS.ZS', 'At least basic sanitation access', '% of population'),
 ('SH.MED.BEDS.ZS', 'Hospital beds per 1000 people', 'beds per 1000 people'),
 ('SH.MED.PHYS.ZS', 'Physicians per 1000 people', 'physicians per 1000 people'),
]

def fetch(metric):
    code, title, unit = metric
    path = CACHE / f'{code}-{YEAR}.json'
    url = f'https://api.worldbank.org/v2/country/all/indicator/{code}?format=json&date={YEAR}&per_page=1000'
    if path.exists():
        data = json.loads(path.read_text())
    else:
        for attempt in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'DailyoContentBot/1.0'}), timeout=40) as response:
                    data = json.load(response)
                path.write_text(json.dumps(data, ensure_ascii=False))
                break
            except Exception:
                if attempt == 3:
                    return None
                time.sleep(attempt + 1)
    if not isinstance(data, list) or len(data) != 2 or not isinstance(data[1], list):
        return None
    values = {row['countryiso3code']: row for row in data[1] if row.get('countryiso3code') in COUNTRIES and row.get('value') is not None}
    items, seen = [], set()
    aliases = {'Egypt, Arab Rep.': 'Egypt', 'Iran, Islamic Rep.': 'Iran', 'Korea, Rep.': 'South Korea', 'Russian Federation': 'Russia', 'Slovak Republic': 'Slovakia', 'Czechia': 'Czech Republic', 'Viet Nam': 'Vietnam', 'Turkiye': 'Turkey', 'Türkiye': 'Turkey'}
    for country in COUNTRIES:
        row = values.get(country)
        if not row:
            continue
        # Remove model noise and false precision, including near-100% values
        # that otherwise produce different answers displayed as identical.
        value = round(row['value'], 2)
        if not isinstance(value, (int, float)) or not math.isfinite(value) or value in seen:
            continue
        seen.add(value)
        name = row['country']['value']
        items.append(dict(id=country.lower(), name=aliases.get(name, name), value=value))
    if len(items) < 8:
        print(code, 'excluded: only', len(items), 'distinct dated values', flush=True)
        return None
    return dict(id='wb-' + code.lower().replace('.', '-'), name=f'{title} ({YEAR})', unit=unit,
                source=f'https://data.worldbank.org/indicator/{code}?end={YEAR}&start={YEAR}',
                items=items), dict(indicator=code, year=YEAR, api=url, updated=data[0].get('lastupdated'), countries=[r['id'] for r in items])

with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    fetched = list(pool.map(fetch, METRICS))
path = ROOT / 'dist/games/data/orderrot.json'
rows = json.loads(path.read_text())
known = {row['id'] for row in rows}
receipt = []
for result in fetched:
    if result is None:
        continue
    row, provenance = result
    if row['id'] not in known:
        rows.append(row)
    else:
        rows[next(i for i, old in enumerate(rows) if old['id'] == row['id'])] = row
    receipt.append(provenance)
path.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n')
(ROOT / 'scripts/ordering-worldbank-sources.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(len(receipt), 'sourced country comparisons;', sum(len(r['items']) for r in rows), 'total ordering facts;', len(rows), 'categories')
