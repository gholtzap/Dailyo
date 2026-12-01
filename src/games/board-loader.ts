import type { BoardGame } from "./board-catalog.js";
import type { BoardPuzzle } from "./board-state.js";
export async function loadBoardFactory(
  game: BoardGame,
): Promise<(seed: string) => BoardPuzzle> {
  switch (game) {
    case "balance":
      return (await import("./boards/balance.js")).makeBalance;
    case "sudoku":
      return (await import("./boards/sudoku.js")).makeSudoku;
    case "wordguess":
      return (await import("./boards/wordguess-generator.js")).makeWordGuess;
    case "hive":
      return (await import("./boards/hive-generator.js")).makeHive;
    case "groups":
      return (await import("./boards/groups.js")).makeGroups;
    case "crossword":
      return (await import("./boards/crossword.js")).makeCrossword;
    case "wordgrid":
      return (await import("./boards/word-grid.js")).makeWordGrid;
    case "crowns":
      return (await import("./boards/crowns.js")).makeCrowns;
    case "path":
      return (await import("./boards/path.js")).makePath;
  }
}
