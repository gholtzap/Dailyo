import { makeBalance } from "./boards/balance.js";
import { makeSudoku } from "./boards/sudoku.js";
import { makeWordGuess } from "./boards/wordguess-generator.js";
import { makeHive } from "./boards/hive-generator.js";
import { makeGroups } from "./boards/groups.js";
import { makeCrossword } from "./boards/crossword.js";
import { makeWordGrid } from "./boards/word-grid.js";
import { makeCrowns } from "./boards/crowns.js";
import { makePath } from "./boards/path.js";
import type { BoardGame } from "./board-catalog.js";
import type { BoardPuzzle } from "./board-state.js";
export function makeBoard(game: BoardGame, seed: string): BoardPuzzle {
  switch (game) {
    case "balance":
      return makeBalance(seed);
    case "sudoku":
      return makeSudoku(seed);
    case "wordguess":
      return makeWordGuess(seed);
    case "hive":
      return makeHive(seed);
    case "groups":
      return makeGroups(seed);
    case "crossword":
      return makeCrossword(seed);
    case "wordgrid":
      return makeWordGrid(seed);
    case "crowns":
      return makeCrowns(seed);
    case "path":
      return makePath(seed);
  }
}
