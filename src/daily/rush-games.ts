/**
 * `hold` adds time on the result before Rush moves on, for games whose
 * result takes longer to read.
 */
type RushGame = {
  label: string;
  path: string;
  seconds: number[];
  hold?: number;
};

export const quickRushGames = [
  { label: "anagram", path: "/anagram/", seconds: [16, 14, 12] },
  {
    label: "numbertarget",
    path: "/numbertarget/",
    seconds: [25, 22, 20],
    hold: 800,
  },
];

export const individualRushGames: RushGame[] = [
  { label: "flagrot", path: "/flags/", seconds: [8, 6, 4] },
  { label: "langrot", path: "/languages/", seconds: [8, 6, 4] },
  { label: "trainrot", path: "/trainrot/", seconds: [35, 28, 21] },
  { label: "Vocabulary", path: "/vocabulary/", seconds: [12, 9, 6] },
  { label: "maprot", path: "/maprot/", seconds: [20, 15, 10] },
  { label: "yearrot", path: "/yearrot/", seconds: [14, 10, 6] },
  { label: "borderrot", path: "/borderrot/", seconds: [45, 35, 25] },
  { label: "skyrot", path: "/skyrot/", seconds: [16, 12, 8] },
  // The price tag slides to the real price before the verdict lands.
  {
    label: "pricerot",
    path: "/pricerot/",
    seconds: [18, 14, 10],
    hold: 1000,
  },
  { label: "skylinerot", path: "/skylinerot/", seconds: [12, 9, 6] },
  { label: "zoomrot", path: "/zoomrot/", seconds: [12, 9, 6] },
  { label: "orderrot", path: "/orderrot/", seconds: [25, 20, 15] },
  { label: "capitalrot", path: "/capitalrot/", seconds: [8, 6, 4] },
  { label: "chessrot", path: "/chessrot/", seconds: [18, 14, 10] },
  // The outline pulls back into its place on the world map before the verdict lands.
  {
    label: "shaperot",
    path: "/shaperot/",
    seconds: [12, 9, 7],
    hold: 800,
  },
  ...quickRushGames,
];

// Mixed Rush favors quick recognition and short inputs over multi-step puzzles.
// Chess stays out: players who do not know chess would stall there.
export const rushGames = individualRushGames.filter((game) =>
  [
    "flagrot",
    "langrot",
    "Vocabulary",
    "yearrot",
    "skyrot",
    "pricerot",
    "skylinerot",
    "zoomrot",
    "capitalrot",
    "shaperot",
    "anagram",
    "numbertarget",
  ].includes(game.label),
);

// Chess can be played on its own without putting it in the mixed rotation.
export const rushMenuGames = individualRushGames.filter(
  (game) => rushGames.includes(game) || game.label === "chessrot",
);
