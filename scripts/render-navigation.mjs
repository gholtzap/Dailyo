import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { boardGames } from "../dist/games/board-catalog.js";
import { gameName } from "../dist/game-names.js";
import { compareGamePopularity } from "../dist/game-order.js";
import { retiredGames } from "../dist/retired-games.js";
import { rushMenuGames, quickRushGames } from "../dist/daily/rush-games.js";

const themeColor = JSON.parse(
  await fs.readFile(new URL("../design/tokens.json", import.meta.url), "utf8"),
).color.paper;

// Invalidate resume hints whenever issued puzzle data or generation rules change.
const feedHash = createHash("sha256");
const feedFiles = [
  ...(await fs.readdir("dist/games/data"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => `dist/games/data/${name}`),
  "dist/data/network.json",
  "dist/data/challenges.json",
  "src/daily/puzzles.ts",
  "src/games/visual-puzzles.ts",
  "src/games/rot-puzzles.ts",
  "src/games/extra-puzzles.ts",
  "src/games/pool-version.ts",
  "src/games/chess-puzzles.ts",
];
for (const file of feedFiles.sort())
  feedHash.update(file).update(await fs.readFile(file));
const feedVersion = feedHash.digest("hex");

const games = [
  ["rare", "rare", "Less obvious trivia answers score more"],
  ...quickRushGames.map(({ label }) => [
    label,
    label,
    label === "anagram" ? "Rearrange letters" : "Make 24",
  ]),
  ["trainrot", "trainrot", "Subway routes"],
  ["flagrot", "flags", "Flags"],
  ["langrot", "languages", "Languages"],
  ["Vocabulary", "vocabulary", "Word meanings"],
  ["maprot", "maprot", "City locations"],
  ["yearrot", "yearrot", "Timelines"],
  ["borderrot", "borderrot", "Country routes"],
  ["ladderrot", "ladderrot", "Word ladders"],
  ["cluerot", "cluerot", "Clues"],
  ["skyrot", "skyrot", "Overhead cities"],
  ["pricerot", "pricerot", "Prices"],
  ["skylinerot", "skylinerot", "Skylines"],
  ["zoomrot", "zoomrot", "Close-up objects"],
  ["orderrot", "orderrot", "Ordering"],
  ["capitalrot", "capitalrot", "Capitals"],
  ["chessrot", "chessrot", "Chess puzzles"],
  ["shaperot", "shaperot", "Country outlines"],
  ...boardGames.map(({ id, description }) => [id, id, description]),
];
// Match each game's startup fetches so the HTML parser can start them early.
const puzzleData = Object.fromEntries(
  [
    "flags",
    "languages",
    "vocabulary",
    "yearrot",
    "cluerot",
    "skyrot",
    "pricerot",
    "skylinerot",
    "zoomrot",
    "orderrot",
    "capitalrot",
    "chessrot",
    "shaperot",
  ].map((game) => [game, [`/games/data/${game}.json`]]),
);
puzzleData.anagram = ["/games/data/wordguess-guesses.json"];
puzzleData.maprot = [
  "/games/data/maprot.json",
  "/games/data/map-geometry.json",
];
puzzleData.borderrot = [
  "/games/data/borderrot.json",
  "/games/data/border-map.json",
];
puzzleData.ladderrot = [
  "/games/data/ladderrot.json",
  "/games/data/ladder-words.json",
];
puzzleData.trainrot = [
  "/data/network.json",
  "/data/boroughs.json",
  "/data/challenges.json",
];

async function visit(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await visit(file);
    else if (entry.name === "index.html") {
      let html = await fs.readFile(file, "utf8");
      if (!html.includes("site-masthead")) continue;
      const route =
        "/" +
        path
          .relative("dist", directory)
          .split(path.sep)
          .filter(Boolean)
          .join("/") +
        "/";
      // The home page is the player's Daily feed.
      const rush = route.startsWith("/rush/"),
        daily = route === "/daily/" || route === "//";
      const current = games.find(([, slug]) => route === `/${slug}/`);
      const links = [
        ...games
          .filter((game) =>
            rush
              ? game[1] === "rare" ||
                boardGames.some((board) => board.id === game[1]) ||
                rushMenuGames.some(
                  (candidate) =>
                    candidate.label.toLowerCase() === game[0].toLowerCase(),
                )
              : game !== current,
          )
          .map(([name, slug, description]) => {
            const board =
              slug === "rare" || boardGames.some((game) => game.id === slug);
            const rushOnly = quickRushGames.some((game) => game.label === name);
            const href =
              (rush || rushOnly) && !board
                ? `/rush/${name.toLowerCase()}/`
                : `/${slug}/`;
            return {
              id: slug,
              html: `<a aria-description="${description}${(rush || rushOnly) && !board ? " in Rush" : " · Daily and Practice"}" href="${href}"><span>${gameName(name)}</span></a>`,
            };
          }),
        ...(!rush
          ? [
              {
                id: "trainrot-world",
                html: '<a href="/trainrot-world/nyc/"><span>Subway cities</span></a>',
              },
            ]
          : []),
      ]
        .sort((a, b) => compareGamePopularity(a.id, b.id))
        .map(({ html }) => html)
        .join("\n          ");
      const cities = current?.[1] === "maprot";
      const header = `<header class="site-masthead${rush || daily ? " feed-header" : ""}${daily ? " daily-header" : ""}">
    <a class="site-brand" href="/" aria-label="dailyo"><span>d</span><span>a</span><span>i</span><span>l</span><span>y</span><span>o</span></a>
    ${
      cities
        ? '<p class="site-context">Cities</p>'
        : `<nav class="site-modes" aria-label="Play mode">
      <a href="/daily/" aria-label="Daily mix"${daily ? ' aria-current="page"' : ""}>Daily</a>
      <a href="/rush/"${rush ? ' aria-current="page"' : ""}>Rush</a>
    </nav>`
    }
    ${daily ? '<p id="feed-progress" role="status" tabindex="-1"></p>' : ""}
    <details class="site-more${rush || daily ? " feed-directory" : ""}">
      <summary>Games</summary>
      <nav class="site-more-links" aria-label="Games">
          ${links}
      </nav>
    </details>
  </header>`;
      html = html.replace(
        /<header class="site-masthead[\s\S]*?<\/header>(?:\s*<h1 class="screen-reader-only">.*?<\/h1>)?/,
        header,
      );
      if (cities) {
        html = html.replace(
          'class="main rot-main"',
          'class="main rot-main city-main"',
        );
        html = html.replace(/\s*<nav class="modes[^"]*"[\s\S]*?<\/nav>/, "");
        html = html.replace(
          "</main>",
          `<nav class="modes city-bottom-modes" aria-label="Game mode">
          <button id="daily" type="button" aria-pressed="true">Daily</button>
          <a href="/rush/maprot/">Rush</a>
          <button id="practice" type="button" aria-pressed="false">Practice</button>
        </nav></main>`,
        );
      }
      if (current) {
        const name = gameName(current[0]);
        html = html.replace(
          /<title>.*?<\/title>/,
          `<title>${name} | dailyo</title>`,
        );
        html = html.replace(/(class="game-title">)[^<]*(<)/, `$1${name}$2`);
      } else if (rush) {
        const selected = games.find(
          ([name]) => route === `/rush/${name.toLowerCase()}/`,
        );
        html = html.replace(
          /<title>.*?<\/title>/,
          `<title>${selected ? `${gameName(selected[0])} Rush` : "Rush"} | dailyo</title>`,
        );
      }
      html = html.replace(
        /\s*<a class="world-discover[^"]*"[\s\S]*?<\/a>/g,
        "",
      );
      if (!html.includes('src="/site.js"'))
        html = html.replace(
          "</head>",
          '  <script type="module" src="/site.js"></script>\n</head>',
        );
      html = html.replace(
        "</head>",
        '<link rel="stylesheet" href="/playroom.css">\n</head>',
      );
      html = html
        .replace(
          /<meta name="color-scheme" content="[^"]*">/g,
          '<meta name="color-scheme" content="dark">',
        )
        .replace(
          /<meta name="theme-color" content="[^"]*">/g,
          `<meta name="theme-color" content="${themeColor}">`,
        );
      if (daily)
        html = html.replace(
          /<body([^>]*)>/,
          (_, attributes) =>
            `<body${attributes.replace(/ data-feed-version="[^"]*"/g, "")} data-feed-version="${feedVersion}">`,
        );
      // Rebuild these hints on every run, including when a generated city page
      // starts from the Trainrot template. Rush hosts preload their child pages.
      html = html.replace(/\s*<link data-puzzle-preload[^>]*>/g, "");
      const city = html.match(/data-world-city="([a-z-]+)"/)?.[1];
      let datasets = current ? (puzzleData[current[1]] ?? []) : [];
      if (city && route !== "/trainrot-world/") {
        const root = city === "nyc" ? "/data" : `/world-data/${city}`;
        datasets = [
          "/world-data/cities.json",
          ...(city === "nyc"
            ? ["network", "boroughs", "challenges"]
            : ["network", "challenges"]
          ).map((name) => `${root}/${name}.json`),
        ];
      }
      if (datasets.length)
        html = html.replace(
          "</head>",
          datasets
            .map(
              (href) =>
                `  <link data-puzzle-preload rel="preload" as="fetch" href="${href}" crossorigin>`,
            )
            .join("\n") + "\n</head>",
        );
      await fs.writeFile(file, html.replace(/^[ \t]+$/gm, ""));
    }
  }
}
// Board games share the site shell; their own module owns the puzzle.
await fs.mkdir("dist/rare", { recursive: true });
await fs.writeFile(
  "dist/rare/index.html",
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="${themeColor}"><title>Rare answers | dailyo</title>
<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/components.css"><link rel="stylesheet" href="/games.css"></head>
<body data-game="rare"><header class="site-masthead"></header>
<main class="main rot-main puzzle-main rare-main"><div class="heading"><p class="game-title">Rare answers</p></div>
<nav class="modes" aria-label="Game mode"><button id="daily" type="button" aria-pressed="true">Daily</button><button id="practice" type="button" aria-pressed="false">Practice</button></nav>
<section id="quiz" aria-label="Rare answers game"></section></main>
<script type="module" src="/games/rare-game.js"></script></body></html>`,
);
for (const game of boardGames) {
  const directory = path.join("dist", game.id);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(
    path.join(directory, "index.html"),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="${themeColor}"><title>${game.name} | dailyo</title>
<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/components.css"><link rel="stylesheet" href="/games.css"></head>
<body data-game="${game.id}"><header class="site-masthead"></header>
<main class="main rot-main puzzle-main"><div class="heading"><p class="game-title">${game.name}</p></div>
<nav class="modes" aria-label="Game mode"><button id="daily" type="button" aria-pressed="true">Daily</button><button id="practice" type="button" aria-pressed="false">Practice</button></nav>
<section id="quiz" aria-label="${game.name} puzzle"></section></main>
<script type="module" src="/games/board-game.js"></script></body></html>`,
  );
}
// Quick games are short Rush rounds. Direct links enter their individual Rush.
for (const { label } of quickRushGames) {
  await fs.mkdir(`dist/${label}`, { recursive: true });
  await fs.mkdir(`dist/rush/${label}`, { recursive: true });
  await fs.writeFile(
    `dist/${label}/index.html`,
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="${themeColor}"><title>${gameName(label)} Rush | dailyo</title>
<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/components.css"><link rel="stylesheet" href="/games.css"></head>
<body data-game="${label}"><header class="site-masthead"></header>
<main class="main quick-main"><div class="heading"><p class="game-title">${gameName(label)}</p></div><section id="quiz" aria-label="${gameName(label)} game"></section></main>
<script type="module" src="/games/quick-game.js"></script></body></html>`,
  );
}
// Every Rush URL serves the same app shell, including in local static servers.
const rushShell = await fs.readFile("dist/rush/index.html", "utf8");
for (const entry of await fs.readdir("dist/rush", { withFileTypes: true })) {
  if (entry.isDirectory())
    await fs.writeFile(
      path.join("dist/rush", entry.name, "index.html"),
      rushShell,
    );
}
// The site opens on the player's Daily feed.
await fs.copyFile("dist/daily/index.html", "dist/index.html");
await visit("dist");

// Legacy Rush links lead to their named game instead of a random mixed round.
for (const slug of ["cluerot", "ladderrot"]) {
  await fs.writeFile(
    path.join("dist/rush", slug, "index.html"),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="dark">
<meta name="theme-color" content="${themeColor}"><meta http-equiv="refresh" content="0;url=/${slug}/">
<link rel="canonical" href="/${slug}/"><title>${gameName(slug)} | dailyo</title>
<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/components.css"></head>
<body><a href="/${slug}/">${gameName(slug)}</a></body></html>`,
  );
}

// Replace retired entry points after navigation rendering, including local builds.
for (const slug of retiredGames) {
  for (const [route, destination] of [
    [slug, "/daily/"],
    [`rush/${slug}`, "/rush/"],
  ]) {
    const directory = path.join("dist", route);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(
      path.join(directory, "index.html"),
      `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="dark">
<meta name="theme-color" content="${themeColor}"><meta http-equiv="refresh" content="0;url=${destination}">
<link rel="canonical" href="${destination}"><title>dailyo</title>
<link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/components.css"></head>
<body><a href="${destination}">${destination === "/daily/" ? "Daily" : "Rush"}</a></body></html>`,
    );
  }
}
