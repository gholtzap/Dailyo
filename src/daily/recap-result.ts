// The legacy game bridge reports display strings. Normalize them once for both
// the on-screen recap and its plain-text share; ranks alone are not scores.
export function recapResult(id: string, result?: string) {
  if (result === undefined)
    return { text: "Skipped", state: "skipped", mark: "⬜" };
  let text = result.replace(/^Answer shown\b/, "Answer revealed");
  if ((id === "ladderrot" || id === "cluerot") && text !== "Answer revealed")
    text = "Completed";
  text = text.replace(/^(\d+) out of (\d+)$/, "$1/$2");
  // Photo and price games report "120 / 500 points"; the rest report "3/5".
  const score = /^(\d+) ?\/ ?(\d+)/.exec(text);
  const points = /^(\d+) points?\b/.exec(text);
  const failed = /^(?:Answer revealed|Not solved|0 points)\b/.test(text);
  const solved =
    !failed &&
    (/^(?:Solved|Completed)\b/.test(text) ||
      text.includes("All words found") ||
      (score && (id === "wordguess" || Number(score[1]) === Number(score[2]))));
  const state =
    failed ||
    (score && Number(score[1]) === 0) ||
    (points && Number(points[1]) === 0)
      ? "failed"
      : solved
        ? "played"
        : "partial";
  return {
    text,
    state,
    mark: state === "failed" ? "🟥" : state === "played" ? "🟩" : "🟧",
  };
}
