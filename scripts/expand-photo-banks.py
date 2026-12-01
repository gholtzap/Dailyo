"""Discover licensed photos for editorial review, then import explicitly approved files.

python3 scripts/expand-photo-banks.py discover
python3 scripts/expand-photo-banks.py import

Candidate metadata and contact sheets live in .cache/bank-expansion/photos.
Only entries in scripts/photo-bank-approvals.json are shipped. All downloads are
cached, limited to two workers, and retain per-photo authorship and license.
"""
import concurrent.futures
import hashlib
import html
import io
import json
import re
import sys
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/bank-expansion/photos'
CACHE.mkdir(parents=True, exist_ok=True)
HEADERS = {'User-Agent': 'DailyoContentBot/1.0 (https://github.com/gholtzap/Dailyo; attributed educational photographs)'}
REQUEST_LOCK = threading.Lock()
LAST_REQUEST = 0.0
PRECISE = len(sys.argv) > 1 and sys.argv[1] == 'refine-sky'

CITIES = '''Helsinki|Edinburgh|Dublin|Brussels|Budapest|Warsaw|Prague|Vienna|Oslo|Stockholm|Copenhagen|Geneva|Luxembourg City|Bratislava|Ljubljana|Zagreb|Belgrade|Sarajevo|Skopje|Tirana|Sofia|Bucharest|Tallinn|Riga|Vilnius|Reykjavik|Valletta|Nicosia|Naples|Milan|Turin|Florence|Bologna|Genoa|Palermo|Verona|Trieste|Bari|Seville|Valencia|Bilbao|Malaga|Granada|Cordoba|Porto|Faro|Coimbra|Bordeaux|Lyon|Marseille|Nice|Toulouse|Strasbourg|Nantes|Montpellier|Lille|Rennes|Bremen|Hanover|Dresden|Leipzig|Cologne|Dusseldorf|Stuttgart|Nuremberg|Bonn|Essen|Dortmund|Antwerp|Ghent|Bruges|Utrecht|The Hague|Eindhoven|Maastricht|Groningen|Gdansk|Krakow|Wroclaw|Poznan|Lodz|Gothenburg|Malmo|Bergen|Trondheim|Stavanger|Turku|Tampere|Aarhus|Odense|Aalborg|Manchester|Liverpool|Birmingham|Leeds|Bristol|Newcastle upon Tyne|Cardiff|Glasgow|Aberdeen|Dundee|Belfast|Cork|Galway|Limerick|Nottingham|Oxford|Cambridge|Brighton|Southampton|Portsmouth|York|Bath|Dakar|Accra|Abidjan|Lagos|Kigali|Kampala|Luanda|Maputo|Durban|Pretoria|Windhoek|Gaborone|Harare|Lusaka|Dar es Salaam|Mombasa|Kumasi|Douala|Yaounde|Libreville|Port Louis|Antananarivo|Khartoum|Algiers|Rabat|Marrakesh|Fes|Agadir|Tangier|Tripoli|Benghazi|Luxor|Aswan|Port Said|Suez|Amman|Beirut|Damascus|Muscat|Kuwait City|Manama|Jeddah|Mecca|Medina|Dammam|Sharjah|Baghdad|Basra|Erbil|Tehran|Isfahan|Shiraz|Tabriz|Mashhad|Baku|Tbilisi|Yerevan|Tashkent|Samarkand|Bishkek|Dushanbe|Ashgabat|Almaty|Astana|Ulaanbaatar|Dhaka|Chittagong|Colombo|Kathmandu|Islamabad|Lahore|Peshawar|Rawalpindi|Kabul|Chennai|Bengaluru|Kolkata|Ahmedabad|Pune|Jaipur|Lucknow|Kanpur|Agra|Varanasi|Kochi|Surat|Nagpur|Bhopal|Patna|Yangon|Mandalay|Phnom Penh|Vientiane|Luang Prabang|Da Nang|Hue|Chiang Mai|Phuket|Surabaya|Bandung|Yogyakarta|Medan|Semarang|Makassar|Cebu City|Davao City|George Town|Johor Bahru|Malacca|Kota Kinabalu|Kuching|Busan|Incheon|Daegu|Daejeon|Gwangju|Kyoto|Kobe|Nagoya|Fukuoka|Hiroshima|Nagasaki|Sendai|Nara|Shenzhen|Guangzhou|Chongqing|Chengdu|Wuhan|Nanjing|Hangzhou|Suzhou|Xian|Tianjin|Qingdao|Dalian|Xiamen|Macau|Kaohsiung|Taichung|Tainan|Hobart|Adelaide|Perth|Brisbane|Darwin|Canberra|Gold Coast|Newcastle Australia|Christchurch|Dunedin|Queenstown|Suva|Noumea|Papeete|Port Moresby|Apia|Honolulu|San Diego|Philadelphia|Dallas|Houston|Atlanta|Detroit|Pittsburgh|Denver|Minneapolis|Phoenix|Tucson|San Antonio|Austin|Fort Worth|El Paso|Nashville|Memphis|New Orleans|Orlando|Tampa|Jacksonville|St Louis|Kansas City|Indianapolis|Columbus Ohio|Cincinnati|Cleveland|Milwaukee|Madison|Omaha|Tulsa|Oklahoma City|Albuquerque|Salt Lake City|Portland Oregon|Sacramento|San Jose California|Oakland|Fresno|Bakersfield|Long Beach|Anaheim|Santa Barbara|Santa Fe|Savannah|Charleston|Richmond Virginia|Norfolk Virginia|Baltimore|Providence|Hartford|Buffalo|Rochester New York|Albany New York|Boise|Anchorage|Juneau|Calgary|Edmonton|Ottawa|Quebec City|Winnipeg|Halifax|Regina|Saskatoon|Victoria Canada|Hamilton Ontario|London Ontario|Guadalajara|Monterrey|Puebla|Merida Mexico|Tijuana|Cancun|Havana|San Juan Puerto Rico|Santo Domingo|Kingston Jamaica|Port of Spain|Panama City|San Jose Costa Rica|Guatemala City|San Salvador|Tegucigalpa|Managua|Belize City|Bogota|Medellin|Cartagena|Cali|Quito|Guayaquil|La Paz|Santa Cruz Bolivia|Sucre|Arequipa|Cusco|Valparaiso|Concepcion Chile|Montevideo|Asuncion|Brasilia|Sao Paulo|Salvador Brazil|Recife|Fortaleza|Curitiba|Porto Alegre|Belo Horizonte|Manaus|Belem|Natal|Maceio|Cordoba Argentina|Rosario Argentina|Mendoza|Ushuaia|Caracas|Georgetown Guyana|Paramaribo'''.split('|')

