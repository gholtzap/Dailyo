#!/usr/bin/env python3
"""Build Capitals' country list from a Wikidata query result.

Download the result of QUERY below as SPARQL JSON, for example:

    curl -G https://query.wikidata.org/sparql \
      --data-urlencode query@capitals.rq \
      -H 'Accept: application/sparql-results+json' -o capitals.json

then run `python3 scripts/build-capitals.py capitals.json`. Write the query to
`capitals.rq` with `python3 scripts/build-capitals.py --query > capitals.rq`.

Wikidata is CC0. The script keeps the current, non-deprecated capitals of each
current sovereign state and checks every curated answer against them. The
curation below chooses one answer per country, names the region used for
answer choices, rates how well known the country is, and explains countries
with more than one capital or a disputed one.
"""

import json
import sys
import unicodedata
from pathlib import Path

QUERY = """
SELECT ?country ?iso ?countryLabel ?capital ?capitalLabel ?start ?end ?rank WHERE {
  # The Kingdom of Denmark is the sovereign state; DK belongs to Denmark (Q35).
  { ?country wdt:P31 wd:Q3624078 } UNION { VALUES ?country { wd:Q35 } }
  ?country wdt:P297 ?iso.
  FILTER NOT EXISTS { ?country wdt:P576 ?dissolved }
  ?country p:P36 ?st. ?st ps:P36 ?capital; wikibase:rank ?rank.
  OPTIONAL { ?st pq:P580 ?start }
  OPTIONAL { ?st pq:P582 ?end }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
"""

OUTPUT = Path(__file__).resolve().parent.parent / "dist/games/data/capitalrot.json"

# Answer choices come from the same region. Groups follow UN M49 subregions,
# merged where a subregion has fewer than four countries.
REGIONS = {
    "Northern Europe": "GB IE IS NO SE DK FI EE LV LT",
    "Western Europe": "FR DE NL BE CH AT LI",
    "Southern Europe": "IT ES PT GR MT SI HR BA RS ME MK AL XK",
    "Eastern Europe": "PL CZ SK HU RO BG MD UA BY RU",
    "Western Asia": "TR CY GE AM AZ SY LB IL JO IQ SA YE OM AE QA BH",
    "Central Asia": "KZ UZ TM TJ KG",
    "Southern Asia": "AF PK IN NP BT BD LK MV IR",
    "Eastern Asia": "CN JP KR KP MN TW",
    "South-eastern Asia": "TH VN LA KH MM MY ID PH BN TL",
    "Northern Africa": "EG LY TN DZ MA SD",
    "Western Africa": "MR ML NE SN GM GW GN SL LR CI GH TG BJ BF NG CV",
    "Middle Africa": "CM CF TD CG CD GA GQ AO",
    "Eastern Africa": "ET ER SO KE UG RW BI TZ SS MW MZ ZM ZW MG KM MU SC",
    "Southern Africa": "ZA NA BW LS SZ",
    "North and Central America": "US CA BZ HN SV NI CR",
    "Caribbean": "CU JM HT DO BS BB TT AG DM GD KN LC VC",
    "South America": "BR AR CL CO PE VE EC BO PY UY GY SR",
    "Oceania": "AU NZ PG FJ SB VU FM MH PW NR KI TV TO WS",
}

# How well known the country is. Everything else is standard.
EASY = set(
    """US CA BR AR GB FR DE IT ES PT NL BE CH AT IE SE NO DK FI PL GR RU UA TR
    EG ZA NG KE MA CN JP KR IN PK ID TH VN PH AU NZ SA IR IQ IL CU CO PE CL VE
    JM IS CZ HU""".split()
)
HARD = set(
    """AG BB DM GD KN LC VC BZ SR GY FM MH PW NR KI TV TO WS VU SB KM SC MU CV
    GW GQ BF BI BJ CF TD ER GA GM GN LR LS MR ML NE SL SS SZ TG MW CG BT TM TJ
    KG BN TL MV LI MD ME MK XK BH QA KP LA MN TT BS DO HT HN SV NI""".split()
)

# Plain country names where Wikidata's label is formal or less familiar.
COUNTRY_NAMES = {
    "BS": "Bahamas",
    "CN": "China",
    "CI": "Côte d'Ivoire",
    "CZ": "Czechia",
    "FM": "Micronesia",
    "GM": "Gambia",
    "NL": "Netherlands",
}

