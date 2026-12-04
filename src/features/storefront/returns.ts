import type { ReturnReason, ReturnStatus } from "../commerce/types";

export const REASON_LABEL: Record<ReturnReason, string> = {
  DAMAGED: "Item arrived damaged",
  WRONG_ITEM: "Wrong item received",
  NOT_AS_DESCRIBED: "Not as described",
  CHANGED_MIND: "Changed my mind",
  OTHER: "Other",
};
export const REASONS = Object.keys(REASON_LABEL) as ReturnReason[];

export const isOpenReturn = (status: ReturnStatus) =>
  ["REQUESTED", "APPROVED", "REJECTED", "DISPUTED"].includes(status);
