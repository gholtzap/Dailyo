"""Build Rare's category-specific English vocabulary from Princeton WordNet 3.0.

uv run --with nltk==3.9.2 --with wordfreq==3.1.1 python scripts/expand-rare-vocabulary.py

Only noun hyponyms of the named roots qualify: recognizing a word in one prompt
never makes it valid in another. Synonyms share a score. The original authored
categories remain unchanged. Output is bundled; play needs no dictionary API.
"""
import hashlib
import json
import re
import subprocess
import unicodedata
from pathlib import Path

import nltk
from nltk.corpus import wordnet as wn
from wordfreq import zipf_frequency

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/bank-expansion/nltk'
nltk.data.path.insert(0, str(CACHE))
if not (CACHE / 'corpora/wordnet.zip').exists():
    nltk.download('wordnet', download_dir=str(CACHE), quiet=True, raise_on_error=True)

# Prompt, root noun sense. Including subtypes makes specific answers acceptable.
CATEGORIES = [
    ('animals', 'Name an animal.', 'animal.n.01'),
    ('plants', 'Name a plant.', 'plant.n.02'),
    ('foods', 'Name a food, dish or cooking ingredient.', 'food.n.01'),
    ('drinks', 'Name a beverage.', 'beverage.n.01'),
    ('instruments', 'Name a musical instrument.', 'musical_instrument.n.01'),
    ('vehicles', 'Name a type of vehicle.', 'vehicle.n.01'),
    ('clothing', 'Name an item of clothing or a clothing accessory.', 'clothing.n.01'),
    ('furniture', 'Name a type of furniture.', 'furniture.n.01'),
    ('tools', 'Name a tool.', 'tool.n.01'),
    ('sports', 'Name a sport.', 'sport.n.01'),
    ('minerals', 'Name a mineral.', 'mineral.n.01'),
    ('fabrics', 'Name a type of fabric.', 'fabric.n.01'),
    ('buildings', 'Name a type of building.', 'building.n.01'),
    ('landforms', 'Name a natural landform or body of water.', 'geological_formation.n.01'),
    ('body-parts', 'Name a body part of a human or animal.', 'body_part.n.01'),
    ('containers', 'Name a type of container.', 'container.n.01'),
    ('dances', 'Name a dance.', 'dancing.n.01'),
    ('games', 'Name a type of game.', 'game.n.01'),
    ('shapes', 'Name a geometric shape.', 'shape.n.02'),
    ('rocks', 'Name a type of rock.', 'rock.n.02'),
]
EXCLUDE = set('bitch cock cunt dick fag faggot fuck nigger prick pussy shit tit tits twat'.split())
BAD_DEFINITION = re.compile(r'\b(offensive|derogatory|vulgar|obscene|slur|genital|penis|vagina|testicle|anus|rectum|sexual|copulation)\b', re.I)

# Repair known omissions in WordNet's hierarchy and instrument coverage.
SUPPLEMENTS = {
    'plant.n.02': [
        {'forms': ['sequoia', 'redwood'], 'source': 'https://www.nps.gov/redw/learn/nature/plants.htm'},
        {'forms': ['Venus flytrap', "Venus's flytrap", 'Venus fly trap'], 'source': 'https://www.fws.gov/species/venus-fly-trap-dionaea-muscipula'},
    ],
    'musical_instrument.n.01': [
        {'forms': ['didgeridoo', 'didjeridu', 'didgeridu'], 'source': 'https://collection.powerhouse.com.au/object/37174'},
    ],
}

def key(text):
    text = ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c))
    return re.sub('[^a-z0-9]', '', text.lower().replace('&', 'and'))

def english(lemma):
    # Keep common names such as African elephant and Venus flytrap, while
    # excluding untranslated scientific binomials and abbreviations.
    if not re.fullmatch("[A-Za-z][A-Za-z_ '-]{1,79}", lemma):
        return False
    parts = re.findall('[a-z]+', lemma.lower())
    if set(parts) & EXCLUDE:
        return False
    return lemma.islower() or all(zipf_frequency(part, 'en') >= 1.8 for part in parts)

def frequency(text):
    return zipf_frequency(text, 'en')

def build(root):
    # A spelling shared by multiple valid senses must resolve to one answer.
    groups = {}
    form_sets = []
    for sense in sorted(wn.synset(root).closure(lambda s: s.hyponyms()), key=lambda s: s.name()):
        if BAD_DEFINITION.search(sense.definition()):
            continue
        forms = {lemma.replace('_', ' ') for lemma in sense.lemma_names() if english(lemma)}
        if forms:
            form_sets.append(forms)
    form_sets.extend(set(row['forms']) for row in SUPPLEMENTS.get(root, []))
    for forms in form_sets:
        if not forms:
            continue
        overlapping = {key(form) for form in forms} & groups.keys()
        merged = set(forms)
        for old in overlapping:
            merged.update(groups[old])
        for form in merged:
            groups[key(form)] = merged
    # Reconcile transitively when two earlier groups met through a later sense.
    for form in sorted(groups):
        merged = groups[form]
        pending = list(merged)
        while pending:
            for sibling in groups[key(pending.pop())] - merged:
                merged.add(sibling)
                pending.append(sibling)
        for sibling in merged:
            groups[key(sibling)] = merged
    unique = {tuple(sorted(forms)) for forms in groups.values()}
    bands = [[], [], [], []]
    for forms in sorted(unique):
        ranked = sorted(forms, key=lambda s: (-frequency(s), len(s), s))
        canonical = ranked[0]
        score = frequency(canonical)
        band = 0 if score >= 4 else 1 if score >= 3 else 2 if score >= 2 else 3
        bands[band].append('|'.join([canonical[0].upper() + canonical[1:], *sorted(ranked[1:])]))
    return [';'.join(sorted(band)) for band in bands]

rows = []
receipt = []
for ident, prompt, root in CATEGORIES:
    bands = build(root)
    rows.append({'id': f'wordnet-{ident}', 'prompt': prompt,
                 'source': {'name': f'Princeton WordNet · {ident.replace("-", " ").capitalize()}',
                            'url': 'https://wordnet.princeton.edu/'}, 'bands': bands})
    answers = sum(len(b.split(';')) for b in bands if b)
    accepted = sum(len(a.split('|')) for b in bands if b for a in b.split(';'))
    receipt.append({'id': f'wordnet-{ident}', 'root': root, 'answers': answers, 'accepted': accepted})
    print(ident, answers, accepted)

output = '// Generated by scripts/expand-rare-vocabulary.py; do not edit by hand.\n'
output += 'export const wordnetRareCategories: { id: string; prompt: string; source: { name: string; url: string }; bands: [string, string, string, string] }[] = '
output += json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n'
output_path = ROOT / 'src/games/rare-wordnet-data.ts'
output_path.write_text(output)
subprocess.run(['bun', 'fmt', '--no-script', str(output_path)], check=True, cwd=ROOT)
(ROOT / 'scripts/rare-wordnet-sources.json').write_text(json.dumps({
    'source': 'Princeton WordNet 3.0', 'url': 'https://wordnet.princeton.edu/',
    'archiveSha256': hashlib.sha256((CACHE / 'corpora/wordnet.zip').read_bytes()).hexdigest(),
    'outputSha256': hashlib.sha256(output_path.read_bytes()).hexdigest(),
    'supplements': SUPPLEMENTS,
    'categories': receipt,
}, indent=2) + '\n')
subprocess.run(['bun', 'fmt', '--no-script', str(ROOT / 'scripts/rare-wordnet-sources.json')], check=True, cwd=ROOT)
