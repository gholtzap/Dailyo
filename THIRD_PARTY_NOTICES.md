# Third-party notices

The PolyForm Noncommercial License 1.0.0 covers dailyo's original software. The dailyo and game names and the logo artwork in `dist/assets/` are excluded from that grant. The materials below have their own sources and terms.

- **Flag artwork.** The images in `dist/games/flags/` come from [flag-icons](https://github.com/lipis/flag-icons) under the MIT License. The bundled [copyright and license notice](https://trainrot.vercel.app/games/flags/LICENSE) is in `dist/games/flags/LICENSE`.
- **Capitals.** The capitals in `dist/games/data/capitalrot.json` come from [Wikidata](https://www.wikidata.org/), which is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). `scripts/build-capitals.py` records the query and the curated answer choices, regions, levels and notes. The review shows the bundled flag artwork above.
- **Language excerpts.** `dist/games/data/languages.json` contains excerpts from the [Universal Declaration of Human Rights translations](https://www.ohchr.org/en/human-rights/universal-declaration/translations). The excerpts were drawn from the `udhr2` corpus, which [NLTK lists as public domain](https://github.com/nltk/nltk_data/blob/gh-pages/DATASET-LICENSES.md#public-domain).
- **World map and city coordinates.** The outline and city points in `dist/games/data/maprot.json` were derived from [Natural Earth’s land polygons](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/) and [populated places](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-populated-places/), which are [public domain](https://www.naturalearthdata.com/about/terms-of-use/). The expanded city pool uses the 10m populated places v5.1.2 dataset.
- **Country map outlines.** `dist/games/data/border-map.json`, used by Borderrot and maprot, and `dist/games/data/shaperot.json`, used by Shapes, use [Natural Earth 50m admin-0 map units, v5.1.2](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_50m_admin_0_map_units.geojson), which are public domain. Shapes' answer flags reuse the flag-icons artwork above.
- **Country neighbours.** The border graph in `dist/games/data/borderrot.json` adapts [GeoNames country information](https://download.geonames.org/export/dump/countryInfo.txt) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We keep reciprocal land borders, omit overseas territories and the Guantánamo lease, treat Kosovo as a separate node from Serbia, and adjust a few display names.

- **Word guess, Letter hive and Anagram words.** `src/games/boards/wordguess-answers.ts`, `dist/games/data/wordguess-guesses.json` and `src/games/boards/hive-data.ts` are words selected from [SCOWL](http://wordlist.aspell.net/) 2020.12.07 and the public-domain [ENABLE word list](https://github.com/dolph/dictionary/blob/master/enable1.txt). SCOWL is used under the notice below.

  > Copyright 2000-2018 by Kevin Atkinson
  >
  > Permission to use, copy, modify, distribute and sell these word lists, the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without fee, provided that the above copyright notice appears in all copies and that both that copyright notice and this permission notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of this array for any purpose. It is provided "as is" without express or implied warranty.

  SCOWL's sources, including WordNet 1.6 (Copyright 1997 by Princeton University), VarCon and the Ispell word lists (Copyright 1993, Geoff Kuenning), carry their own notices. The complete SCOWL copyright file is bundled verbatim in `dist/games/data/SCOWL-COPYRIGHT.txt` and published at [/games/data/SCOWL-COPYRIGHT.txt](https://trainrot.vercel.app/games/data/SCOWL-COPYRIGHT.txt).

- **Ladder words.** `dist/games/data/ladder-words.json` is the four-letter subset of the public-domain ENABLE word list, compiled by Alan Beale and maintained by Mendel Cooper. [Source list](https://github.com/dolph/dictionary/blob/master/enable1.txt) · [ENABLE readme](https://github.com/BartMassey/wordlists/blob/main/README-enable2k.txt)

## GitHub icon

`dist/assets/github.svg` comes from [Nucleo Social Media Icons](https://nucleoapp.com/social-media-icons). Copyright © Nucleo (https://nucleoapp.com/). Used under the [Nucleo license](https://nucleoapp.com/license). GitHub is a trademark of GitHub, Inc.

## Interface icons

`dist/assets/nucleo/eye-2.svg` and `chevron-right.svg` are the free Nucleo Core outline exports from [Eye](https://nucleoapp.com/icon/eye) and [Chevron Right](https://nucleoapp.com/icon/chevron-right). Copyright © Nucleo. Used under the [Nucleo license](https://nucleoapp.com/license). The original 32px assets have 2px strokes and are displayed at 16px for a 1px stroke.

`dist/assets/nucleo/trash-3.svg` is the free Nucleo Core outline export from [Trash](https://nucleoapp.com/icon/trash). Copyright © Nucleo. Used under the [Nucleo license](https://nucleoapp.com/license). The original 32px asset has 2px strokes and is displayed at 16px for a 1px stroke.

`dist/assets/nucleo/square-grid.svg` is the free Nucleo Core outline export from [Square Grid](https://nucleoapp.com/icon/square-grid), customized to a 1px stroke and displayed at its native 32px size. Copyright © Nucleo. Used under the [Nucleo license](https://nucleoapp.com/license).

## Subway data

The Harbour City dataset is fictional and generated by `scripts/build-demo-data.mjs`. The deployed NYC edition uses separately supplied MTA transit data and NYC Planning borough boundaries. The repository includes tools for preparing those inputs. If you use those tools with NYC data, review the [MTA data feed terms](https://www.mta.info/developers/terms-and-conditions) and [NYC Open Data terms](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html).

## Photo, price and ordering sources

From above, Skylines, and Close-up bundle photographs with per-file source, author, and license in `dist/games/data/{skyrot,skylinerot,zoomrot}.json`. Their answer reveals link to the original source. Crop and resize transformations are used for gameplay. From above contains 214 cities, Skylines 259 cities, and Close-up 385 subjects. The curated source files and crop settings are recorded in `scripts/visual-photo-sources.json`; `scripts/fetch-visual-assets.py` rebuilds the bundled decks while retaining each photograph’s attribution and license. New photo approvals, source captions, and licensing are also recorded in `scripts/photo-bank-approvals.json`. Creative Commons photographs retain their individual CC BY or CC BY-SA license; the code license does not apply to them.

Prices uses factual price snapshots from Trader Joe’s public product catalog, recorded 2026-11-17 for the original 12 products and 2026-11-26 for the expanded food and beverage catalog, with exact product source URLs in `dist/games/data/pricerot.json`. Product photographs are © Trader Joe’s and are bundled locally for identification of the exact products. Each item records its photograph URL in `imageSource`. The frozen official product records and import exclusions are in `scripts/product-catalog-snapshot.json` and `scripts/product-catalog-report.json`. The Assorted Belgian Chocolates photo is credited to Trader Joe’s by Martha Stewart; its source page is recorded in `imageSourcePage`. These photos and product packaging are outside dailyo’s code license. Prices are before tax and are not live offers. Trader Joe’s does not sponsor this game.

Ordering uses NASA planetary fact sheets, NIST measurement definitions, CIAAW atomic numbers, Nobel Prize award records, Pixar release years, and mathematical facts. Each question links to its source. The expansion includes a frozen 2022 [World Development Indicators](https://databank.worldbank.org/source/world-development-indicators) snapshot, © World Bank and the original providers identified on the linked indicator pages, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The chosen indicators, API URLs, and update dates are recorded in `scripts/ordering-worldbank-sources.json`. Selected element properties come from the [NIH PubChem periodic table](https://pubchem.ncbi.nlm.nih.gov/periodic-table/), recorded in `scripts/ordering-element-sources.json`. Period boundary ages use the International Commission on Stratigraphy's [December 2024 chart](https://stratigraphy.org/ICSchart/ChronostratChart2024-12.pdf), under CC BY 4.0, converted to millions of years ago.

## Expanded word, clue, and timeline banks

The added word-grid clues, five-clue puzzles, Groups quartets, and Rare answer categories are original editorial material. Their reproducible source tables are in `scripts/word-clues.tsv`, `scripts/clue-bank.tsv`, `src/games/boards/group-data.ts`, and `src/games/rare-category-data.ts`. Factual clue and Rare categories retain their reference URLs.

The added vocabulary definitions and contextual examples adapt [Princeton WordNet 3.0](https://wordnet.princeton.edu/), © 2006 Princeton University, under its [bundled license](games/data/WORDNET-LICENSE.txt). Some example wording was corrected. The source senses and excluded alternative meanings are recorded in `scripts/vocabulary-source-senses.json`. Wordfreq 3.1.1 was used to filter for familiar English words; no frequency service is required during play.

The added timeline captions adapt Wikimedia's On This Day material and linked English Wikipedia articles, © Wikipedia contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Captions were selected, shortened, and corrected for gameplay. The [event-level attribution manifest](games/data/timeline-sources.json) records the source text, article links, and revision identifiers; article histories identify the contributors. These adapted captions retain CC BY-SA 4.0, independently of the software license. The same manifest is kept in `scripts/timeline-source-records.json`.

## Chess puzzles and pieces

Chess puzzles in `dist/games/data/chessrot.json` are a curated subset of the [Lichess puzzle database](https://database.lichess.org/#puzzles), which Lichess releases under [Creative Commons CC0](https://creativecommons.org/publicdomain/zero/1.0/). `scripts/build-chess-puzzles.py` extracts the subset from the downloaded file. Each answer links to its puzzle on lichess.org. Lichess does not sponsor this game.

The chess pieces in `dist/games/media/chess/` are the unmodified [Chessnut](https://github.com/LexLuengas/chessnut-pieces) set, copyright 2015 Alexis Luengas, under the Apache License 2.0. The license and notice are in `dist/games/media/chess/LICENSE` and `dist/games/media/chess/NOTICE`.

## Subway world rail data

The additional city databases in `dist/world-data/` retain the terms of their underlying sources. Each `network.json` records its source, version, license description, timing model and supplied attribution. The city-by-city public credits and downloads are at `/trainrot-world/sources/`.

- Citylines-derived databases: © Citylines contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), with individual contents under [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/) where applicable. Source: [Citylines open data](https://www.citylines.co/data).
- Published network snapshots: [Tiny Trains data](https://github.com/liminalapps/tinytrains), at the revision recorded in `scripts/world-snapshot-version.json`, derived from the transit operators credited in each file. Agency data retains its original terms. No application code, artwork or 3D assets from that project are included.
- OpenStreetMap-derived geography and network geometry: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Derived databases are supplied in full through the public city network and basemap JSON downloads.
- Agency GTFS inputs include DELFI / gtfs.de (CC BY 4.0), opentransportdata.swiss (its published open-data terms), Calgary (Open Government Licence – City of Calgary), Translink Queensland (CC BY 4.0), Auckland Transport (CC BY 4.0), Rejseplanen (CC BY 4.0), and the other operators recorded in the per-city source metadata. Operator terms and attribution remain applicable to their respective datasets.

The PolyForm license for dailyo code does not replace these data licenses. Estimated puzzle times are original calculations from mapped distances; they are not agency timetables or real-time predictions.

## Bend generated runtime

`src/verified/{train,rush}.mjs` and their copies in `dist/verified/` contain
JavaScript generated by [Bend 2.0.40](https://github.com/bendlang/bend/tree/v2.0.40),
including its runtime and Base library helpers, under Apache License 2.0. The
bundled license is in `src/verified/BEND-LICENSE.txt` and
`dist/verified/BEND-LICENSE.txt`. dailyo's original lifecycle code and proofs
retain the repository's license.

## Lucide

`dist/assets/lucide/pause.svg` is from Lucide v0.468.0, used under the ISC license, with its stroke set to 1.5px for a 1px stroke at the displayed 16px size. Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. See https://github.com/lucide-icons/lucide/blob/0.468.0/LICENSE.

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

## Nunito

`dist/assets/fonts/nunito-variable.woff2` is the Latin subset of the Nunito variable font (weights 200–1000) from `@fontsource-variable/nunito` 5.3.0. Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito). Licensed under the SIL Open Font License, Version 1.1; the full licence is in `dist/assets/fonts/OFL.txt`.

Oddfish’s vocabulary1 answer categories derive English noun names and synonyms from [Princeton WordNet 3.0](https://wordnet.princeton.edu/), © 2010 Princeton University, under its [bundled license](games/data/WORDNET-LICENSE.txt). The generator, root senses, checksums and supplementary sources are recorded in `scripts/expand-rare-vocabulary.py` and `scripts/rare-wordnet-sources.json`. Wordfreq 3.1.1 supplies offline familiarity estimates for the fixed scoring bands.
