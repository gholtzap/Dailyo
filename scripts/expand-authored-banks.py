"""Compile original Clues and Ordering material, preserving issued prefixes."""
import json
import math
import re
import unicodedata
from pathlib import Path

root = Path(__file__).resolve().parents[1]
data = root / 'dist/games/data'

def canonical(value):
    value = ''.join(c for c in unicodedata.normalize('NFKD', value).lower() if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'^(?:the|an?) ', '', value)).strip()

path = data / 'cluerot.json'
rows = json.loads(path.read_text())[:72]
known = {canonical(row[0]) for row in rows}
for line in (root / 'scripts/clue-bank.tsv').read_text().splitlines():
    fields = line.split('~')
    assert len(fields) == 8, fields[0]
    name, aliases, *rest = fields
    clues, source = rest[:5], rest[5]
    if canonical(name) in known:
        continue
    assert len(set(clues)) == 5 and all(10 <= len(clue) <= 160 for clue in clues), name
    assert source.startswith('https://'), name
    accepted = list(dict.fromkeys([name.lower(), *aliases.split(';')]))
    rows.append([name, accepted, clues])
    known.add(canonical(name))
path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
print(len(rows), 'distinct five-clue puzzles')

path = data / 'orderrot.json'
authored = (root / 'scripts/ordering-bank.tsv').read_text().splitlines()
authored_ids = {line.split('~', 1)[0] for line in authored}
previous = json.loads(path.read_text())
rows = previous[:40] + [row for row in previous[40:] if row['id'] not in authored_ids]
known = {row['id'] for row in rows}
for line in authored:
    identity, name, unit, source, values = line.split('~')
    if identity in known:
        continue
    items = []
    for index, pair in enumerate(values.split(';')):
        label, value = pair.rsplit(':', 1)
        items.append(dict(id=f'{identity}-{index}', name=label, value=float(value)))
    assert len(items) >= 4, identity
    assert len({r['name'] for r in items}) == len(items), identity
    assert len({r['value'] for r in items}) == len(items), identity
    assert all(math.isfinite(r['value']) for r in items), identity
    assert source.startswith('https://'), identity
    rows.append(dict(id=identity, name=name, unit=unit, source=source, items=items))
    known.add(identity)
path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
print(len(rows), 'ordering categories;', sum(len(r['items']) for r in rows), 'ordering facts')

source = root / 'scripts/timeline-source-records.json'
if source.exists():
    path = data / 'yearrot.json'
    rows = json.loads(path.read_text())[:200]
    events = {r[1].casefold() for r in rows}
    for event in json.loads(source.read_text())['events']:
        assert event['text'].casefold() not in events
        assert event['pages']
        rows.append([event['year'], event['text']])
        events.add(event['text'].casefold())
    path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
    # Attribution travels with the deployed data, independently of the code repo.
    (data / 'timeline-sources.json').write_text(source.read_text())
    print(len(rows), 'timeline events;', len({r[0] for r in rows}), 'distinct years')
