import type { WordGroup } from "./groups.js";

function parseGroups(rows: string): WordGroup[] {
  return rows
    .trim()
    .split("\n")
    .map((row) => {
      const [name, words] = row.split("|");
      return { name, words: words.split(";") };
    });
}

// Reviewed as complete quartets. Do not select from the legacy bank by category
// name: names can repeat, and one unfamiliar fourth word spoils an easy opener.
export const openingGroups = parseGroups(`
Planets closest to the Sun|MERCURY;VENUS;EARTH;MARS
Cardinal directions|NORTH;EAST;SOUTH;WEST
Chess pieces|KING;QUEEN;ROOK;BISHOP
Types of pasta|SPAGHETTI;MACARONI;PENNE;LASAGNA
String instruments|VIOLIN;GUITAR;CELLO;HARP
Brass instruments|TRUMPET;TROMBONE;TUBA;FRENCH HORN
Parts of a tree|ROOT;TRUNK;BRANCH;LEAF
Parts of a book|COVER;SPINE;PAGE;INDEX
Things in a sewing kit|NEEDLE;THREAD;SCISSORS;PINS
Things used to paint|BRUSH;EASEL;PALETTE;CANVAS
Sports played with a ball|SOCCER;TENNIS;GOLF;RUGBY
Eating utensils|FORK;KNIFE;SPOON;CHOPSTICKS
Citrus fruits|LEMON;LIME;ORANGE;GRAPEFRUIT
Stone fruits|PEACH;PLUM;APRICOT;CHERRY
Types of nut|ALMOND;CASHEW;PECAN;WALNUT
Types of footwear|BOOT;SANDAL;SNEAKER;SLIPPER
Clothing fasteners|BUTTON;ZIPPER;BUCKLE;SNAP
Units of time|SECOND;MINUTE;HOUR;WEEK
Units of distance|INCH;FOOT;YARD;MILE
Kitchen appliances|TOASTER;BLENDER;OVEN;KETTLE
Common web browsers|CHROME;FIREFOX;SAFARI;EDGE
Ways to cook an egg|POACH;SCRAMBLE;FRY;BOIL
Classical elements|AIR;WATER;FIRE;EARTH
Types of dance|WALTZ;TANGO;SALSA;BALLET
Dog breeds|BEAGLE;POODLE;COLLIE;BOXER
Types of hat|CAP;FEDORA;BEANIE;BERET
Ocean names|ATLANTIC;PACIFIC;INDIAN;ARCTIC
Mountain ranges|ANDES;ALPS;HIMALAYAS;ROCKIES
Currencies|YEN;EURO;RUPEE;PESO
Units of data storage|BIT;BYTE;KILOBYTE;MEGABYTE
States of matter|SOLID;LIQUID;GAS;PLASMA
Gemstones|RUBY;SAPPHIRE;EMERALD;DIAMOND
Types of precipitation|RAIN;SNOW;SLEET;HAIL
Human senses|VISION;HEARING;TASTE;SMELL
Edible roots|CARROT;PARSNIP;TURNIP;RADISH
Cereal grains|WHEAT;BARLEY;OATS;RYE
Garden flowers|TULIP;DAFFODIL;DAISY;ROSE
Big cats|LION;TIGER;LEOPARD;JAGUAR
Snakes|COBRA;PYTHON;VIPER;BOA
Amphibians|FROG;TOAD;NEWT;SALAMANDER
Animal sounds|BLEAT;NEIGH;MOO;QUACK
Ice cream flavors|VANILLA;CHOCOLATE;STRAWBERRY;MINT
Baking tools|WHISK;SPATULA;ROLLING PIN;MIXING BOWL
Coffee drinks|ESPRESSO;CAPPUCCINO;LATTE;MOCHA
Soft drinks|COLA;LEMONADE;ROOT BEER;GINGER ALE
Fabrics|DENIM;CORDUROY;TWEED;FLANNEL
Natural fibers|COTTON;LINEN;WOOL;SILK
Types of bag|BACKPACK;HANDBAG;TOTE;DUFFEL
Window coverings|CURTAIN;BLIND;SHUTTER;SHADE
Cleaning supplies|DETERGENT;BLEACH;DISINFECTANT;SOAP
Soap scents|LAVENDER;LEMON;ROSE;COCONUT
`);
export const openingCategoryNames = new Set(openingGroups.map((g) => g.name));

// Each trio rises gently: a familiar meaning, a shared phrase, then a connection
// across different senses. Keep them together and in order; their overlapping
// associations are deliberate. The opening category is selected separately.
export const groupChallenges: WordGroup[][] = `
Quiet|MUM;MUTE;SILENT;STILL
___ life|AFTER;NIGHT;SHELF;WILD
Things that can be drawn|CURTAIN;BATH;CARD;PICTURE

Leave, informally|BAIL;LEAVE;SPLIT;WALK
___ break|DAY;HEART;JAIL;NEWS
Things with a head|NAIL;CABBAGE;MATCH;DRUM

Take by force|GRAB;SEIZE;SNATCH;STEAL
___ check|BLANK;RAIN;REALITY;SPELL
Things that can be pitched|TENT;BALL;IDEA;VOICE

Hold back|ARREST;CHECK;CURB;STEM
___ paper|CREPE;GRAPH;TISSUE;WALL
Things with teeth|COMB;SAW;GEAR;ZIPPER

Give in|BUCKLE;CAVE;FOLD;YIELD
___ belt|ASTEROID;CONVEYOR;RUST;TOOL
Things that can be cast|SPELL;VOTE;NET;ROLE

Make a mistake|BLUNDER;GOOF;SLIP;STUMBLE
___ tree|FAMILY;PALM;SHOE;TEA
Things that can be struck|MATCH;BELL;DEAL;CHORD

Very small|LITTLE;MINIATURE;MINUTE;TINY
___ roll|BARREL;DRUM;HONOR;PAY
Things with a face|CLOCK;DIE;CLIFF;COIN

Angry|CROSS;IRATE;MAD;SORE
___ print|BLUE;FINE;FOOT;NEWS
Things that can be cracked|EGG;CODE;JOKE;NUT

Ways to look|GAZE;GLANCE;PEEK;STARE
___ board|CLIP;CUP;DASH;SKATE
Things with a spine|BOOK;CACTUS;HEDGEHOG;PERSON

Praise|APPLAUD;COMMEND;HAIL;SALUTE
___ way|BROAD;FAIR;HALL;HIGH
Things with a neck|BOTTLE;GUITAR;SHIRT;GIRAFFE

Break into pieces|CRACK;CRUMBLE;SHATTER;SPLINTER
___ light|FLASH;FLOOD;SPOT;STREET
Body parts that are also verbs|BACK;ELBOW;SHOULDER;THUMB

Move quickly|DASH;HURRY;RACE;SPRINT
___ ache|BELLY;EAR;HEART;TOOTH
Things with a ring|SATURN;TREE;PHONE;BOXING
`
  .trim()
  .split("\n\n")
  .map(parseGroups);
