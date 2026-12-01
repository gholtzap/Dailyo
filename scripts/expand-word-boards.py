"""Build diverse crossing layouts from authored clues; retain all issued boards.

The seed, clue input and original prefix make the expansion reproducible. A board
and its transposition count as one new layout, and balanced
word usage prevents a small handful of words dominating the larger bank.
"""
import base64,collections,itertools,json,random,struct
from pathlib import Path
import re
path = Path('src/games/boards/word-board-data.ts')
text = path.read_text()
old = json.loads(Path('scripts/word-board-prefix.json').read_text())
legacy_words = set(itertools.chain.from_iterable(old))
clues = {word: json.loads(clue) for word, clue in re.findall(r'^  ([A-Z]{5}): (".*"),?$', text, re.M)}
for line in Path('scripts/word-clues.tsv').read_text().splitlines():
 word, clue = line.split('\t')
 assert re.fullmatch('[A-Z]{5}', word), word
 assert clue and len(clue) <= 100, word
 if word not in legacy_words:
  clues[word] = clue
words = sorted(clues)
index = collections.defaultdict(list)
for word in words:
 index[(word[0], word[2], word[4])].append(word)
boards = old[:1000]
seen = {tuple(b) for b in boards}
# Transposition only: reversing an English word is a different word, not a
# valid reflected board. Sorted across/down triples identify equivalent roles.
def canonical(board):
 return min(tuple(board), tuple(board[3:] + board[:3]))
layouts = {canonical(board) for board in boards}
usage = collections.Counter(itertools.chain.from_iterable(boards))
rng = random.Random(20261130)
attempts = 0
target = 50000
while len(boards) < target and attempts < 30000000:
 attempts += 1
 if attempts % 4 == 0:
  # Prefer underrepresented words without excluding any curated word.
  top = min(rng.sample(words, 12), key=lambda word: usage[word])
  middle, bottom = rng.sample(words, 2)
 else:
  top, middle, bottom = rng.sample(words, 3)
 if len({top, middle, bottom}) != 3:
  continue
 choices = [index.get((top[i], middle[i], bottom[i]), ()) for i in (0, 2, 4)]
 if not all(choices):
  continue
 cols = [min(rng.sample(list(options), min(4, len(options))), key=lambda word: usage[word]) for options in choices]
 board = [top, middle, bottom, *cols]
 if len(set(board)) != 6 or canonical(board) in layouts:
  continue
 boards.append(board)
 seen.add(tuple(board))
 layouts.add(canonical(board))
 usage.update(board)
 if len(boards) % 10000 == 0:
  print(len(boards), 'boards;', len(usage), 'words;', attempts, 'candidates', flush=True)
assert len(boards) == target, (len(boards), attempts)
assert len(usage) >= 700
prefix = '// Original concise clues and curated common-word crossing grids.\nexport const wordClues: Record<string, string> = {\n'
prefix += ''.join(f'  {word}: {json.dumps(clue, ensure_ascii=False)},\n' for word, clue in sorted(clues.items()))
prefix += '};\n'
lookup = {word: index for index, word in enumerate(sorted(clues))}
packed = base64.b64encode(b''.join(struct.pack('>H', lookup[word]) for board in boards for word in board)).decode('ascii')
# Two bytes per word avoid repeating six string literals in every board.
# The public array and issued board ordering remain identical.
prefix += 'const vocabulary = Object.keys(wordClues);\n'
prefix += 'const packedBoards = atob(' + json.dumps(packed) + ');\n'
prefix += '''export const wordBoardCount = packedBoards.length / 12;
export function wordBoardAt(board: number): string[] {
  return Array.from({ length: 6 }, (_, cell) => {
    const offset = board * 12 + cell * 2;
    return vocabulary[(packedBoards.charCodeAt(offset) << 8) | packedBoards.charCodeAt(offset + 1)];
  });
}
'''
path.write_text(prefix)
print(len(boards), 'crossing layouts;', len(usage), 'distinct words')
