import { rushRound } from "../daily/bridge.js";
import { RUSH_PIN_KM, RUSH_PRICE_TOLERANCE } from "./game-rules.js";

const instructions: Record<string, string[]> = {
  rare: [
    "Answer seven prompts, with 25 seconds for each. Less obvious answers earn 25, 50, 75 or 100 points, for a maximum of 700.",
    "Points are curated difficulty ratings, not player response frequencies. Each prompt has a complete, bounded answer set. Names, common aliases, capitalization and accents are accepted; spelling must otherwise match.",
    "A correct submission locks your answer. An unrecognized answer lets you try again while time remains. When time runs out, your current answer is submitted. Pass scores zero.",
    "The timer keeps running in Help or away from the page. Review the answers after each round, then choose Next prompt when you are ready.",
  ],
  anagram: [
    "Use every tile once to make a word of five or six letters. Any accepted word made from those letters counts.",
    "Tap the letters or type with your keyboard, then press Enter. Delete takes back a letter; Clear starts the word again. Keep trying while time remains.",
  ],
  numbertarget: [
    "Make 24 using all four numbers exactly once. Select a number, an operation, then another number to combine them.",
    "Addition, subtraction, multiplication and division are allowed. You can Undo a step or Restart without resetting the clock.",
  ],
  hive: [
    "Make words of four or more letters from the seven letters. Every word must use the yellow center letter, and letters can repeat.",
    "A four-letter word scores 1 point; a longer word scores 1 point per letter. A word that uses all seven letters scores 7 more, and every puzzle has at least one.",
    "Your rank rises with your share of the puzzle's total points. Finish when you like to see the words you missed.",
    "Type with your keyboard or tap the letters, then press Enter. Shuffle moves the outer letters.",
  ],
  wordguess: [
    "Find the hidden five-letter word in six tries. Each guess must be a real word.",
    "After each guess, a green tile with a bar is in the right spot, an orange tile with a dot is in the word but elsewhere, and a dark tile is not in the word.",
    "Type with your keyboard or the keys below, then press Enter.",
  ],
  balance: [
    'Fill the grid so every row and column has three discs <span class="balance-symbol is-inline" data-symbol="D"></span> and three rings <span class="balance-symbol is-inline" data-symbol="R"></span>.',
    "No more than two of the same symbol can sit side by side, across or down.",
    'An equals sign <span class="balance-marker is-inline" data-rule="same"></span> between two squares means they hold the same symbol. A cross <span class="balance-marker is-inline" data-rule="opposite"></span> means they hold different ones.',
    "Some squares are given and cannot change.",
    "Tap a square to place a disc, tap again for a ring, and once more to clear it. With a keyboard, use the arrow keys, 1 for a disc, 2 for a ring and Backspace to clear.",
  ],
  sudoku: [
    "Fill each row, column and outlined 2-by-3 box with the numbers 1 to 6, using each number once.",
    "Select a square, then choose a number. Erase clears the square. You can also use number keys and Backspace.",
  ],
  groups: [
    "Find four sets of four words that share a connection. Select four words, then submit the group.",
    "You can make four mistakes. A repeated guess does not use another mistake.",
  ],
  crossword: [
    "Use the Across and Down clues to fill the grid. Each square holds one letter.",
    "Select a clue to enter its answer. Arrow keys move between squares; Backspace clears a letter.",
  ],
  wordgrid: [
    "Swap two letters to make three words across and three down. You have 15 swaps.",
    "Green letters are correct and stay in place. Select a letter, then select another to swap them.",
  ],
  crowns: [
    "Place one crown in each row, column and lettered region. Crowns cannot touch, even diagonally.",
    "Tap once to place a crown (C), again to rule out a square, and a third time to clear it. Corner letters name the regions.",
  ],
  path: [
    "Draw one path through every square, visiting the numbered checkpoints in order. Start at 1 and finish at 7.",
    "Drag across squares or use the arrow keys to focus a square and Enter to extend the path. Select an earlier square to backtrack.",
  ],
  skyrot: [
    "Identify the city from an overhead photograph. Each missed guess reveals a wider view. You have three guesses per photo.",
    "A correct answer earns 100, 65, or 35 points depending on the view and guesses used.",
  ],
  pricerot: ["Prices are in US dollars, before tax."],
  skylinerot: [
    "Choose the city shown in the skyline photograph. You have up to three guesses.",
    "First guesses earn 100 points, second guesses 65, third guesses 35.",
  ],
  zoomrot: [
    "Identify an everyday object from a close-up photograph. Each wrong guess reveals a wider view.",
    "A correct answer earns 100, 65, or 35 points depending on the view and guesses used.",
  ],
  orderrot: ["Order the items from lowest to highest."],
  chessrot: [
    "Find the best move for the side to move. Tap or drag a piece, then its destination. Arrow keys and Enter also work.",
    "Some puzzles take several moves; your opponent replies after each correct one. A wrong move ends the puzzle.",
  ],
  train: [
    "Find the fastest subway route from A to B.",
    "Tap the trains you would take in order. You don’t need to choose transfer stations.",
    "You have six checks.",
    "Times use scheduled train travel, four minutes per transfer, and predefined walking links. Other walks, initial waits, and live delays aren’t included.",
  ],
  flags: ["Choose the place represented by the flag."],
  languages: ["Read the excerpt and choose the language it’s written in."],
  vocabulary: ["Read the word and choose its meaning."],
  capitalrot: [
    "Choose the capital of the country.",
    "Some countries have more than one capital. Only one is among the choices.",
  ],
  maprot: [
    "Pin the named city. Drag the map to pan or drag your pin to adjust it. Arrow keys move the pin; hold Shift for finer adjustment.",
    "Your score is the total distance you were off across five cities. Lower is better.",
  ],
  yearrot: [
    "Place the event before, between, or after the dated events on the timeline.",
  ],
  borderrot: [
    "Search for and add countries that share a land border with the previous country.",
    "Find a shortest route to earn a point.",
  ],
  shaperot: [
    "Name the country from its outline. You have one guess.",
    "Outlines leave out far-off islands and territories.",
  ],
  ladderrot: [
    "Change one letter at a time to get from the starting word to the target word. Each step must make a valid four-letter word.",
    "Aim for the fewest moves.",
  ],
  cluerot: [
    "Guess the answer from the clues.",
    "Aim to solve it with the fewest clues.",
  ],
};

