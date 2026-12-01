"""Import common, example-supported first senses from Princeton WordNet 3.0.

uv run --with nltk==3.9.2 --with wordfreq==3.1.1 python scripts/expand-vocabulary.py

No runtime dictionary service is used. Existing entries stay byte-for-byte
equivalent. The receipt records source synsets and all alternative senses so
content checks can distinguish distractors from valid meanings of the word.
"""
import collections
import hashlib
import json
import random
import re
from pathlib import Path
import nltk
from nltk.corpus import wordnet as wn
from nltk.stem import LancasterStemmer
from wordfreq import top_n_list, zipf_frequency

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/bank-expansion/nltk'
nltk.data.path.insert(0, str(CACHE))
if not (CACHE / 'corpora/wordnet.zip').exists():
    nltk.download('wordnet', download_dir=str(CACHE), quiet=True, raise_on_error=True)

EXCLUDE = set('abortion anal anus arousal aroused bastard bitch bloody boob boobs breast breasts cock cocaine colored coloured cripple crippled cunt damn damned dick dumb erotic erotica fag faggot fuck fucked fucking gay genital homosexual horny incest intercourse jerk jewish jew kinky lesbian masturbation moron negro nigger nipple orgasm penis prostitute prostitution rape rapist retard retarded semen sex sexual sexy shit slut sperm stupid suicide suicidal tits vagina virgin virginity whore gypsy oriental queer savage savages sissy idiot imbecile lame transvestite tranny sexed'.split())
BAD_TEXT = re.compile(r'\b(archaic|obsolete|offensive|derogatory|vulgar|slang|obscene|racial|racist|negro|negroid|mongoloid|caucasoid|hottentot|savages|uncivilized|illegitimate|bastard|whore|prostitute|copulation|sexual|genital|orgasm|penis|vagina|masturbat\w*|rape|raped|retard\w*|idiot|imbecile|moron|homosexual|gypsy|oriental|jew|jews|jewish|nazi|hitler|satan|satanic)\b', re.I)
STEMMER = LancasterStemmer()
# These first senses are dated or grammatical oddities rather than useful
# contemporary questions. The original 122 questions remain unchanged.
EDITORIAL_EXCLUDE = {'homeless', 'baffled', 'appalling', 'girlfriend', 'incredibly', 'overwhelmingly', 'unveil'}
EXAMPLE_FIXES = {
    'terrific': 'A terrific thunderstorm shook the windows.',
    'imprint': 'English still bears the imprint of the Norman invasion.',
}

def circular(word, definition):
    root = STEMMER.stem(word)
    return any(STEMMER.stem(part) == root for part in re.findall('[a-z]+', definition.lower()))

def suitable(text):
    return 12 <= len(text) <= 110 and not BAD_TEXT.search(text) and not any(c in text for c in '(){}[];=')

def clean_sentence(text):
    text = text[0].upper() + text[1:]
    return text if text[-1] in '.!?' else text + '.'

path = ROOT / 'dist/games/data/vocabulary.json'
old = json.loads(path.read_text())[:122]
known = {row['id'] for row in old}
entries = []
for word in top_n_list('en', 40000):
    if not re.fullmatch('[a-z]{5,14}', word) or word in EXCLUDE | EDITORIAL_EXCLUDE or not 3.2 <= zipf_frequency(word, 'en') <= 5.3:
        continue
    senses = wn.synsets(word)
    if not senses:
        continue
    synset = senses[0]
    # Do not turn inflected forms or obscure later senses into new questions.
    if not any(lemma.name() == word for lemma in synset.lemmas()):
        continue
    definition = synset.definition()
    if not suitable(definition) or circular(word, definition):
        continue
    if any(term in definition for term in ['genus ', 'family ', 'order ', 'species ', 'United States ', 'American ', 'British ', 'English ', 'Roman ', 'Greek ']):
        continue
    examples = [e for e in synset.examples() if 28 <= len(e) <= 125 and not BAD_TEXT.search(e) and re.search(r'\b' + word + r'\b', e, re.I)]
    if not examples:
        continue
    entries.append(dict(id=word, name=definition[0].upper() + definition[1:], example=EXAMPLE_FIXES.get(word, clean_sentence(examples[0])),
                        synset=synset.name(), pos=synset.pos(), lexname=synset.lexname()))

pools = collections.defaultdict(list)
for row in entries:
    pools[row['pos']].append(row)

def related(senses):
    # Any valid sense, its synonyms, superordinate definitions, subordinate
    # definitions and close adjective clusters are disallowed as decoys.
    result = set(senses)
    for sense in senses:
        result.update(sense.closure(lambda s: s.hypernyms()))
        result.update(sense.hyponyms())
        for near in sense.similar_tos() + sense.also_sees():
            result.add(near)
            result.update(near.similar_tos())
    return {s.name() for s in result}

result = list(old)
receipt = []
for row in entries:
    if row['id'] in known:
        continue
    blocked = related(wn.synsets(row['id']))
    seed = int(hashlib.sha256(row['id'].encode()).hexdigest()[:16], 16)
    candidates = list(pools[row['pos']])
    random.Random(seed).shuffle(candidates)
    # Same part of speech and similar definition lengths; choose other meanings
    # in the same broad lexical category before falling back to the wider pool.
    candidates.sort(key=lambda candidate: (candidate['lexname'] != row['lexname'], abs(len(candidate['name']) - len(row['name'])) // 20))
    selected = []
    words = set(re.findall('[a-z]+', row['name'].lower()))
    for candidate in candidates:
        if candidate['synset'] in blocked or candidate['id'] == row['id']:
            continue
        if candidate['name'] == row['name'] or any(c['name'] == candidate['name'] for c in selected):
            continue
        if re.search(r'\b' + row['id'] + r'\b', candidate['name'], re.I):
            continue
        other_words = set(re.findall('[a-z]+', candidate['name'].lower()))
        if len(words & other_words) / max(1, len(words | other_words)) > .45:
            continue
        # Do not use a target's derived form or alternate sense as a decoy.
        if any(s.name() in blocked for s in wn.synsets(candidate['id'])):
            continue
        selected.append(candidate)
        if len(selected) == 3:
            break
    if len(selected) != 3:
        continue
    result.append(dict(id=row['id'], name=row['name'], example=row['example'], distractors=[c['name'] for c in selected]))
    receipt.append(dict(word=row['id'], correct=row['synset'], distractors=[c['synset'] for c in selected], excludedSenses=sorted(blocked)))

assert len(result) >= 750, len(result)
assert len({r['id'] for r in result}) == len(result)
path.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
(ROOT / 'scripts/vocabulary-source-senses.json').write_text(json.dumps(dict(source='Princeton WordNet 3.0', url='https://wordnet.princeton.edu/', entries=receipt), indent=2) + '\n')
license_text = wn.open('LICENSE').read()
license_path = ROOT / 'dist/games/data/WORDNET-LICENSE.txt'
license_path.write_text("\n".join(line.rstrip() for line in license_text.splitlines()) + "\n")
print(len(result), 'vocabulary questions;', len(receipt), 'new first-sense entries with examples and checked alternatives')
