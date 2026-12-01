"""Find object photographs through the lead image of each named encyclopedia entry.

The article establishes subject identity; Commons establishes license/credit.
Candidates still require contact-sheet review before import. This avoids broad
search matches such as people named Apple or buildings called The Anchor.
"""
import html
import io
import json
import re
import runpy
import urllib.parse
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
helpers = runpy.run_path(str(ROOT / 'scripts/expand-photo-banks.py'))
request, clean, slug = (helpers[name] for name in ['request', 'clean', 'slug'])
CACHE = ROOT / '.cache/bank-expansion/photos/zoomrot-lead'
CACHE.mkdir(exist_ok=True)
old = json.loads((ROOT / 'dist/games/data/zoomrot.json').read_text())
known = {r['name'].casefold() for r in old}
subjects = [name for name in dict.fromkeys(helpers['OBJECTS']) if name.casefold() not in known]
aliases = {
 'Bark': 'Bark (botany)', 'Battery': 'Electric battery', 'Belt': 'Belt (clothing)',
 'Bird egg': 'Egg', 'Black pepper': 'Black pepper', 'Bow tie': 'Bow tie',
 'C clamp': 'C-clamp', 'Chain': 'Chain', 'Chess bishop': 'Bishop (chess)',
 'Chess king': 'King (chess)', 'Chess knight': 'Knight (chess)',
 'Chess pawn': 'Pawn (chess)', 'Chess queen': 'Queen (chess)', 'Chess rook': 'Rook (chess)',
 'Clothes peg': 'Clothespin', 'Date fruit': 'Date palm', 'Dart': 'Darts',
 'File tool': 'File (tool)', 'Film roll': 'Photographic film',
 'Football ball': 'Ball (association football)', 'Baseball ball': 'Baseball (ball)',
 'Green bean': 'Green bean', 'Horse chestnut': 'Aesculus hippocastanum',
 'Iris flower': 'Iris (plant)', 'Lavender': 'Lavandula', 'Lily': 'Lilium',
 'Lotus': 'Nelumbo nucifera', 'Mahjong tile': 'Mahjong tiles',
 'Marigold': 'Tagetes', 'Nut hardware': 'Nut (hardware)',
 'Pastry brush': 'Pastry brush', 'Pastel': 'Pastel', 'Pecan': 'Pecan',
 'Rubik cube': "Rubik's Cube", 'Snowflake': 'Snowflake',
 'Triangle instrument': 'Triangle (musical instrument)',
 'Recorder instrument': 'Recorder (musical instrument)',
 'Washer hardware': 'Washer (hardware)', 'Water lily': 'Nymphaeaceae',
 'Wellington boot': 'Wellington boot', 'Watch': 'Watch', 'Whisk': 'Whisk',
 'Wax crayon': 'Crayon', 'Guitar pick': 'Guitar pick', 'Flask': 'Hip flask',
 'Scarab': 'Scarabaeidae', 'Ladybird': 'Coccinellidae', 'Fly': 'Fly',
 'Fern': 'Fern', 'Cork': 'Cork (material)', 'Charcoal': 'Charcoal',
 'Compact disc': 'Compact disc', 'Gauze': 'Gauze', 'Syringe': 'Syringe',
 'Bobby pin': 'Bobby pin', 'Hair roller': 'Hair roller', 'Charcoal': 'Charcoal',
 'Screw': 'Screw', 'Bolt': 'Bolt (fastener)', 'Spool': 'Spool',
 'Fountain pen': 'Fountain pen', 'Test tube': 'Test tube',
}
article_images = {}
for start in range(0, len(subjects), 35):
    names = subjects[start:start + 35]
    titles = [aliases.get(name, name) for name in names]
    query = dict(action='query', format='json', titles='|'.join(titles), prop='pageimages', piprop='name', redirects=1)
    raw = json.loads(request('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode(query), CACHE / f'articles-{start}.json'))
    redirects = {r['from']: r['to'] for r in raw.get('query', {}).get('redirects', [])}
    redirects.update({r['from']: r['to'] for r in raw.get('query', {}).get('normalized', [])})
    pages = {p['title']: p for p in raw.get('query', {}).get('pages', {}).values()}
    for name, title in zip(names, titles):
        seen = set()
        while title in redirects and title not in seen:
            seen.add(title)
            title = redirects[title]
        page = pages.get(title)
        if page and page.get('pageimage'):
            article_images[name] = dict(file=page['pageimage'], article=page['title'])
    print(start + len(names), '/', len(subjects), 'article identities checked', flush=True)

infos = {}
files = list(dict.fromkeys(row['file'] for row in article_images.values()))
for start in range(0, len(files), 30):
    query = dict(action='query', format='json', titles='|'.join('File:' + f for f in files[start:start + 30]),
                 prop='imageinfo', iiprop='url|extmetadata|size', iiurlwidth=1000, redirects=1)
    raw = json.loads(request('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(query), CACHE / f'licenses-{start}.json'))
    for page in raw.get('query', {}).get('pages', {}).values():
        if 'imageinfo' in page:
            infos[page['title'].removeprefix('File:')] = page['imageinfo'][0]

rows = []
for name, identity in article_images.items():
    # Wikipedia returns underscores; Commons normalizes file titles to spaces.
    info = infos.get(identity['file'].replace('_', ' '))
    if not info:
        continue
    meta = info.get('extmetadata', {})
    license_name = clean(meta.get('LicenseShortName', {}).get('value', ''))
    if not re.fullmatch(r'(Public domain|CC0|CC BY(?:-SA)? [\d.]+)', license_name, re.I):
        continue
    if info['width'] < 500 or info['height'] < 350 or not re.search(r'\.(jpe?g|png|webp|tiff?)$', identity['file'], re.I):
        continue
    description = clean(meta.get('ImageDescription', {}).get('value', ''))
    if re.search(r'\b(diagram|illustration|drawing|lithograph|engraving|AI.generated|cross.section)\b', description + ' ' + identity['file'], re.I):
        continue
    author = clean(meta.get('Artist', {}).get('value', ''))
    if not author:
        continue
    key = slug(name)
    preview = CACHE / f'{key}.webp'
    try:
        if not preview.exists():
            content = request(info.get('thumburl', info['url']).split('?')[0])
            with Image.open(io.BytesIO(content)) as original:
                image = ImageOps.exif_transpose(original).convert('RGB')
                image.thumbnail((1000, 1000))
                image.save(preview, 'WEBP', quality=85, method=4)
        rows.append(dict(game='zoomrot', id=key, name=name, file=identity['file'],
                         source=info['descriptionurl'], credit=author, license=license_name,
                         licenseUrl=meta.get('LicenseUrl', {}).get('value', ''), description=description,
                         article='https://en.wikipedia.org/wiki/' + urllib.parse.quote(identity['article'].replace(' ', '_')),
                         preview=str(preview.relative_to(ROOT))))
        if len(rows) % 30 == 0:
            print(len(rows), 'licensed object photos downloaded', flush=True)
    except Exception as error:
        print('SKIPPED', name, error, flush=True)

rows.sort(key=lambda r: r['name'])
(CACHE.parent / 'zoomrot-lead-candidates.json').write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
for start in range(0, len(rows), 40):
    sheet = Image.new('RGB', (1200, 1080), '#191919')
    draw = ImageDraw.Draw(sheet)
    for i, row in enumerate(rows[start:start + 40]):
        with Image.open(ROOT / row['preview']) as photo:
            photo.thumbnail((230, 105))
            x, y = (i % 5) * 240, (i // 5) * 135
            sheet.paste(photo, (x, y))
            draw.text((x, y + 106), f"{start+i}: {row['name'][:29]}", fill='white')
    sheet.save(CACHE.parent / f'zoomrot-lead-{start//40}.jpg', quality=90)
print(len(rows), 'licensed lead photos ready for visual review')
