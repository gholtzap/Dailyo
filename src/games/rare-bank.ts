import type { RareAnswer, RareCategory } from "./rare-data.js";

export type ConsumerCategory = RareCategory & {
  group: "everyday" | "nature" | "entertainment" | "wildcard";
  topic: string;
};
const dictionary = {
  name: "Word reference · Cambridge Dictionary",
  url: "https://dictionary.cambridge.org/dictionary/english/",
};
const animals = {
  name: "Animal reference · San Diego Zoo",
  url: "https://animals.sandiegozoo.org/animals",
};
const plants = {
  name: "Plant reference · Kew",
  url: "https://powo.science.kew.org/",
};
function question(
  id: string,
  group: ConsumerCategory["group"],
  topic: string,
  prompt: string,
  bands: [string, string, string, string],
  source = dictionary,
): ConsumerCategory {
  return {
    id,
    group,
    topic,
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
// Original editorial answer sets, not exhaustive dictionary exports. Each band
// rewards an overlooked, recognizable answer; scores are not survey percentages.
// Keep this edition immutable once issued. Publish later revisions separately.
export const rareConsumerCategories: ConsumerCategory[] = [
  question(
    "kitchen-tools",
    "everyday",
    "kitchen",
    "Name a kitchen tool or appliance.",
    [
      "Spoon;Fork;Knife;Pan|Frying pan|Skillet;Pot|Saucepan;Oven;Microwave;Toaster;Kettle;Blender;Whisk;Spatula;Refrigerator|Fridge",
      "Peeler|Vegetable peeler;Grater|Cheese grater;Colander;Rolling pin;Can opener|Tin opener;Tongs;Ladle;Measuring cup;Cutting board|Chopping board;Scissors|Kitchen scissors|Kitchen shears;Mixer|Stand mixer|Hand mixer;Food processor;Dishwasher;Rice cooker;Air fryer",
      "Sieve|Strainer;Mortar and pestle|Pestle and mortar;Garlic press;Corkscrew;Pastry brush;Potato masher;Pizza cutter;Salad spinner;Juicer;Waffle iron|Waffle maker;Slow cooker|Crockpot;Pressure cooker;Coffee maker|Coffee machine;Kitchen scale|Kitchen scales;Thermometer|Meat thermometer",
      "Melon baller;Apple corer;Cherry pitter;Zester;Mandoline;Basting syringe|Turkey baster|Baster;Dough scraper|Bench scraper;Ricer|Potato ricer;Egg slicer;Nutcracker;Pasta machine|Pasta maker;Tagine;Wok;Steamer|Bamboo steamer;Sushi mat;Ice cream maker;Fondue pot;Bread maker|Bread machine;Piping bag;Pudding basin",
    ],
  ),
  question(
    "cooking-methods",
    "everyday",
    "kitchen",
    "Name a way of cooking food.",
    [
      "Boiling|Boil;Frying|Fry;Baking|Bake;Roasting|Roast;Grilling|Grill;Steaming|Steam;Microwaving|Microwave;Barbecuing|Barbecue|BBQ",
      "Stir-frying|Stir fry;Deep-frying|Deep fry;Poaching|Poach;Simmering|Simmer;Toasting|Toast;Broiling|Broil;Slow cooking|Slow cook;Pressure cooking|Pressure cook",
      "Braising|Braise;Stewing|Stew;Sauteing|Sautéing|Saute|Sauté;Searing|Sear;Blanching|Blanch;Air frying|Air fry;Smoking|Smoke;Pan-frying|Pan fry;Caramelizing|Caramelising|Caramelize|Caramelise",
      "Flambéing|Flambeing|Flambé|Flambe;Sous vide;Confit;Coddling|Coddle;Parboiling|Parboil;Griddling|Griddle;Chargrilling|Chargrill;Spit-roasting|Spit roast|Rotisserie;En papillote;Scalding|Scald",
    ],
  ),
  question("pasta", "everyday", "kitchen", "Name a type of pasta.", [
    "Spaghetti;Penne;Macaroni;Lasagne|Lasagna;Ravioli;Fusilli;Tagliatelle;Linguine",
    "Farfalle|Bow tie pasta|Bow ties;Rigatoni;Fettuccine|Fettucine;Tortellini;Cannelloni;Orzo;Vermicelli;Conchiglie|Shell pasta|Pasta shells",
    "Pappardelle;Bucatini;Orecchiette;Ziti;Manicotti;Angel hair|Capellini;Rotini;Cavatappi;Ditalini;Gnocchi",
    "Mafaldine;Strozzapreti;Radiatori;Gemelli;Cavatelli;Trofie;Paccheri;Anelli|Anellini;Acini di pepe;Campanelle;Rotelle|Wagon wheel pasta;Fregola;Pici;Tortelloni;Agnolotti;Casarecce",
  ]),
  question("fruit", "everyday", "kitchen", "Name a fruit people eat.", [
    "Apple;Banana;Orange;Grape;Strawberry;Pear;Peach;Pineapple;Mango;Watermelon;Lemon;Cherry",
    "Plum;Apricot;Kiwi|Kiwifruit;Lime;Grapefruit;Raspberry;Blueberry;Blackberry;Coconut;Melon;Cantaloupe;Nectarine;Tangerine;Mandarin|Mandarin orange;Avocado;Tomato",
    "Pomegranate;Passion fruit;Lychee|Litchi;Fig;Date;Guava;Papaya|Pawpaw;Dragon fruit|Pitaya;Cranberry;Gooseberry;Blackcurrant;Redcurrant;Clementine;Honeydew|Honeydew melon",
    "Persimmon;Quince;Star fruit|Carambola;Rambutan;Durian;Jackfruit;Breadfruit;Kumquat;Pomelo;Mulberry;Loganberry;Boysenberry;Loquat;Soursop;Mangosteen;Ugli fruit;Plantain;Tamarind;Physalis|Cape gooseberry;Salak|Snake fruit;Olive;Cucumber;Bell pepper|Pepper|Capsicum;Eggplant|Aubergine;Zucchini|Courgette;Pumpkin;Squash;Okra",
  ]),
  question(
    "vegetables",
    "everyday",
    "kitchen",
    "Name a vegetable used in cooking.",
    [
      "Carrot;Potato;Onion;Broccoli;Pea;Spinach;Cabbage;Tomato;Pepper|Bell pepper|Capsicum;Corn|Sweetcorn;Bean|Green bean;Cauliflower",
      "Leek;Celery;Garlic;Mushroom;Eggplant|Aubergine;Zucchini|Courgette;Pumpkin;Sweet potato;Asparagus;Beetroot|Beet;Turnip;Brussels sprout|Brussel sprout;Kale;Cucumber",
      "Parsnip;Radish;Artichoke;Fennel;Okra|Lady finger|Ladies fingers;Bok choy|Pak choi;Chard|Swiss chard;Rutabaga|Swede;Butternut squash;Lentil;Chickpea|Garbanzo bean;Shallot",
      "Celeriac|Celery root;Kohlrabi;Romanesco;Salsify;Daikon;Water chestnut;Bamboo shoot;Lotus root;Cassava|Yuca;Taro;Yam;Jicama;Edamame;Watercress;Endive;Radicchio;Chicory;Runner bean;Broad bean|Fava bean;Snow pea|Mangetout",
    ],
  ),
  question(
    "seasonings",
    "everyday",
    "kitchen",
    "Name an herb, spice or seasoning.",
    [
      "Salt;Pepper|Black pepper;Sugar;Basil;Cinnamon;Garlic;Ginger;Oregano;Parsley;Mint;Chili|Chilli|Chili pepper|Chilli pepper",
      "Rosemary;Thyme;Cumin;Paprika;Turmeric;Nutmeg;Clove;Coriander|Cilantro;Sage;Dill;Bay leaf|Bay leaves;Chives;Soy sauce;Vinegar;Hot sauce;Garlic powder;Onion powder;Chili flakes|Chilli flakes",
      "Cardamom;Saffron;Fennel;Tarragon;Star anise;Allspice;Cayenne|Cayenne pepper;Vanilla;Mustard|Mustard seed;Caraway;Fenugreek;Marjoram;Curry powder;Garam masala;Fish sauce;Lemon juice;Worcestershire sauce|Worcester sauce",
      "Sumac;Asafoetida|Hing;Mace;Szechuan pepper|Sichuan pepper;Lovage;Chervil;Lemongrass;Galangal;Juniper|Juniper berry;Annatto;Savoury|Savory;Lemon verbena;Sorrel;Anise|Aniseed;Nigella|Nigella seed;Curry leaf|Curry leaves;Za’atar|Za atar;Harissa;Dukkah;Ras el hanout;Old Bay;Barbecue rub|BBQ rub",
    ],
  ),
  question("furniture", "everyday", "home", "Name a piece of furniture.", [
    "Chair;Table;Bed;Sofa|Couch|Settee;Desk;Wardrobe|Closet;Bookcase|Bookshelf;Stool;Armchair;Dresser|Chest of drawers",
    "Bench;Nightstand|Bedside table;Coffee table;Dining table;Cabinet;Cupboard;Bunk bed;Cot|Crib;Recliner;Rocking chair;Futon;Ottoman|Footstool",
    "Chaise longue|Chaise lounge;Sideboard;Dressing table|Vanity;Bureau;Daybed;Beanbag|Bean bag;Shoe rack;Coat stand|Coat rack;Kitchen island;TV stand|Television stand",
    "Welsh dresser;Nest of tables|Nesting tables;Four-poster bed|Four poster;Rolltop desk;Settle;Armoire;Hutch;Chiffonier;Trundle bed;Divan;Writing desk|Writing table;Console table;Credenza;Pouffe|Pouf;Hall tree;Windsor chair",
  ]),
  question(
    "bathroom",
    "everyday",
    "home",
    "Name something kept in a bathroom.",
    [
      "Toothbrush;Toothpaste;Soap;Towel;Toilet paper|Toilet roll|Loo roll;Shampoo;Conditioner;Mirror;Shower;Bath|Bathtub;Toilet|Loo;Sink|Washbasin;Tap|Faucet",
      "Razor;Hairbrush;Comb;Dental floss|Floss;Mouthwash;Deodorant;Sponge;Bath mat;Shower curtain;Hair dryer|Hairdryer|Blow dryer;Toilet brush;Cotton bud|Q tip|Cotton swab;Cotton wool|Cotton ball",
      "Nail clipper|Nail clippers;Tweezers;Loofah|Luffa;Plunger;Shaving cream|Shaving foam;Face wash|Cleanser;Moisturizer|Moisturiser;Perfume;Bubble bath;Bath bomb;Sanitary pad|Pad;Tampon;Menstrual cup;Scales|Bathroom scales",
      "Pumice stone;Shower cap;Soap dish;Toothbrush holder;Squeegee;Tongue scraper;Denture cleaner;Denture|False teeth;Bidet;Hot water bottle;Foot file;Bath pillow;Shaving brush;Flannel|Washcloth;Bath salt;Epsom salt;Shower gel|Body wash;Contact lens case",
    ],
  ),
  question(
    "clothing",
    "everyday",
    "home",
    "Name an item of clothing or footwear.",
    [
      "Shirt;T-shirt|Tee shirt|Tee;Jeans;Trousers|Pants;Dress;Skirt;Sock;Shoe;Coat;Jacket;Hat;Sweater|Jumper;Shorts",
      "Hoodie|Hooded sweatshirt;Cardigan;Scarf;Glove;Boot;Sandal;Slipper;Sneaker|Trainer;Suit;Blouse;Vest|Waistcoat;Underwear|Underpants;Bra|Brassiere;Pajamas|Pyjamas;Tie|Necktie;Belt",
      "Dungarees|Overalls;Jumpsuit;Leggings;Tights|Pantyhose;Dressing gown|Bathrobe|Robe;Poncho;Raincoat|Mac|Mackintosh;Wellington boots|Wellingtons|Wellies|Welly boots|Gumboots;Swimsuit|Swimming costume|Bathing suit;Bikini;Beret;Turban;Sari|Saree;Kimono;Kilt",
      "Cummerbund;Cravat;Spats;Galoshes;Balaclava;Camisole;Petticoat;Bolero;Kaftan|Caftan;Espadrille;Clog;Gilet;Anorak;Parka;Apron;Wetsuit;Mittens|Mitten;Leotard;Tutu;Sarong;Hijab;Dirndl;Bow tie",
    ],
  ),
  question(
    "cleaning",
    "everyday",
    "home",
    "Name something used to clean a home.",
    [
      "Vacuum cleaner|Vacuum|Hoover;Broom;Mop;Bucket;Sponge;Duster;Cloth|Cleaning cloth;Bleach;Soap;Water;Detergent",
      "Dustpan;Brush|Scrubbing brush;Washing up liquid|Dish soap|Dishwashing liquid;Window cleaner|Glass cleaner;Disinfectant;Washing machine;Dishwasher;Rubber gloves|Cleaning gloves;Paper towel|Kitchen roll;Feather duster",
      "Squeegee;Steam cleaner|Steam mop;Carpet cleaner;Furniture polish;Baking soda|Bicarbonate of soda;Vinegar;Toilet cleaner;Drain cleaner;Scouring pad|Scourer;Lint roller;Pressure washer|Power washer",
      "Microfiber cloth|Microfibre cloth;Chamois;Soda crystals|Washing soda;Descaler|Limescale remover;Oven cleaner;Grout brush;Bottle brush;Cobweb brush;Dusting wand;Robot vacuum|Robot hoover|Roomba;Carpet sweeper;Scrubbing machine;Toilet brush;Shoe brush;Toothbrush;Lemon",
    ],
  ),
  question("stationery", "everyday", "home", "Name an item of stationery.", [
    "Pen;Pencil;Paper;Notebook|Notepad;Eraser|Rubber;Ruler;Scissors;Glue|Glue stick;Stapler;Envelope",
    "Paper clip;Highlighter;Marker|Marker pen|Felt tip;Pencil sharpener|Sharpener;Sticky note|Post it;Folder;Binder|Ring binder;Tape|Sticky tape|Sellotape;Calculator;Staple;Crayon;Ballpoint pen|Biro",
    "Fountain pen;Correction fluid|White out|Tipp ex;Hole punch;Protractor;Compass|Drawing compass;Index card|Record card;Drawing pin|Thumbtack;Clipboard;Rubber band|Elastic band;Pencil case;Diary|Planner;Stamp|Postage stamp",
    "Blotting paper;Sealing wax;Letter opener|Paper knife;Ink cartridge;Carbon paper;Tracing paper;Graph paper;Bulldog clip|Binder clip;Washi tape;Calligraphy pen;Quill;Set square;Mechanical pencil|Propelling pencil;Parchment;Paperweight;Desk tidy;Ink bottle;Label",
  ]),
  question(
    "hotel-room",
    "everyday",
    "home",
    "Name something you might find in a hotel room.",
    [
      "Bed;Pillow;Towel;Television|TV;Mirror;Shower;Toilet;Soap;Lamp;Chair;Desk;Wardrobe|Closet",
      "Kettle;Hair dryer|Hairdryer;Telephone|Phone;Curtain;Safe;Minibar|Mini bar;Bathrobe|Dressing gown;Slipper;Shampoo;Conditioner;Hanger|Coat hanger;Bedside table|Nightstand;Air conditioner|Air conditioning",
      "Shower cap;Iron;Ironing board;Coffee maker|Coffee machine;Room service menu|Menu;Ice bucket;Glass;Cup|Mug;Bible;Alarm clock;Luggage rack;Bath mat;Bath|Bathtub;Tissue|Tissue box",
      "Sewing kit;Shoe horn|Shoehorn;Laundry bag;Do not disturb sign;Trouser press;Shoe polish;Bottle opener;Notepad|Writing pad;Pen;Stationery;Vanity kit;Dental kit;Shaving kit;Door chain;Peephole;Key card|Room key;Fire escape plan;Welcome chocolate|Chocolate;Mini fridge|Refrigerator|Fridge",
    ],
  ),
  question(
    "transport",
    "everyday",
    "out-and-about",
    "Name a form of transport.",
    [
      "Car;Bus;Train;Bicycle|Bike;Airplane|Aeroplane|Plane;Boat;Taxi|Cab;Motorcycle|Motorbike;Walking|Walk;Truck|Lorry",
      "Tram|Streetcar;Ferry;Helicopter;Scooter;Subway|Metro|Underground|Tube;Van;Skateboard;Roller skates|Roller skating;Horse;Coach;Sailboat|Sailing boat|Yacht;Canoe",
      "Kayak;Gondola;Rickshaw;Tuk tuk|Auto rickshaw;Cable car;Hot air balloon|Balloon;Monorail;Hovercraft;Snowmobile;Sled|Sledge;Jet ski|Personal watercraft;Wheelchair",
      "Unicycle;Funicular;Pedalo|Paddle boat|Pedal boat;Hydrofoil;Catamaran;Zeppelin|Airship|Blimp;Pogo stick;Segway;Dog sled;Horse and carriage|Carriage;Hang glider;Paraglider;Chairlift|Ski lift;Skis|Skiing;Submarine;Space shuttle|Spaceship;Camel;Donkey;Elephant;Tractor",
    ],
  ),
  question("jobs", "everyday", "out-and-about", "Name a job someone can do.", [
    "Teacher;Doctor;Nurse;Police officer|Policeman|Policewoman|Cop;Firefighter|Fireman;Chef|Cook;Farmer;Builder|Construction worker;Driver;Waiter|Waitress|Server;Shop assistant|Retail assistant;Cleaner",
    "Dentist;Vet|Veterinarian;Plumber;Electrician;Accountant;Lawyer|Attorney;Engineer;Pilot;Baker;Mechanic;Hairdresser|Barber;Artist;Musician;Actor|Actress;Writer|Author;Scientist;Receptionist;Librarian",
    "Architect;Paramedic;Midwife;Carpenter;Welder;Photographer;Journalist;Translator;Interpreter;Optician|Optometrist;Pharmacist|Chemist;Physiotherapist|Physical therapist;Gardener|Landscaper;Florist;Butcher;Postman|Postal worker|Mail carrier;Tailor;Seamstress;Programmer|Software developer;Bus driver",
    "Locksmith;Watchmaker|Horologist;Luthier;Chimney sweep;Piano tuner;Farrier;Beekeeper|Apiarist;Tree surgeon|Arborist;Foley artist;Sign painter|Signwriter;Taxidermist;Cartographer;Archivist;Conservator;Embalmer;Undertaker|Funeral director;Sommelier;Steeplejack;Cooper;Milliner;Glazier;Bookbinder;Blacksmith;Stonemason;Cobbler|Shoemaker;Stunt performer|Stuntman;Court stenographer|Court reporter;Auctioneer",
  ]),
  question("shops", "everyday", "out-and-about", "Name a type of shop.", [
    "Supermarket;Bakery|Baker;Bookshop|Bookstore;Clothes shop|Clothing store;Toy shop|Toy store;Shoe shop|Shoe store;Pharmacy|Chemist;Butcher|Butcher shop;Florist|Flower shop;Grocery store|Grocer",
    "Hardware store|Hardware shop;Pet shop|Pet store;Jeweller|Jeweler|Jewelry store|Jewellery shop;Gift shop;Convenience store|Corner shop;Department store;Furniture shop|Furniture store;Sports shop|Sporting goods store;Music shop|Music store;Sweet shop|Candy store;Newsagent",
    "Greengrocer|Fruit and vegetable shop;Fishmonger|Fish shop;Delicatessen|Deli;Charity shop|Thrift store;Antique shop|Antique store;Garden centre|Garden center;Record shop|Record store;Stationery shop|Stationery store;Fabric shop|Fabric store;Electronics shop|Electronics store;Bicycle shop|Bike shop;Optician",
    "Haberdashery;Chandlery|Chandler;Ironmonger;Milliner|Hat shop;Tack shop|Saddlery;Model shop;Comic shop|Comic book store;Tea shop;Cheesemonger|Cheese shop;Wine shop|Wine merchant;Tobacconist;Second hand bookshop|Used bookstore;Aquarium shop;Yarn shop|Wool shop;Costume shop|Fancy dress shop;Pawnbroker|Pawn shop;Luggage shop;Kitchenware shop",
  ]),
  question(
    "garden-tools",
    "everyday",
    "out-and-about",
    "Name a gardening tool or piece of equipment.",
    [
      "Spade;Shovel;Rake;Hose|Garden hose;Watering can;Lawn mower|Lawnmower;Glove|Gardening gloves;Wheelbarrow;Trowel;Bucket",
      "Secateurs|Pruning shears|Pruners;Hoe;Garden fork|Fork;Hedge trimmer;Shears|Hedge shears;Strimmer|String trimmer|Weed whacker|Weed eater;Leaf blower;Sprinkler;Compost bin;Plant pot|Flowerpot|Pot",
      "Lopper|Loppers;Pruning saw;Kneeling pad|Kneeler;Garden cart;Dibber|Dibble;Hand fork;Bulb planter;Seed tray;Propagator;Greenhouse;Sieve|Soil sieve",
      "Scarifier;Lawn aerator|Aerator;Edging iron|Edger|Lawn edger;Grafting knife;Budding knife;Soil thermometer;Moisture meter;Root saw;Weeding knife|Hori hori;Garden roller|Lawn roller;Broadcast spreader|Seed spreader;Potting bench;Cold frame;Scythe;Sickle;Tree stake|Plant stake;Trellis;Garden twine|Twine",
    ],
  ),
  question("sports", "everyday", "out-and-about", "Name a sport.", [
    "Football|Soccer;Basketball;Tennis;Swimming;Baseball;Golf;Rugby;Cricket;Volleyball;Running;American football;Hockey",
    "Badminton;Table tennis|Ping pong;Boxing;Cycling;Skiing;Skating|Ice skating;Gymnastics;Athletics|Track and field;Wrestling;Surfing;Rowing;Diving;Netball;Softball",
    "Fencing;Archery;Squash;Lacrosse;Handball;Water polo;Curling;Bobsleigh|Bobsled;Weightlifting;Judo;Karate;Taekwondo;Triathlon;Marathon;Sailing;Climbing|Rock climbing;Skateboarding;Snowboarding",
    "Sepak takraw;Hurling;Kabaddi;Pelota;Korfball;Boccia;Petanque|Pétanque;Croquet;Polo;Skeleton;Luge;Biathlon;Orienteering;Ultimate|Ultimate frisbee;Pickleball;Padel;Rounders;Darts;Snooker;Bowls|Lawn bowls;Billiards;Equestrian|Horse riding;Canoeing;Kayaking;Discus;Shot put;Javelin;High jump;Long jump;Pole vault",
  ]),
  question(
    "travel-bag",
    "everyday",
    "out-and-about",
    "Name something people pack for a trip.",
    [
      "Clothes|Clothing;Toothbrush;Toothpaste;Phone|Mobile phone|Cell phone;Charger|Phone charger;Passport;Shoe;Sock;Underwear;Money|Cash;Ticket",
      "Sunscreen|Sun cream|Sunblock;Sunglasses;Book;Camera;Towel;Swimsuit|Swimming costume;Shampoo;Soap;Deodorant;Hairbrush;Comb;Pajamas|Pyjamas;Hat;Jacket;Water bottle",
      "Travel adapter|Plug adapter|Power adapter;Earplug|Ear plugs;Eye mask|Sleep mask;Neck pillow|Travel pillow;First aid kit;Medicine|Medication;Umbrella;Raincoat;Map;Guidebook;Headphones|Earphones;Power bank|Portable charger;Snack;Notebook|Notepad;Pen",
      "Sewing kit;Laundry bag;Packing cube;Luggage scale;Mosquito net;Insect repellent|Bug spray;Binoculars;Travel iron;Collapsible cup;Dry bag;Passport cover;Cable organizer|Cable organiser;Compression sock;Money belt;Scarf;Torch|Flashlight;Wet wipe|Wipe;Hand sanitizer|Hand sanitiser;Lip balm;Nail clipper|Nail clippers;Dental floss|Floss;Reusable bag|Tote bag",
    ],
  ),
  question("hobbies", "everyday", "leisure", "Name a hobby.", [
    "Reading;Cooking;Gardening;Walking;Listening to music|Music;Watching television|Watching TV|TV|Television|Netflix;Watching films|Watching movies|Movies;Travelling|Traveling|Travel;Collecting;Football|Soccer;Tennis;Golf;Basketball;Drawing comics;Playing drums|Drumming;Playing violin|Violin;Crossword|Crosswords;Sudoku;Painting miniatures;Painting;Drawing;Gaming|Video games|Playing video games;Fishing;Knitting;Photography;Swimming;Dancing;Singing",
    "Baking;Hiking;Cycling;Running;Sewing;Crochet|Crocheting;Chess;Writing;Camping;Birdwatching|Bird watching;Pottery;Yoga;Woodworking;Playing guitar|Guitar;Playing piano|Piano;Puzzles|Jigsaw puzzles",
    "Origami;Embroidery;Quilting;Calligraphy;Scrapbooking;Model making|Model building;Geocaching;Rock climbing;Kayaking;Sailing;Stamp collecting;Coin collecting;Astronomy|Stargazing;Flower arranging;Home brewing|Homebrewing",
    "Bookbinding;Whittling;Lacemaking;Felting|Needle felting;Macrame|Macramé;Marquetry;Metal detecting;Magnet fishing;Letterboxing;Lino printing|Linocut;Glassblowing;Leatherworking;Soap making;Candle making;Bonsai;Terrarium building|Making terrariums;Mushroom growing;Foraging;Kite flying;Juggling;Lockpicking|Lock picking",
  ]),
  question(
    "collections",
    "everyday",
    "leisure",
    "Name something people collect as a hobby.",
    [
      "Stamp;Coin;Book;Trading card|Collectible card|Pokemon card|Pokémon card|Baseball card;Postcard;Toy;Rock|Stone;Shell|Seashell;Record|Vinyl|Vinyl record;Comic|Comic book",
      "Snow globe;Fridge magnet|Magnet;Badge|Pin|Enamel pin;Keyring|Keychain;Doll;Action figure;Model car|Toy car;Car;Bottle cap;Watch;Shoe|Sneaker|Trainer;Perfume;Art|Painting;Mug;Spoon",
      "Thimble;Fountain pen;Matchbox;Beer mat|Coaster;Ticket;Banknote|Paper money;Button;Marble;Fossil;Mineral;Crystal;Autograph;Football shirt|Soccer jersey;Teapot;Tea cup|Teacup",
      "Sugar packet;Pez dispenser;Hotel key card;Do not disturb sign;Bookmark;Typewriter;Camera;Pocket knife|Penknife;Corkscrew;Lighter;Fishing lure;Playing card|Deck of cards;Dice|Die;Nutcracker;Paperweight;Bell;Vintage radio|Radio;Brooch;Cufflink;Lunchbox;Eraser|Rubber;Christmas ornament|Bauble;Decorative plate|Plate",
    ],
  ),
  question(
    "craft-materials",
    "everyday",
    "leisure",
    "Name a material used in arts and crafts.",
    [
      "Paper;Paint;Glue;Card|Cardboard;Clay;Wood;Fabric|Cloth;Yarn|Wool;String;Glitter;Bead;Metal;Plastic;Glass;Water;Acrylic",
      "Felt;Ribbon;Button;Wire;Foil|Aluminium foil|Aluminum foil;Tissue paper;Crepe paper|Crêpe paper;Pipe cleaner|Chenille stem;Sequin;Feather;Cotton;Leather;Plaster;Wax",
      "Modelling dough|Modeling dough|Play dough|Play doh;Polymer clay;Resin|Epoxy resin;Cork;Balsa wood;Papier-mâché|Paper mache;Raffia;Jute;Hessian|Burlap;Twine;Elastic;Lace;Sand;Shell|Seashell",
      "Fusible interfacing|Interfacing;Washi tape;Shrink plastic;Jesmonite;Gesso;Gold leaf;Silver leaf;Charcoal;Pastel;Ink;Tulle;Organza;Velvet;Bamboo;Rattan;Mosaic tile|Tile;Dried flower;Pompom|Pom pom;Craft foam|Foam sheet;Copper;Brass;Aluminum|Aluminium;Steel;Tin;Iron;Silk;Satin;Denim;Thread;Embroidery floss;Poster paint|Tempera;Watercolor|Watercolour;Oil paint;Acrylic paint;Lollipop stick|Popsicle stick;Cellophane",
    ],
  ),
  question("toys", "everyday", "leisure", "Name a toy.", [
    "Doll;Teddy bear|Teddy;Stuffed animal|Soft toy|Stuffed toy|Plushie;Board game;Toy dinosaur;Toy gun;Ball;Toy car;Lego|Building bricks|Building blocks;Yo yo|Yoyo;Kite;Puzzle|Jigsaw puzzle;Train set|Toy train;Action figure;Toy digger;Toy farm;Toy helicopter",
    "Spinning top|Top;Marble;Skipping rope|Jump rope;Hula hoop;Toy soldier;Dollhouse|Dolls house;Play dough|Play doh|Modelling dough;Rubik’s cube|Rubik cube;Water pistol|Water gun;Frisbee|Flying disc;Toy robot;Rocking horse;Toy truck;Toy airplane|Toy aeroplane",
    "Slinky;Kaleidoscope;Jack in the box;Etch a sketch;Diabolo;Juggling ball;Finger puppet;Hand puppet|Puppet;Toy drum;Toy piano;Toy boat;Wind up toy;Spinning wheel toy|Pinwheel;Rattle;Shape sorter;Toy kitchen",
    "Cup and ball|Kendama;Jacob’s ladder|Jacobs ladder;Thaumatrope;Zoetrope;Magic lantern;Spirograph;Newton’s cradle|Newton cradle;Pogo stick;Space hopper|Hopper ball;Fidget spinner;Fidget cube;Pop it;Magnetic tiles;Meccano|Erector set;Model railway|Model railroad;Toy telescope;Toy microscope;Toy cash register;Tiddlywinks;Jacks;Wooden animal;Handmade doll;Bubbles|Bubble wand",
  ]),
  question(
    "wheels",
    "everyday",
    "leisure",
    "Name something with a wheel or wheels.",
    [
      "Car;Bicycle|Bike;Bus;Truck|Lorry;Train;Motorcycle|Motorbike;Scooter;Skateboard;Wheelchair;Tractor;Taxi|Cab",
      "Shopping cart|Shopping trolley;Suitcase|Rolling suitcase;Wheelbarrow;Roller skate;Pram|Stroller|Pushchair|Buggy;Office chair|Desk chair;Van;Toy car;Unicycle;Tricycle;Golf cart|Golf buggy;Ambulance;Fire engine|Fire truck",
      "Pizza cutter;Ferris wheel|Big wheel;Potter’s wheel|Pottery wheel;Spinning wheel;Sewing machine;Lawn mower|Lawnmower;Hand truck|Sack truck|Dolly;Hospital bed;Roller coaster;Wheelie bin|Wheeled bin;Inline skate|Rollerblade;Go kart|Kart;Forklift",
      "Measuring wheel|Surveyors wheel;Roulette wheel;Water wheel|Watermill;Grinding wheel|Grindstone;Ship’s wheel|Steering wheel;Rotary cutter;Mobility scooter;Steamroller|Road roller;Combine harvester|Combine;Baggage cart;Creeper|Mechanics creeper;Serving trolley|Tea trolley;Piano;Vacuum cleaner|Hoover;Computer mouse|Mouse;Clock;Watch;Gear|Cog|Cogwheel;Printer;Office printer;Bicycle trailer|Bike trailer;Caravan|Camper|Trailer;Food truck",
    ],
  ),
  question("handles", "everyday", "leisure", "Name something with a handle.", [
    "Door;Mug|Cup;Bag;Suitcase;Umbrella;Pan|Frying pan;Pot|Saucepan;Kettle;Knife;Spoon;Fork;Drawer",
    "Scissors;Bucket;Hammer;Brush|Hairbrush;Broom;Mop;Bicycle|Bike;Tennis racket|Racket;Teapot;Jug|Pitcher;Basket;Briefcase;Shopping trolley|Shopping cart;Wheelbarrow;Toothbrush;Ladle",
    "Corkscrew;Can opener|Tin opener;Iron;Rolling pin;Trowel;Spade;Shovel;Saw;Axe|Ax;Suit carrier|Garment bag;Watering can;Dustpan;Sauce boat|Gravy boat;Ice cream scoop;Pizza cutter;Tongs",
    "Toilet;Bellows;Squeegee;Gavel;Tankard;Walking stick|Cane;Crochet hook;Badminton racket;Cricket bat;Fishing rod;Lantern;Cash box;Garden fork;Soldering iron;Hand drill;Screwdriver;Plane|Woodworking plane;Letter opener;Mallet;Whisk;Net|Fishing net;Paint roller",
  ]),
  question(
    "birds",
    "nature",
    "animals",
    "Name a kind of bird.",
    [
      "Robin;Sparrow;Pigeon;Duck|Drake;Chicken|Hen|Rooster;Eagle;Owl;Penguin;Parrot;Crow;Seagull|Gull;Swan",
      "Flamingo;Peacock|Peafowl|Peahen;Kingfisher;Woodpecker;Magpie;Blackbird;Blue jay;Ostrich;Emu;Turkey;Goose|Geese|Gander;Dove;Pelican;Hummingbird;Toucan;Puffin",
      "Heron;Crane;Stork;Albatross;Kestrel;Falcon;Hawk;Vulture;Raven;Wren;Finch;Goldfinch;Canary;Cockatoo;Budgerigar|Budgie;Cockatiel;Starling;Swallow;Swift;Tit|Blue tit;Nightingale",
      "Hoopoe;Avocet;Spoonbill;Oystercatcher;Lapwing;Curlew;Sandpiper;Cormorant;Gannet;Guillemot;Razorbill;Kookaburra;Lyrebird;Cassowary;Kiwi;Kakapo;Quetzal;Secretary bird;Shoebill;Jacana;Coot;Moorhen;Dipper;Nuthatch;Waxwing;Linnet;Bunting;Ibis;Egret;Tern;Roadrunner;Cuckoo;Jay",
    ],
    animals,
  ),
  question(
    "mammals",
    "nature",
    "animals",
    "Name a mammal.",
    [
      "Dog|Puppy|Puppies;Cat|Kitten;Horse|Pony|Foal;Cow|Cattle|Bull|Ox|Oxen|Calf;Pig|Hog|Boar|Swine;Sheep|Lamb;Lion;Tiger;Elephant;Monkey;Bear;Human|Person|People;Rabbit|Bunny;Mouse|Mice",
      "Giraffe;Zebra;Gorilla;Chimpanzee|Chimp;Dolphin;Whale;Bat;Rat;Fox;Wolf;Deer;Goat;Donkey;Kangaroo;Koala;Hippopotamus|Hippo;Rhinoceros|Rhino;Squirrel;Hedgehog",
      "Platypus;Otter;Beaver;Badger;Weasel;Stoat;Ferret;Mink;Raccoon;Skunk;Seal;Walrus;Sea lion;Orangutan;Lemur;Sloth;Anteater;Armadillo;Panda;Red panda;Llama;Alpaca;Camel;Bison;Buffalo",
      "Aardvark;Pangolin;Okapi;Tapir;Quokka;Wombat;Echidna;Narwhal;Beluga;Dugong;Manatee;Capybara;Chinchilla;Degu;Jerboa;Dormouse|Dormice;Shrew;Mole;Fossa;Binturong;Numbat;Bilby;Tarsier;Aye aye;Wolverine;Mongoose;Meerkat;Hyena;Jackal;Coyote;Ocelot;Serval;Caracal;Snow leopard;Lynx",
    ],
    animals,
  ),
  question(
    "sea-animals",
    "nature",
    "animals",
    "Name an animal that lives in the sea.",
    [
      "Fish;Shark;Whale;Dolphin;Octopus;Crab;Jellyfish;Seal;Turtle|Sea turtle;Starfish|Sea star",
      "Seahorse;Squid;Lobster;Shrimp|Prawn;Clownfish;Stingray;Manta ray;Sea lion;Walrus;Penguin;Coral;Eel|Moray eel;Mussel;Oyster;Clam;Salmon;Cod;Haddock;Herring;Sardine;Anchovy;Mackerel;Porpoise",
      "Cuttlefish;Sea cucumber;Sea urchin;Anemone|Sea anemone;Nautilus;Barracuda;Swordfish;Tuna;Marlin;Sailfish;Pufferfish|Puffer fish;Lionfish;Anglerfish;Sunfish;Orca|Killer whale;Sponge|Sea sponge;Scallop;Abalone;Halibut;Plaice;Flounder;Sole;Sea bass;Red snapper|Snapper;Grouper;Wrasse;Parrotfish;Flying fish;Great white shark|Great white;Hammerhead|Hammerhead shark;Whale shark;Humpback whale;Blue whale;Sperm whale;Bottlenose dolphin;Sea trout|Trout",
      "Nudibranch|Sea slug;Sea hare;Leafy sea dragon|Sea dragon;Mantis shrimp;Pistol shrimp;Horseshoe crab;Spider crab;Hermit crab;Krill;Copepod;Barnacle;Limpet;Whelk;Cockle;Razor clam;Sea squirt;Brittle star;Feather star;Comb jelly;Vampire squid;Dumbo octopus;Goblin shark;Frilled shark;Oarfish;Blobfish;Hagfish;Lamprey;Dugong;Manatee;Sea otter|Otter;Narwhal;Minke whale;Fin whale;Winkle|Periwinkle;Scampi|Langoustine;Wolffish;Dogfish;Skate;Ray",
    ],
    animals,
  ),
  question(
    "insects",
    "nature",
    "animals",
    "Name a kind of insect.",
    [
      "Ant;Bee;Butterfly;Fly;Mosquito;Beetle;Ladybug|Ladybird;Wasp;Moth;Grasshopper",
      "Cricket;Cockroach;Dragonfly;Praying mantis|Mantis;Bumblebee|Bumble bee;Honeybee|Honey bee;Termite;Flea;Louse|Lice;Earwig;Stick insect|Walking stick;Firefly|Lightning bug",
      "Cicada;Locust;Damselfly;Mayfly;Lacewing;Aphid;Weevil;Silverfish;Stink bug|Shield bug;Leaf insect;Dung beetle;Stag beetle;Rhinoceros beetle;Horsefly;Gnat;Midge",
      "Caddisfly;Stonefly;Scorpionfly;Alderfly;Dobsonfly;Antlion;Assassin bug;Water boatman;Pond skater|Water strider;Backswimmer;Froghopper|Spittlebug;Leafhopper;Planthopper;Thrips;Booklouse|Booklice;Carpet beetle;Click beetle;Jewel beetle;Ground beetle;Rove beetle;Ichneumon wasp;Tsetse fly;Hoverfly;Fruit fly",
    ],
    animals,
  ),
  question(
    "flowers",
    "nature",
    "plants",
    "Name a flower.",
    [
      "Rose;Daisy;Sunflower;Tulip;Daffodil;Lily;Orchid;Lavender;Poppy;Dandelion;Buttercup;Bluebell",
      "Carnation;Chrysanthemum|Mum;Marigold;Violet;Pansy;Iris;Peony;Hydrangea;Hibiscus;Magnolia;Jasmine;Gardenia;Snowdrop;Crocus;Primrose;Foxglove;Honeysuckle;Lilac",
      "Anemone;Delphinium;Snapdragon;Sweet pea;Geranium;Begonia;Petunia;Fuchsia;Dahlia;Zinnia;Cosmos;Wisteria;Clematis;Camellia;Azalea;Rhododendron;Lotus;Water lily;Forget me not;Lily of the valley|Lilies of the valley",
      "Hellebore;Aquilegia|Columbine;Alstroemeria|Peruvian lily;Agapanthus;Hollyhock;Verbena;Scabious;Nasturtium;Cornflower;Wallflower;Stock;Lupin|Lupine;Freesia;Gladiolus;Ranunculus;Lisianthus;Nigella|Love in a mist;Borage;Yarrow;Echinacea|Coneflower;Monkshood|Aconite;Dianthus;Salvia;Aster;Amaryllis;Bougainvillea;Bird of paradise;Protea;Apple blossom;Cherry blossom",
    ],
    plants,
  ),
  question(
    "trees",
    "nature",
    "plants",
    "Name a tree or tree-like plant.",
    [
      "Oak;Pine;Apple;Palm;Willow;Birch;Maple;Cherry;Fir;Cedar",
      "Ash;Beech;Elm;Sycamore;Spruce;Holly;Yew;Horse chestnut;Chestnut|Sweet chestnut;Lemon;Orange;Olive;Eucalyptus;Poplar;Redwood;Sequoia",
      "Rowan|Mountain ash;Alder;Aspen;Larch;Cypress;Juniper;Walnut;Hazel;Magnolia;Fig;Peach;Pear;Plum;Apricot;Coconut;Acacia;Baobab;Ginkgo|Gingko;Dogwood",
      "Hornbeam;Sweetgum;Tulip tree;Monkey puzzle;Wollemi pine;Banyan;Kapok;Jacaranda;Frangipani|Plumeria;Catalpa;Hawthorn;Blackthorn;Medlar;Quince;Mulberry;Loquat;Persimmon;Tamarind;Mahogany;Teak;Sandalwood;Ironwood;Ebony;Lime|Linden;London plane|Plane tree;Hickory;Pecan;Ailanthus|Tree of heaven;Mimosa;Mango;Avocado;Breadfruit;Banana|Banana plant;Bamboo;Cycad;Sago palm",
    ],
    plants,
  ),
  question(
    "instruments",
    "entertainment",
    "music",
    "Name a musical instrument.",
    [
      "Guitar;Piano;Drum|Drums|Drum kit;Violin;Flute;Trumpet;Saxophone|Sax;Clarinet;Recorder;Keyboard",
      "Cello;Harp;Trombone;Tuba;Ukulele|Ukelele;Banjo;Harmonica|Mouth organ;Accordion;Tambourine;Triangle;Xylophone;Organ;Bass guitar|Bass;Double bass|Upright bass;Viola",
      "Oboe;Bassoon;French horn|Horn;Piccolo;Mandolin;Sitar;Bagpipes|Bagpipe;Bongo|Bongos;Conga;Marimba;Vibraphone;Glockenspiel;Castanet|Castanets;Djembe;Steel drum|Steel pan",
      "Theremin;Hurdy gurdy;Ocarina;Bass clarinet;Cor anglais|English horn;Bass flute;Contrabassoon;Sousaphone;Euphonium;Cornet;Flugelhorn;Dulcimer;Zither;Balalaika;Erhu;Koto;Shamisen;Kalimba|Thumb piano|Mbira;Didgeridoo;Bodhran|Bodhrán;Guiro|Güiro;Otamatone;Concertina;Melodica;Clavichord;Harpsichord;Celesta|Celeste;Lute;Lyre;Rebec;Serpent",
    ],
    {
      name: "Instrument reference · The Met",
      url: "https://www.metmuseum.org/art/collection/search?department=Musical+Instruments",
    },
  ),
  question(
    "fictional-animals",
    "entertainment",
    "characters",
    "Name a fictional animal character.",
    [
      "Mickey Mouse|Mickey;Donald Duck|Donald;Bugs Bunny|Bugs;Winnie the Pooh|Pooh|Pooh bear;Scooby Doo|Scooby;SpongeBob SquarePants|Spongebob;Garfield;Snoopy;Simba;Tom|Tom cat;Jerry|Jerry mouse;Peppa Pig|Peppa;Paddington|Paddington Bear",
      "Daffy Duck;Goofy;Pluto;Minnie Mouse;Daisy Duck;Tigger;Eeyore;Piglet;Nemo;Dory;Dumbo;Bambi;Baloo;Bagheera;Shere Khan;Pumbaa|Pumba;Timon;Hobbes;Odie;Nermal;Heathcliff;Felix the Cat|Felix;Sylvester;Tweety|Tweety Pie;Speedy Gonzales;Road Runner;Wile E Coyote|Wile Coyote;Taz|Tasmanian Devil;Lola Bunny;Kanga;Roo;Rabbit;Mushu;Dragon;Peter Rabbit;Sonic|Sonic the Hedgehog;Bluey;Bingo;Pikachu;Squirtle;Charmander;Bulbasaur;Patrick Star|Patrick;Squidward;Mr Krabs;Sandy Cheeks;Gary the Snail",
      "Perry the Platypus|Perry|Agent P;Remy;Dug;Bolt;Puss in Boots;Donkey;Kermit|Kermit the Frog;Miss Piggy;Fozzie Bear;Pingu;Shaun the Sheep|Shaun;Gromit;Stuart Little;Templeton;Wilbur;Charlotte;Aslan;Toothless;Hedwig",
      "Basil of Baker Street|Basil;Ratigan;Sebastian;Flounder;Scuttle;Archimedes;Abu;Iago;Rajah;Lucifer;Jaq;Gus;Meeko;Percy;Pascal;Maximus;Louis|Louis the alligator;Ray;Flower|Flower the skunk;Thumper;Copper;Tod;Duchess;Thomas O’Malley|Thomas O Malley;Marie;Figaro;Jock;Trusty;Lady;Tramp;Rikki Tikki Tavi;Babar;Elmer;Mog;Squirrel Nutkin;Mrs Tiggy Winkle;Mr Toad;Ratty;Mole;Badger;Reepicheep;Falkor",
    ],
    {
      name: "Character reference · Disney",
      url: "https://characters.disney.com/",
    },
  ),
  question(
    "board-games",
    "entertainment",
    "games",
    "Name a board or tabletop game.",
    [
      "Chess;Monopoly;Scrabble;Clue|Cluedo;Snakes and Ladders|Chutes and Ladders;Checkers|Draughts;Ludo;Risk;Uno;Connect Four|Connect 4",
      "Battleship|Battleships;Trivial Pursuit;Pictionary;Jenga;Dominoes;Backgammon;Yahtzee|Yatzy;Operation;Guess Who;Twister;Boggle;Game of Life|The Game of Life|Life;Sorry;Ticket to Ride",
      "Catan|Settlers of Catan;Carcassonne;Pandemic;Codenames;Azul;Wingspan;Dixit;Dobble|Spot It;Blokus;Qwirkle;Mancala;Go;Mahjong|Mah jong;Othello|Reversi;Stratego",
      "Crokinole;Klask;Quoridor;Hive;Santorini;Sushi Go;Kingdomino;Patchwork;Splendor;The Crew;Hanabi;Love Letter;Skull;Coup;The Resistance;Bananagrams;Set;Rummikub;Sequence;Cribbage;Nine men’s morris|Morris;Shogi;Xiangqi|Chinese chess;Hnefatafl;Poker;Bridge;Snap;Rummy;Whist;Hearts;Spades;Euchre;Canasta;Blackjack|Twenty one|21;Baccarat;Skat;Tichu;Solitaire|Patience;War;Go Fish;Old Maid;Happy Families;Exploding Kittens;Dungeons and Dragons|D and D|DnD|D&D;Tsuro;Camel Up;Colt Express;Mysterium;Everdell;Root",
    ],
  ),
  question(
    "superpowers",
    "entertainment",
    "imagination",
    "Name a fictional superpower.",
    [
      "Flying|Flight;Invisibility;Super strength|Superhuman strength|Strength;Super speed|Speed;Teleportation;Mind reading|Telepathy;Time travel;Immortality",
      "Telekinesis;Shapeshifting|Shape shifting;Healing|Regeneration|Healing factor;X ray vision|Xray vision;Laser vision|Heat vision|Laser eyes;Super hearing|Enhanced hearing;Breathing underwater|Underwater breathing;Force field|Forcefield;Size changing|Size manipulation;Super intelligence|Enhanced intelligence;Super jumping|Super jump|Super leap;Super breath;Freeze breath|Ice breath;Night vision;Echolocation",
      "Weather control|Weather manipulation;Fire control|Fire manipulation|Pyrokinesis;Ice control|Ice manipulation|Cryokinesis;Water control|Water manipulation|Hydrokinesis;Electricity control|Electrokinesis;Animal communication|Talking to animals;Mind control;Precognition|Seeing the future;Clairvoyance;Intangibility|Phasing|Walking through walls;Elasticity|Stretching|Stretchy body",
      "Density control|Density manipulation;Gravity control|Gravity manipulation;Magnetism|Magnetic powers;Probability manipulation|Luck manipulation|Super luck;Duplication|Cloning;Power absorption|Power stealing;Power mimicry|Copying powers;Sonic scream|Sonic blast;Plant control|Plant manipulation;Technopathy|Machine control;Astral projection;Dream manipulation|Dream control;Illusion|Illusions|Illusion casting;Light manipulation|Light control;Shadow manipulation|Shadow control;Time stop|Stopping time|Freezing time;Rewinding time|Time rewind;Portal creation|Creating portals;Super smell|Enhanced smell;Wall crawling|Wall climbing;Web shooting|Shooting webs;Invulnerability|Indestructibility;Energy absorption;Energy projection;Resurrection;Necromancy",
    ],
  ),
  question(
    "animated-films",
    "entertainment",
    "films",
    "Name an animated feature film.",
    [
      "Toy Story;Frozen;Finding Nemo;Shrek;The Lion King|Lion King;Aladdin;Snow White and the Seven Dwarfs|Snow White;Cinderella;Sleeping Beauty;Pinocchio;Bambi;Dumbo;Fantasia;Peter Pan;Robin Hood;The Jungle Book;The Aristocats|Aristocats;101 Dalmatians|One Hundred and One Dalmatians;Lady and the Tramp;Hercules;Tarzan;Mulan;Pocahontas;Beauty and the Beast;The Little Mermaid;Moana|Vaiana;The Incredibles|Incredibles;Cars;Up",
      "Inside Out;Coco;Ratatouille;WALL E|WALL-E;Monsters, Inc.|Monsters Incorporated;Finding Dory;Inside Out 2;Toy Story 2;Toy Story 3;Toy Story 4;Toy Story 5;Frozen 2|Frozen II;Encanto;Tangled;Zootopia|Zootropolis;Kung Fu Panda;How to Train Your Dragon;How to Train Your Dragon 2;How to Train Your Dragon The Hidden World|How to Train Your Dragon 3;Madagascar;Ice Age;Despicable Me;Minions;Brave;Luca;Shrek 2;Shrek the Third|Shrek 3;Shrek Forever After|Shrek 4;Madagascar Escape 2 Africa|Madagascar 2;Madagascar 3 Europes Most Wanted|Madagascar 3;Rio 2;Ice Age The Meltdown|Ice Age 2;Kung Fu Panda 2;Kung Fu Panda 3;Kung Fu Panda 4;Moana 2;Zootopia 2;The Super Mario Bros Movie|Super Mario Bros Movie",
      "Spirited Away;My Neighbor Totoro|My Neighbour Totoro;Princess Mononoke;Kiki’s Delivery Service;Ponyo;Howl’s Moving Castle;Coraline;The Iron Giant;The Prince of Egypt;The Nightmare Before Christmas;Fantastic Mr Fox;Chicken Run;Wallace and Gromit The Curse of the Were Rabbit|The Curse of the Were Rabbit;The Lego Movie;The Mitchells vs the Machines;Spider Man Into the Spider Verse|Into the Spider Verse;The Wild Robot;Soul;Turning Red;Onward;Elemental;Elio;Hoppers",
      "The Secret of Kells;Song of the Sea;Wolfwalkers;The Breadwinner;Ernest and Celestine;The Triplets of Belleville;The Red Turtle;Klaus;The Tale of the Princess Kaguya;The Wind Rises;Porco Rosso;Castle in the Sky;Nausicaa of the Valley of the Wind;The Cat Returns;Pom Poko;A Shaun the Sheep Movie Farmageddon|Farmageddon;The Pirates! In an Adventure with Scientists!|The Pirates Band of Misfits;Arthur Christmas;Mary and Max;The Illusionist;Loving Vincent;Fantastic Planet;The Adventures of Prince Achmed;The Snow Queen;The Rescuers;The Great Mouse Detective;Oliver and Company|Oliver & Company;Atlantis The Lost Empire|Atlantis;Treasure Planet;The Emperor’s New Groove;Lilo and Stitch|Lilo & Stitch;A Bugs Life;The Good Dinosaur;Lightyear;Anastasia;The Land Before Time;The Secret of NIMH;Ferngully|Ferngully The Last Rainforest;The Swan Princess;Balto;Rio;Rango;The Bad Guys;Nimona;Robot Dreams;Flow;Akira;Your Name;Weathering with You;Grave of the Fireflies;The Boy and the Heron;Perfect Blue;Paprika;Millennium Actress;Belle;Wolf Children;The Girl Who Leapt Through Time;Flee;Memoir of a Snail;Wallace and Gromit Vengeance Most Fowl|Vengeance Most Fowl;The Polar Express;Happy Feet;Over the Hedge;Flushed Away;The Secret Life of Pets;The Boss Baby;Cloudy with a Chance of Meatballs;The Croods;Trolls;Sing;Wish;Migration;Smallfoot;Abominable;Kubo and the Two Strings;ParaNorman;The Boxtrolls;Missing Link;Isle of Dogs",
    ],
    {
      name: "Film reference · BFI animation lists",
      url: "https://www.bfi.org.uk/lists/greatest-animated-films-all-time",
    },
  ),
  question(
    "floating",
    "wildcard",
    "objects",
    "Name something that floats in water.",
    [
      "Boat;Ship;Rubber duck|Bath duck;Ball;Ice|Ice cube;Wood;Leaf|Leaves;Cork;Life jacket|Lifejacket;Raft",
      "Buoy;Lifebuoy|Life ring|Lifesaver;Pool noodle;Inflatable ring|Swim ring|Rubber ring;Beach ball;Surfboard;Canoe;Kayak;Sailboat|Sailing boat;Paper boat;Plastic bottle|Empty bottle;Balloon;Log;Driftwood",
      "Pumice;Iceberg;Coconut;Apple;Orange;Ping pong ball|Table tennis ball;Fishing float|Bobber;Pontoon;Lily pad|Water lily leaf;Water lily;Duckweed;Seaweed|Kelp;Swimmer|Person;Duck;Swan",
      "Cuttlefish bone|Cuttlebone;Expanded polystyrene|Polystyrene|Styrofoam;Balsa wood;Paddleboard;Wakeboard;Bodyboard|Boogie board;Floating dock|Dock;Reed;Water hyacinth;Water lettuce;Water chestnut plant;Peanut shell;Walnut shell;Empty eggshell|Eggshell;Pool lounger|Inflatable lounger;Pool mattress|Air mattress;Lifeboat;Dinghy;Catamaran;Seaplane|Floatplane;Oil;Fat",
    ],
  ),
  question(
    "folding",
    "wildcard",
    "objects",
    "Name something designed to fold.",
    [
      "Paper;Map;Chair|Folding chair;Umbrella;Table|Folding table;Clothes|Clothing;Towel;Napkin;Blanket;Paper bag",
      "Newspaper;Letter;Card|Greeting card;Cardboard box|Box;Wallet;Laptop;Flip phone|Folding phone;Pram|Stroller|Pushchair|Buggy;Folding bicycle|Folding bike;Deckchair;Sun lounger;Sleeping bag;Tent",
      "Origami crane|Paper crane;Paper airplane|Paper aeroplane|Paper plane;Paper boat;Hand fan|Fan;Concertina|Accordion;Folding screen|Room divider;Ironing board;Camp bed|Folding bed;Sofa bed;Futon;Pocket knife|Penknife;Multi tool|Multitool;Folding ruler;Ladder|Stepladder",
      "Opera hat|Collapsible top hat;Collapsible cup|Travel cup;Collapsible bowl;Music stand;Easel;Tripod;Reflector|Photography reflector;Parasol;Windscreen sunshade|Car sunshade;Privacy screen;Wheelchair;Walker|Walking frame;Shopping trolley|Shopping cart;Crate|Folding crate;Leaflet|Brochure;Menu;Takeaway carton|Takeout box;Pizza box;Origami frog|Paper frog;Duvet cover;Shirt;Trousers|Pants;Sari|Saree;Sarong",
    ],
  ),
  question("stripes", "wildcard", "patterns", "Name something with stripes.", [
    "Zebra;Tiger;Striped shirt|Shirt;Flag;Barcode|Bar code;Candy cane;Zebra crossing|Pedestrian crossing;Rainbow;Bee;Wasp",
    "Deckchair;Prison uniform|Prisoner uniform;Referee shirt|Referees shirt|Referee uniform;Football shirt|Football jersey|Soccer jersey;Scarf;Sock;Tie|Necktie;Pyjamas|Pajamas;Beach towel|Towel;Awning;Striped wallpaper|Wallpaper;Road|Road marking",
    "Toothpaste;Mackerel;Clownfish;Angelfish;Zebrafish|Zebra fish;Tabby cat|Tabby;Chipmunk;Skunk;Badger;Okapi;Ring tailed lemur|Lemur;Bumblebee|Bumble bee;Striped dolphin;Watermelon;Aubergine|Eggplant",
    "Hum bug|Humbug;Boiled sweet|Boiled candy;Striped agate|Agate;Banded ironstone|Banded iron formation;Gneiss;Zebrawood;Maranta|Prayer plant;Spider plant;Tradescantia;Snake plant;Striped cushion|Cushion;Striped curtain|Curtain;Striped carpet|Carpet;Striped umbrella|Umbrella;Marquee|Circus tent;Striped bass;Lionfish;Coral snake;King snake|Kingsnake;Garter snake;Yellowjacket|Yellow jacket;Cinnabar caterpillar;Monarch caterpillar;Thylacine|Tasmanian tiger;Quagga;Zebra finch;Ribbon;Striped wrapping paper|Wrapping paper",
  ]),
  question(
    "pairs",
    "wildcard",
    "objects",
    "Name something usually found in pairs.",
    [
      "Shoe;Sock;Glove;Eye;Ear;Earring;Boot;Slipper;Chopstick;Mittens|Mitten;Scissors;Glasses|Spectacles;Binoculars;Trousers|Pants;Pliers;Tweezers;Twins;Dice|Die;Salt and pepper shakers|Salt shaker|Pepper shaker",
      "Cufflink;Sandal;Sneaker|Trainer;Ski;Skate|Ice skate;Roller skate;Contact lens;Headphone|Headphones;Earbud|Earbuds|Earphone;Eyebrow;Eyelash;Leg;Arm;Hand;Foot|Feet",
      "Bookend;Drumstick;Knitting needle;Bicycle pedal|Pedal;Windshield wiper|Windscreen wiper|Wiper;Shoelace;Curtain;Pillow;Wing;Tusk;Antler;Horn;Kidney;Lung;Ski pole",
      "Maraca;Castanet;Nunchaku|Nunchucks;Cymbal;Barbell collar;Bicycle wheel|Bike wheel;Crutch;Oar;Suspender|Brace;Collar stay|Collar stiffener;Epaulette|Epaulet;Shoulder pad;Flipper|Swim fin|Swimming fin;Boxing glove;Oven glove|Oven mitt;Gardening glove;Ballet shoe;Tap shoe;Dance shoe;Toe separator",
    ],
  ),
  question(
    "opening",
    "wildcard",
    "objects",
    "Name a physical thing you can open.",
    [
      "Door;Window;Book;Box;Bottle;Jar;Can|Tin;Bag;Gate;Envelope;Letter;Present|Gift",
      "Umbrella;Drawer;Cupboard;Wardrobe|Closet;Suitcase;Wallet;Purse;Backpack|Rucksack;Fridge|Refrigerator;Oven;Dishwasher;Washing machine;Curtain;Blind|Window blind;Laptop;Newspaper",
      "Padlock;Safe;Locket;Watch|Pocket watch;Clam;Oyster;Mussel;Coconut;Walnut;Pistachio;Peanut;Egg;Packet|Package;Parcel;Thermos|Flask;Lunchbox;Tupperware|Food container;Teapot;Car boot|Car trunk;Car bonnet|Car hood",
      "Accordion|Concertina;Bellows;Trapdoor|Hatch;Manhole|Manhole cover;Skylight;Shutter;Portcullis;Drawbridge;Jewellery box|Jewelry box;Music box;Pillbox|Pill box;Compact|Makeup compact;Pencil case;Glasses case|Spectacle case;Toolbox;Briefcase;Tackle box;Pine cone|Pinecone;Seed pod|Pea pod;Zip|Zipper;Velcro;Clasp;Lid;Cap;Hand fan;Tent;Sleeping bag;Shed;Garage;Flower|Flower bud",
    ],
  ),
];

function plural(value: string) {
  const irregular: Record<string, string> = {
    mouse: "mice",
    goose: "geese",
    foot: "feet",
    tooth: "teeth",
    person: "people",
    child: "children",
    knife: "knives",
    wolf: "wolves",
    leaf: "leaves",
    shelf: "shelves",
    calf: "calves",
  };
  return value.replace(/[a-z]+$/i, (word) => {
    if (irregular[word.toLowerCase()]) return irregular[word.toLowerCase()];
    if (/[^aeiou]y$/i.test(word)) return word.slice(0, -1) + "ies";
    if (/(ss|bus|x|z|ch|sh)$/i.test(word)) return word + "es";
    if (/s$/i.test(word)) return word;
    return word + "s";
  });
}
export function rareAnswerForms(
  category: RareCategory,
  answer: RareAnswer,
): string[] {
  const forms = [answer.name, ...answer.aliases];
  // Titles, characters and verb phrases use explicit variants, not noun inflection.
  if (
    category.topic !== "trivia" &&
    ![
      "animated-films",
      "fictional-animals",
      "cooking-methods",
      "superpowers",
      "hobbies",
    ].includes(category.id)
  )
    forms.push(
      ...forms
        .map(plural)
        .filter(
          (form) =>
            !category.edition ||
            !category.answers.some(
              (other) =>
                other !== answer &&
                [other.name, ...other.aliases].some(
                  (explicit) => explicit.toLowerCase() === form.toLowerCase(),
                ),
            ),
        ),
    );
  return forms;
}

// Shared authoring primitive; the issued everyday1 entries above remain frozen.
export { question as defineRareQuestion, dictionary as rareWordReference };
