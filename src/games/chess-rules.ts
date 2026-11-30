/**
 * Standard chess rules for Chess puzzles: FEN parsing, full legal move
 * generation (checks, pins, castling, en passant, promotion), move
 * application and standard algebraic notation. Squares are 0 (a1) to 63 (h8).
 * Pieces use FEN letters: uppercase for White, lowercase for Black.
 */
export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export interface Position {
  board: string[];
  turn: Color;
  /** FEN castling rights, such as "KQkq", or "" when none remain. */
  castling: string;
  /** The square a pawn may capture onto en passant, or -1. */
  ep: number;
  halfmove: number;
  fullmove: number;
}
export interface Move {
  from: number;
  to: number;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  castle?: "k" | "q";
  enPassant?: boolean;
}

export const PROMOTIONS = ["q", "r", "b", "n"] as const;
const FILES = "abcdefgh";
const KNIGHT = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const KING = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];
const ROOK = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const BISHOP = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const fileOf = (square: number) => square & 7;
export const rankOf = (square: number) => square >> 3;
export const squareName = (square: number) =>
  `${FILES[fileOf(square)]}${rankOf(square) + 1}`;
export function squareIndex(name: string) {
  const file = FILES.indexOf(name[0] ?? "");
  const rank = Number(name[1]) - 1;
  return name.length === 2 && file >= 0 && rank >= 0 && rank < 8
    ? rank * 8 + file
    : -1;
}
export const colorOf = (piece: string): Color =>
  piece === piece.toUpperCase() ? "w" : "b";
export const typeOf = (piece: string) => piece.toLowerCase() as PieceType;
const opponent = (color: Color): Color => (color === "w" ? "b" : "w");
const step = (square: number, df: number, dr: number) => {
  const file = fileOf(square) + df,
    rank = rankOf(square) + dr;
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? rank * 8 + file : -1;
};

export function parseFen(fen: string): Position {
  const [placement, turn, castling, ep, halfmove, fullmove] = fen
    .trim()
    .split(/\s+/);
  const rows = placement?.split("/") ?? [];
  if (rows.length !== 8) throw new Error("Invalid FEN");
  const board: string[] = Array(64).fill("");
  rows.forEach((row, index) => {
    let file = 0;
    for (const char of row) {
      if (/[1-8]/.test(char)) file += Number(char);
      else if (/[pnbrqkPNBRQK]/.test(char) && file < 8)
        board[(7 - index) * 8 + file++] = char;
      else throw new Error("Invalid FEN");
    }
    if (file !== 8) throw new Error("Invalid FEN");
  });
  if (
    board.filter((p) => p === "K").length !== 1 ||
    board.filter((p) => p === "k").length !== 1 ||
    (turn !== "w" && turn !== "b") ||
    !/^(-|K?Q?k?q?)$/.test(castling ?? "") ||
    !(ep === "-" || /^[a-h][36]$/.test(ep ?? ""))
  )
    throw new Error("Invalid FEN");
  return {
    board,
    turn,
    castling: castling === "-" ? "" : castling!,
    ep: ep === "-" ? -1 : squareIndex(ep!),
    halfmove: Number(halfmove ?? 0) || 0,
    fullmove: Number(fullmove ?? 1) || 1,
  };
}

/** Whether `by` attacks `square` on this board. */
export function attacked(board: string[], square: number, by: Color) {
  const own = (letter: string) => (by === "w" ? letter.toUpperCase() : letter);
  const pawnRank = by === "w" ? -1 : 1;
  for (const df of [-1, 1]) {
    const from = step(square, df, pawnRank);
    if (from >= 0 && board[from] === own("p")) return true;
  }
  for (const [df, dr] of KNIGHT) {
    const from = step(square, df!, dr!);
    if (from >= 0 && board[from] === own("n")) return true;
  }
  for (const [df, dr] of KING) {
    const from = step(square, df!, dr!);
    if (from >= 0 && board[from] === own("k")) return true;
  }
  for (const [directions, sliders] of [
    [ROOK, [own("r"), own("q")]],
    [BISHOP, [own("b"), own("q")]],
  ] as const)
    for (const [df, dr] of directions) {
      let from = step(square, df!, dr!);
      while (from >= 0) {
        const piece = board[from];
        if (piece) {
          if (sliders.includes(piece)) return true;
          break;
        }
        from = step(from, df!, dr!);
      }
    }
  return false;
}

export function inCheck(position: Position, color = position.turn) {
  const king = position.board.indexOf(color === "w" ? "K" : "k");
  return attacked(position.board, king, opponent(color));
}

