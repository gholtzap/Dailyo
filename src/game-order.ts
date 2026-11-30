// Editorial browse order: familiar daily puzzles first, then quick recognition,
// followed by more specialised games. This is not a ranking of our usage data.
const popularGames = [
  "wordguess",
  "groups",
  "hive",
  "crossword",
  "path",
  "sudoku",
  "crowns",
  "balance",
  "flags",
  "shaperot",
  "zoomrot",
  "wordgrid",
  "anagram",
  "capitalrot",
  "pricerot",
  "skylinerot",
  "maprot",
  "skyrot",
  "chessrot",
  "yearrot",
  "numbertarget",
  "vocabulary",
  "rare",
  "languages",
  "orderrot",
  "cluerot",
  "ladderrot",
  "trainrot",
  "trainrot-world",
  "borderrot",
];
const rank = new Map(popularGames.map((id, index) => [id, index]));

/** Compare game page slugs for discovery lists, never a player's saved order. */
export function compareGamePopularity(a: string, b: string): number {
  return (
    (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size) ||
    a.localeCompare(b)
  );
}
