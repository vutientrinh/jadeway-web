import type { StoredPayout } from "./finance";
import type { SettlementDetail } from "../../features/seller/finance/types";
import Big from "big.js";
import type {
  Category,
  CartItem,
  InventoryMovement,
  Onboarding,
  PaymentIntent,
  ProductDetail,
  SellerOrderDetail,
  SellerRef,
  SellerSettings,
} from "../../features/commerce/types";
import { catalogContent, compareAtFor, slugify } from "./catalog-content";
import { productArtwork } from "./product-art";
import { seedReturns, type StoredReturn } from "./returns";

/**
 * Bump when the seeded data changes shape or content. A stored DB with another (or no) version
 * is thrown away and re-seeded on load, so nobody has to clear localStorage by hand (TASK-058 D2).
 * The storage key names stay the same.
 */
export const SEED_VERSION = 7;

export interface DB {
  settlements?: Record<string, SettlementDetail>;
  payouts?: StoredPayout[];
  seedVersion?: number;
  sellers: SellerRef[];
  categories: Category[];
  products: ProductDetail[];
  cart: (CartItem & { ownerId: string })[];
  orders: (SellerOrderDetail & { ownerId: string })[];
  intents: PaymentIntent[];
  onboarding: Record<string, Onboarding>;
  settings: Record<string, SellerSettings>;
  movements: Record<string, InventoryMovement[]>;
  keys: Record<string, { body: string; result: unknown }>;
  notificationReadAt: Record<string, string>;
  returns: StoredReturn[];
}
const uid = () => crypto.randomUUID();
const categorySeller = [0, 1, 2, 1, 2, 1, 2, 1] as const;
const reviewNames = ["Linh N.", "Minh A.", "Alex N.", "Mai T."];
function specsFor(category: string) {
  const specs: Record<string, [string, string][]> = {
    electronics: [
      ["Warranty", "12 months"],
      ["Connectivity", "USB-C"],
      ["Origin", "Vietnam"],
    ],
    home: [
      ["Material", "Powder-coated steel"],
      ["Care", "Wipe clean"],
      ["Origin", "Vietnam"],
    ],
    fashion: [
      ["Material", "Cotton blend"],
      ["Fit", "Regular"],
      ["Care", "Machine wash cold"],
    ],
    beauty: [
      ["Skin type", "All skin types"],
      ["Volume", "100 ml"],
      ["Origin", "Vietnam"],
    ],
    sports: [
      ["Material", "Recycled polyester"],
      ["Use", "Outdoor"],
      ["Care", "Hand wash"],
    ],
    books: [
      ["Language", "English"],
      ["Format", "Paperback"],
      ["Publisher", "Saigon Press"],
    ],
    toys: [
      ["Age range", "3 years and up"],
      ["Material", "ABS plastic"],
      ["Safety", "Small parts"],
    ],
    food: [
      ["Origin", "Vietnam"],
      ["Storage", "Keep in a cool, dry place"],
      ["Net weight", "500 g"],
    ],
  };
  return (specs[category] ?? specs.electronics).map(([label, value]) => ({
    label,
    value,
  }));
}
function ratingBreakdown(total: number, index: number) {
  const one = Math.floor(total * 0.01);
  const two = Math.floor(total * 0.02);
  const three = Math.floor(total * 0.04);
  const four = Math.floor(total * (0.18 + (index % 3) * 0.02));
  return {
    1: one,
    2: two,
    3: three,
    4: four,
    5: total - one - two - three - four,
  };
}
function seededReviews(productIndex: number) {
  const createdAt = Date.now();
  return [5, 5, 4].map((rating, index) => ({
    id: `review-${productIndex + 1}-${index + 1}`,
    displayName: reviewNames[(productIndex + index) % reviewNames.length],
    rating,
    title: ["Works as expected", "Good value", "Happy with this purchase"][
      index
    ],
    body: [
      "The quality matches the description and it arrived in good condition.",
      "Useful for everyday use. The details were accurate.",
      "A solid purchase and delivery was straightforward.",
    ][index],
    createdAt: new Date(
      createdAt - (productIndex * 4 + index + 1) * 86400000,
    ).toISOString(),
    verifiedPurchase: true,
  }));
}
const lifecycle: Record<
  SellerOrderDetail["status"],
  SellerOrderDetail["status"][]
