import type { RareCategory } from "./rare-data.js";

const sources: Record<string, RareCategory["source"]> = {
  nasa: {
    name: "NASA · Solar system",
    url: "https://science.nasa.gov/solar-system/",
  },
  iupac: {
    name: "IUPAC · Periodic table",
    url: "https://iupac.org/what-we-do/periodic-table-of-elements/",
  },
  nist: {
    name: "NIST · SI units",
    url: "https://www.nist.gov/pml/owm/metric-si/si-units",
  },
  noaa: {
    name: "NOAA · Ocean facts",
    url: "https://oceanservice.noaa.gov/facts/",
  },
  geography: {
    name: "Encyclopaedia Britannica · Geography",
    url: "https://www.britannica.com/geography",
  },
  nordic: {
    name: "Nordic Council · The Nordic countries",
    url: "https://www.norden.org/en/information/facts-about-nordic-countries",
  },
  g7: {
    name: "European Council · G7",
    url: "https://www.consilium.europa.eu/en/policies/g7-summit/",
  },
  nato: {
    name: "NATO · Member countries",
    url: "https://www.nato.int/en/about-us/organization/nato-member-countries",
  },
  un: {
    name: "United Nations · Official languages",
    url: "https://www.un.org/en/our-work/official-languages",
  },
  aus: {
    name: "Australian Government · States and territories",
    url: "https://info.australia.gov.au/about-australia/our-country",
  },
  india: {
    name: "Government of India · States and union territories",
    url: "https://knowindia.india.gov.in/states-uts/",
  },
  brazil: {
    name: "IBGE · Brazil's states",
    url: "https://www.ibge.gov.br/en/cities-and-states.html",
  },
  usa: {
    name: "U.S. Census Bureau · States",
    url: "https://www.census.gov/library/reference/code-lists/ansi.html",
  },
  parks: {
    name: "Parks Canada · National parks",
    url: "https://parks.canada.ca/pn-np",
  },
  usgs: {
    name: "USGS · Great Lakes",
    url: "https://www.usgs.gov/centers/great-lakes-science-center",
  },
  anatomy: {
    name: "OpenStax · Anatomy and Physiology",
    url: "https://openstax.org/details/books/anatomy-and-physiology-2e",
  },
  biology: {
    name: "OpenStax · Biology",
    url: "https://openstax.org/details/books/biology-2e",
  },
  chemistry: {
    name: "OpenStax · Chemistry",
    url: "https://openstax.org/details/books/chemistry-2e",
  },
  math: { name: "Wolfram MathWorld", url: "https://mathworld.wolfram.com/" },
  music: {
    name: "Encyclopaedia Britannica · Music",
    url: "https://www.britannica.com/art/music",
  },
  literature: {
    name: "Encyclopaedia Britannica · Literature",
    url: "https://www.britannica.com/art/literature",
  },
  shakespeare: {
    name: "Folger Shakespeare Library · Plays",
    url: "https://www.folger.edu/explore/shakespeares-works/",
  },
  austen: {
    name: "Jane Austen's House · Her novels",
    url: "https://janeaustens.house/jane-austen/novels/",
  },
  bronte: {
    name: "Brontë Parsonage Museum · The Brontës",
    url: "https://www.bronte.org.uk/the-brontes-and-haworth",
  },
  tolkien: {
    name: "The Tolkien Estate · Writing",
    url: "https://www.tolkienestate.com/writing/",
  },
  narnia: {
    name: "C. S. Lewis · The Chronicles of Narnia",
    url: "https://www.cslewis.com/us/books/series/the-chronicles-of-narnia/",
  },
  potter: {
    name: "Harry Potter · Books",
    url: "https://www.harrypotter.com/discover/books",
  },
  olympics: {
    name: "International Olympic Committee · Sports",
    url: "https://www.olympics.com/en/sports/",
  },
  fifa: {
    name: "FIFA · World Cup archive",
    url: "https://www.fifa.com/tournaments/mens/worldcup",
  },
  tennis: {
    name: "International Tennis Federation · Grand Slams",
    url: "https://www.itftennis.com/en/itf-tours/grand-slam-tournaments/",
  },
  nba: { name: "NBA · Teams", url: "https://www.nba.com/teams" },
  nfl: { name: "NFL · Teams", url: "https://www.nfl.com/teams/" },
  mlb: { name: "MLB · Team directory", url: "https://www.mlb.com/team" },
  nhl: { name: "NHL · Teams", url: "https://www.nhl.com/info/teams" },
  chess: {
    name: "FIDE · Laws of Chess",
    url: "https://handbook.fide.com/chapter/E012023",
  },
  games: {
    name: "Encyclopaedia Britannica · Games",
    url: "https://www.britannica.com/topic/game",
  },
  disney: {
    name: "Disney Animation · Feature films",
    url: "https://disneyanimation.com/films/",
  },
  pixar: {
    name: "Pixar · Feature films",
    url: "https://www.pixar.com/feature-films",
  },
  ghibli: {
    name: "Studio Ghibli · Films",
    url: "https://www.ghibli.jp/works/",
  },
  starwars: {
    name: "Star Wars · Films",
    url: "https://www.starwars.com/films",
  },
  oscars: {
    name: "Academy Awards · Awards database",
    url: "https://awardsdatabase.oscars.org/",
  },
  food: {
    name: "Encyclopaedia Britannica · Food",
    url: "https://www.britannica.com/topic/food",
  },
  art: {
    name: "The Metropolitan Museum of Art · Art history",
    url: "https://www.metmuseum.org/toah",
  },
  mythology: {
    name: "Encyclopaedia Britannica · Greek mythology",
    url: "https://www.britannica.com/topic/Greek-mythology",
  },
  language: {
    name: "Encyclopaedia Britannica · Language",
    url: "https://www.britannica.com/topic/language",
  },
  usmint: {
    name: "U.S. Mint · Circulating coins",
    url: "https://www.usmint.gov/learn/coins-and-medals/circulating-coins",
  },
  history: {
    name: "Encyclopaedia Britannica · History",
    url: "https://www.britannica.com/browse/World-History",
  },
};

