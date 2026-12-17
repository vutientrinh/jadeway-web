export type Money = string;
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
export interface SellerRef {
  id: string;
  slug: string;
  name: string;
  location: string;
  rating: string;
}
export interface Category {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  iconName: string;
  attributes?: string[];
  productCount?: number;
}
export interface CategoryTreeItem extends Category {
  children: Category[];
}
export type NotificationKind = "ORDER" | "PAYMENT" | "WALLET" | "ACCOUNT";
export interface ShopperNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
}
export interface UnreadCount {
  count: number;
}
export interface OrderSummary {
  toPay: number;
  toShip: number;
  toReceive: number;
  toConfirm: number;
}
export interface ProductSummary {
  category?: { slug: string; name: string };
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
  price: Money;
  compareAtPrice?: Money;
  rating: string;
  ratingCount: number;
  soldCount: number;
  variantCount?: number;
  seller: SellerRef;
  inStock: boolean;
}
export interface Variant {
  id: string;
  sku: string;
  options: Record<string, string>;
  price: Money;
  compareAtPrice?: Money;
  stock: number;
  weightGrams: number;
}
export interface ProductSpec {
  label: string;
  value: string;
}
export interface ProductReview {
  id: string;
  displayName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
  verifiedPurchase: boolean;
}
export type RatingBreakdown = Record<1 | 2 | 3 | 4 | 5, number>;
export interface ProductShippingEstimate {
  destination: string;
  minDays: number;
  maxDays: number;
  fee: Money;
}
export type ProductStatus =
  "DRAFT" | "PENDING_REVIEW" | "LIVE" | "REJECTED" | "HIDDEN";
export interface ProductDetail extends ProductSummary {
  description: string;
  images: string[];
  /** First gallery item on the PDP when present (no seeded product has one). */
  video?: ProductVideo;
  attributes: { name: string; value: string }[];
  options: { name: string; values: string[] }[];
  variants: Variant[];
  category: { slug: string; name: string };
  status: ProductStatus;
  specs?: ProductSpec[];
  reviews?: ProductReview[];
  ratingBreakdown?: RatingBreakdown;
  shippingEstimate?: ProductShippingEstimate;
  returnWindowDays?: number;
  shippingDimensions?: { lengthCm: number; widthCm: number; heightCm: number };
}
export type SellerOrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "CONFIRMED"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED"
  | "RETURN_REQUESTED"
  | "RETURNED"
  | "REFUNDED"
  | "DELIVERY_FAILED";
export type PaymentIntentStatus =
  | "CREATED"
  | "PROCESSING"
  | "REQUIRES_ACTION"
  | "SUCCEEDED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";
export type PaymentMethod = "WALLET" | "VIETQR";
export interface PaymentIntent {
  id: string;
  parentOrderId: string;
  orderNumber: string;
  method: PaymentMethod;
  status: PaymentIntentStatus;
  amount: Money;
  expiresAt: string;
  reference?: string;
  qrPayload?: string;
  otpRequired?: boolean;
  otpId?: string;
  failureReason?: string;
}
export interface SellerProfile extends SellerRef {
  description: string;
  logoUrl: string;
  bannerUrl: string;
  productCount: number;
  joinedAt: string;
  responseRate: string;
}
export interface CatalogHome {
  banners: {
    id: string;
    title: string;
    subtitle: string;
    href: string;
    imageUrl: string;
  }[];
  deals: ProductSummary[];
  recommended: ProductSummary[];
  categories: Category[];
  /** Days a shopper can return a delivered order (shopper-readable, for info cards). */
  returnWindowDays?: number;
}
export interface Campaign {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string;
  image: string;
  tone: "brand" | "deal" | "neutral";
}
export interface CartItem {
  id: string;
  variantId: string;
  productSlug: string;
  name: string;
  variantLabel: string;
  imageUrl: string;
  unitPrice: Money;
  quantity: number;
  stock: number;
  maxQuantity: number;
  selected: boolean;
  available: boolean;
  priceChangedFrom?: Money;
}
export interface Cart {
  groups: { seller: SellerRef; items: CartItem[] }[];
  selectedCount: number;
  selectedSubtotal: Money;
}
export interface ShippingOption {
  id: string;
  name: string;
  fee: Money;
  etaDays: number;
}
export interface CheckoutQuote {
  groups: {
    seller: SellerRef;
    items: CartItem[];
    subtotal: Money;
    shippingOptions: ShippingOption[];
    selectedShippingOptionId: string;
    shippingFee: Money;
  }[];
  itemsTotal: Money;
  shippingTotal: Money;
  discount: Money;
  total: Money;
  walletAvailable: Money;
  warnings: string[];
}
export interface CheckoutRequest {
  cartItemIds: string[];
  addressId: string;
  shippingOptionIds: Record<string, string>;
  paymentMethod: PaymentMethod;
  notes?: Record<string, string>;
}
export interface CheckoutResult {
  parentOrderId: string;
  orderNumber: string;
  sellerOrders: {
    id: string;
    orderNumber: string;
    seller: SellerRef;
    total: Money;
  }[];
  paymentIntent: PaymentIntent;
}
export type ShopperOrderTab =
  | "TO_PAY"
  | "TO_SHIP"
  | "SHIPPING"
  | "TO_RECEIVE"
  | "DELIVERED"
  | "TO_CONFIRM"
  | "RETURNS"
  | "CANCELLED";
