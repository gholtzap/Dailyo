# dailyo

[Play dailyo](https://trainrot.vercel.app)

Daily board games: [Path](https://trainrot.vercel.app/path/), [Crowns](https://trainrot.vercel.app/crowns/), [Word grid](https://trainrot.vercel.app/wordgrid/), [Mini crossword](https://trainrot.vercel.app/crossword/), [Groups](https://trainrot.vercel.app/groups/), [Mini Sudoku](https://trainrot.vercel.app/sudoku/), [Word guess](https://trainrot.vercel.app/wordguess/), [Balance](https://trainrot.vercel.app/balance/), and [Letter hive](https://trainrot.vercel.app/hive/). Each has a shared daily puzzle, saved progress, answer review, and practice. Open them through Games.

[Rush](https://trainrot.vercel.app/rush/) rotates through twelve quick games on a clock that shortens as you keep answering correctly. A miss or timeout shows the answer, then advances. Timed rounds pause while the tab is hidden or How to play is open. Each game also has its own Rush, such as [Flags Rush](https://trainrot.vercel.app/rush/flagrot/).

[Anagram Rush](https://trainrot.vercel.app/rush/anagram/) makes one word from five or six letter tiles; alternate accepted anagrams count. [Number target Rush](https://trainrot.vercel.app/rush/numbertarget/) uses four small numbers to make 24, with Undo and exact fractions. Every issued Number target has a solution requiring at most one multiplication, and the clock never drops below 20 seconds. These are short Rush rounds; the multi-step board games remain Daily and Practice. Their fixed banks are generated with `bun run data:quick`; normal builds check that the generated banks match the current word lists and rules.

[Daily mix](https://trainrot.vercel.app/daily/) plays the daily games you choose, in your order, in one session. It starts with Word guess, Groups, Letter hive, and Oddfish; **Edit games** adds, removes, and reorders any of the available daily games. It resumes from the first unfinished game, shares progress with the individual game pages, and shows a recap. Skipped games can be played from the recap.

**Copy link** in Edit games shares the draft's exact games and order. Links open today's puzzles and remain useful every day. Viewing a link keeps the recipient's saved lineup; Save adopts the shared lineup. Copied recaps also link to the games played. The `/#<code>` fragment contains a base-64 integer, with no database lookup. `src/daily/lineup-code.ts` ranks the initial 26-game catalog by queue length and permutation. New game IDs append blocks ranked by greatest ID, length, that ID's position, and the remaining permutation. New IDs must be appended to its registry; existing slots, the initial catalog boundary, and ranking rules must never change. This keeps old links stable without a version prefix. Queues over the original 26 games keep their published codes, including `/#Kk` for Word guess, Groups, and Letter hive. Oddfish appends the 27th wire ID; queues over all 27 games fit within 16 characters.

[Subway](https://trainrot.vercel.app/trainrot/) is a routing game. See two stations, choose the trains you would take, then compare your route with the fastest one.

The site also has [Flags](https://trainrot.vercel.app/flags/), [Languages](https://trainrot.vercel.app/languages/), and [Words](https://trainrot.vercel.app/vocabulary/). Each has a shared five-question daily set and unlimited practice. Daily sets reset at midnight in New York; progress is stored in the browser. Flags includes all 249 ISO country and territory codes, plus England, Scotland, Wales, and Kosovo. Languages uses up to 32 written excerpts per language across 64 languages. Words asks you to match English words to definitions and shows an example sentence after each answer.

- [Cities](https://trainrot.vercel.app/maprot/) asks you to pin five cities on a blank world map. Enlarge the map, zoom with the controls or pinch, drag to pan, and drag your pin for precision. Arrow keys move the pin; hold Shift for finer adjustment. Your score is the total distance from the answers.
- [Timeline](https://trainrot.vercel.app/yearrot/) asks you to place five events on a timeline that grows with each turn.
- [Borders](https://trainrot.vercel.app/borderrot/) asks you to connect countries by crossing as few land borders as possible.
- [Shapes](https://trainrot.vercel.app/shaperot/) shows one country's outline, with no map around it, and asks you to name the country. You get one guess; the answer is then placed on the world map with its flag.
- [Word ladder](https://trainrot.vercel.app/ladderrot/) challenges you to connect two words one letter at a time.
- [Clues](https://trainrot.vercel.app/cluerot/) gives you up to five clues to identify the answer.
- [Capitals](https://trainrot.vercel.app/capitalrot/) names a country and asks you to choose its capital from four capitals in the same region. A miss shows the right capital. Practice offers Easy (well-known countries), Standard (every country), and Hard (less familiar countries). Capitals also joins Daily mix and Rush, and has its own [Capitals Rush](https://trainrot.vercel.app/rush/capitalrot/).

These games have daily puzzles and practice. The daily results can be copied without revealing the answers.

Capitals covers 184 countries: the 193 UN member states plus Kosovo and Taiwan, leaving out the 11 whose capital contains the country’s name, such as Mexico City and Singapore. Territories and Palestine, whose capital is unsettled, are not included. Where a country has several capitals, the answer is its official or constitutional one, and the others are explained after you answer. South Africa’s answer is Pretoria, with Cape Town and Bloemfontein named. Capitals come from [Wikidata](https://www.wikidata.org/) (CC0). To rebuild them, run `python3 scripts/build-capitals.py --query > capitals.rq`, download the query result as SPARQL JSON from `https://query.wikidata.org/sparql`, and run `python3 scripts/build-capitals.py <path-to-result>`. The script checks each answer against Wikidata and records the regions, difficulty levels, and notes.

Flag artwork is from [flag-icons](https://github.com/lipis/flag-icons) (MIT; the license is in `dist/games/flags/LICENSE`). Language excerpts come from the [Universal Declaration of Human Rights translations](https://www.ohchr.org/en/human-rights/universal-declaration/translations), distributed in the NLTK `udhr2` corpus. To rebuild them, download `https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/udhr2.zip` and run `python3 scripts/build-languages.py <path-to-zip>`. The game data is bundled and does not require a network request to either source.

## License

dailyo's original code is available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can use, modify, and share it for noncommercial purposes under the license terms. For commercial use outside the license's permissions, contact the repository owner.

The dailyo and game names, logo artwork, and bundled third-party materials are outside the code license. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Run locally

You need Bun 1.4.5, Node 24, and Python 3.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [localhost:4173](http://localhost:4173). The local build includes all twenty-three games and uses Harbour City, a fictional subway network. No API keys or downloads of transit feeds are needed to play.

## Subway

Find the fastest subway route between the two endpoints in six guesses. Tap trains in order, then choose **Check route**. The router finds the transfers for the exact train sequence. An incomplete sequence earns partial credit and stays editable. **Show answer** reveals the fastest route. Revealing the subway map makes the journey unscored.

The Daily journey resets at midnight in New York. In Practice, choose Easy, Medium, or Hard and play as many journeys as you like. The current draft or result stays in this browser on reload.

## TypeScript source

All browser application source lives in `src/`. The scores API is `api/daily-score.ts`, with request protection in `lib/score-protection.ts`. `dist/` contains the static site and JavaScript emitted by TypeScript; edit the TypeScript sources rather than generated modules. Existing JavaScript test and data tooling runs against the compiled output.

`bun run dev` watches the TypeScript browser source and serves the compiled site on port 4173 (`PORT` can override it). Reload the browser after a change.

`bun run typecheck` checks the browser and API together with strict TypeScript settings. `bun run build` typechecks, emits minified browser modules with Bun, stages the transit data, and verifies the release. Module URLs and exports stay stable; linked source maps remain available locally. The Vercel function compiles the API TypeScript independently.

## Verified lifecycle rules

Train lifecycle decisions and Rush's phase, deadline, pause/resume, and stale-round
rules are implemented in `verification/*.bend`. The browser and scores API use
JavaScript compiled from those files; TypeScript handles routing assessments,
browser effects, input validation, storage, and database access.

Run `bun run verify` to check `LAWS.bend` and `PROOF.bend` with Bend's independent
`--verdict` kernel, reproduce the generated JavaScript, and confirm the proof gate
rejects deliberate regressions. The first run downloads checksum-pinned Bend
2.0.40 and Lean 4.34.0 into `.cache/`; later runs reuse them. Verification supports
Linux x64/arm64 and macOS arm64 and needs `tar` with Zstandard support.

After changing Bend code or proofs, run `bun run verify:generate` and commit the
updated `src/verified/*.mjs` files and `verification/generated.json`. Regular
builds check their hashes and stage those modules for the browser; CI reruns the
proof checker and compiler independently. Hosted builds use the checked-in
modules and do not download the proof toolchain.

The laws prove the stated lifecycle properties under Bend's semantics. They do
not prove routing/scoring calculations, the JS compiler, browser events, or the
database. Existing browser, HTTP, scoring, and database checks cover those
boundaries. See [the transition table and proof scope](verification/README.md).

## Build and test

```sh
bun test
bun run build
bunx playwright install chromium
```

With the local server running in another terminal, run `bun run test:e2e` for desktop and mobile browser checks. Use `bun run lint:ui` for Subway. Use `bun run lint:ui:feed` for the Daily Feed. Reports go in `test-results/`. Lintapple uses Axe 4.14.1, with a checked-in patch that respects clipped paint bounds when testing overlaps and accepts exact label containment for controls whose complete text is one letter. Partial readings of multi-letter labels retain manual review. `tests/ui-checker.mjs` protects those cases alongside mismatched names, low contrast, and genuinely covered text. Cache keys include the patch files so CI cannot reuse a stale engine. Daily Feed and Rush browser suites cover game loading, progression, restoration, and recaps.

`bun run data:demo` creates the fictional stations, line geometry, and puzzles in `dist/data/`. Local builds, local dev, and GitHub CI generate this dataset. The build independently checks all shortest routes before adding the license and notices to the static site output.

## CI

`bun test` runs source tests without compiling them first. `bun check` owns type
checking; Bun emits the browser modules and TypeScript emits the API JavaScript.
`bun fmt --check` checks changed source and configuration files. `bun lint` runs
the pinned Oxlint dependency.

CI builds the browser and backend once and requires the committed JavaScript to
match fresh compiler output. Browser tests run across 34 shards, up to five browser processes each,
balanced by recorded timings. Smaller runners cap drivers to their CPU count. Failed shards upload their receipts
as artifacts. Proof checks reuse a successful job from the exact base commit only
when every proof input and verifier file is unchanged. The final `verify` check
requires source, browser, database and proof checks, and fails when total CI wall
time exceeds 60 seconds.

`bun run ci:feedback origin/main` selects source tests through transitive imports;
unknown configuration or resource changes run the full set. CI runs the full
suite.

Run `bun run hooks:install` to install the pre-push hook. It checks formatting,
lint and types for the pushed range without rewriting files, within a nine-second
budget. The production-NYC router suite needs production data and runs only with
`bun run test:nyc`.

## Geography data tools

`python3 scripts/build-atlas-data.py land.geojson places.geojson countryInfo.txt` rebuilds the map and border data from local Natural Earth 110m land and populated-place GeoJSON files and the GeoNames country information extract. See the [data sources](THIRD_PARTY_NOTICES.md).

`python3 scripts/build-border-map.py ne_50m_admin_0_map_units.geojson` rebuilds Borders’ country outlines and label positions from Natural Earth 50m map units.

`python3 scripts/build-shapes.py ne_50m_admin_0_map_units.geojson` rebuilds Shapes from the same file. It writes `dist/games/data/shaperot.json`: the 198 searchable countries, 162 asked outlines and a coarse world map for answers. Each outline keeps the main landmass and the parts near it, so the United States is the contiguous states and Spain leaves out the Canaries; archipelagos such as Indonesia and Japan keep every island. Microstates, small island nations and outlines that read as a blob are searchable but never asked. The script assigns each asked country an Easy, Standard or Hard level by how recognisable its outline is.

To optimize newly fetched photo decks, run `uv run --with pillow==13.0.0 python scripts/optimize-visual-assets.py`. Photos larger than 500 KB become WebP at quality 85, with width capped at 1000 pixels and their aspect ratios and crop positions preserved. The shipped files need no image tools at build time. Original files are backed up in `.cache/visual-originals/` locally.

## Transit data tools

`scripts/build-data.py` converts a local GTFS archive, borough GeoJSON, and optional station CSV to Subway's JSON format. `scripts/build-challenges.mjs` builds the NYC puzzle deck from that network and a locally supplied `scripts/original-challenges.json` seed file. For these scripts, supply your own source files and check their terms. See [third-party notices](THIRD_PARTY_NOTICES.md).

A compatible NYC data bundle can be checked locally with `node scripts/validate-release.mjs`, `bun run test:nyc`, and `bun run test:e2e:nyc`. Serve the prepared `dist/` directory directly for those browser tests. The normal dev and build commands generate the demo data instead.

## Production deployment

The live site uses NYC data. Its Vercel production build downloads a versioned bundle from private Blob storage and verifies its SHA-256 checksum before writing the site files. Configure `TRAINROT_DATA_URL`, `TRAINROT_DATA_SHA256`, and the store credential `BLOB_READ_WRITE_TOKEN` for Production only. A missing or invalid production bundle fails the build. The fictional network is available through local repo builds.

The published game sends the NYC data to the browser for routing and map display. The private store controls access to the build input.

### Daily rankings

Daily results are saved in the browser. The hosted scores API also records the first
ranked finish per browser, game, and daily puzzle. The result screen compares
scores with other finishers. Assisted and skipped Subway rounds and Practice
rounds stay outside the rankings.

Set a server-side `DATABASE_URL` to a pooled Postgres connection and apply
`scripts/daily-scores.sql` to enable the API. Set `DAILY_SCORE_SECRET` to a
stable, randomly generated secret of at least 32 characters. Rotating it
invalidates signed browser identities. Use a separate database for testing.

The score API limits request size and rejects cross-origin browser submissions.
It limits short bursts per network on each running function instance, rejects
untracked networks when that local limiter reaches capacity, and atomically caps
validly shaped submissions at 120 per network per minute across all instances in
Postgres. A database failure returns 503 rather than bypassing the shared limit.
It also uses Postgres to cap how many new
ranking identities a network can create per hour. The database stores keyed
network identifiers for these limits. Existing browsers can still submit after
the new-identity limit is reached. Local game saves work independently.

Ranking responses are cached in Postgres for 15 seconds per browser, game, day,
and puzzle. Concurrent refreshes lock the same score row, so repeated submissions
keep the original score without repeating inserts or ranking scans while cached.
Comparisons can lag new finishers by up to 15 seconds. Every submission still
passes input validation and the shared request limit.

| Current state            | Event and rule                             | Result                                                   |
| ------------------------ | ------------------------------------------ | -------------------------------------------------------- |
| Request budget available | Atomic shared counter below 120            | Consume one slot; validate and grade the result          |
| Request budget exhausted | Another submission in the same minute      | Return 429 with Retry-After                              |
| No score                 | Valid finish                               | Insert the first score and cache its ranking             |
| Fresh ranking            | Repeat finish from the same signed browser | Return the cached first-score ranking                    |
| Expired ranking          | Valid repeat finish                        | Lock the score row, recompute once, cache for 15 seconds |
| Database unavailable     | Limit, score, or refresh fails             | Return 503; local saves remain available                 |

Apply `scripts/daily-scores.sql` before deploying API changes; it is an additive,
repeatable migration for existing databases. Set Production `CRON_SECRET` to a
random secret of at least 32 characters. Vercel calls `/api/score-maintenance`
daily at 10:00 UTC with its Bearer secret. The authenticated job keeps today and
the previous 89 New York calendar dates, deletes older scores and their cached
rankings, and removes expired request/admission counters. Repeating cleanup is
safe. Missing or incorrect authorization cannot trigger deletion.

The firewall configuration in `scripts/score-firewall-rule.json` is applied to
the linked Vercel project separately from deployment. Its rule
**Limit daily score submissions** matches only
`POST /api/daily-score`, counts by IP, and returns 429 above 240 requests per
60 seconds per region. The database's 120-request limit remains shared across
regions and groups IPv6 addresses by /64. The firewall catches malformed traffic
before function execution; it does not replace the shared application limit.

To check the API against real Postgres, run `bun run build` and
`bun run build:api`, then run
`DATABASE_URL=postgres://... node scripts/test-score-api.mjs` against an empty,
disposable loopback database. It applies the schema and starts fresh score API
processes for request limits, cookie migration, ranking replays, concurrent
rate limiting, cache reuse and expiry, database failure and retention. The
receipt is written to `test-results/score-hardening/receipt.json`.

## Visual and everyday games

**Oddfish** (`/rare/`) is an original underwater trivia expedition inspired by
[Krillion](https://krillion.io/). Send one answer to each of seven questions.
Less obvious answers earn 25–100 points and take the submarine 10 metres deeper
per point, towards a 7,000m finish. Original painted scenery scrolls with the
score; the octopus pilot reacts to unusual finds. Sound is optional, and reduced
motion shows results immediately. The dive log keeps all seven answers and
sources available for review.

Scores are editorial difficulty ratings, not measured response frequencies.
The `calendar1` edition has 210 questions and 10,744 answer entries plus regional
names, plurals and spelling variants: 120 everyday, 30 nature, 30 entertainment,
and 30 wildcards. Everyday questions span food, home, clothing and the body,
work and school, travel, outdoors, leisure, technology, celebrations and shopping.

`src/games/rare-calendar.ts` pins seven question IDs to each date from December 3, 2026
through January 1, 2027. This 30-day calendar repeats until a later dated edition
replaces it. Everyone sees the same ordered questions on a given New York date.
Every rolling 30-day window contains all 210 questions exactly once. Each dive
has four different everyday subjects plus one nature, entertainment and wildcard
round. Everyday subjects do not recur on consecutive days, and related nature,
entertainment and wildcard families are separated across adjacent dates, including
the end-to-start boundary. Daily resets at midnight in New York.

The November 30 Daily and original ten-category Practice games keep the legacy
bank. December 1 and `practice:everyday1-` saves retain the frozen 40-question
edition in `rare-bank.ts`. December 2 and `practice:expanded1-` saves retain the
intermediate trivia expansion. December 3 onward uses the calendar. New Practice dives
use `practice:calendar1-` seeds immediately; unstarted old Practice screens move
to the new edition. Started games, drafts, completed results and scores retain
their original questions and matching rules.

Practice selects a complete balanced dive from the entire calendar, preferring
questions absent from this browser's recent history. Starting a calendar Daily
or Practice reserves its seven question IDs; reload, mode changes and opening an
unstarted screen do not reserve again. History retains the most recent 203 IDs
(29 dives), so new Practice can use all 210 questions before repeating. The selected
IDs are saved with the Practice seed: restoring a game never recalculates its
questions from a changed history. Clearing browser storage clears that history;
unavailable storage does not block play. No account or server history is added.

| Current state                   | Action                | Result                                          |
| ------------------------------- | --------------------- | ----------------------------------------------- |
| Unstarted old Practice          | Load                  | New calendar Practice, no history reservation   |
| Unstarted calendar Practice     | Start                 | Playing; pin questions and reserve once         |
| Started or completed game       | Reload or switch mode | Restore the same questions, draft and score     |
| Completed Practice              | New dive              | New seed and least-recent balanced question set |
| Corrupted calendar question IDs | Load                  | Reset safely to an unstarted dive               |

Answer sets are original editorial lists; reference links identify terminology,
not exhaustive source exports. Matching accepts common names, noun plurals and
leading articles. Conservative single-edit typo correction requires at least
five characters and one unambiguous answer; known words from other categories
and digit-containing inputs do not receive typo correction. Explicit aliases
take priority over conflicting generated plurals in calendar1. Stored results
use canonical names. Legacy editions keep their previous matching behavior.

The `vocabulary1` edition replaces 20 narrow questions with broader WordNet-backed
prompts, adding 25,797 dictionary names and synonyms. It keeps the same balanced
30-day rotation and topic spacing. New Practice uses `practice:words-v2-` seeds;
Daily switches on December 4, 2026. Earlier dates and started calendar1 saves keep
their original questions, matching and scores. Question IDs are pinned in Practice;
repeat avoidance tracks the corresponding calendar slots across both editions.

`scripts/expand-rare-vocabulary.py` generates the bundled dictionary categories;
`scripts/rare-wordnet-sources.json` records roots, checksums and supplementary
references. Dictionary prompts accept exact category-specific names and synonyms,
ignoring case, spaces, accents and punctuation. The existing editorial prompts
retain their plural and typo matching. Expanded answer lists load when opened and
scroll within the dive log.

`rare-expansion.ts` owns the additional questions and calendar metadata. Do not
edit issued banks or calendar entries to grow future content. Publish a new
edition and cutover date so saved and shared results remain stable.

Casual-player calibration remains outstanding. Use 20–30 moderated participants
to record time to first valid answer, blanks/passes, rejected answers later judged
valid, and satisfaction with the reveal. The initial target is 80% finding an
answer within five seconds on everyday questions; this is a target, not a measured
result. Automated data checks and browser journeys do not replace that playtest.

Original artwork and generation prompts are recorded in
[the Oddfish art notes](design/oddfish-art.md).

Run `bun run test:e2e:rare` against the local site. `rare-game.mjs` covers the
mobile/desktop, theme, keyboard, timer, reload, sharing and UI-policy journeys;
`rare-bank-browser.mjs` restores all 40 previous questions plus legacy saves;
`rare-calendar-browser.mjs` submits independent examples to every new question
on mobile and desktop, then checks 31 Practice selections and pinned-save recovery.
Receipts and screenshots are under `test-results/rare-game/`, `rare-bank/` and
`rare-calendar/`. CI partitions all 30 dates and both viewports, with separate
Practice-history cases; it keeps the same full coverage.
`bun test ./tests/rare-bank.test.ts` checks all answer forms, ambiguity, 365 rolling
calendar windows, Practice repeat avoidance and issued-game compatibility.

- **From above** identifies cities from overhead NASA photography. Daily and Practice reveal wider views after misses; Rush gives one guess.
- **Prices** estimates recorded US supermarket prices before tax, with the exact package size, retailer, currency, and snapshot date displayed. Images are locally bundled photographs of the exact products. Items without sourced product photographs are excluded from Daily, Practice, and Rush. Rush accepts estimates within 20%.
- **Skylines** identifies cities from skyline photos.
- **Close-up** identifies everyday objects from cropped photos, revealing more after misses.
- **Ordering** arranges four items from lowest to highest across facts, measurements, and chronology. Results show your submitted order beside the correct order. Rush uses three.

Each has five daily questions, unlimited Practice sets, local progress, shareable results, daily rankings when configured, and a dedicated `/rush/<game>/` route. All five are in Daily mix; all but Ordering also join the mixed Rush rotation. Photo and answer sources appear after each round.

## Chess

[Chess](https://trainrot.vercel.app/chessrot/) shows a position and the side to move; find the best move. Tap or drag a piece to its square, or use the arrow keys with Enter. Legal moves for the selected piece are marked, and a pawn reaching the last rank asks which piece to promote to. In longer puzzles the opponent replies after each correct move. A wrong move ends the puzzle, and the answer then plays out on the board. Any move that delivers checkmate also counts.

The daily set has four puzzles rated about 800–1100, 1200–1500, 1600–1900 and 2000–2300. Chess puzzles take longer than a quiz question, so four keeps the set close to its siblings' length while it climbs from beginner to strong club level. Practice offers Easy (rated 700–1300), Standard (1300–1900) and Hard (1900–2500). Players can add Chess to Daily mix with Edit games. [Chess Rush](https://trainrot.vercel.app/rush/chessrot/) uses mate-in-one puzzles only, where any checkmating move counts, and gets harder each round; it is not part of the mixed Rush rotation.

The 2,100 puzzles and 1,251 mate-in-one puzzles come from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). To rebuild them, download `https://database.lichess.org/lichess_db_puzzle.csv.zst` outside the repository and run `python3 -I scripts/build-chess-puzzles.py <path-to-file>`; it needs `zstd`. The build keeps well-liked, often-played puzzles with settled ratings, spread across the rating range. Pieces are the Apache-2.0 Chessnut set. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Subway world cities

`/trainrot-world/` defaults to `/trainrot-world/nyc/`. It includes 98 city networks, each with its own URL, daily puzzle, practice difficulty, saved progress and ranking puzzle identity. `/trainrot/` keeps the original game. Search **Change city** by city or country; larger networks also have a line search.

The 97 additional frozen networks and their puzzle decks are bundled in `dist/world-data/`; NYC uses the existing production data bundle. Each additional city has 366 validated, solvable puzzles. Daily puzzles reset at midnight in New York. Each network is a documented snapshot, rather than a guarantee of complete or live transit coverage.

GTFS imports use daytime service patterns and scheduled running times. Published topology snapshots use an explicit distance-based timing model. The source and timing model are available in How to play, `/trainrot-world/sources/`, and the network JSON. Maps are schematic. No transit source is contacted while someone plays.

Run `bun run build`, `bun run test:world`, `node tests/world-ranking.mjs`, and `bun run test:e2e:world` to validate the expansion. The browser test defaults to `http://127.0.0.1:4173`; serve `dist/` on that port or set `TRAINROT_TEST_URL`. Browser QA intercepts ranking submissions; server replay tests do not write to the database.

To rebuild source data, run `node scripts/rebuild-world.mjs` with Python 3, Node and network access. `scripts/world-source-plan.json` records each selected source; `scripts/world-snapshot-version.json` pins the published snapshot revision. Raw downloads stay in ignored `.cache/world/`. Rebuilding from current agency feeds can change data versions. Normal builds validate the frozen bundles and do not download worldwide feeds. The hosted NYC input follows the existing private-Blob production build process.

## Practice difficulty and puzzle review

From above, Skylines, Close-up, Timeline, and Shapes offer Easy, Standard, and Hard in Practice.
Each level keeps its own progress, including after a reload. Daily and Rush use the
shared Standard puzzle; practice difficulty does not change daily rankings.
Hard photo rounds use tighter crops and curated lookalikes. Hard timelines use
nearby dated events without exposing a later question's answer. Shapes draws
Easy from the best-known outlines, Standard (also Daily and Rush) from Easy and
Standard outlines, and Hard from smaller, less familiar countries.

Photo hints show the scoring change before you use them (100 → 65 → 35 points).
Word ladders let you undo the last word while playing and inspect a shortest
solution after finishing. Subway results show your submitted itinerary first;
when another route ties it, the result explains the tie and offers the alternative.
Country search accepts words within a name, country codes, and familiar aliases
such as DRC, Ivory Coast, and UK.

Word-ladder and clue Practice work through the available puzzles
before starting another cycle. The current puzzle and cycle progress resume
on reload. Map, timeline, and country-route results include a review of each
completed question; opening a review does not change the saved score.

## Price catalog

To import the full grocery catalog, run `uv run --with curl_cffi==0.17.0 --with pillow==13.0.0 python scripts/fetch-product-images.py`. The importer reads the frozen official records in `scripts/product-catalog-snapshot.json`, preserves existing product IDs and price snapshots, and appends distinct food and beverage products with positive USD prices, exact package sizes, and decoded product photos. It bundles optimized, content-addressed WebP files and records every exclusion in `scripts/product-catalog-report.json`. The catalog is replaced only after at least 2,000 products are verified. `--refresh-catalog` takes a new official snapshot before adding newly discovered products. `scripts/product-image-fallbacks.json` records credited alternate photo sources. Normal builds use the bundled files and do not contact the retailer.

The original 12 products remain the pool for Daily puzzles issued through 2026-11-26, preserving saved results and ranking replays. Daily puzzles from 2026-11-27 onward, Practice, and new Rush runs use the expanded catalog.

Product image downloads use sequential attempts with these transitions. A failed import leaves the playable catalog unchanged; verified files are cached for the next run.

| State      | Event                                          | Next state                              |
| ---------- | ---------------------------------------------- | --------------------------------------- |
| Requesting | Successful response or confirmed missing photo | Complete                                |
| Requesting | Network/HTTP failure, attempts remain          | Backoff                                 |
| Backoff    | Bounded delay expires                          | Requesting with the next attempt number |
| Requesting | Third attempt fails                            | Failed; abort publication               |

## Puzzle pools

Word ladder includes 1,000 solvable word pairs. `python3 scripts/expand-ladders.py` reproduces the expansion from the original 129 pairs and the bundled dictionary. Daily puzzles issued through 2026-11-27 retain their original pool.

Cities includes 1,000 cities. Rebuild the expansion with `python3 scripts/expand-map-cities.py ne_10m_populated_places.geojson` using Natural Earth v5.1.2. The original 214 cities remain the pool for daily puzzles issued through 2026-11-27.

Languages retains up to 32 qualifying excerpts per language from the bundled UDHR source. Daily and dated Rush puzzles issued through 2026-11-27 retain their original eight-excerpt selection.

Word guess has 1,921 common five-letter answers, enough for over five years of daily words, and accepts 8,565 guesses. Daily answers follow a fixed rotation and do not repeat until every answer has been used. The answers are SCOWL size-35 words that ENABLE also lists, without plurals ending in s, -ed forms, offensive words, or reviewed obscure words; guesses add the rest of ENABLE and SCOWL size 50. The guess list loads after the board appears. To rebuild, download [ENABLE](https://github.com/dolph/dictionary/blob/master/enable1.txt) and [SCOWL 2020.12.07](http://wordlist.aspell.net/), then run `python3 scripts/build-wordguess.py enable1.txt scowl-2020.12.07/final`. Existing answers keep their positions; new answers are appended.

Balance boards are built from the date, or from a random seed in practice, so no puzzle data is stored. Each 6-by-6 board has exactly one answer, and row-by-row and column-by-column reasoning reaches it without guessing; `tests/balance-puzzle.test.ts` proves both for three years of daily boards. The solve time pauses while the page is hidden.
Letter hive has a fixed deck of 605 seven-letter puzzles and accepts 22,997 words. Its dictionary uses SCOWL 2020.12.07 through size 60, including American and British spellings, without requiring a second match in ENABLE. Words must have four or more letters, use no S and at most seven distinct letters; proper names, abbreviations, contractions and blocked offensive words are excluded. Every accepted word counts toward the puzzle total and appears among missed words. Rebuild with `python3 scripts/build-hive.py scowl-2020.12.07/final`. The original deck and dictionary in `src/games/boards/hive-v1.ts` preserve issued letters, previously found words and verified completed saves. Rebuilding the dictionary does not add or reorder puzzles.

Word grid and Mini crossword share 50,000 crossing layouts using 2,052 clued words. `python3 scripts/expand-word-boards.py` rebuilds them from the preserved 1,000-board prefix and authored `scripts/word-clues.tsv`. Word indices are packed to avoid repeating six string literals for every board.

Words includes 1,239 questions with contextual examples and three alternative meanings. The original 122 entries are preserved; additions use familiar, example-supported first senses from Princeton WordNet. `uv run --with nltk==3.9.2 --with wordfreq==3.1.1 python scripts/expand-vocabulary.py` rebuilds the import and its sense-level source receipt. Circular definitions and decoys matching any valid sense of the target word are excluded.

Clues includes 424 distinct answers, each with five progressively revealing clues and accepted aliases. New clues and factual references live in `scripts/clue-bank.tsv`.

Timeline includes 760 events across 424 years, spanning ancient history, science, arts, technology, and sport. Events can share a year in the bank; each seeded run selects one per year so questions and anchors never tie. The attributed source captions and article revisions are in `scripts/timeline-source-records.json` and the public `/games/data/timeline-sources.json`.

Ordering includes 183 categories and 3,627 facts, including dated World Bank comparisons, PubChem element properties, historical timelines, science, sport, and measurement. Each category links to its source. The additions and import receipts are in `scripts/ordering-bank.tsv`, `scripts/ordering-worldbank-sources.json`, and `scripts/ordering-element-sources.json`. `python3 scripts/expand-authored-banks.py` compiles Clues, authored Ordering categories, and Timeline; the World Bank and element importers are separate scripts.

From above includes 214 cities in locally bundled, attributed satellite and astronaut photographs.

Skylines includes 259 cities, with attributed photographs, reviewed Hard crops, and nearby-city alternatives. Wide panoramas use higher-resolution assets.

Close-up includes 385 subjects, with attributed photographs, focused crops, and three curated lookalikes per added subject for Hard practice. Approved photographs and licensing are recorded in `scripts/photo-bank-approvals.json`; `scripts/visual-photo-sources.json` owns the rebuild recipes. `uv run --with pillow==13.0.0 python scripts/fetch-visual-assets.py` restores missing assets.

Groups keeps its 501-quartet legacy bank only to reconstruct daily boards through December 1, 2026. New boards use 51 reviewed opening quartets and 12 graded trios in `src/games/boards/group-challenges.ts`: a familiar category, synonyms, a shared phrase, and a connection across different senses. Players can solve groups in any order. Vocabulary is reviewed as complete quartets; specialist jargon and forced fourth answers are excluded.

Rare answers adds 130 closed or dated trivia categories in `src/games/rare-category-data.ts`. New practice sets and Daily sets from December 2 retain the four-everyday-prompt format, with trivia in the wildcard slot. The original ten-category and forty-category editions remain available to saved runs.

Practice uses these expanded banks immediately. Daily and dated Rush puzzles through November 30, 2026 retain their issued pools and choices; the larger banks apply from December 1, except Oddfish’s expanded Daily edition, which starts December 2. Earlier pool boundaries are retained in `src/games/pool-version.ts`. `bun run test:unit` checks content integrity and issued-puzzle fixtures; `bun run test:e2e:content` solves new content, reloads saved results, checks both screen sizes and system color preferences, and exercises the Timeline Rush wraparound.