function pseudoMoves(position: Position): Move[] {
  const { board, turn } = position;
  const moves: Move[] = [];
  const enemy = (square: number) =>
    board[square] !== "" && colorOf(board[square]!) !== turn;
  const add = (from: number, to: number, extra: Partial<Move> = {}) => {
    const captured = board[to] ? typeOf(board[to]!) : undefined;
    moves.push({
      from,
      to,
      piece: typeOf(board[from]!),
      ...(captured ? { captured } : {}),
      ...extra,
    });
  };
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!;
    if (!piece || colorOf(piece) !== turn) continue;
    const type = typeOf(piece);
    if (type === "p") {
      const dir = turn === "w" ? 1 : -1;
      const lastRank = turn === "w" ? 7 : 0;
      const pawnMove = (to: number, extra: Partial<Move> = {}) => {
        if (rankOf(to) === lastRank)
          for (const promotion of PROMOTIONS)
            add(from, to, { ...extra, promotion });
        else add(from, to, extra);
      };
      const one = step(from, 0, dir);
      if (one >= 0 && !board[one]) {
        pawnMove(one);
        const two = step(one, 0, dir);
        if (rankOf(from) === (turn === "w" ? 1 : 6) && two >= 0 && !board[two])
          add(from, two);
      }
      for (const df of [-1, 1]) {
        const to = step(from, df, dir);
        if (to < 0) continue;
        if (enemy(to)) pawnMove(to);
        else if (to === position.ep)
          add(from, to, { enPassant: true, captured: "p" });
      }
      continue;
    }
    const slide = type === "b" || type === "r" || type === "q";
    const directions =
      type === "n"
        ? KNIGHT
        : type === "k"
          ? KING
          : type === "b"
            ? BISHOP
            : type === "r"
              ? ROOK
              : [...ROOK, ...BISHOP];
    for (const [df, dr] of directions) {
      let to = step(from, df!, dr!);
      while (to >= 0) {
        if (!board[to]) add(from, to);
        else {
          if (enemy(to)) add(from, to);
          break;
        }
        if (!slide) break;
        to = step(to, df!, dr!);
      }
    }
    if (type === "k") {
      const home = turn === "w" ? 4 : 60;
      const them = opponent(turn);
      if (from !== home || attacked(board, from, them)) continue;
      // Black's rights are compared in uppercase, like White's.
      const rights = position.castling
        .split("")
        .filter((right) => colorOf(right) === turn)
        .join("")
        .toUpperCase();
      // Squares between king and rook are empty; the king does not pass through check.
      if (
        rights.includes("K") &&
        board[home + 3] === (turn === "w" ? "R" : "r") &&
        !board[home + 1] &&
        !board[home + 2] &&
        !attacked(board, home + 1, them) &&
        !attacked(board, home + 2, them)
      )
        add(from, home + 2, { castle: "k" });
      if (
        rights.includes("Q") &&
        board[home - 4] === (turn === "w" ? "R" : "r") &&
        !board[home - 1] &&
        !board[home - 2] &&
        !board[home - 3] &&
        !attacked(board, home - 1, them) &&
        !attacked(board, home - 2, them)
      )
        add(from, home - 2, { castle: "q" });
    }
  }
  return moves;
}

export function play(position: Position, move: Move): Position {
  const board = [...position.board];
  const piece = board[move.from]!;
  const color = colorOf(piece);
  board[move.from] = "";
  board[move.to] = move.promotion
    ? color === "w"
      ? move.promotion.toUpperCase()
      : move.promotion
    : piece;
  if (move.enPassant) board[move.to + (color === "w" ? -8 : 8)] = "";
  if (move.castle) {
    const [rookFrom, rookTo] =
      move.castle === "k"
        ? [move.from + 3, move.from + 1]
        : [move.from - 4, move.from - 1];
    board[rookTo] = board[rookFrom]!;
    board[rookFrom] = "";
  }
  let castling = position.castling;
  const drop = (rights: string) => {
    for (const right of rights) castling = castling.replace(right, "");
  };
  if (piece === "K") drop("KQ");
  if (piece === "k") drop("kq");
  // Moving from or capturing on a rook's home square ends that right.
  for (const square of [move.from, move.to]) {
    if (square === 0) drop("Q");
    if (square === 7) drop("K");
    if (square === 56) drop("q");
    if (square === 63) drop("k");
  }
  return {
    board,
    turn: opponent(position.turn),
    castling,
    ep:
      move.piece === "p" && Math.abs(move.to - move.from) === 16
        ? (move.from + move.to) / 2
        : -1,
    halfmove: move.piece === "p" || move.captured ? 0 : position.halfmove + 1,
    fullmove: position.fullmove + (position.turn === "b" ? 1 : 0),
  };
}

export function legalMoves(position: Position) {
  return pseudoMoves(position).filter(
    (move) => !inCheck(play(position, move), position.turn),
  );
}

export const isCheckmate = (position: Position) =>
  inCheck(position) && legalMoves(position).length === 0;

export const toUci = (move: Move) =>
  `${squareName(move.from)}${squareName(move.to)}${move.promotion ?? ""}`;

/** The legal move written in UCI, such as "e7e8q", or undefined. */
export function findMove(position: Position, uci: string) {
  return legalMoves(position).find((move) => toUci(move) === uci);
}

export function san(position: Position, move: Move) {
  let text: string;
  if (move.castle) text = move.castle === "k" ? "O-O" : "O-O-O";
  else {
    const capture = move.captured ? "x" : "";
    if (move.piece === "p")
      text = `${capture ? FILES[fileOf(move.from)] + "x" : ""}${squareName(move.to)}${move.promotion ? "=" + move.promotion.toUpperCase() : ""}`;
    else {
      const rivals = legalMoves(position).filter(
        (other) =>
          other.piece === move.piece &&
          other.to === move.to &&
          other.from !== move.from,
      );
      let hint = "";
      if (rivals.length) {
        const sameFile = rivals.some(
          (other) => fileOf(other.from) === fileOf(move.from),
        );
        const sameRank = rivals.some(
          (other) => rankOf(other.from) === rankOf(move.from),
        );
        hint = !sameFile
          ? FILES[fileOf(move.from)]!
          : !sameRank
            ? String(rankOf(move.from) + 1)
            : squareName(move.from);
      }
      text = `${move.piece.toUpperCase()}${hint}${capture}${squareName(move.to)}`;
    }
  }
  const after = play(position, move);
  return text + (inCheck(after) ? (isCheckmate(after) ? "#" : "+") : "");
}

/** Leaf-node count to `depth`; used to check the move generator. */
export function perft(position: Position, depth: number): number {
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  let total = 0;
  for (const move of moves) total += perft(play(position, move), depth - 1);
  return total;
}