export type OrderAction =
  "PAY" | "CANCEL" | "CONFIRM_RECEIVED" | "RETURN" | "TRACK";
export interface OrderItemPreview {
  name: string;
  imageUrl: string;
  variantLabel: string;
  quantity: number;
}
export interface ShopperOrder {
  id: string;
  orderNumber: string;
  parentOrderId: string;
  paymentIntentId: string;
  seller: SellerRef;
  status: SellerOrderStatus;
  itemsPreview: OrderItemPreview[];
  itemCount: number;
  total: Money;
  createdAt: string;
  actions: OrderAction[];
  /** Latest return on this order, when one exists (links to /me/returns/:id). */
  returnId?: string;
}
export interface OrderDetail extends ShopperOrder {
  items: (OrderItemPreview & {
    /** The `orderItemId` used by returns. */
    id: string;
    variantId?: string;
    unitPrice: Money;
    lineTotal: Money;
  })[];
  shippingAddress: { recipient: string; phone: string; address: string };
  shippingFee: Money;
  discount: Money;
  /** The shopper pressed "Confirm received". The order stays DELIVERED until `completesAt`. */
  receivedConfirmedAt?: string;
  /** When the daily job completes a DELIVERED order (end of the return window). */
  completesAt?: string;
  payment: {
    intentId: string;
    method: PaymentMethod;
    status: PaymentIntentStatus;
    paidAt?: string;
  };
  timeline: { status: SellerOrderStatus; at: string; note?: string }[];
  shipment?: {
    carrier: string;
    trackingNo: string;
    events: { status: string; at: string; location: string }[];
  };
}
export type OnboardingStep = "shop" | "owner" | "documents" | "bank" | "terms";
export type OnboardingStatus =
  "DRAFT" | "UNDER_REVIEW" | "APPROVED" | "REJECTED";
export interface Onboarding {
  status: OnboardingStatus;
  currentStep: OnboardingStep;
  steps: OnboardingSteps;
  rejectionReason?: string;
}
export interface SellerDashboard {
  toConfirm: number;
  toPack: number;
  readyToShip: number;
  revenueToday: { gross: Money; net: Money };
  revenue30d: { gross: Money; net: Money };
  pendingEscrow: Money;
  walletBalance: Money;
  lowStockCount: number;
  cancelRate: string;
  lateShipRate: string;
  confirmDeadlines: { orderId: string; orderNumber: string; dueAt: string }[];
}
export type SellerProduct = ProductSummary & {
  status: ProductStatus;
  variantCount: number;
  totalStock: number;
};
export interface InventoryRow {
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  onHand: number;
  reserved: number;
  available: number;
}
export type SellerOrderTab =
  | "TO_CONFIRM"
  | "TO_PACK"
  | "READY_TO_SHIP"
  | "SHIPPING"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURNS";
