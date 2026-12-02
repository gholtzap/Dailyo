import { additionalRareCategories } from "./rare-category-data.js";
// Original prompts and editorial difficulty bands. Scores are fixed, not
// estimates of how often other players submitted an answer.
export type RareAnswer = { name: string; aliases: string[]; points: number };
export type RareCategory = {
  id: string;
  group?: "everyday" | "nature" | "entertainment" | "wildcard";
  topic?: string;
  edition?: "calendar1" | "vocabulary1";
  prompt: string;
  source: { name: string; url: string };
  answers: RareAnswer[];
};
function category(
  id: string,
  prompt: string,
  source: RareCategory["source"],
  bands: [string, string, string, string],
): RareCategory {
  return {
    id,
    prompt,
    source,
    answers: bands.flatMap((band, i) =>
      band
        .split(";")
        .filter(Boolean)
        .map((entry) => {
          const [name, ...aliases] = entry.split("|");
          return { name, aliases, points: (i + 1) * 25 };
        }),
    ),
  };
}
export const rareCategories: RareCategory[] = [
  category(
    "states",
    "Name a U.S. state.",
    {
      name: "U.S. Census Bureau · State names",
      url: "https://www.census.gov/library/reference/code-lists/ansi/ansi-codes-for-states.html",
    },
    [
      "California|CA;Texas|TX;New York|NY;Florida|FL;Hawaii|HI;Alaska|AK;Washington|WA;Nevada|NV",
      "Ohio|OH;Georgia|GA;Illinois|IL;Michigan|MI;Colorado|CO;Arizona|AZ;Oregon|OR;Pennsylvania|PA;Massachusetts|MA;New Jersey|NJ;Virginia|VA;North Carolina|NC;Tennessee|TN;Louisiana|LA",
      "Alabama|AL;Arkansas|AR;Connecticut|CT;Indiana|IN;Iowa|IA;Kansas|KS;Kentucky|KY;Maine|ME;Maryland|MD;Minnesota|MN;Mississippi|MS;Missouri|MO;Oklahoma|OK;South Carolina|SC;Utah|UT;Wisconsin|WI",
      "Delaware|DE;Idaho|ID;Montana|MT;Nebraska|NE;New Hampshire|NH;New Mexico|NM;North Dakota|ND;Rhode Island|RI;South Dakota|SD;Vermont|VT;West Virginia|WV;Wyoming|WY",
    ],
  ),
  category(
    "canada",
    "Name a Canadian province or territory.",
    {
      name: "Government of Canada · Provinces and territories",
      url: "https://www.canada.ca/en/intergovernmental-affairs/services/provinces-territories.html",
    },
    [
      "Ontario|ON;Quebec|QC|Québec;British Columbia|BC",
      "Alberta|AB;Nova Scotia|NS;Manitoba|MB",
      "Saskatchewan|SK;New Brunswick|NB;Newfoundland and Labrador|NL|Newfoundland",
      "Nunavut|NU;Northwest Territories|NT|NWT;Yukon|YT;Prince Edward Island|PE|PEI",
    ],
  ),
  category(
    "eu",
    "Name an EU country (January 2025).",
    {
      name: "European Union · Member countries",
      url: "https://european-union.europa.eu/principles-countries-history/eu-countries_en",
    },
    [
      "France;Germany;Italy;Spain",
      "Netherlands|Holland|The Netherlands;Belgium;Ireland|Republic of Ireland;Greece;Portugal;Sweden;Poland;Austria;Denmark",
      "Finland;Czechia|Czech Republic;Hungary;Romania;Croatia;Bulgaria;Lithuania",
      "Cyprus;Estonia;Latvia;Luxembourg;Malta;Slovakia;Slovenia",
    ],
  ),
  category(
    "constellations",
    "Name a constellation. Use its Latin name.",
    {
      name: "NASA · The 88 constellations",
      url: "https://starchild.gsfc.nasa.gov/docs/StarChild/questions/88constellations.html",
    },
    [
      "Orion;Ursa Major;Ursa Minor;Aries;Taurus;Gemini;Cancer;Leo;Virgo;Libra;Scorpius|Scorpio;Sagittarius;Capricornus|Capricorn;Aquarius;Pisces;Cassiopeia",
      "Andromeda;Pegasus;Cygnus;Draco;Lyra;Canis Major;Canis Minor;Aquila;Centaurus;Crux;Hercules;Perseus;Phoenix;Hydra",
      "Auriga;Boötes|Bootes;Carina;Cepheus;Cetus;Coma Berenices;Corona Borealis;Corvus;Delphinus;Eridanus;Leo Minor;Lepus;Lupus;Lynx;Monoceros;Ophiuchus;Pavo;Piscis Austrinus;Puppis;Sagitta;Serpens;Triangulum;Vela;Vulpecula",
      "Antlia;Apus;Ara;Caelum;Camelopardalis;Canes Venatici;Chamaeleon;Circinus;Columba;Corona Australis;Crater;Dorado;Equuleus;Fornax;Grus;Horologium;Hydrus;Indus;Lacerta;Mensa;Microscopium;Musca;Norma;Octans;Pictor;Pyxis;Reticulum;Sculptor;Scutum;Sextans;Telescopium;Triangulum Australe;Tucana;Volans",
    ],
  ),
  category(
    "prefixes",
    "Name an SI metric prefix, written out.",
    {
      name: "BIPM · SI prefixes",
      url: "https://www.bipm.org/en/measurement-units/si-prefixes",
    },
    [
      "Kilo;Centi;Milli;Mega;Giga",
      "Micro;Nano;Tera;Deci;Hecto;Deca|Deka",
      "Pico;Femto;Atto;Peta;Exa;Zetta;Yotta",
      "Zepto;Yocto;Ronto;Quecto;Ronna;Quetta",
    ],
  ),
  category(
    "greek",
    "Name a Greek letter.",
    {
      name: "Open University · Greek alphabet",
      url: "https://www.open.edu/openlearn/history-the-arts/getting-started-on-ancient-greek",
    },
    [
      "Alpha|α;Beta|β|Vita;Gamma|γ;Delta|δ;Pi|π;Omega|ω",
      "Theta|θ|Thita;Sigma|σ|ς;Lambda|λ|Lamda;Epsilon|ε;Omicron|ο;Mu|μ|Mi",
      "Zeta|ζ|Zita;Eta|η|Ita;Iota|ι|Yiota;Kappa|κ|Kapa;Rho|ρ|Ro;Tau|τ|Taf",
      "Nu|ν|Ni;Xi|ξ|Ksi;Upsilon|υ|Ypsilon|Ipsilon;Phi|φ|Fi;Chi|χ|Khi|Hi;Psi|ψ",
    ],
  ),
  category(
    "folio",
    "Name a Shakespeare play from the First Folio.",
    {
      name: "Folger Shakespeare Library · First Folio",
      url: "https://www.folger.edu/explore/shakespeare-in-print/first-folio/",
    },
    [
      "Hamlet;Macbeth;Romeo and Juliet|Romeo & Juliet;Othello;A Midsummer Night's Dream|Midsummer Night's Dream;King Lear",
      "The Tempest|Tempest;Twelfth Night;Julius Caesar;The Merchant of Venice|Merchant of Venice;Much Ado About Nothing;As You Like It;The Taming of the Shrew|Taming of the Shrew;Richard III|Richard 3;Henry V|Henry 5",
      "The Comedy of Errors|Comedy of Errors;The Winter's Tale|Winter's Tale;Measure for Measure;The Merry Wives of Windsor|Merry Wives of Windsor;Antony and Cleopatra;Coriolanus;Richard II|Richard 2;Henry IV Part 1|Henry 4 Part 1|1 Henry IV|Henry IV 1|Henry IV Part One;Henry IV Part 2|Henry 4 Part 2|2 Henry IV|Henry IV 2|Henry IV Part Two;Henry VIII|Henry 8;Titus Andronicus",
      "All's Well That Ends Well;Love's Labour's Lost|Love's Labor's Lost;The Two Gentlemen of Verona|Two Gentlemen of Verona;Troilus and Cressida;Timon of Athens;Cymbeline;King John;Henry VI Part 1|Henry 6 Part 1|1 Henry VI|Henry VI 1|Henry VI Part One;Henry VI Part 2|Henry 6 Part 2|2 Henry VI|Henry VI 2|Henry VI Part Two;Henry VI Part 3|Henry 6 Part 3|3 Henry VI|Henry VI 3|Henry VI Part Three",
    ],
  ),
  category(
    "bond",
    "Name an official James Bond film (1962–2021).",
    {
      name: "James Bond · Official films",
      url: "https://www.007.com/the-films/",
    },
    [
      "Goldfinger;Skyfall;Casino Royale;No Time to Die;Spectre",
      "Dr. No|Doctor No;From Russia with Love;GoldenEye;The Spy Who Loved Me;Die Another Day;Quantum of Solace;Tomorrow Never Dies",
      "Thunderball;You Only Live Twice;Live and Let Die;The Man with the Golden Gun;Moonraker;The World Is Not Enough;Diamonds Are Forever",
      "On Her Majesty's Secret Service;For Your Eyes Only;Octopussy;A View to a Kill;The Living Daylights;Licence to Kill|License to Kill",
    ],
  ),
  category(
    "zodiac",
    "Name a Chinese zodiac animal.",
    {
      name: "Smithsonian · Chinese zodiac",
      url: "https://www.si.edu/events/lunar-new-year",
    },
    [
      "Dragon;Tiger;Rat|Mouse",
      "Snake;Rabbit|Hare;Horse",
      "Monkey;Dog;Pig|Boar",
      "Ox|Bull|Cow;Goat|Sheep|Ram;Rooster|Chicken|Cockerel",
    ],
  ),
  category(
    "parks",
    "Name a U.S. national park (January 2025).",
    {
      name: "National Park Service · National parks",
      url: "https://www.nps.gov/aboutus/national-park-system.htm",
    },
    [
      "Yellowstone;Yosemite;Grand Canyon;Zion;Grand Teton;Everglades;Joshua Tree;Death Valley;Rocky Mountain|Rocky Mountains;Great Smoky Mountains|Great Smoky|Smoky Mountains",
      "Acadia;Arches;Badlands;Big Bend;Bryce Canyon;Crater Lake;Denali;Glacier;Hawaii Volcanoes|Hawai'i Volcanoes;Mount Rainier|Mt Rainier;Olympic;Redwood|Redwoods;Sequoia;Shenandoah",
      "Biscayne;Black Canyon of the Gunnison|Black Canyon;Canyonlands;Capitol Reef;Carlsbad Caverns;Congaree;Cuyahoga Valley;Dry Tortugas;Glacier Bay;Great Basin;Great Sand Dunes;Guadalupe Mountains;Haleakala|Haleakalā;Hot Springs;Indiana Dunes;Kings Canyon;Lassen Volcanic;Mammoth Cave;Mesa Verde;New River Gorge;Petrified Forest;Saguaro;White Sands;Wind Cave",
      "American Samoa|National Park of American Samoa;Channel Islands;Gates of the Arctic;Gateway Arch;Isle Royale;Katmai;Kenai Fjords;Kobuk Valley;Lake Clark;North Cascades;Pinnacles;Theodore Roosevelt;Virgin Islands;Voyageurs;Wrangell–St. Elias|Wrangell St Elias|Wrangell Saint Elias",
    ],
  ),
];

// The published editions remain immutable; new trivia fills only the wildcard slot.
export const rareTriviaCategories: RareCategory[] =
  additionalRareCategories.map(({ id, prompt, source, bands }) => ({
    ...category(`trivia-${id}`, prompt, source, bands),
    group: "wildcard",
    topic: "trivia",
  }));