const game = (document.body.dataset.game ??
  "train") as keyof typeof instructions;
const rushRules: Record<string, string[]> = {
  anagram: instructions.anagram,
  numbertarget: instructions.numbertarget,
  train: [
    instructions.train[0],
    instructions.train[1],
    "You have one check. Your route must match the fastest time.",
  ],
  flags: [instructions.flags[0]],
  languages: [instructions.languages[0]],
  vocabulary: [instructions.vocabulary[0]],
  capitalrot: [instructions.capitalrot[0]],
  maprot: [instructions.maprot[0], `Place your pin within ${RUSH_PIN_KM} km.`],
  yearrot: [instructions.yearrot[0]],
  borderrot: [
    instructions.borderrot[0],
    "Reach the destination using a shortest route.",
  ],
  shaperot: [instructions.shaperot[0]],
  ladderrot: [instructions.ladderrot[0]],
  cluerot: [instructions.cluerot[0], "An incorrect guess ends this game."],
  skyrot: [
    "Identify the city from the overhead photograph. You have one guess.",
  ],
  skylinerot: [
    "Identify the city from the skyline photograph. You have one guess.",
  ],
  zoomrot: [
    "Identify the object from the close-up photograph. You have one guess.",
  ],
  pricerot: [
    instructions.pricerot[0],
    `Estimate within ${Math.round(RUSH_PRICE_TOLERANCE * 100)}%.`,
  ],
  orderrot: [instructions.orderrot[0]],
  chessrot: [
    "Find checkmate in one move. Tap or drag a piece, then its destination.",
  ],
};
const steps =
  rushRound === null
    ? instructions[game]
    : game === "pricerot"
      ? rushRules[game]
      : [
          ...rushRules[game],
          game === "anagram" || game === "numbertarget"
            ? "A timeout ends this game."
            : "A miss or timeout ends this game.",
        ];
const anchor = document.querySelector<HTMLElement>(".map-panel, .heading")!;
anchor.insertAdjacentHTML(
  "beforeend",
  `
  <span class="game-help">
    <button id="help" class="game-icon" type="button" aria-label="How to play" aria-haspopup="dialog">How to play</button>
  </span>
`,
);
document.body.insertAdjacentHTML(
  "beforeend",
  `
  <dialog id="help-dialog" class="game-help-dialog" aria-labelledby="help-title">
    <div class="game-help-header">
      <h2 id="help-title">How to play</h2>
      <form method="dialog"><button type="submit">Close</button></form>
    </div>
    ${steps.map((step) => `<p>${step}</p>`).join("")}
    ${game === "pricerot" ? "" : '<p class="standalone-only">The daily game resets at midnight in New York.</p>'}
  </dialog>
`,
);
const dialog = document.querySelector<HTMLDialogElement>("#help-dialog")!;
document.querySelector<HTMLElement>("#help")!.onclick = () => {
  dialog.showModal();
  if (rushRound !== null)
    parent.postMessage({ type: "rush-help", open: true }, location.origin);
};
dialog.addEventListener("close", () => {
  const active = document.activeElement;
  // Native dialog closing already restores focus. A queued close event must
  // not pull it away from a control the player has selected since then.
  if (!active || active === document.body || dialog.contains(active))
    document
      .querySelector<HTMLElement>("#help")
      ?.focus({ preventScroll: true });
  if (rushRound !== null)
    parent.postMessage({ type: "rush-help", open: false }, location.origin);
});

// Progress belongs to the game identity, rather than another row above the puzzle.
export function showGameProgress(progress?: HTMLElement) {
  const heading = document.querySelector<HTMLElement>(".heading");
  if (!heading) return;
  heading.querySelector(".game-progress")?.remove();
  if (progress) {
    progress.classList.add("game-progress");
    heading.append(progress);
  }
}