export interface OnboardingSteps {
  shop?: {
    shopName: string;
    slug: string;
    description: string;
    location: string;
    contactPhone: string;
    contactEmail: string;
  };
  owner?: {
    fullName: string;
    dateOfBirth: string;
    idNumber: string;
    /** Reads give a `PrivateFile`; writes send `{uploadId}`. */
    idFrontImage: string | PrivateFile | UploadRef;
    idBackImage: string | PrivateFile | UploadRef;
  };
  documents?: {
    businessType: "INDIVIDUAL" | "HOUSEHOLD" | "COMPANY";
    businessRegistrationNo?: string;
    taxCode?: string;
    /** Legacy names (before uploads). */
    documentNames?: string[];
    /** Reads give `PrivateFile[]`; writes send `[{uploadId, name}]`. */
    documents?: (PrivateFile | (UploadRef & { name: string }))[];
  };
  bank?: { bankName: string; accountNumber: string; accountHolder: string };
  terms?: { acceptedCommissionPlan: "STANDARD_5"; acceptedAt: string };
}
export interface SellerSettings {
  shopName: string;
  description: string;
  location: string;
  contactPhone: string;
  contactEmail: string;
  logoUrl?: string;
  bannerUrl?: string;
  /** Writes: a new logo / banner upload (reads still give `logoUrl` / `bannerUrl`). */
  logo?: UploadRef;
  banner?: UploadRef;
  notifications: { newOrder: boolean; lowStock: boolean; payout: boolean };
}
/** Reference to an uploaded file (docs/product/api/uploads.md §4). */
export interface UploadRef {
  uploadId: string;
}
/** A private file as read back: `url` is short-lived. */
export interface PrivateFile {
  objectKey: string;
  name: string;
  contentType: string;
  size: number;
  url: string;
  expiresAt: string;
}
/** Product video as read on the PDP (docs/product/api/uploads.md §5). */
export interface ProductVideo {
  url: string;
  posterUrl: string;
  durationSeconds: number;
}
export interface ProductWrite {
  name: string;
  categorySlug: string;
  description: string;
  /** Order = display order. `{url}` keeps an existing image; a bare string is the legacy data URI. */
  images: (UploadRef | { url: string } | string)[];
  /** `{uploadId}` sets or replaces, `null` removes, missing keeps the current video. */
  video?: (UploadRef & { durationSeconds?: number }) | null;
  attributes: ProductDetail["attributes"];
  options: ProductDetail["options"];
  variants: (Omit<Variant, "id"> & { id?: string })[];
  shippingDimensions?: { lengthCm: number; widthCm: number; heightCm: number };
}
export interface InventoryMovement {
  id: string;
  delta: number;
  reason: string;
  at: string;
}
export interface SellerOrderDetail extends OrderDetail {
  buyer: { maskedName: string; maskedPhone: string };
  money: {
    gross: Money;
    commission: Money;
    vatOnCommission: Money;
    net: Money;
    escrowStatus: string;
  };
}

export type ReturnReason =
  "DAMAGED" | "WRONG_ITEM" | "NOT_AS_DESCRIBED" | "CHANGED_MIND" | "OTHER";
export type ReturnStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "DISPUTED"
  | "REFUNDED"
  | "CLOSED"
  | "CANCELLED";
export type ReturnAction = "CANCEL" | "ESCALATE" | "MESSAGE";
export type ReturnActor = "SHOPPER" | "SELLER" | "SUPPORT" | "SYSTEM";
export type ReturnRefundTo = "ORIGINAL" | "WALLET";
export interface ReturnItem {
  orderItemId: string;
  name: string;
  imageUrl: string;
  variantLabel: string;
  unitPrice: Money;
  quantity: number;
}
export interface ReturnSummary {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  seller: SellerRef;
  status: ReturnStatus;
  reason: ReturnReason;
  itemCount: number;
  refundAmount: Money;
  createdAt: string;
  sellerDeadline?: string;
}
export interface ReturnDetail extends ReturnSummary {
  items: ReturnItem[];
  comment?: string;
  /** Private files: `url` is short-lived (uploads.md §4). */
  photos: PrivateFile[];
  refundTo: ReturnRefundTo;
  rejectionReason?: string;
  timeline: {
    status: ReturnStatus | "RECEIVED";
    at: string;
    note?: string;
    actor: ReturnActor;
  }[];
  messages: {
    id: string;
    from: "SHOPPER" | "SELLER" | "SUPPORT";
    text: string;
    at: string;
  }[];
  dispute?: {
    openedAt: string;
    note: string;
    outcome?: "REFUND" | "RELEASE";
    decidedAt?: string;
    decisionNote?: string;
  };
  refund?: {
    amount: Money;
    status: "PENDING" | "SUCCEEDED";
    journalRef?: string;
  };
  /** Shopper view only. */
  actions: ReturnAction[];
}
export interface Returnable {
  eligible: boolean;
  reason?: string;
  windowEndsAt?: string;
  items: {
    orderItemId: string;
    name: string;
    imageUrl: string;
    variantLabel: string;
    unitPrice: Money;
    maxQuantity: number;
  }[];
}
export interface ReturnCreate {
  orderId: string;
  items: { orderItemId: string; quantity: number }[];
  reason: ReturnReason;
  comment?: string;
  /** `{uploadId}` per photo (a bare string is the legacy inline picture). */
  photos: (UploadRef | string)[];
  refundTo: ReturnRefundTo;
}
export type SellerReturnTab =
  "TO_DECIDE" | "WAITING_GOODS" | "DISPUTED" | "DONE";
export type SellerReturnSummary = ReturnSummary & { buyer: string };
export type SellerReturnDetail = Omit<ReturnDetail, "actions"> & {
  buyer: string;
};
export type AdminReturnSummary = ReturnSummary & {
  customer: { name: string; phone: string };
};
export type AdminReturnDetail = Omit<ReturnDetail, "actions"> & {
  customer: { id: string; name: string; phone: string };
  sellerOrderId: string;
  paymentMethod: PaymentMethod;
};
