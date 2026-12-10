import { useQuery } from "@tanstack/react-query";
import { request } from "../banking/client";
import type {
  AdminReturnSummary,
  PageResponse,
  ReturnStatus,
} from "../commerce/types";
import type {
  AdminSellerOrderRow,
  ModerationProduct,
} from "../admin-marketplace/types";

/** Admin home reads the screens' own endpoints; Support and Finance homes read their summary endpoints (docs/product/api/backoffice.md). */
const HOME = ["backoffice-home"] as const;
const refetchInterval = 60_000;

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  subject: string;
  createdAt: string;
}

export const useModerationCount = () =>
  useQuery({
    queryKey: [...HOME, "moderation"],
    queryFn: () =>
      request<PageResponse<ModerationProduct>>(
        "/admin/catalog/moderation?size=5",
      ),
    refetchInterval,
  });

export const useSellersWaiting = () =>
  useQuery({
    queryKey: [...HOME, "sellers-waiting"],
    queryFn: () =>
      request<PageResponse<{ id: string }>>(
        "/admin/sellers?status=UNDER_REVIEW&size=1",
      ),
    refetchInterval,
  });

export const useReturnsByStatus = (status: ReturnStatus, size = 5) =>
  useQuery({
    queryKey: [...HOME, "returns", status, size],
    queryFn: () =>
      request<PageResponse<AdminReturnSummary>>(
        `/admin/returns?status=${status}&size=${size}`,
      ),
    refetchInterval,
  });

export const useFailedEvents = () =>
  useQuery({
    queryKey: [...HOME, "failed-events"],
    queryFn: () =>
      request<PageResponse<unknown>>("/outbox-events?status=FAILED&size=1"),
    refetchInterval,
  });

export const useLatestAudit = (count = 5) =>
  useQuery({
    queryKey: [...HOME, "audit", count],
    queryFn: async () =>
      (await request<AuditEntry[]>("/admin/audit-logs")).slice(0, count),
    refetchInterval,
  });

/** Seller orders paid but not shipped for more than 24 h (the `slaBreached` rule), oldest first. */
export const useStuckOrderList = (size = 5) =>
  useQuery({
    queryKey: [...HOME, "stuck-orders", size],
    queryFn: () =>
      request<PageResponse<AdminSellerOrderRow>>(
        `/admin/marketplace-orders?slaBreached=true&size=${size}`,
      ),
    refetchInterval,
  });
