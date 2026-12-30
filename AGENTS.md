# Dailyo product requirements

- The game must always open in dark mode, including when the device prefers light mode. Preserve dark backgrounds, native controls, browser theme color, dialogs, and embedded Daily/Rush games.
- Do not switch this product to a light palette or change its dark default unless Gavin explicitly requests that change. Layout and interaction redesigns do not authorize a theme change.
- Keep the dark-default browser regression checks in `tests/dark-theme.mjs` and verify mobile and desktop with both system color preferences before publishing theme changes.

## UI and editorial review

- Build around the user’s immediate task. Default to omitting additional UI.
- Every visible element must help the user act, understand necessary state, or recover from a problem.
- Remove copy that narrates an obvious action, repeats a label, explains the screen the user is already seeing, or defends the implementation.
- Keep secondary rules and provenance in Help or Source. Express results through clear values and visual comparisons.
- Before publishing, inspect every affected state on mobile and desktop. Apply the same critical standard you would use if Gavin explicitly asked you to identify every piece of AI slop. Fix those findings before calling the work complete. Passing functional and accessibility checks does not replace this editorial review.
- Preserve approved design decisions, including dark mode. Treat corrections as principles that apply across related screens.

## Design system contract

- Read `design/README.md` before changing presentation. `design/tokens.json` owns shared design values; component-specific recipes and geometry stay at their named component owner in `design/styles/`. The CSS in `dist/` is generated.
- Reuse the shared components and states in `design/styles/components.css`. Add a named token or shared variant explicitly when the system needs to grow. Do not invent feature-local colours, spacing, typography, radii, shadows, or motion values.
- Canvas paints must use `designValue()` from `src/design.ts`. Game coordinates and transit route colours remain data.
- Run `bun run design:build` after design changes and `bun run design:check` before completion. Do not bypass the checker or hide a one-off value behind a meaningless token.

## CI on GitHub or the Mac mini

- The full CI system for this repository must run on GitHub and on Gavin's Mac mini. There must be no gaps: every workflow, job, check, and platform target must run on either host with the same result.
- Do not add a CI job, step, check, secret, or dependency that only one host can run. When you change CI, prove it runs on both hosts, or report which host you could not test.
- Switch a repository's CI host with `~/mini-ci/ci-host github --repo <owner>/<repo>` or `~/mini-ci/ci-host mini --repo <owner>/<repo>`.
- If a GitHub billing problem or spending limit stops CI, switch this repository's CI to the Mac mini. If GitHub Actions cannot run at all, push to the git server hosted on the Mac mini and run the full CI there. Never skip or bypass CI because of a billing problem.

## Where data is stored

- Ranked daily scores are in Postgres, through `DATABASE_URL`. The tables are `daily_scores`, `daily_score_admissions`, and `daily_score_request_limits`, defined in `scripts/daily-scores.sql`.
- A player's own daily results are saved in their browser.