# The answer shown when Wikidata lists several capitals or uses a long form.
ANSWERS = {
    "BJ": "Porto-Novo",
    "BO": "Sucre",
    "LK": "Sri Jayawardenepura Kotte",
    "MY": "Kuala Lumpur",
    "SZ": "Mbabane",
    "YE": "Sanaa",
    "ZA": "Pretoria",
}
RENAMED = {"NR": ("Yaren District", "Yaren"), "NO": ("Q585", "Oslo")}
# Wikidata records the designated future capital; the government sits in Malabo.
OVERRIDES = {"GQ": ("Ciudad de la Paz", "Malabo")}

NOTES = {
    "BI": "Gitega became the political capital in 2019; Bujumbura is the economic capital.",
    "BJ": "Porto-Novo is the official capital; Cotonou is the seat of government.",
    "BO": "Sucre is the constitutional capital; La Paz is the seat of government.",
    "CH": "Switzerland has no official capital; Bern is the federal city.",
    "CI": "Yamoussoukro is the official capital; Abidjan hosts most government offices.",
    "GQ": "Ciudad de la Paz is being built as a new capital.",
    "IL": "Israel’s designation of Jerusalem is disputed internationally; many embassies are in Tel Aviv.",
    "LK": "Sri Jayawardenepura Kotte is the legislative capital; Colombo is the executive and commercial capital.",
    "MY": "Kuala Lumpur is the official capital; Putrajaya is the seat of government.",
    "NL": "Amsterdam is the constitutional capital; The Hague is the seat of government.",
    "NR": "Nauru has no official capital; government offices are in Yaren.",
    "SZ": "Mbabane is the administrative capital; Lobamba is the royal and legislative capital.",
    "TZ": "Dodoma is the official capital; many government offices remain in Dar es Salaam.",
    "YE": "Sanaa is the constitutional capital; Aden has been the government’s temporary capital since 2015.",
    "ZA": "South Africa has three capitals: Pretoria (executive), Cape Town (legislative) and Bloemfontein (judicial).",
}

# Palestine has no settled capital: East Jerusalem is claimed and Ramallah is
# the administrative centre. Other exclusions name the country in the answer.
EXCLUDED = {"PS"}


def fold(text):
    return "".join(
        c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c)
    )


def main(path):
    rows = json.loads(Path(path).read_text())["results"]["bindings"]
    countries = {}
    for row in rows:
        if "end" in row or row["rank"]["value"].endswith("DeprecatedRank"):
            continue
        iso = row["iso"]["value"]
        entry = countries.setdefault(iso, {"name": row["countryLabel"]["value"], "capitals": set()})
        entry["capitals"].add(row["capitalLabel"]["value"])

    region_of = {}
    for region, codes in REGIONS.items():
        for code in codes.split():
            assert code not in region_of, f"{code} is in two regions"
            region_of[code] = region
    for code in EASY & HARD:
        raise SystemExit(f"{code} is both easy and hard")

    items, skipped = [], []
    for iso, entry in sorted(countries.items()):
        country = COUNTRY_NAMES.get(iso, entry["name"])
        capitals = entry["capitals"]
        if iso in EXCLUDED:
            skipped.append(country)
            continue
        if iso in OVERRIDES:
            listed, capital = OVERRIDES[iso]
            assert capitals == {listed}, f"{iso}: Wikidata changed to {capitals}"
        elif iso in RENAMED:
            listed, capital = RENAMED[iso]
            assert capitals == {listed}, f"{iso}: Wikidata changed to {capitals}"
        else:
            capital = ANSWERS.get(iso)
            if capital is None:
                assert len(capitals) == 1, f"{iso}: choose one of {capitals}"
                capital = next(iter(capitals))
            assert capital in capitals, f"{iso}: {capital} not in {capitals}"
            assert len(capitals) == 1 or iso in NOTES, f"{iso}: explain {capitals}"
        # An answer that names the country gives the question away.
        if fold(country) in fold(capital) or fold(country).startswith(fold(capital) + " "):
            skipped.append(country)
            continue
        assert iso in region_of, f"{iso} ({country}) needs a region"
        item = {
            "id": iso.lower(),
            "name": capital,
            "country": country,
            "region": region_of[iso],
            "level": "easy" if iso in EASY else "hard" if iso in HARD else "standard",
        }
        if iso in NOTES:
            item["note"] = NOTES[iso]
        items.append(item)

    used = {item["id"].upper() for item in items}
    stray = (set(region_of) | EASY | HARD | set(NOTES)) - used
    assert not stray, f"curated codes not in the output: {sorted(stray)}"
    names = [item["name"] for item in items]
    assert len(set(names)) == len(names), "two countries share a capital name"
    for region in REGIONS:
        assert sum(item["region"] == region for item in items) >= 4, region
    items.sort(key=lambda item: item["country"])
    OUTPUT.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(items)} countries; skipped {', '.join(sorted(skipped))}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--query"]:
        print(QUERY.strip())
        raise SystemExit
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
