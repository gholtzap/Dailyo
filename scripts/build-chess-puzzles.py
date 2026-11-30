"""Build Chess's bundled puzzle subset from the Lichess puzzle database.

Download https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0) into a
scratch directory outside the repository, then run:

    python3 -I scripts/build-chess-puzzles.py <path-to>/lichess_db_puzzle.csv.zst

The file is streamed through `zstd -dc`; nothing is decompressed to disk.
Each row keeps [id, FEN, moves, rating]. The first UCI move is the opponent's
setup move; the player answers from the position after it.
"""

import csv
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

# Well-tested puzzles only: liked, played often and with a settled rating.
MIN_POPULARITY = 90
MIN_PLAYS = 3000
MAX_DEVIATION = 80
# Up to three player moves keeps a daily puzzle short enough on a phone.
MAX_PLAYER_MOVES = 3
PUZZLE_RANGE = (700, 2500)
PUZZLES_PER_BIN = 120
MATE_RANGE = (600, 2200)
MATES_PER_BIN = 100
BIN = 100


def main(source: str) -> None:
    puzzles = defaultdict(list)
    mates = defaultdict(list)
    with subprocess.Popen(
        ["zstd", "-dc", source], stdout=subprocess.PIPE, text=True
    ) as process:
        reader = csv.DictReader(process.stdout)
        for row in reader:
            rating = int(row["Rating"])
            if (
                int(row["Popularity"]) < MIN_POPULARITY
                or int(row["NbPlays"]) < MIN_PLAYS
                or int(row["RatingDeviation"]) > MAX_DEVIATION
            ):
                continue
            moves = row["Moves"].split()
            themes = row["Themes"].split()
            entry = (int(row["NbPlays"]), row["PuzzleId"], row["FEN"], row["Moves"], rating)
            if "mateIn1" in themes:
                if len(moves) == 2 and MATE_RANGE[0] <= rating < MATE_RANGE[1]:
                    mates[rating // BIN].append(entry)
            elif (
                len(moves) % 2 == 0
                and len(moves) // 2 <= MAX_PLAYER_MOVES
                and PUZZLE_RANGE[0] <= rating < PUZZLE_RANGE[1]
            ):
                puzzles[rating // BIN].append(entry)
    if process.returncode:
        raise SystemExit(f"zstd failed with {process.returncode}")

    def pick(bins, size):
        chosen = []
        for key in sorted(bins):
            # Most-played first; the id breaks ties so the output is stable.
            ranked = sorted(bins[key], key=lambda item: (-item[0], item[1]))
            chosen += [[i, fen, moves, rating] for _, i, fen, moves, rating in ranked[:size]]
        return sorted(chosen, key=lambda item: (item[3], item[0]))

    result = {
        "source": "https://database.lichess.org/#puzzles",
        "license": "CC0-1.0",
        "puzzles": pick(puzzles, PUZZLES_PER_BIN),
        "mates": pick(mates, MATES_PER_BIN),
    }
    target = Path(__file__).resolve().parent.parent / "dist/games/data/chessrot.json"
    target.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(result['puzzles'])} puzzles; {len(result['mates'])} mate-in-one puzzles")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: build-chess-puzzles.py <lichess_db_puzzle.csv.zst>")
    main(sys.argv[1])
