import { loadDataset } from "../data.js";
import { showStartupFailure } from "./game-shell.js";
import { button, element as el, required } from "../dom.js";
import { designDuration, designValue } from "../design.js";
import {
  rushRound,
  rushSeed,
  reportRush,
  rushFeedback,
  onRushTimeout,
  readRushDraft,
  saveRushDraft,
} from "../daily/bridge.js";
import {
  anagramPuzzle,
  withAnagramAnswers,
  numberPuzzle,
  initialQuick,
  restoreQuick,
  stepQuick,
  termText,
} from "./quick-puzzles.js";
import {
  roundVerdict,
  playRoundVerdict,
  revealMotionAllowed,
} from "./round-verdict.js";
import "./help.js";

const game =
  document.body.dataset.game === "anagram" ? "anagram" : "numbertarget";
if (rushRound === null) {
  location.replace(`/rush/${game}/${location.search}`);
} else {
  const quiz = required("#quiz");
  try {
    const puzzle =
      game === "anagram"
        ? withAnagramAnswers(
            anagramPuzzle(rushSeed(game), rushRound),
            await loadDataset("/games/data/wordguess-guesses.json"),
          )
        : numberPuzzle(rushSeed(game), rushRound);
    const saved = readRushDraft<{ events: unknown }>();
    const restored = restoreQuick(puzzle, saved?.events);
    let state = restored ?? initialQuick(puzzle);
    const events: unknown[] =
      restored && Array.isArray(saved?.events) ? [...saved.events] : [];
    saveRushDraft(() => ({ events }));

    function act(event: unknown) {
      const before = state;
      const next = stepQuick(puzzle, state, event);
      if (next === state) {
        const e = event as { type?: string; id?: number };
        if (
          before.kind === "calculating" &&
          before.operator === "/" &&
          e.type === "choose" &&
          before.terms.find((t) => t.id === e.id)?.n === 0
        ) {
          const feedback = quiz.querySelector(".quick-working");
          if (feedback) feedback.textContent = "Cannot divide by zero";
        }
        return;
      }
      const boxes = new Map(
        [...quiz.querySelectorAll<HTMLElement>("[data-term]")].map((n) => [
          n.dataset.term,
          n.getBoundingClientRect(),
        ]),
      );
      if (next.kind === "answered")
        quiz.style.minHeight = `${Math.ceil(quiz.getBoundingClientRect().height)}px`;
      state = next;
      if ((event as { type?: string }).type === "clear") events.length = 0;
      else events.push(event);
      const focus = document.activeElement as HTMLElement | null;
      const tile = focus?.getAttribute("data-tile");
      const e = event as { type?: string; index?: number };
      const source =
        before.kind === "spelling" && e.type === "letter"
          ? quiz.querySelector<HTMLElement>(`[data-tile="${e.index}"]`)
          : before.kind === "calculating" &&
              before.selected !== null &&
              before.operator !== null
            ? quiz.querySelector<HTMLElement>(
                `[data-term="${before.selected}"]`,
              )
            : focus;
      const rect = source?.getBoundingClientRect();
      draw();
      if (revealMotionAllowed())
        for (const node of quiz.querySelectorAll<HTMLElement>("[data-term]")) {
          const old = boxes.get(node.dataset.term);
          if (!old) continue;
          const box = node.getBoundingClientRect();
          if (old.x !== box.x || old.y !== box.y)
            node.animate(
              [
                { translate: `${old.x - box.x}px ${old.y - box.y}px` },
                { translate: "0 0" },
              ],
              {
                duration: designDuration("--duration-reveal"),
                easing: designValue("--ease-standard"),
              },
            );
        }
      if (next.kind === "answered") {
        if (revealMotionAllowed()) {
          const number =
            game === "numbertarget" && next.correct
              ? quiz.querySelector<HTMLElement>(".quick-letter")
              : null;
          if (number && rect) {
            const dest = number.getBoundingClientRect();
            number.animate(
              [
                {
                  translate: `${rect.x - dest.x}px ${rect.y - dest.y}px`,
                  scale: `${rect.width / dest.width} ${rect.height / dest.height}`,
                },
                { translate: "0 0", scale: "1 1" },
              ],
              {
                duration: designDuration("--duration-reveal"),
                easing: designValue("--ease-spring"),
              },
            );
          }
          playRoundVerdict(
            quiz,
            number ? designDuration("--duration-reveal") / 2 : 0,
          );
        }
        reportRush("answered", next.correct);
        quiz
          .querySelector<HTMLElement>(".round-verdict")
          ?.focus({ preventScroll: true });
      } else if (revealMotionAllowed()) {
        const placed =
          before.kind === "spelling" &&
          next.kind === "spelling" &&
          next.chosen.length > before.chosen.length
            ? quiz.querySelector<HTMLElement>(
                `.quick-answer .quick-letter:nth-child(${next.chosen.length})`,
              )
            : before.kind === "calculating" &&
                next.kind === "calculating" &&
                next.terms.length < before.terms.length
              ? quiz.querySelector<HTMLElement>(
                  `[data-term="${next.terms.at(-1)!.id}"]`,
                )
              : null;
        if (placed && rect) {
          const dest = placed.getBoundingClientRect();
          placed.animate(
            [
              {
                translate: `${rect.x - dest.x}px ${rect.y - dest.y}px`,
                scale: ".92",
              },
              { translate: "0 0", scale: "1" },
            ],
            {
              duration: designDuration("--duration-reveal"),
              easing: designValue("--ease-spring"),
            },
          );
        }
      }
      // A redraw keeps keyboard users on the control they activated.
      if (next.kind !== "answered") {
        const key = focus?.getAttribute("data-action");
        const term = focus?.getAttribute("data-term");
        const target = key
          ? quiz.querySelector<HTMLElement>(`[data-action="${key}"]`)
          : tile
            ? quiz.querySelector<HTMLElement>(
                `.quick-rack [data-tile="${tile}"]:not(:disabled)`,
              )
            : term
              ? quiz.querySelector<HTMLElement>(`[data-term="${term}"]`)
              : null;
        (target ?? quiz.querySelector<HTMLElement>("#quick-title"))?.focus({
          preventScroll: true,
        });
      }
    }
    function action(label: string, event: unknown, disabled = false) {
      const control = button(label, () => act(event), "secondary");
      control.dataset.action = label;
      control.disabled = disabled;
      return control;
    }
    function draw() {
      const play = el("div", undefined, "quick-play");
      const title = el("h2", game === "anagram" ? "Make a word" : "Make 24");
      title.id = "quick-title";
      title.tabIndex = -1;
      play.append(title);
      if (state.kind === "answered") {
        if (puzzle.kind === "anagram") {
          const word = el("div", undefined, "quick-answer");
          word.dataset.count = String(puzzle.letters.length);
          word.setAttribute("aria-label", state.answer);
          word.setAttribute("role", "group");
          for (const letter of state.answer)
            word.append(el("span", letter, "quick-letter quick-slot"));
          play.append(word);
        } else if (state.correct) {
          const number = el("div", "24", "quick-letter");
          play.append(number);
        }
        play.append(
          roundVerdict(
            rushFeedback(state.correct),
            "",
            state.correct ? "hit" : "plain",
            "quick-verdict",
          ),
        );
        if (puzzle.kind === "numbertarget")
          play.append(el("p", state.answer, "quick-equation"));
      } else if (state.kind === "spelling" && puzzle.kind === "anagram") {
        const current = state;
        const answer = el("div", undefined, "quick-answer");
        answer.dataset.count = String(puzzle.letters.length);
        answer.setAttribute("role", "group");
        answer.setAttribute(
          "aria-label",
          `Your word: ${current.chosen.map((i) => puzzle.letters[i]).join("") || "empty"}`,
        );
        answer.setAttribute("aria-live", "polite");
        for (let i = 0; i < puzzle.letters.length; i++) {
          const index = current.chosen[i];
          const slot = el(
            "span",
            index === undefined ? "" : puzzle.letters[index],
            "quick-letter quick-slot",
          );
          slot.setAttribute("aria-hidden", "true");
          answer.append(slot);
        }
        const rack = el("div", undefined, "quick-rack");
        rack.dataset.count = String(puzzle.letters.length);
        rack.setAttribute("role", "group");
        rack.setAttribute("aria-label", "Letters");
        puzzle.letters.forEach((letter, index) => {
          const tile = button(
            letter,
            () => act({ type: "letter", index }),
            "quick-letter",
          );
          tile.dataset.tile = String(index);
          tile.setAttribute(
            "aria-label",
            `Letter ${letter}, tile ${index + 1}`,
          );
          tile.disabled = current.chosen.includes(index);
          rack.append(tile);
        });
        const controls = el("div", undefined, "quick-actions");
        const enter = button("Enter", () => act({ type: "submit" }), "primary");
        enter.dataset.action = "Enter";
        enter.disabled = current.chosen.length !== puzzle.letters.length;
        controls.append(
          action("Delete", { type: "undo" }, !current.chosen.length),
          action("Clear", { type: "clear" }, !current.chosen.length),
          enter,
        );
        const notice = el("p", current.notice, "quick-notice");
        notice.setAttribute("role", "status");
        play.append(answer, rack, controls, notice);
      } else if (state.kind === "calculating") {
        const current = state;
        const board = el("div", undefined, "quick-numbers choices");
        board.setAttribute("role", "group");
        board.setAttribute("aria-label", "Numbers");
        for (const term of current.terms) {
          const tile = button(
            termText(term),
            () => act({ type: "choose", id: term.id }),
            "choice quick-number",
          );
          tile.dataset.term = String(term.id);
          tile.setAttribute(
            "aria-pressed",
            String(current.selected === term.id),
          );
          tile.setAttribute(
            "aria-label",
            `${termText(term)}${term.expression !== String(term.n) ? `, from ${term.expression}` : ""}`,
          );
          board.append(tile);
        }
        const operators = el("div", undefined, "quick-operators");
        operators.setAttribute("role", "group");
        operators.setAttribute("aria-label", "Operation");
        for (const [operator, label, name] of [
          ["+", "+", "Add"],
          ["-", "−", "Subtract"],
          ["*", "×", "Multiply"],
          ["/", "÷", "Divide"],
        ] as const) {
          const control = button(
            label,
            () => act({ type: "operator", operator }),
            "secondary quick-operation",
          );
          control.dataset.action = name;
          control.setAttribute("aria-label", name);
          control.setAttribute(
            "aria-pressed",
            String(current.operator === operator),
          );
          control.disabled = current.selected === null;
          operators.append(control);
        }
        const equation = el(
          "p",
          current.terms.length === 1
            ? `${termText(current.terms[0]!)} · Try another combination`
            : current.selected !== null
              ? `${termText(current.terms.find((t) => t.id === current.selected)!)} ${current.operator ? { "+": "+", "-": "−", "*": "×", "/": "÷" }[current.operator] : ""}`
              : "",
          "quick-equation quick-working",
        );
        equation.setAttribute("role", "status");
        const controls = el("div", undefined, "quick-actions");
        controls.append(
          action(
            "Undo",
            { type: "undo" },
            !current.history.length && current.selected === null,
          ),
          action(
            "Restart",
            { type: "clear" },
            !current.history.length && current.selected === null,
          ),
        );
        play.append(board, operators, equation, controls);
      }
      quiz.replaceChildren(play);
    }
    document.addEventListener("keydown", (event) => {
      if (
        state.kind !== "spelling" ||
        puzzle.kind !== "anagram" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        document.querySelector("dialog[open],details.site-more[open]")
      )
        return;
      const target = event.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable]")) return;
      if (event.key === "Backspace") {
        event.preventDefault();
        act({ type: "undo" });
      } else if (event.key === "Enter" && !target.closest("button,a,summary")) {
        event.preventDefault();
        act({ type: "submit" });
      } else if (/^[a-z]$/i.test(event.key)) {
        const letter = event.key.toUpperCase();
        const index = puzzle.letters.findIndex(
          (l, i) => l === letter && !stateAsSpelling().chosen.includes(i),
        );
        if (index >= 0) {
          event.preventDefault();
          act({ type: "letter", index });
        }
      }
    });
    function stateAsSpelling() {
      if (state.kind !== "spelling") throw new Error("Round ended");
      return state;
    }
    onRushTimeout(() => act({ type: "reveal" }));
    draw();
    reportRush("ready");
  } catch {
    showStartupFailure(quiz);
  }
}