# Distinct everyday subjects, not alternate crops of the existing answers.
OBJECTS = '''Apple|Peach|Plum|Apricot|Cherry|Grape|Raspberry|Blueberry|Blackberry|Cranberry|Gooseberry|Blackcurrant|Redcurrant|Fig|Date fruit|Coconut|Papaya|Mango|Passion fruit|Dragon fruit|Lychee|Rambutan|Durian|Jackfruit|Guava|Persimmon|Grapefruit|Tangerine|Nectarine|Cantaloupe|Honeydew melon|Cucumber|Tomato|Aubergine|Zucchini|Pumpkin|Butternut squash|Sweet potato|Potato|Radish|Beetroot|Turnip|Parsnip|Leek|Celery|Asparagus|Artichoke|Brussels sprout|Cabbage|Red cabbage|Spinach|Lettuce|Kale|Fennel|Okra|Green bean|Pea|Chickpea|Lentil|Soybean|Kidney bean|Pinto bean|Peanut|Almond|Cashew|Pistachio|Pecan|Brazil nut|Macadamia nut|Chestnut|Nutmeg|Clove|Cardamom|Vanilla|Black pepper|Mustard seed|Sesame|Poppy seed|Coriander seed|Cumin|Fennel seed|Bay leaf|Rosemary|Thyme|Sage|Mint|Basil|Oregano|Turmeric|Saffron|Rice|Wheat|Barley|Oat|Rye|Quinoa|Couscous|Spaghetti|Penne|Fusilli|Farfalle|Macaroni|Pretzel|Bagel|Croissant|Baguette|Waffle|Pancake|Popcorn|Potato chip|Chocolate bar|Marshmallow|Jelly bean|Gummy bear|Lollipop|Ice cream cone|Fortune cookie|Teabag|Sugar cube|Honeycomb|Cork|Bottle cap|Crown cork|Drinking straw|Chopsticks|Fork|Spoon|Ladle|Whisk|Spatula|Rolling pin|Sieve|Mortar and pestle|Funnel|Citrus reamer|Can opener|Nutcracker|Garlic press|Pizza cutter|Tongs|Corkscrew|Pepper grinder|Kitchen timer|Egg slicer|Pastry brush|Ice cube tray|Measuring cup|Teapot|Kettle|French press|Moka pot|Coffee grinder|Cafetiere|Casserole|Frying pan|Wok|Wine glass|Corkscrew|Flask|Thermos|Carabiner|Buckle|Snap fastener|Hook and eye closure|Eyelet|Shoelace|Belt|Necktie|Bow tie|Sock|Mitten|Glove|Scarf|Beanie|Fedora|Straw hat|Flip-flop|Wellington boot|Clog|Espadrille|Umbrella|Clothes hanger|Shoe horn|Spool|Yarn|Crochet hook|Knitting needle|Embroidery hoop|Bobbin|Pincushion|Tape dispenser|Hole punch|Push pin|Thumbtack|Rubber band|Envelope|Postage stamp|Notebook|Graph paper|Index card|Bookmark|Clipboard|Ballpoint pen|Fountain pen|Highlighter|Wax crayon|Chalk|Charcoal|Pastel|Ruler|Protractor|Set square|Drawing compass|Magnifying glass|Calculator|Abacus|Stamp pad|Rubber stamp|Correction tape|Adhesive bandage|Cotton swab|Cotton ball|Gauze|Syringe|Stethoscope|Thermometer|Pipette|Test tube|Petri dish|Microscope slide|Beaker|Erlenmeyer flask|Graduated cylinder|Wash bottle|Watch|Pocket watch|Stopwatch|Sundial|Hourglass|Compass|Binoculars|Telescope|Camera lens|Film roll|SD card|Floppy disk|Compact disc|Vinyl record|Cassette tape|Headphones|Earphones|Microphone|Speaker|Remote control|Joystick|Game controller|Battery|Electric plug|Circuit board|Resistor|Capacitor|Diode|Transistor|Fuse|LED|Electric motor|Copper wire|Coaxial cable|Ethernet cable|HDMI connector|SIM card|Solar cell|Gear|Ball bearing|Coil spring|Chain|Bicycle pedal|Bicycle bell|Bicycle pump|Bicycle sprocket|Screw|Nail|Bolt|Nut hardware|Washer hardware|Wingnut|Wall plug|Hinge|Door handle|Door knocker|Doorstop|Wrench|Adjustable spanner|Socket wrench|Hex key|Handsaw|Hacksaw|Chisel|Wood plane|Spirit level|Plumb bob|C clamp|Bench vise|Drill bit|Paint roller|Putty knife|Trowel|Sandpaper|File tool|Wire brush|Suction cup|Rope|Twine|Fishing hook|Fishing lure|Fishing reel|Anchor|Pulley|Broom|Dustpan|Mop|Squeegee|Scrubbing brush|Plunger|Drain stopper|Clothes peg|Match|Candle|Incense|Soap|Razor|Hairbrush|Hair clip|Bobby pin|Hair roller|Nail clipper|Nail file|Tweezers|Eyelash curler|Lipstick|Perfume bottle|Seashell|Sand dollar|Starfish|Sea urchin|Coral|Sea sponge|Nautilus shell|Snail shell|Bird egg|Peacock feather|Butterfly wing|Dragonfly|Ladybird|Bumblebee|Honey bee|Grasshopper|Praying mantis|Stag beetle|Scarab|Cicada|Ant|Mosquito|Fly|Moth|Spider|Scorpion|Earthworm|Centipede|Millipede|Pine needle|Maple leaf|Oak leaf|Fern|Moss|Lichen|Bark|Dandelion|Daisy|Tulip|Rose|Lily|Orchid|Iris flower|Poppy|Lavender|Hibiscus|Marigold|Lotus|Water lily|Cactus|Aloe vera|Succulent|Venus flytrap|Eucalyptus leaf|Ginkgo leaf|Horse chestnut|Sycamore seed|Maple seed|Lotus seed pod|Pine nut|Hazelnut shell|Quartz|Amethyst|Pyrite|Obsidian|Pumice|Granite|Marble|Slate|Sandstone|Coal|Graphite|Sulfur|Salt crystal|Snowflake|Ice crystal|Golf ball|Basketball|Baseball ball|Football ball|Rugby ball|Cricket ball|Hockey puck|Shuttlecock|Badminton racket|Tennis racket|Table tennis paddle|Table tennis ball|Bowling ball|Billiard ball|Dart|Frisbee|Yo-yo|Spinning top|Rubik cube|Jigsaw puzzle|Chess pawn|Chess knight|Chess bishop|Chess rook|Chess queen|Chess king|Playing card|Poker chip|Mahjong tile|Guitar pick|Violin bow|Piano keys|Accordion|Harmonica|Recorder instrument|Flute|Clarinet|Oboe|Saxophone|Trumpet|French horn|Trombone|Tuba|Tambourine|Maraca|Castanets|Triangle instrument|Cymbal|Drumstick|Xylophone|Kalimba|Ukulele|Banjo|Mandolin|Sitar|Harp strings'''.split('|')

