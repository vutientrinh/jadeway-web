/**
 * Seed catalog copy (TASK-058 D1): one entry per product, indexed `[category][leaf]` in the same
 * order as `productNames` in db.ts. Prices are whole VND strings; `option` is the single option
 * group shown in the variant picker (a product uses the first 1-6 of its values).
 */
export interface SeedProductContent {
  price: string;
  description: string;
  option: { name: string; values: string[] };
}

const colors = ["Black", "White", "Navy", "Sage", "Sand", "Rose"];
const sizes = ["S", "M", "L", "XL", "XXL", "XS"];

export const catalogContent: SeedProductContent[][] = [
  // Electronics
  [
    {
      price: "8990000",
      description:
        "6.5-inch AMOLED display, 50 MP camera and a two-day battery. Ships with a USB-C cable and a 20 W charger.",
      option: {
        name: "Storage",
        values: [
          "128 GB",
          "256 GB",
          "512 GB",
          "128 GB Green",
          "256 GB Green",
          "512 GB Green",
        ],
      },
    },
    {
      price: "18490000",
      description:
        "14-inch aluminium ultrabook at 1.2 kg with a 2.8K display, 16 GB memory and a full-day battery.",
      option: {
        name: "Configuration",
        values: [
          "8 GB / 256 GB",
          "16 GB / 512 GB",
          "16 GB / 1 TB",
          "32 GB / 1 TB",
          "32 GB / 2 TB",
          "64 GB / 2 TB",
        ],
      },
    },
    {
      price: "1290000",
      description:
        "Over-ear Bluetooth headphones with active noise cancelling, 40-hour battery and a fold-flat case.",
      option: {
        name: "Color",
        values: [
          "Graphite",
          "Pearl",
          "Midnight Blue",
          "Forest",
          "Sand",
          "Rose",
        ],
      },
    },
    {
      price: "1890000",
      description:
        "Fitness watch with heart-rate and sleep tracking, GPS, 5 ATM water resistance and a 10-day battery.",
      option: {
        name: "Strap",
        values: ["Black", "Stone", "Ocean", "Olive", "Coral", "Lilac"],
      },
    },
    {
      price: "590000",
      description:
        "Slim 20,000 mAh power bank with 22.5 W fast charging and two USB-C ports. Airline carry-on approved.",
      option: {
        name: "Color",
        values: ["Black", "White", "Silver", "Blue", "Green", "Pink"],
      },
    },
  ],
  // Home
  [
    {
      price: "2490000",
      description:
        "Solid oak writing desk, 120 x 60 cm, with a cable cut-out and one shallow drawer. Oiled finish.",
      option: {
        name: "Finish",
        values: [
          "Natural oak",
          "Walnut",
          "Black ash",
          "White oak",
          "Smoked oak",
          "Grey oak",
        ],
      },
    },
    {
      price: "450000",
      description:
        "Pre-seasoned 26 cm cast-iron skillet with a helper handle. Works on gas, induction and in the oven.",
      option: { name: "Size", values: ["26 cm", "20 cm", "30 cm"] },
    },
    {
      price: "790000",
      description:
        "Arc floor lamp with a marble base and a dimmable warm white LED (2700 K). Reaches 2 m over a sofa.",
      option: {
        name: "Finish",
        values: ["Brass", "Matte black", "Chrome", "Bronze"],
      },
    },
    {
      price: "1190000",
      description:
        "Four-piece 300-thread-count cotton percale set: duvet cover, fitted sheet and two pillowcases.",
      option: {
        name: "Size",
        values: ["Queen", "King", "Double", "Single", "Super king", "Twin XL"],
      },
    },
    {
      price: "390000",
      description:
        "Set of three stackable bins with lids and handles. 28 L each, BPA-free, fits standard shelves.",
      option: {
        name: "Color",
        values: ["Grey", "Clear", "Sand", "Sage", "Charcoal", "White"],
      },
    },
  ],
  // Fashion
  [
    {
      price: "249000",
      description:
        "Midweight 100% combed cotton T-shirt with a relaxed fit and a ribbed crew neck. Pre-washed.",
      option: { name: "Size", values: sizes },
    },
    {
      price: "1150000",
      description:
        "Lightweight running sneakers with a breathable knit upper and a cushioned foam midsole.",
      option: {
        name: "Size",
        values: ["EU 38", "EU 39", "EU 40", "EU 41", "EU 42", "EU 43"],
      },
    },
    {
      price: "520000",
      description:
        "Heavy cotton canvas tote with leather handles, an inside zip pocket and room for a 14-inch laptop.",
      option: {
        name: "Color",
        values: ["Natural", "Black", "Olive", "Navy", "Rust", "Grey"],
      },
    },
    {
      price: "690000",
      description:
        "925 sterling silver hoop earrings, 25 mm, with a secure hinged clasp. Hypoallergenic.",
      option: {
        name: "Finish",
        values: ["Silver", "Gold plated", "Rose gold plated"],
      },
    },
    {
      price: "460000",
      description:
        "Soft merino wool scarf, 180 x 30 cm. Warm, itch-free and easy to layer in air-conditioned rooms.",
      option: { name: "Color", values: colors },
    },
  ],
  // Beauty
  [
    {
      price: "420000",
      description:
        "Light gel-cream moisturizer with ceramides and hyaluronic acid. Fragrance-free, for daily use.",
      option: { name: "Size", values: ["50 ml", "30 ml", "100 ml"] },
    },
    {
      price: "290000",
      description:
        "Long-wear matte lipstick with a comfortable, non-drying finish. Cruelty-free.",
      option: {
        name: "Shade",
        values: [
          "Brick Red",
          "Rosewood",
          "Nude Pink",
          "Plum",
          "Coral",
          "Berry",
        ],
      },
    },
    {
      price: "260000",
      description:
        "Sulfate-free repair shampoo with keratin and argan oil for dry or colour-treated hair.",
      option: { name: "Size", values: ["400 ml", "250 ml", "750 ml"] },
    },
    {
      price: "1350000",
      description:
        "Fresh citrus and white tea eau de toilette with a musk base. Long-lasting, light on the skin.",
      option: { name: "Size", values: ["50 ml", "30 ml", "100 ml"] },
    },
    {
      price: "180000",
      description:
        "Natural jade facial roller with a dual-ended design to smooth and cool skin after serum.",
      option: {
        name: "Stone",
        values: ["Green jade", "Rose quartz", "Amethyst"],
      },
    },
  ],
  // Sports
  [
    {
      price: "1690000",
      description:
        "Pair of adjustable dumbbells, 2-20 kg each, with a quick-lock dial and a storage tray.",
      option: {
        name: "Weight",
        values: ["20 kg set", "10 kg set", "30 kg set"],
      },
    },
    {
      price: "1590000",
      description:
        "Two-person dome tent with a waterproof 3000 mm fly, two vestibules and a 2.4 kg packed weight.",
      option: { name: "Color", values: ["Forest green", "Orange", "Grey"] },
    },
    {
      price: "890000",
      description:
        "Ventilated road bike helmet with an in-mold shell, a rear LED light and an adjustable fit dial.",
      option: {
        name: "Size",
        values: ["S (51-55 cm)", "M (55-59 cm)", "L (59-63 cm)"],
      },
    },
    {
      price: "350000",
      description:
        "Size 5 match football with a machine-stitched cover and a butyl bladder that holds air for weeks.",
      option: { name: "Color", values: ["White / Black", "Yellow", "Orange"] },
    },
    {
      price: "980000",
      description:
        "12 L trail running backpack with a 1.5 L bladder sleeve, chest straps and reflective trim.",
      option: { name: "Color", values: ["Black", "Blue", "Lime", "Orange"] },
    },
  ],
  // Books
  [
    {
      price: "129000",
      description:
        "A lighthouse keeper's daughter finds a letter that reopens a forty-year-old mystery. 384 pages.",
      option: {
        name: "Format",
        values: ["Paperback", "Hardcover", "Large print"],
      },
    },
    {
      price: "169000",
      description:
        "A plain-language guide to budgeting, saving and investing, with exercises at the end of each chapter.",
      option: { name: "Format", values: ["Paperback", "Hardcover"] },
    },
    {
      price: "99000",
      description:
        "Twelve illustrated bedtime stories about a curious little fox. Ages 3 to 7, 96 pages.",
      option: { name: "Format", values: ["Hardcover", "Paperback"] },
    },
    {
      price: "89000",
      description:
        "Volume one of a sky-pirate adventure comic series. Full colour, 192 pages.",
      option: { name: "Format", values: ["Paperback", "Collector's edition"] },
    },
    {
      price: "149000",
      description:
        "Everyday Vietnamese for beginners: pronunciation, tones and 600 useful phrases, with audio online.",
      option: { name: "Format", values: ["Book only", "Book + workbook"] },
    },
  ],
  // Toys
  [
    {
      price: "590000",
      description:
        "500-piece brick set to build a city street with a bakery, a tram and 4 minifigures. Ages 6+.",
      option: { name: "Set", values: ["City street", "Harbour", "Station"] },
    },
    {
      price: "450000",
      description:
        "Family strategy board game for 2-5 players. About 45 minutes per game. Ages 8+.",
      option: { name: "Edition", values: ["Standard", "Deluxe"] },
    },
    {
      price: "280000",
      description:
        "Soft 30 cm plush rabbit with floppy ears and a machine-washable cover. Safe from birth.",
      option: { name: "Color", values: ["Cream", "Grey", "Pink"] },
    },
    {
      price: "1090000",
      description:
        "Lightweight balance bike with an adjustable seat and puncture-proof tyres. Ages 2 to 5.",
      option: { name: "Color", values: ["Red", "Blue", "Mint"] },
    },
    {
      price: "220000",
      description:
        "1000-piece landscape jigsaw puzzle on thick recycled board. Finished size 70 x 50 cm.",
      option: { name: "Picture", values: ["Mountain lake", "Rice terraces"] },
    },
  ],
  // Food
  [
    {
      price: "189000",
      description:
        "Fragrant jasmine rice from the Mekong Delta, polished and sealed fresh. 5 kg bag.",
      option: { name: "Weight", values: ["5 kg", "2 kg", "10 kg"] },
    },
    {
      price: "135000",
      description:
        "Roasted cashews lightly dusted with sea salt, mixed with dried cranberries. No added sugar.",
      option: { name: "Weight", values: ["250 g", "500 g", "1 kg"] },
    },
    {
      price: "95000",
      description:
        "Sparkling water with lychee juice and no sweeteners. Six 330 ml cans.",
      option: { name: "Flavour", values: ["Lychee", "Lychee rose"] },
    },
    {
      price: "210000",
      description:
        "Medium-roast Arabica from the Central Highlands with notes of cocoa and orange. 500 g.",
      option: { name: "Grind", values: ["Whole beans", "Espresso", "Filter"] },
    },
    {
      price: "249000",
      description:
        "A 2 kg box of seasonal fruit picked this week from local orchards.",
      option: { name: "Box", values: ["Mixed", "Tropical", "Citrus"] },
    },
  ],
];

/** Readable URL slug from a product name ("Nova X5 Smartphone 128 GB" -> "nova-x5-smartphone-128-gb"). */
export const slugify = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");

/** Deal price shown struck through: 15% above the price, rounded to 1,000 (always a 10%+ discount). */
export const compareAtFor = (price: string) =>
  String(Math.round((Number(price) * 1.15) / 1000) * 1000);
