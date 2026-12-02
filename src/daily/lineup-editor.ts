import { gameName } from "../game-names.js";
import { feedCatalog, lineupLink } from "./lineup.js";
import { writeClipboard } from "../share.js";
import { setActionLabel } from "../action-control.js";

const name = (id: string) =>
  gameName(feedCatalog.find((game) => game.id === id)!.label);

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/**
 * Choose and order the games played each day. Changes stay in a draft until
 * Save; closing the dialog any other way keeps the current games.
 */
export function openLineupEditor(
  current: string[],
  onSave: (ids: string[]) => void,
) {
  let draft = [...current];
  const dialog = make("dialog", undefined, "game-help-dialog lineup-dialog");
  dialog.setAttribute("aria-labelledby", "lineup-title");
  const header = make("div", undefined, "game-help-header");
  const title = make("h2", "Your games");
  title.id = "lineup-title";
  const close = make("form");
  close.method = "dialog";
  const closeButton = make("button", "Close");
  closeButton.type = "submit";
  close.append(closeButton);
  header.append(title, close);
  const list = make("ol", undefined, "lineup-list");
  list.setAttribute("aria-label", "Played in this order");
  const addTitle = make("h3", "Add games", "lineup-add-title");
  const adds = make("div", undefined, "lineup-add");
  const save = make("button", "Save", "primary lineup-save");
  save.type = "button";
  const content = make("div", undefined, "lineup-content");
  const sharing = make("div", undefined, "lineup-sharing");
  const copy = make("button", "Copy link", "secondary");
  copy.type = "button";
  const status = make("p");
  status.setAttribute("role", "status");
  const linkText = make("textarea");
  linkText.setAttribute("aria-label", "Game link to copy");
  linkText.rows = 2;
  linkText.readOnly = true;
  linkText.hidden = true;
  sharing.append(copy, status, linkText);
  content.append(
    make("p", "Played in this order every day.", "lineup-note"),
    sharing,
    list,
    addTitle,
    adds,
  );
  header.append(save);
  dialog.append(header, content);

  // State/event -> next state and effect:
  // idle/copied/fallback + Copy -> copying, one clipboard attempt
  // copying + matching result while open -> copied or selected fallback
  // any + draft change -> idle, invalidate the outstanding attempt
  // any + Close -> disposed; late results cannot touch focus or feedback
  type CopyState = "idle" | "copying" | "copied" | "fallback";
  let copyState: CopyState = "idle",
    attempt = 0;
  function showCopy(state: CopyState) {
    copyState = state;
    copy.disabled = state === "copying";
    status.textContent =
      state === "copied"
        ? "Copied"
        : state === "fallback"
          ? "Select and copy the link."
          : "";
    linkText.hidden = state !== "fallback";
  }
  copy.onclick = async () => {
    if (!dialog.open || copyState === "copying") return;
    const text = lineupLink(draft),
      pending = ++attempt;
    showCopy("copying");
    const copied = await writeClipboard(text);
    if (!dialog.open || pending !== attempt) return;
    showCopy(copied ? "copied" : "fallback");
    if (!copied) {
      linkText.value = text;
      linkText.focus();
      linkText.select();
    }
  };

  function button(text: string, label: string, onClick: () => void) {
    const node = make("button", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.onclick = onClick;
    return node;
  }
  // Keep focus on the same game's control after the list redraws.
  function render(focus?: { id: string; action: string }) {
    attempt++;
    showCopy("idle");
    list.replaceChildren(
      ...draft.map((id, index) => {
        const row = make("li");
        row.dataset.id = id;
        row.append(make("span", name(id), "lineup-name"));
        const up = button("Up", `Move ${name(id)} up`, () => move(index, -1));
        up.dataset.action = "up";
        up.disabled = index === 0;
        const down = button("Down", `Move ${name(id)} down`, () =>
          move(index, 1),
        );
        down.dataset.action = "down";
        down.disabled = index === draft.length - 1;
        const remove = button("Remove", `Remove ${name(id)}`, () => {
          draft.splice(index, 1);
          render();
          (
            list.querySelectorAll<HTMLButtonElement>(
              "button[data-action=remove]:enabled",
            )[Math.min(index, draft.length - 1)] ?? save
          ).focus();
        });
        remove.dataset.action = "remove";
        // The feed always has at least one game.
        remove.disabled = draft.length === 1;
        row.append(up, down, remove);
        for (const [control, icon] of [
          [up, "up"],
          [down, "down"],
          [remove, "remove"],
        ] as const) {
          const label = control.getAttribute("aria-label")!;
          control.id = `lineup-${id}-${icon}`;
          setActionLabel(
            control,
            icon === "remove" ? "Remove" : `Move ${icon}`,
            icon,
          );
          control.setAttribute("aria-label", label);
        }
        return row;
      }),
    );
    const rest = feedCatalog.filter((game) => !draft.includes(game.id));
    addTitle.hidden = adds.hidden = !rest.length;
    adds.replaceChildren(
      ...rest.map((game) =>
        button(gameName(game.label), `Add ${gameName(game.label)}`, () => {
          draft.push(game.id);
          render();
          (
            adds.querySelector<HTMLButtonElement>("button") ??
            list.querySelector<HTMLButtonElement>("li:last-child button")
          )?.focus();
        }),
      ),
    );
    if (focus) {
      const row = list.querySelector(`li[data-id="${focus.id}"]`);
      const target =
        row?.querySelector<HTMLButtonElement>(
          `button[data-action=${focus.action}]:enabled`,
        ) ?? row?.querySelector<HTMLButtonElement>("button:enabled");
      target?.focus();
    }
  }
  function move(index: number, offset: number) {
    const id = draft[index]!;
    [draft[index], draft[index + offset]] = [draft[index + offset]!, id];
    render({ id, action: offset < 0 ? "up" : "down" });
  }
  save.onclick = () => {
    dialog.close();
    onSave(draft);
  };
  dialog.addEventListener("close", () => dialog.remove());
  render();
  document.body.append(dialog);
  dialog.showModal();
}