def slug(value):
    return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode().lower()).strip('-')

def clean(value):
    return ' '.join(html.unescape(re.sub('<[^>]+>', ' ', value)).split())

def request(url, path=None):
    global LAST_REQUEST
    if path and path.exists():
        return path.read_bytes()
    for attempt in range(4):
        try:
            # Respect the media host's limits even when API discovery runs ahead.
            with REQUEST_LOCK:
                time.sleep(max(0, 1.1 - (time.monotonic() - LAST_REQUEST)))
                LAST_REQUEST = time.monotonic()
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=35) as response:
                value = response.read()
            if path:
                path.write_bytes(value)
            return value
        except Exception as error:
            if attempt == 3:
                raise
            time.sleep(30 if getattr(error, 'code', None) == 429 else 2 ** attempt)

def api(params, cache):
    return json.loads(request('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(dict(action='query', format='json', **params)), cache))

def discover_one(job):
    game, name = job
    key = slug(name)
    folder = CACHE / (game + '-precise' if PRECISE else game)
    folder.mkdir(exist_ok=True)
    result_path = folder / f'{key}.json'
    if result_path.exists():
        return json.loads(result_path.read_text())
    if game == 'skyrot':
        query = f'intitle:"{name}" (ISS OR Landsat OR ASTER OR satellite) filetype:bitmap' if PRECISE else f'"{name}" (ISS OR Landsat OR ASTER OR satellite) filetype:bitmap'
    elif game == 'skylinerot':
        query = f'intitle:"{name}" (skyline OR cityscape OR panorama) filetype:bitmap'
    else:
        query = f'intitle:"{name}" filetype:bitmap -diagram -drawing -map -logo -icon -"cross section"'
    raw = api(dict(generator='search', gsrsearch=query, gsrnamespace=6, gsrlimit=5,
                   prop='imageinfo', iiprop='url|extmetadata|size', iiurlwidth=1000), folder / f'{key}-search.json')
    pages = sorted(raw.get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
    choices = []
    for page in pages:
        info = page.get('imageinfo', [{}])[0]
        meta = info.get('extmetadata', {})
        license_name = clean(meta.get('LicenseShortName', {}).get('value', ''))
        title = page['title'].lower()
        if not re.search(r'\.(jpe?g|png|webp|tiff?)$', title):
            continue
        if not re.fullmatch(r'(Public domain|CC0|CC BY(?:-SA)? [\d.]+)', license_name, re.I):
            continue
        if info.get('width', 0) < 600 or info.get('height', 0) < 400:
            continue
        description = clean(meta.get('ImageDescription', {}).get('value', ''))
        if any(term in (description + ' ' + meta.get('Categories', {}).get('value', '')).lower() for term in ['ai-generated', 'ai generated', 'stable diffusion', 'midjourney']):
            continue
        author = clean(meta.get('Artist', {}).get('value', ''))
        if not author:
            continue
        if any(bad in title for bad in ['montage', 'collage', 'map of', 'drawing', 'diagram', 'nissan', 'skyline r3', 'screenshot', 'synthesis', 'ai-generated', 'illustration', 'logo', 'stamp of', 'flag of']):
            continue
        if game != 'zoomrot' and info['width'] < info['height']:
            continue
        if game == 'skyrot' and not any(token in (description + ' ' + title + ' ' + author).lower() for token in ['nasa', 'landsat', 'aster', 'sentinel', 'iss', 'satellite', 'space station']):
            continue
        if game == 'skyrot' and any(bad in title for bad in ['earth at night', 'night view', 'at night', 'cloud', 'out of focus']):
            continue
        choices.append((page, description, author, license_name))
    for rank, (page, description, author, license_name) in enumerate(choices[:1]):
        info = page['imageinfo'][0]
        preview = folder / f'{key}-{rank}.webp'
        try:
            if not preview.exists():
                content = request(info.get('thumburl', info['url']).split('?')[0])
                with Image.open(io.BytesIO(content)) as original:
                    image = ImageOps.exif_transpose(original).convert('RGB')
                    image.thumbnail((1000, 1000))
                    image.save(preview, 'WEBP', quality=85, method=4)
            row = dict(game=game, id=key, name=name, file=page['title'].removeprefix('File:'),
                       source=info['descriptionurl'], credit=author, license=license_name,
                       licenseUrl=meta_url(page), description=description, preview=str(preview.relative_to(ROOT)))
            # Persist all candidates so editorial review can select alternatives.
            choices[rank] = row
        except Exception as error:
            print('PREVIEW ERROR', game, name, error, flush=True)
            choices[rank] = None
    rows = [row for row in choices[:1] if isinstance(row, dict)]
    result_path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
    return rows

def meta_url(page):
    return page['imageinfo'][0]['extmetadata'].get('LicenseUrl', {}).get('value', '')

def discover():
    jobs = []
    for game in (['skyrot'] if PRECISE else ['skyrot', 'skylinerot', 'zoomrot']):
        old = json.loads((ROOT / f'dist/games/data/{game}.json').read_text())
        known = {r['name'].casefold() for r in old}
        for name in dict.fromkeys(OBJECTS if game == 'zoomrot' else CITIES):
            if name.casefold() not in known:
                jobs.append((game, name))
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for n, rows in enumerate(pool.map(discover_one, jobs)):
            if n % 20 == 0:
                print(f'{n + 1}/{len(jobs)} subjects searched', flush=True)
    for game in (['skyrot'] if PRECISE else ['skyrot', 'skylinerot', 'zoomrot']):
        output_name = game + '-precise' if PRECISE else game
        rows = []
        for file in sorted((CACHE / output_name).glob('*.json')):
            if file.name.endswith('-search.json'):
                continue
            choices = json.loads(file.read_text())
            if choices:
                rows.append(choices[0])
        (CACHE / f'{output_name}-candidates.json').write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
        for start in range(0, len(rows), 40):
            chunk = rows[start:start + 40]
            sheet = Image.new('RGB', (1200, 8 * 135), '#191919')
            draw = ImageDraw.Draw(sheet)
            for i, row in enumerate(chunk):
                with Image.open(ROOT / row['preview']) as photo:
                    photo.thumbnail((230, 105))
                    x, y = (i % 5) * 240, (i // 5) * 135
                    sheet.paste(photo, (x, y))
                    draw.text((x, y + 106), f"{start + i}: {row['name'][:29]}", fill='white')
            sheet.save(CACHE / f'{output_name}-{start // 40}.jpg', quality=88)
        print(game, len(rows), 'candidate subjects', flush=True)

def import_approved():
    approvals = json.loads((ROOT / 'scripts/photo-bank-approvals.json').read_text())
    plan_file = ROOT / 'scripts/visual-photo-sources.json'
    plan = json.loads(plan_file.read_text())
    for game, approved in approvals.items():
        deck_file = ROOT / f'dist/games/data/{game}.json'
        deck = json.loads(deck_file.read_text())
        ids = {row['id'] for row in deck}
        names = {row['name'].casefold() for row in deck}
        approved_ids = [row['id'] for row in approved]
        if len(set(approved_ids)) != len(approved_ids):
            raise ValueError('Duplicate approved subject in ' + game)
        hashes = {hashlib.sha256((ROOT / 'dist' / row['image'].lstrip('/')).read_bytes()).hexdigest() for row in deck}
        for row in approved:
            if row['id'] in ids:
                current = next(item for item in deck if item['id'] == row['id'])
                expected_image = f"/games/media/{game}-{row['id']}.webp"
                if current['source'] != row['source'] or current['image'] != expected_image:
                    raise ValueError('Approved ID belongs to another source: ' + row['id'])
                for field in ['name', 'focus', 'detailFocus', 'lookalikes']:
                    if field in row:
                        current[field] = row[field]
                recipe = next(item for item in plan[game] if item['id'] == row['id'])
                for field in ['name', 'focus', 'detailFocus', 'lookalikes', 'thumbnailWidth', 'format', 'webpQuality']:
                    if field in row:
                        recipe[field] = row[field]
                continue
            if row['name'].casefold() in names:
                raise ValueError('Duplicate answer: ' + row['name'])
            preview = ROOT / row['preview']
            content = preview.read_bytes()
            digest = hashlib.sha256(content).hexdigest()
            if digest in hashes:
                raise ValueError('Duplicate photograph: ' + row['id'])
            hashes.add(digest)
            target = ROOT / f"dist/games/media/{game}-{row['id']}.webp"
            if target.exists() and target.read_bytes() != content:
                raise ValueError('Refusing to replace a different photo: ' + str(target))
            target.write_bytes(content)
            item = {k: v for k, v in row.items() if k in ['id', 'name', 'source', 'credit', 'license', 'licenseUrl', 'focus', 'detailFocus', 'lookalikes']}
            item['image'] = '/' + str(target.relative_to(ROOT / 'dist'))
            deck.append(item)
            ids.add(row['id'])
            names.add(row['name'].casefold())
            plan[game].append({k: v for k, v in row.items() if k in ['id', 'name', 'file', 'focus', 'detailFocus', 'lookalikes', 'thumbnailWidth', 'format', 'webpQuality']})
        deck_file.write_text(json.dumps(deck, indent=2, ensure_ascii=False) + '\n')
        print(game, len(deck), 'approved subjects')
    plan_file.write_text(json.dumps(plan, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    {'discover': discover, 'refine-sky': discover, 'import': import_approved}[sys.argv[1]]()