// Four editorial familiarity bands, not player-frequency estimates. Prompts name
// closed sets or a dated scope so an omitted valid answer is a content defect.
const rows = `
planets~Name one of the eight planets in our Solar System.~nasa~Earth;Mars~Jupiter;Saturn~Venus;Mercury~Uranus;Neptune
galilean~Name one of Jupiter's four Galilean moons.~nasa~Europa~Io~Ganymede~Callisto
dwarf-planets~Name one of the five dwarf planets recognized by the IAU as of January 2025.~nasa~Pluto~Ceres~Eris~Haumea;Makemake
uranus-major~Name one of Uranus's five major moons.~nasa~Titania~Oberon~Ariel;Miranda~Umbriel
terrestrial~Name one of the four terrestrial planets.~nasa~Earth~Mars~Venus~Mercury
giant-planets~Name one of the four giant planets in our Solar System.~nasa~Jupiter~Saturn~Uranus~Neptune
mercury-seven~Name one of NASA's original Mercury Seven astronauts. A surname is accepted.~nasa~John Glenn|Glenn;Alan Shepard|Shepard~Gus Grissom|Grissom;Gordon Cooper|Cooper~Scott Carpenter|Carpenter;Wally Schirra|Schirra~Deke Slayton|Slayton
moonwalkers~Name an Apollo astronaut who walked on the Moon. A surname is accepted.~nasa~Neil Armstrong|Armstrong;Buzz Aldrin|Aldrin~Alan Shepard|Shepard;Pete Conrad|Conrad~Alan Bean|Bean;Edgar Mitchell|Mitchell;David Scott|Scott;James Irwin|Irwin~John Young|Young;Charles Duke|Duke;Eugene Cernan|Cernan;Harrison Schmitt|Schmitt
shuttles~Name one of NASA's five orbiters that flew in space.~nasa~Columbia~Challenger~Discovery;Atlantis~Endeavour|Endeavor
si-base~Name an SI base unit. Use its name, not its symbol.~nist~Metre|Meter;Second~Kilogram;Kelvin~Ampere;Mole~Candela
si-derived~Name one of the 22 SI derived units with a special name. Use its name.~nist~Watt;Volt;Joule;Newton~Pascal;Hertz;Ohm;Degree Celsius|Celsius~Coulomb;Farad;Tesla;Lumen;Lux~Weber;Henry;Siemens;Becquerel;Gray;Sievert;Katal;Radian;Steradian
alkali~Name an alkali metal.~iupac~Lithium;Sodium~Potassium~Rubidium;Cesium|Caesium~Francium
alkaline-earth~Name an alkaline earth metal.~iupac~Calcium;Magnesium~Barium~Beryllium;Strontium~Radium
halogens~Name one of the six group 17 elements.~iupac~Chlorine;Fluorine~Bromine;Iodine~Astatine~Tennessine
noble-gases~Name one of the seven group 18 elements.~iupac~Helium;Neon~Argon~Krypton;Xenon~Radon;Oganesson
period-two~Name a chemical element in period 2 of the periodic table.~iupac~Carbon;Oxygen~Nitrogen;Lithium~Neon;Fluorine~Beryllium;Boron
period-three~Name a chemical element in period 3 of the periodic table.~iupac~Sodium;Chlorine~Aluminium|Aluminum;Magnesium~Silicon;Sulfur|Sulphur~Phosphorus;Argon
coinage-metals~Name a group 11 chemical element.~iupac~Copper~Silver~Gold~Roentgenium
platinum-group~Name one of the six platinum-group metals.~iupac~Platinum~Palladium~Rhodium;Iridium~Ruthenium;Osmium
lanthanoids~Name a lanthanoid: an element with atomic number 57 through 71.~iupac~Lanthanum;Cerium~Neodymium;Europium;Terbium~Praseodymium;Samarium;Gadolinium;Dysprosium~Promethium;Holmium;Erbium;Thulium;Ytterbium;Lutetium
actinoids~Name an actinoid: an element with atomic number 89 through 103.~iupac~Uranium;Plutonium~Thorium;Americium~Actinium;Curium;Berkelium;Californium~Protactinium;Neptunium;Einsteinium;Fermium;Mendelevium;Nobelium;Lawrencium
oceans~Name one of Earth's five oceans.~noaa~Pacific|Pacific Ocean;Atlantic|Atlantic Ocean~Indian|Indian Ocean~Arctic|Arctic Ocean~Southern|Southern Ocean|Antarctic Ocean
great-lakes~Name one of North America's five Great Lakes.~usgs~Michigan|Lake Michigan;Superior|Lake Superior~Erie|Lake Erie~Ontario|Lake Ontario~Huron|Lake Huron
continents~Name a continent in the seven-continent model.~geography~Africa;Asia;Europe~North America;South America~Australia~Antarctica
nordic~Name one of the five sovereign Nordic countries.~nordic~Sweden~Norway~Denmark;Finland~Iceland
g7~Name a G7 member country as of January 2025.~g7~United States|USA|US|America;United Kingdom|UK|Britain|Great Britain~France;Germany~Italy;Japan~Canada
nato~Name a NATO member country as of January 2025.~nato~United States|USA|US;United Kingdom|UK|Britain;France;Germany;Canada~Italy;Spain;Poland;Turkey|Türkiye;Greece;Norway;Denmark;Netherlands|Holland;Belgium;Portugal~Sweden;Finland;Czechia|Czech Republic;Hungary;Romania;Bulgaria;Croatia;Iceland~Albania;Estonia;Latvia;Lithuania;Luxembourg;Montenegro;North Macedonia;Slovakia;Slovenia
un-languages~Name one of the six official languages of the United Nations.~un~English~French;Spanish~Chinese|Mandarin;Arabic~Russian
australian-states~Name one of Australia's six states.~aus~New South Wales|NSW;Victoria|VIC~Queensland|QLD~Western Australia|WA~South Australia|SA;Tasmania|TAS
india-states~Name one of India's 28 states as of January 2025. Union territories do not count.~india~Maharashtra;Tamil Nadu;Punjab;Rajasthan~Kerala;Gujarat;Karnataka;Uttar Pradesh;West Bengal;Goa~Andhra Pradesh;Assam;Bihar;Haryana;Madhya Pradesh;Odisha|Orissa;Telangana;Uttarakhand~Chhattisgarh;Himachal Pradesh;Jharkhand;Manipur;Meghalaya;Mizoram;Nagaland;Sikkim;Tripura;Arunachal Pradesh
brazil-states~Name a Brazilian state. The Federal District does not count.~brazil~Sao Paulo|São Paulo;Rio de Janeiro;Bahia~Amazonas;Minas Gerais;Pernambuco;Rio Grande do Sul;Parana|Paraná~Ceara|Ceará;Para|Pará;Santa Catarina;Goias|Goiás;Mato Grosso;Espirito Santo|Espírito Santo~Acre;Alagoas;Amapa|Amapá;Maranhao|Maranhão;Mato Grosso do Sul;Paraiba|Paraíba;Piaui|Piauí;Rio Grande do Norte;Rondonia|Rondônia;Roraima;Sergipe;Tocantins
us-capitals~Name the capital city of a U.S. state.~usa~Austin;Boston;Denver;Atlanta;Honolulu;Phoenix;Sacramento;Salt Lake City~Albany;Tallahassee;Nashville;Richmond;Madison;Columbus;Oklahoma City;Indianapolis;Olympia;Salem;Santa Fe;Raleigh;Columbia;Montgomery~Boise;Helena;Lincoln;Cheyenne;Dover;Annapolis;Augusta;Concord;Montpelier;Harrisburg;Springfield;Lansing;St Paul|Saint Paul;Baton Rouge~Carson City;Hartford;Des Moines;Frankfort;Little Rock;Topeka;Jackson;Jefferson City;Bismarck;Pierre;Providence;Charleston;Juneau;Trenton
us-pacific~Name a U.S. state that borders the Pacific Ocean.~usa~California~Hawaii~Alaska;Washington~Oregon
us-gulf~Name a U.S. state on the Gulf of Mexico.~usa~Florida;Texas~Louisiana~Alabama~Mississippi
uk-countries~Name one of the four countries of the United Kingdom.~geography~England~Scotland~Wales~Northern Ireland
uk-capitals~Name the capital of one of the four countries of the United Kingdom.~geography~London~Edinburgh~Cardiff~Belfast
ireland-provinces~Name one of Ireland's four traditional provinces.~geography~Ulster~Munster~Leinster~Connacht|Connaught
japan-islands~Name one of Japan's four largest islands.~geography~Honshu~Hokkaido~Kyushu~Shikoku
balearics~Name one of the four principal Balearic Islands.~geography~Mallorca|Majorca~Ibiza~Menorca|Minorca~Formentera
canaries~Name one of the eight Canary Islands recognized by the 2018 autonomy statute.~geography~Tenerife;Gran Canaria~Lanzarote;Fuerteventura~La Palma;La Gomera~El Hierro;La Graciosa
hawaii-islands~Name one of the eight main Hawaiian Islands.~geography~Hawaii|Hawai'i|Big Island;Oahu|O'ahu~Maui;Kauai|Kaua'i~Molokai|Moloka'i;Lanai|Lana'i~Niihau|Ni'ihau;Kahoolawe|Kaho'olawe
caribbean-greater~Name one of the four principal Greater Antilles islands.~geography~Cuba~Jamaica~Hispaniola~Puerto Rico
andina~Name a sovereign country crossed by the Andes.~geography~Chile;Argentina~Peru;Bolivia~Ecuador;Colombia~Venezuela
central-america~Name one of the seven countries of Central America.~geography~Costa Rica;Panama~Guatemala;Belize~Honduras;El Salvador~Nicaragua
south-america~Name one of the 12 sovereign countries of South America.~geography~Brazil;Argentina;Chile~Peru;Colombia;Venezuela~Bolivia;Ecuador;Uruguay;Paraguay~Guyana;Suriname
usa-neighbours~Name a Mexican state that shares a land border with the United States.~geography~Baja California;Chihuahua~Sonora~Coahuila;Tamaulipas~Nuevo Leon|Nuevo León
germany-neighbours~Name a country sharing a land border with Germany.~geography~France;Poland;Austria~Switzerland;Netherlands|Holland;Belgium~Denmark;Czechia|Czech Republic~Luxembourg
china-neighbours~Name a country sharing a land border with China.~geography~India;Russia;Mongolia~Pakistan;Nepal;North Korea;Vietnam~Laos;Myanmar|Burma;Bhutan;Kazakhstan~Afghanistan;Kyrgyzstan;Tajikistan
france-europe-neighbours~Name a country sharing a land border with metropolitan France in Europe.~geography~Spain;Germany;Italy~Belgium;Switzerland~Luxembourg;Monaco~Andorra
alpine-countries~Name one of the eight Alpine Convention countries.~geography~Switzerland;Austria~France;Italy~Germany;Slovenia~Liechtenstein;Monaco
heart-chambers~Name one of the four chambers of the human heart.~anatomy~Left ventricle~Right ventricle~Left atrium~Right atrium
teeth~Name one of the four types of human tooth. Singular or plural is accepted.~anatomy~Incisor|Incisors~Canine|Canines~Molar|Molars~Premolar|Premolars|Bicuspid|Bicuspids
blood-groups~Name one of the four ABO blood groups. Do not include an Rh factor.~anatomy~O~A~B~AB
brain-lobes~Name one of the four principal lobes of the cerebral cortex.~anatomy~Frontal|Frontal lobe~Temporal|Temporal lobe~Parietal|Parietal lobe~Occipital|Occipital lobe
long-bones~Name a long bone of the upper arm, forearm, thigh, or lower leg.~anatomy~Femur;Humerus~Tibia~Fibula;Radius~Ulna
spinal-regions~Name one of the five regions of the human vertebral column.~anatomy~Cervical;Lumbar~Thoracic~Sacral|Sacrum~Coccygeal|Coccyx
macromolecules~Name one of the four main classes of biological macromolecules.~biology~Protein|Proteins~Carbohydrate|Carbohydrates~Lipid|Lipids~Nucleic acid|Nucleic acids
essential-amino~Name one of the nine essential amino acids for adult humans.~biology~Lysine;Tryptophan~Leucine;Isoleucine;Valine~Methionine;Phenylalanine~Threonine;Histidine
fat-soluble~Name a fat-soluble vitamin. A letter alone is accepted.~anatomy~Vitamin A|A~Vitamin D|D~Vitamin E|E~Vitamin K|K
b-vitamins~Name one of the eight recognized B vitamins. A B-number or chemical name is accepted.~anatomy~B12|Vitamin B12|Cobalamin;B6|Vitamin B6|Pyridoxine~B1|Vitamin B1|Thiamine|Thiamin;B2|Vitamin B2|Riboflavin~B3|Vitamin B3|Niacin;B9|Vitamin B9|Folate|Folic acid~B5|Vitamin B5|Pantothenic acid;B7|Vitamin B7|Biotin
dna-rna~Name a nucleobase found in DNA or RNA.~biology~Adenine;Thymine~Guanine~Cytosine~Uracil
taxonomic-ranks~Name one of the eight principal biological taxonomic ranks, from domain to species.~biology~Species;Genus~Family;Kingdom~Order;Class~Phylum;Domain
vertebrate-groups~Name one of the five familiar vertebrate groups taught in school.~biology~Mammals|Mammal;Birds|Bird~Fish|Fishes~Reptiles|Reptile~Amphibians|Amphibian
great-apes~Name one of the five living great-ape groups, including humans.~biology~Gorilla|Gorillas;Chimpanzee|Chimpanzees~Orangutan|Orangutans~Bonobo|Bonobos~Human|Humans
big-cats~Name one of the five living species in the genus Panthera.~biology~Lion;Tiger~Leopard~Jaguar~Snow leopard
bear-species~Name one of the eight living bear species.~biology~Polar bear;Brown bear~Giant panda|Panda;American black bear|Black bear~Sun bear;Sloth bear;Spectacled bear|Andean bear~Asian black bear|Asiatic black bear|Moon bear
penguin-genera~Name one of the six living penguin genera. Latin genus names are required.~biology~Aptenodytes~Pygoscelis~Spheniscus;Eudyptes~Eudyptula;Megadyptes
metamorphosis~Name a stage in the complete metamorphosis of an insect.~biology~Egg~Larva|Larvae~Pupa|Pupae~Adult|Imago
flower-whorls~Name one of the four principal floral organs.~biology~Petal|Petals~Sepal|Sepals~Stamen|Stamens~Carpel|Carpels
rna-codons~Name one of the three stop codons or the standard start codon in RNA. Use three letters.~biology~AUG~UAA~UAG~UGA
platonic-solids~Name one of the five Platonic solids.~math~Cube|Hexahedron~Tetrahedron~Octahedron~Dodecahedron;Icosahedron
conic-sections~Name one of the four standard nondegenerate conic sections.~math~Circle~Ellipse~Parabola~Hyperbola
trig-functions~Name one of the six standard trigonometric functions.~math~Sine;Cosine~Tangent~Secant~Cosecant;Cotangent
metric-prefix-small~Name an SI prefix meaning one millionth or smaller, as of January 2025.~nist~Micro;Nano~Pico;Femto~Atto;Zepto;Yocto~Ronto;Quecto
metric-prefix-large~Name an SI prefix meaning one million or larger, as of January 2025.~nist~Mega;Giga~Tera;Peta~Exa;Zetta;Yotta~Ronna;Quetta
voice-types~Name one of the six standard classical vocal ranges.~music~Soprano;Tenor~Bass~Contralto|Alto;Baritone~Mezzo-soprano|Mezzo soprano
orchestra-families~Name one of the four main instrument families in a symphony orchestra.~music~Strings|String~Brass~Woodwinds|Woodwind~Percussion
woodwind-quintet~Name an instrument in a standard woodwind quintet.~music~Flute;Clarinet~Oboe~Bassoon~Horn|French horn
brass-quintet~Name an instrument in a standard brass quintet.~music~Trumpet~Trombone~Tuba~Horn|French horn
note-names~Name one of the seven natural musical note names. Use a letter.~music~C;D~E;F~G;A~B
church-modes~Name one of the seven modern diatonic modes.~music~Ionian|Major;Aeolian|Minor~Dorian;Mixolydian~Phrygian;Lydian~Locrian
austen-novels~Name one of Jane Austen's six completed novels.~austen~Pride and Prejudice;Sense and Sensibility~Emma~Persuasion~Mansfield Park;Northanger Abbey
bronte-novels~Name a novel written by Charlotte, Emily, or Anne Brontë.~bronte~Jane Eyre;Wuthering Heights~The Tenant of Wildfell Hall~Agnes Grey;Villette~Shirley;The Professor
narnia-books~Name one of the seven Chronicles of Narnia books.~narnia~The Lion the Witch and the Wardrobe|Lion the Witch and the Wardrobe~Prince Caspian;The Voyage of the Dawn Treader|Voyage of the Dawn Treader~The Magician's Nephew|Magicians Nephew;The Last Battle|Last Battle~The Silver Chair|Silver Chair;The Horse and His Boy|Horse and His Boy
potter-books~Name one of the seven original Harry Potter novels. The series prefix is optional.~potter~Philosopher's Stone|Sorcerer's Stone|Harry Potter and the Philosopher's Stone|Harry Potter and the Sorcerer's Stone;Chamber of Secrets|Harry Potter and the Chamber of Secrets~Prisoner of Azkaban|Harry Potter and the Prisoner of Azkaban;Goblet of Fire|Harry Potter and the Goblet of Fire~Order of the Phoenix|Harry Potter and the Order of the Phoenix~Half-Blood Prince|Harry Potter and the Half-Blood Prince;Deathly Hallows|Harry Potter and the Deathly Hallows
lotr-books~Name a volume of The Lord of the Rings, or The Hobbit.~tolkien~The Hobbit|Hobbit~The Fellowship of the Ring|Fellowship of the Ring~The Two Towers|Two Towers~The Return of the King|Return of the King
shakespeare-tragedies~Name one of the ten plays classified as tragedies in Shakespeare's First Folio.~shakespeare~Hamlet;Macbeth;Romeo and Juliet~Othello;King Lear~Julius Caesar;Antony and Cleopatra~Coriolanus;Titus Andronicus;Timon of Athens
shakespeare-histories~Name one of the ten history plays in Shakespeare's First Folio.~shakespeare~Richard III|Richard 3;Henry V|Henry 5~Richard II|Richard 2;King John~Henry IV Part 1|Henry 4 Part 1|Henry IV Part One;Henry IV Part 2|Henry 4 Part 2|Henry IV Part Two;Henry VIII|Henry 8~Henry VI Part 1|Henry 6 Part 1|Henry VI Part One;Henry VI Part 2|Henry 6 Part 2|Henry VI Part Two;Henry VI Part 3|Henry 6 Part 3|Henry VI Part Three
greek-muses~Name one of the nine Muses of Greek mythology.~mythology~Calliope;Clio~Thalia;Urania~Erato;Euterpe~Melpomene;Polyhymnia;Terpsichore
olympians~Name a Greek god commonly included among the Twelve Olympians. Hestia and Dionysus are both accepted.~mythology~Zeus;Poseidon;Athena;Aphrodite~Hera;Apollo;Artemis;Ares~Hermes;Hephaestus~Demeter;Hestia;Dionysus
labours-heracles~Name one of Heracles' twelve labours by its principal creature or object.~mythology~Nemean lion|Lion;Lernaean hydra|Hydra;Cerberus~Erymanthian boar|Boar;Ceryneian hind|Hind;Augean stables|Stables~Stymphalian birds|Birds;Cretan bull|Bull;Mares of Diomedes|Mares~Hippolyta's belt|Belt of Hippolyta;Cattle of Geryon|Geryon's cattle;Apples of the Hesperides|Golden apples
greek-underworld-rivers~Name one of the five principal rivers of the Greek underworld.~mythology~Styx~Lethe~Acheron~Cocytus;Phlegethon
roman-hills~Name one of the traditional Seven Hills of Rome.~history~Palatine;Capitoline~Aventine~Caelian;Esquiline~Quirinal;Viminal
ancient-wonders~Name one of the Seven Wonders of the ancient world.~history~Great Pyramid of Giza|Great Pyramid|Pyramid of Giza;Hanging Gardens of Babylon|Hanging Gardens~Colossus of Rhodes|Colossus;Lighthouse of Alexandria|Pharos of Alexandria~Statue of Zeus at Olympia|Statue of Zeus~Temple of Artemis at Ephesus|Temple of Artemis;Mausoleum at Halicarnassus|Mausoleum of Halicarnassus
henry-wives~Name one of Henry VIII's six wives.~history~Anne Boleyn;Catherine of Aragon|Katherine of Aragon~Jane Seymour~Anne of Cleves~Catherine Howard|Katherine Howard;Catherine Parr|Katherine Parr
us-founding-presidents~Name one of the first eight presidents of the United States. A surname is accepted when unambiguous.~history~George Washington|Washington;Thomas Jefferson|Jefferson~John Adams;James Madison|Madison~James Monroe|Monroe;John Quincy Adams|John Q Adams~Andrew Jackson|Jackson;Martin Van Buren|Van Buren
parts-speech~Name one of the eight traditional English parts of speech.~language~Noun;Verb;Adjective~Adverb;Pronoun~Preposition;Conjunction~Interjection
poetic-feet~Name a standard poetic foot of two or three syllables.~literature~Iamb;Trochee~Dactyl;Anapest|Anapaest~Spondee;Pyrrhic~Amphibrach;Amphimacer|Cretic;Tribrach;Bacchius;Antibacchius|Palimbacchius;Molossus
grand-slams~Name one of the four tennis Grand Slam tournaments.~tennis~Wimbledon~US Open|United States Open~French Open|Roland Garros~Australian Open
swim-strokes~Name one of the four strokes in an individual medley.~olympics~Freestyle|Front crawl~Backstroke~Breaststroke~Butterfly
decathlon~Name an event in the men's outdoor decathlon.~olympics~100 metres|100 meters|100m;Long jump;High jump~400 metres|400 meters|400m;Shot put;Discus|Discus throw~110 metre hurdles|110 meter hurdles|110m hurdles;Pole vault~Javelin|Javelin throw;1500 metres|1500 meters|1500m
heptathlon~Name an event in the women's outdoor heptathlon.~olympics~High jump;Long jump~200 metres|200 meters|200m;Shot put~100 metre hurdles|100 meter hurdles|100m hurdles;Javelin|Javelin throw~800 metres|800 meters|800m
mens-gymnastics~Name an apparatus in men's artistic gymnastics.~olympics~Rings|Still rings;Floor|Floor exercise~Vault;Pommel horse~Parallel bars~Horizontal bar|High bar
womens-gymnastics~Name an apparatus in women's artistic gymnastics.~olympics~Floor|Floor exercise~Vault~Balance beam|Beam~Uneven bars
alpine-events~Name one of the five individual Alpine skiing disciplines.~olympics~Slalom;Downhill~Giant slalom~Super-G|Super G~Alpine combined|Combined
cycling-track~Name a track cycling event on the Paris 2024 Olympic programme.~olympics~Sprint;Team sprint~Team pursuit~Keirin;Omnium~Madison
fifa-winners~Name a country that won the men's FIFA World Cup from 1930 through 2022.~fifa~Brazil;Argentina;Germany|West Germany~France~Italy;England~Spain;Uruguay
world-cup-hosts~Name a country that hosted the men's FIFA World Cup from 1930 through 2022.~fifa~Brazil;Germany|West Germany;France;England~Italy;Spain;Mexico;United States|USA|US;South Africa~Argentina;Uruguay;Japan;South Korea|Korea Republic~Switzerland;Sweden;Chile;Russia;Qatar
chess-pieces~Name one of the six types of chess piece.~chess~King;Queen~Rook|Castle~Bishop;Knight~Pawn
chess-world-champions~Name an undisputed or classical-line World Chess Champion from 1886 through 2024. Surnames are accepted.~chess~Bobby Fischer|Fischer;Garry Kasparov|Kasparov;Magnus Carlsen|Carlsen~Anatoly Karpov|Karpov;Viswanathan Anand|Anand;Vladimir Kramnik|Kramnik~Jose Raul Capablanca|Capablanca;Emanuel Lasker|Lasker;Mikhail Tal|Tal;Ding Liren|Ding;Gukesh Dommaraju|Gukesh~Wilhelm Steinitz|Steinitz;Alexander Alekhine|Alekhine;Max Euwe|Euwe;Mikhail Botvinnik|Botvinnik;Vasily Smyslov|Smyslov;Tigran Petrosian|Petrosian;Boris Spassky|Spassky
card-suits~Name one of the four suits in a standard French-suited deck of cards.~games~Hearts|Heart~Spades|Spade~Diamonds|Diamond~Clubs|Club
poker-hands~Name a five-card poker hand category, including a royal flush.~games~Royal flush;Straight flush;Full house~Four of a kind|Quads;Flush;Straight~Three of a kind|Trips|Set;Two pair~One pair|Pair;High card
clue-weapons~Name one of the six weapons in classic Clue or Cluedo.~games~Candlestick;Revolver|Pistol~Rope;Knife|Dagger~Lead pipe|Lead piping~Wrench|Spanner
monopoly-us-railroads~Name one of the four railroads on the classic U.S. Monopoly board.~games~Reading Railroad|Reading~Pennsylvania Railroad|Pennsylvania~B and O Railroad|B&O|B and O|Baltimore and Ohio|Baltimore and Ohio Railroad~Short Line|Short Line Railroad
disney-princesses~Name a member of Disney's official Princess lineup as of January 2025.~disney~Cinderella;Snow White;Ariel;Belle~Aurora;Jasmine;Mulan;Pocahontas~Tiana;Rapunzel;Merida~Moana;Raya
disney-dwarfs~Name one of the seven dwarfs in Disney's Snow White.~disney~Dopey;Grumpy~Sleepy;Happy~Bashful;Sneezy~Doc
starwars-skywalker-films~Name one of the nine Star Wars Skywalker Saga films. Episode numbers are accepted.~starwars~A New Hope|Episode IV|Episode 4;The Empire Strikes Back|Episode V|Episode 5;Return of the Jedi|Episode VI|Episode 6~The Phantom Menace|Episode I|Episode 1;Attack of the Clones|Episode II|Episode 2;Revenge of the Sith|Episode III|Episode 3~The Force Awakens|Episode VII|Episode 7;The Last Jedi|Episode VIII|Episode 8~The Rise of Skywalker|Episode IX|Episode 9
lotr-fellowship~Name a member of the Fellowship of the Ring.~tolkien~Frodo|Frodo Baggins;Gandalf;Aragorn~Legolas;Gimli~Sam|Samwise|Samwise Gamgee;Boromir~Merry|Meriadoc|Meriadoc Brandybuck;Pippin|Peregrin|Peregrin Took
teenage-turtles~Name one of the four Teenage Mutant Ninja Turtles.~games~Leonardo|Leo~Donatello|Donnie|Don~Raphael|Raph~Michelangelo|Mikey
french-mother-sauces~Name one of the five classical French mother sauces.~food~Bechamel|Béchamel|Bechamel sauce;Hollandaise|Hollandaise sauce~Tomato|Sauce tomate|Tomato sauce~Veloute|Velouté|Veloute sauce~Espagnole|Espagnole sauce
true-tea~Name one of the six main processing categories of true tea.~food~Black|Black tea;Green|Green tea~White|White tea~Oolong|Oolong tea~Yellow|Yellow tea;Dark|Fermented|Post-fermented|Dark tea|Fermented tea|Post-fermented tea
french-wine-grapes~Name one of the six traditional red Bordeaux grape varieties.~food~Merlot;Cabernet Sauvignon~Cabernet Franc~Malbec~Petit Verdot;Carmenere|Carménère
classical-orders~Name one of the five classical architectural orders.~art~Doric;Ionic~Corinthian~Tuscan~Composite
printmaking~Name one of the four main traditional printmaking categories.~art~Relief~Intaglio~Planographic|Planography~Stencil
four-seasons~Name one of the four temperate seasons.~geography~Summer~Winter~Spring~Autumn|Fall
solstices-equinoxes~Name one of the two solstices or two equinoxes by its usual Northern Hemisphere seasonal name.~noaa~Summer solstice|June solstice~Winter solstice|December solstice~Spring equinox|Vernal equinox|March equinox~Autumn equinox|Autumnal equinox|Fall equinox|September equinox
compass-eight~Name a cardinal or intercardinal direction on an eight-point compass.~geography~North|N;South|S~East|E;West|W~Northeast|NE;Northwest|NW~Southeast|SE;Southwest|SW
rainbow-colours~Name one of the seven traditional rainbow colors.~chemistry~Red;Blue;Green~Yellow;Orange~Violet~Indigo
greek-vowels~Name a vowel letter of the Greek alphabet.~language~Alpha|α;Epsilon|ε~Iota|ι;Omicron|ο~Eta|η;Upsilon|υ~Omega|ω
us-coins~Name one of the six standard U.S. circulating coin denominations as of January 2025. Use its name.~usmint~Penny|Cent;Nickel~Dime;Quarter~Half dollar~Dollar
`
  .trim()
  .split("\n");

export const additionalRareCategories = rows.map((line) => {
  // Tildes delimit columns; semicolons separate answers; pipes add aliases.
  const fields = line.split("~");
  const [id, prompt, source, ...bands] = fields;
  return {
    id,
    prompt,
    source: sources[source],
    bands: bands as [string, string, string, string],
  };
});