> = {
  PENDING_PAYMENT: ["PENDING_PAYMENT"],
  PAID: ["PENDING_PAYMENT", "PAID"],
  CONFIRMED: ["PENDING_PAYMENT", "PAID", "CONFIRMED"],
  PACKED: ["PENDING_PAYMENT", "PAID", "CONFIRMED", "PACKED"],
  SHIPPED: ["PENDING_PAYMENT", "PAID", "CONFIRMED", "PACKED", "SHIPPED"],
  DELIVERED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
  ],
  COMPLETED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "COMPLETED",
  ],
  CANCELLED: ["PENDING_PAYMENT", "PAID", "CANCELLED"],
  RETURN_REQUESTED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "RETURN_REQUESTED",
  ],
  RETURNED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "RETURN_REQUESTED",
    "RETURNED",
  ],
  REFUNDED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "RETURN_REQUESTED",
    "RETURNED",
    "REFUNDED",
  ],
  DELIVERY_FAILED: [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERY_FAILED",
  ],
};
/** Same fee a new checkout charges for the default Standard option. */
const SEED_SHIPPING_FEE = "25000";
function timelineFor(
  status: SellerOrderDetail["status"],
  index: number,
  seededAt: number,
) {
  const path = lifecycle[status];
  const terminalAge =
    status === "PENDING_PAYMENT"
      ? ((index % 3) + 1) * 83000
      : status === "SHIPPED"
        ? 5000
        : ((index % 8) + 1) * 23 * 60000;
  const interval = (5 + (index % 5) * 7) * 60000;
  const terminalAt = seededAt - terminalAge;
  return path.map((entry, step) => ({
    status: entry,
    at: new Date(
      terminalAt - (path.length - step - 1) * interval,
    ).toISOString(),
  }));
}
export function seed(): DB {
  const sellers: SellerRef[] = [
    ["Saigon Gadget House", "saigon-gadget-house", "Ho Chi Minh City"],
    ["Hanoi Home & Living", "hanoi-home-living", "Hanoi"],
    ["Da Nang Outdoor", "da-nang-outdoor", "Da Nang"],
    ["New seller", "new-seller", "Ho Chi Minh City"],
  ].map(([name, slug, location]) => ({
    id: uid(),
    name,
    slug,
    location,
    rating: "4.8",
  }));
  const categoryAttributes: Record<string, string[]> = {
    Electronics: ["Brand", "Model", "Warranty"],
    Home: ["Material", "Color", "Dimensions"],
    Fashion: ["Material", "Color", "Fit"],
    Beauty: ["Brand", "Skin type", "Volume"],
    Sports: ["Brand", "Material", "Recommended use"],
    Books: ["Author", "Publisher", "Language"],
    Toys: ["Age range", "Material", "Safety standard"],
    Food: ["Brand", "Ingredients", "Expiry date"],
  };
  const categoryDefinitions = [
    {
      name: "Electronics",
      iconName: "smartphone",
      leaves: ["Phones", "Laptops", "Audio", "Wearables", "Accessories"],
    },
    {
      name: "Home",
      iconName: "house",
      leaves: ["Furniture", "Kitchen", "Lighting", "Bedding", "Storage"],
    },
    {
      name: "Fashion",
      iconName: "shirt",
      leaves: ["Clothing", "Shoes", "Bags", "Jewelry", "Accessories"],
    },
    {
      name: "Beauty",
      iconName: "sparkles",
      leaves: ["Skincare", "Makeup", "Hair care", "Fragrance", "Tools"],
    },
    {
      name: "Sports",
      iconName: "dumbbell",
      leaves: ["Fitness", "Camping", "Cycling", "Team sports", "Outdoor"],
    },
    {
      name: "Books",
      iconName: "book",
      leaves: [
        "Fiction",
        "Non-fiction",
        "Children's books",
        "Comics",
        "Learning",
      ],
    },
    {
      name: "Toys",
      iconName: "gamepad2",
      leaves: ["Building toys", "Games", "Dolls", "Outdoor play", "Puzzles"],
    },
    {
      name: "Food",
      iconName: "shopping-basket",
      leaves: ["Pantry", "Snacks", "Drinks", "Coffee & tea", "Fresh picks"],
    },
  ] as const;
  const categories: Category[] = categoryDefinitions.flatMap(
    ({ name, iconName, leaves }) => {
      const id = uid();
      const slug = name.toLowerCase();
      const attributes = categoryAttributes[name];
      return [
        { id, slug, name, parentId: null, iconName, attributes },
        ...leaves.map((leaf) => ({
          id: uid(),
          slug: `${slug}-${leaf.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
          name: leaf,
          parentId: id,
          iconName: "package",
          attributes,
        })),
      ];
    },
  );
  // One realistic name per category x leaf (the leaf order of `categoryDefinitions`).
  const productNames = [
    [
      "Nova X5 Smartphone 128 GB",
      "Aero 14 Ultrabook Laptop",
      "Pulse ANC Wireless Headphones",
      "FitBand 7 Smart Watch",
      "Slim 20000 mAh Power Bank",
    ],
    [
      "Oakline Writing Desk",
      "Cast-Iron Skillet 26 cm",
      "Arc Floor Lamp, Warm White",
      "Cotton Percale Bedding Set",
      "Stackable Storage Bins, 3-Pack",
    ],
    [
      "Everyday Cotton T-Shirt",
      "Cloudstep Running Sneakers",
      "Canvas Weekender Tote",
      "Sterling Silver Hoop Earrings",
      "Merino Wool Scarf",
    ],
    [
      "Hydra Barrier Moisturizer 50 ml",
      "Velvet Matte Lipstick",
      "Repair Shampoo 400 ml",
      "Citrus Dawn Eau de Toilette",
      "Jade Facial Roller",
    ],
    [
      "Adjustable Dumbbell Set 20 kg",
      "Two-Person Dome Tent",
      "Road Bike Helmet",
      "Match Football Size 5",
      "Trail Hydration Backpack 12 L",
    ],
    [
      "The Lantern Keeper (Novel)",
      "Money in Plain English",
      "The Little Fox Bedtime Stories",
      "Skyward Chronicles, Vol. 1",
      "Beginner's Guide to Vietnamese",
    ],
    [
      "Brick City Builder Set, 500 pcs",
      "Family Strategy Board Game",
      "Plush Rabbit Doll 30 cm",
      "Kids Balance Bike",
      "1000-Piece Landscape Puzzle",
    ],
    [
      "Jasmine Rice 5 kg",
      "Sea Salt Cashew Mix",
      "Sparkling Lychee Water, 6-Pack",
      "Highland Arabica Coffee Beans 500 g",
      "Seasonal Fruit Box 2 kg",
    ],
  ];
  const products: ProductDetail[] = Array.from({ length: 40 }, (_, i) => {
    const categoryIndex = i % 8;
    const category = categories[categoryIndex * 6];
    const leaf = categories[categoryIndex * 6 + 1 + Math.floor(i / 8)];
    const seller = sellers[categorySeller[categoryIndex]];
    const name = productNames[categoryIndex][Math.floor(i / 8)];
    const content = catalogContent[categoryIndex][Math.floor(i / 8)];
    const price = content.price;
    const images = productArtwork(category.slug, i, leaf.slug);
    const ratingCount = 20 + i * 3;
    const optionName = content.option.name;
    const optionValues = content.option.values.slice(
      0,
      Math.min((i % 6) + 1, content.option.values.length),
    );
    const variants = optionValues.map((value, v) => ({
      id: uid(),
      sku: `SKU-${i + 1}-${v + 1}`,
      options: { [optionName]: value },
      price,
      stock: i % 11 === 0 ? 0 : 10 + v,
      weightGrams: 500,
    }));
    return {
      id: uid(),
      slug: slugify(name),
      name,
      imageUrl: images[0],
      price,
      ...(i % 3 === 0 ? { compareAtPrice: compareAtFor(price) } : {}),
      rating: "4.7",
      ratingCount,
      soldCount: i * 7,
      variantCount: variants.length,
      seller,
      inStock: variants.some((v) => v.stock > 0),
      description: content.description,
      images,
      attributes: [],
      options: [{ name: optionName, values: optionValues }],
      variants,
      category: { slug: leaf.slug, name: leaf.name },
      status: "LIVE",
      specs: specsFor(category.slug),
      reviews: seededReviews(i),
      ratingBreakdown: ratingBreakdown(ratingCount, i),
      shippingEstimate: {
        destination: seller.location,
        minDays: 2 + (categorySeller[categoryIndex] % 2),
        maxDays: 4 + (categorySeller[categoryIndex] % 2),
        fee: "25000",
      },
    };
  });
  const statuses: SellerOrderDetail["status"][] = [
    "PENDING_PAYMENT",
    "PAID",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "DELIVERED",
    "COMPLETED",
    "CANCELLED",
    "RETURN_REQUESTED",
    "RETURNED",
    "REFUNDED",
    "DELIVERY_FAILED",
  ];
  const sellerProducts = sellers
    .slice(0, 3)
    .map((seller) =>
      products.filter(
        (product) =>
          product.seller.id === seller.id &&
          product.variants.some((variant) => variant.stock > 0),
      ),
    );
  const intents: PaymentIntent[] = [];
  const orders: (SellerOrderDetail & { ownerId: string })[] = [0, 1, 2].flatMap(
    (shopper) =>
      statuses.map((status, index) => {
        const i = shopper * statuses.length + index;
        const sellerIndex = (index + shopper + 1) % 3;
        const sellerCatalog = sellerProducts[sellerIndex];
        const product = sellerCatalog[Math.floor(i / 3) % sellerCatalog.length];
        const variant = product.variants[0];
        // Seed enough historical sales to exercise both withdrawal paths.
        const quantity = status === "COMPLETED" ? 20 : 1;
        const gross = new Big(variant.price).times(quantity).toFixed(0);
        const timeline = timelineFor(status, i, Date.now());
        const createdAt = timeline[0].at;
        const intentId = uid();
        const parentOrderId = uid();
        const parentNumber = `ORD-261105-${String(i + 1).padStart(4, "0")}`;
        if (status === "PENDING_PAYMENT") variant.stock -= 1;
        const paymentStatus =
          status === "PENDING_PAYMENT"
            ? "CREATED"
            : status === "CANCELLED"
              ? // One cancelled order per kind of unpaid ending, so finance has failed / expired payments to look at.
                (["EXPIRED", "FAILED", "CANCELLED"] as const)[shopper]
              : "SUCCEEDED";
        intents.push({
          id: intentId,
          parentOrderId,
          orderNumber: parentNumber,
          method: "VIETQR",
          status: paymentStatus,
          amount: new Big(gross).plus(SEED_SHIPPING_FEE).toFixed(0),
          expiresAt: new Date(Date.parse(createdAt) + 900000).toISOString(),
          ...(paymentStatus === "FAILED"
            ? { failureReason: "The bank declined the transfer" }
            : paymentStatus === "EXPIRED"
              ? { failureReason: "Payment window expired" }
              : {}),
        });
        return {
          ownerId: `phone:090000000${shopper + 1}`,
          id: uid(),
          orderNumber: `${parentNumber}-A`,
          parentOrderId,
          paymentIntentId: intentId,
          seller: product.seller,
          status,
          itemsPreview: [
            {
              name: product.name,
              imageUrl: product.imageUrl,
              variantLabel: Object.values(variant.options).join(" / "),
              quantity,
            },
          ],
          itemCount: quantity,
          total: new Big(gross).plus(SEED_SHIPPING_FEE).toFixed(0),
          createdAt,
          actions:
            status === "PENDING_PAYMENT"
              ? ["PAY", "CANCEL"]
              : status === "SHIPPED"
                ? ["TRACK"]
                : status === "DELIVERED"
                  ? ["CONFIRM_RECEIVED", "TRACK"]
                  : [],
          items: [
            {
              id: uid(),
              variantId: variant.id,
              name: product.name,
              imageUrl: product.imageUrl,
              variantLabel: Object.values(variant.options).join(" / "),
              quantity,
              unitPrice: variant.price,
              lineTotal: gross,
            },
          ],
          shippingAddress: {
            recipient: `Demo shopper ${shopper + 1}`,
            phone: `090000000${shopper + 1}`,
            address: "Ho Chi Minh City",
          },
          shippingFee: SEED_SHIPPING_FEE,
          discount: "0",
          payment: { intentId, method: "VIETQR", status: paymentStatus },
          timeline,
          ...([
            "SHIPPED",
            "DELIVERED",
            "COMPLETED",
            "RETURN_REQUESTED",
            "RETURNED",
            "REFUNDED",
            "DELIVERY_FAILED",
          ].includes(status)
            ? {
                shipment: {
                  carrier: "Mock carrier",
                  trackingNo: `TRACK-${i + 1}`,
                  events: (() => {
                    const shippedAt = timeline.find(
                      (entry) => entry.status === "SHIPPED",
                    )!.at;
                    const deliveredAt = timeline.find(
                      (entry) => entry.status === "DELIVERED",
                    )?.at;
                    const failedAt = timeline.find(
                      (entry) => entry.status === "DELIVERY_FAILED",
                    )?.at;
                    const terminalAt = deliveredAt ?? failedAt;
                    const inTransitAt = terminalAt
                      ? new Date(
                          (Date.parse(shippedAt) + Date.parse(terminalAt)) / 2,
                        ).toISOString()
                      : new Date(
                          Date.parse(shippedAt) +
                            Math.min(
                              10 * 60000,
                              (Date.now() - Date.parse(shippedAt)) / 2,
                            ),
                        ).toISOString();
                    return [
                      {
                        status: "PICKED_UP",
                        at: shippedAt,
                        location: product.seller.location,
                      },
                      {
                        status: "IN_TRANSIT",
                        at: inTransitAt,
                        location: "Regional sorting center",
                      },
                      ...(failedAt
                        ? [
                            {
                              status: "DELIVERY_FAILED",
                              at: failedAt,
                              location: "Recipient city",
                            },
                          ]
                        : []),
                    ];
                  })(),
                },
              }
            : {}),
          buyer: {
            maskedName: "Demo shopper",
            maskedPhone: `090****00${shopper + 1}`,
          },
          money: {
            gross,
            commission: new Big(gross).times("0.05").toFixed(0),
            vatOnCommission: new Big(new Big(gross).times("0.05").toFixed(0))
              .times("0.1")
              .toFixed(0),
            net: new Big(gross)
              .plus(SEED_SHIPPING_FEE)
              .minus(new Big(gross).times("0.05").toFixed(0))
              .minus(
                new Big(new Big(gross).times("0.05").toFixed(0))
                  .times("0.1")
                  .toFixed(0),
              )
              .toFixed(0),
            escrowStatus: "PENDING",
          },
        };
      }),
  );
  const db = {
    seedVersion: SEED_VERSION,
    sellers,
    categories,
    products,
    cart: [],
    orders,
    intents,
    onboarding: Object.fromEntries(
      sellers.map((seller, i) => [
        seller.id,
        {
          status: i === 3 ? "DRAFT" : "APPROVED",
          currentStep: "shop",
          steps: i === 3 ? {} : { bank: demoBank(seller, i) },
        },
      ]),
    ),
    settings: Object.fromEntries(
      sellers.map((seller) => [
        seller.id,
        {
          shopName: seller.name,
          description: "",
          location: seller.location,
          contactPhone: "",
          contactEmail: "",
          notifications: { newOrder: true, lowStock: true, payout: true },
        },
      ]),
    ),
    movements: {},
    keys: {},
    notificationReadAt: {},
  } as unknown as DB; // `returns` is added by seedReturns (also used to migrate old storage)
  seedReturns(db);
  return db;
}
const key = "payment-commerce-db-v4";
const legacyKey = "payment-commerce-db-v3";
let memory: DB | undefined;
// The simulator and seller portal can be open in separate tabs.
if (typeof window !== "undefined")
  window.addEventListener?.("storage", (event) => {
    if (event.key === key) reloadCommerceDB();
  });

function demoBank(seller: SellerRef, index: number) {
  return {
    bankName: "Jadeway Bank",
    accountHolder: seller.name,
    accountNumber: "000000100" + index,
  };
}
function migrateStoredData(db: DB): boolean {
  let changed = false;
  if (db.categories.some((category) => / essentials$/i.test(category.name))) {
    const previousCategories = db.categories;
    const categories = seed().categories;
    const leavesByRoot = new Map<string, Category[]>();
    for (const category of categories) {
      if (!category.parentId) continue;
      const parent = categories.find((item) => item.id === category.parentId);
      if (!parent) continue;
      const leaves = leavesByRoot.get(parent.slug) ?? [];
      leaves.push(category);
      leavesByRoot.set(parent.slug, leaves);
    }
    const assignedByRoot = new Map<string, number>();
    for (const product of db.products) {
      const category = previousCategories.find(
        (item) => item.slug === product.category.slug,
      );
      const root = category?.parentId
        ? previousCategories.find((item) => item.id === category.parentId)
        : category;
      const leaves = root ? leavesByRoot.get(root.slug) : undefined;
      if (!root || !leaves?.length) continue;
      const assigned = assignedByRoot.get(root.slug) ?? 0;
      const leaf = leaves[assigned % leaves.length];
      product.category = { slug: leaf.slug, name: leaf.name };
      assignedByRoot.set(root.slug, assigned + 1);
    }
    db.categories = categories;
    changed = true;
  }
  if (!db.notificationReadAt) {
    db.notificationReadAt = {};
    changed = true;
  }
  if (!db.returns) {
    seedReturns(db);
    changed = true;
  }
  db.sellers.slice(0, 3).forEach((seller, i) => {
    const application = db.onboarding[seller.id];
    if (
      application?.status === "APPROVED" &&
      !application.steps.bank &&
      !Object.keys(application.steps).length
    ) {
      application.steps.bank = demoBank(seller, i);
      changed = true;
    }
  });
  for (const order of db.orders) {
    const net = new Big(order.money.gross)
      .plus(order.shippingFee)
      .minus(order.money.commission)
      .minus(order.money.vatOnCommission)
      .toFixed(0);
    if (order.money.net !== net) {
      order.money.net = net;
      changed = true;
    }
  }
  return changed;
}
export function getDB(): DB {
  if (memory) return memory;
  try {
    localStorage.removeItem(legacyKey);
    const value = localStorage.getItem(key);
    if (value) {
      const stored = JSON.parse(value) as DB;
      // Old seed (or none): drop it and re-seed instead of showing stale placeholder data.
      if (stored.seedVersion === SEED_VERSION) {
        memory = stored;
        if (migrateStoredData(memory))
          localStorage.setItem(key, JSON.stringify(memory));
        return memory;
      }
    }
    memory = seed();
    localStorage.setItem(key, JSON.stringify(memory));
    return memory;
  } catch {
    /* in-memory fallback */
  }
  return (memory = seed());
}
export function saveDB(): void {
  try {
    localStorage.setItem(key, JSON.stringify(getDB()));
  } catch {
    /* in-memory fallback */
  }
}
export function resetCommerceDB(): void {
  localStorage.removeItem(legacyKey);
  localStorage.removeItem("payment-uploads-mock-v1");
  memory = seed();
  saveDB();
}
export function reloadCommerceDB(): void {
  memory = undefined;
}
