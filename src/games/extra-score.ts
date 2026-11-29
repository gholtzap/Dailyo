export const extraGames: readonly string[] = ["ladderrot", "cluerot"];
export const lowerIsBetter = (game: string) =>
  game === "maprot" || extraGames.includes(game);

export function extraScoreLabel(game: string, score: number | null) {
  if (score === null) return "Answer shown";
  const unit = game === "cluerot" ? "clue" : "move";
  return `${score} ${unit}${score === 1 ? "" : "s"}`;
}
