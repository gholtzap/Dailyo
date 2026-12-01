"""Build an auditable pool of dated events from Wikimedia's On This Day feed.

Candidates are reviewed in .cache/bank-expansion/timeline-candidates.tsv before
the approved subset is appended. Factual dates and source revisions are retained
in scripts/timeline-source-records.json. Existing events are never rewritten.
"""
import json
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/bank-expansion/timeline'
CACHE.mkdir(parents=True, exist_ok=True)
HEADERS = {'User-Agent': 'DailyoContentBot/1.0 (https://github.com/gholtzap/Dailyo; educational timeline with attribution)'}
old = json.loads((ROOT / 'dist/games/data/yearrot.json').read_text())[:200]
known = {r[0] for r in old}
events = {}
for month in range(1, 13):
    for day in [1, 4, 8, 11, 15, 18, 22, 25, 28]:
        path = CACHE / f'{month:02}-{day:02}.json'
        if path.exists():
            data = json.loads(path.read_text())
        else:
            url = f'https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/{month:02}/{day:02}'
            for attempt in range(4):
                try:
                    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=40) as response:
                        data = json.load(response)
                    path.write_text(json.dumps(data, ensure_ascii=False))
                    break
                except Exception:
                    if attempt == 3:
                        raise
                    time.sleep(3 * (attempt + 1))
            time.sleep(.8)
        for event in data.get('events', []):
            year = event['year']
            if not 1 <= year <= 2024:
                continue
            text = event['text'].strip().rstrip('.')
            if not 25 <= len(text) <= 130:
                continue
            if str(year) in text:
                continue
            # Reports of local accidents and daily political maneuvers are poor
            # timeline puzzles even when their dates are accurate.
            if re.search(r'\b(kills? \d|injur\w*|suicide|murder\w*|assassinat\w*|execution|executed|massacre|rape|crash|derail|bombing|shooting|terrorist|hostage|serial killer|sex|allegation|scandal)\b', text, re.I):
                continue
            pages = [p for p in event.get('pages', []) if not re.fullmatch(r'(AD_)?\d+', p.get('title', ''))]
            if not pages:
                continue
            # Prefer named milestones, cultural works, discoveries, institutions,
            # exploration and well-known historical turning points.
            score = len(pages)
            score += 4 * bool(re.search(r'\b(first|discover\w*|invent\w*|publish\w*|found\w*|open\w*|launch\w*|independen\w*|treaty|constitution|crown\w*|coronat\w*|universit\w*|reunif\w*|ratif\w*|abolish\w*|complet\w*|premier\w*)\b', text, re.I))
            score += 2 * bool(re.search(r'\b(Apollo|Shakespeare|Einstein|Newton|Darwin|Magellan|Columbus|Gutenberg|Beethoven|Mozart|Leonardo|Galileo|Confucius|Buddha|Caesar|Charlemagne|Napoleon|Ottoman|Mughal|Ming|Tang|Roman|Byzantine|Aztec|Inca|Maya)\b', text, re.I))
            if year > 1800 and score < 5:
                continue
            # The runtime samples distinct years within a run; the bank can keep
            # several genuinely different milestones from the same year.
            candidate = dict(year=year, text=text, score=score, date=f'{month:02}-{day:02}',
                             source=f'https://en.wikipedia.org/wiki/{month:02}_{day:02}',
                             pages=[dict(title=p['titles']['normalized'], url=p['content_urls']['desktop']['page'], revision=p.get('revision')) for p in pages])
            key = (year, text)
            events[key] = candidate
    print(month, 'months;', len(events), 'distinct candidate events', flush=True)
result = sorted(events.values(), key=lambda r: r['year'])
(ROOT / '.cache/bank-expansion/timeline-candidates.tsv').write_text(''.join(f"{r['year']}\t{r['text']}\n" for r in result))
(ROOT / '.cache/bank-expansion/timeline-candidates.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
print(len(result), 'candidate events ready for review')
