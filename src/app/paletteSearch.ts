import { api } from "../api/client";
import { request } from "../features/banking/client";
import type {
  AdminSellerOrderRow,
  AdminCustomerRow,
} from "../features/admin-marketplace/types";
import type {
  AdminReturnSummary,
  PageResponse,
} from "../features/commerce/types";
import { canOpen } from "./backOfficeRoles";

export interface PaletteRecord {
  label: string;
  to: string;
}

const enc = encodeURIComponent;

/**
 * Records the command palette can jump to for a typed id, number, name or phone.
 * Each source is asked only when the role may open the page it links to, so a role never
 * triggers a request for data it cannot see. A source that fails is skipped.
 */
export async function searchRecords(
  roles: readonly string[] | undefined,
  text: string,
): Promise<PaletteRecord[]> {
  const q = text.trim();
  if (!q) return [];
  const needle = q.toLowerCase();
  const sources: [string, () => Promise<PaletteRecord[]>][] = [
    [
      "/admin/marketplace/customers",
      async () =>
        (
          await request<PageResponse<AdminCustomerRow>>(
            `/admin/customers?q=${enc(q)}&size=5`,
          )
        ).content.map((c) => ({
          label: `Customer: ${c.fullName} · ${c.phone}`,
          to: `/admin/marketplace/customers/${c.id}`,
        })),
    ],
    [
      "/admin/marketplace/orders",
      async () =>
        (
          await request<PageResponse<AdminSellerOrderRow>>(
            `/admin/marketplace-orders?q=${enc(q)}&size=5`,
          )
        ).content.map((o) => ({
          label: `Order: ${o.orderNumber}`,
          to: `/admin/marketplace/orders/${o.id}`,
        })),
    ],
    [
      "/admin/marketplace/returns",
      async () =>
        (
          await request<PageResponse<AdminReturnSummary>>(
            `/admin/returns?q=${enc(q)}&size=5`,
          )
        ).content.map((r) => ({
          label: `Return: ${r.returnNumber}`,
          to: `/admin/marketplace/returns/${r.id}`,
        })),
    ],
    [
      "/admin/ledger",
      async () =>
        (
          await request<{ id: string; reference: string }[]>(
            `/admin/ledger/journals?reference=${enc(q)}`,
          )
        )
          .slice(0, 5)
          .map((j) => ({
            label: `Transaction: ${j.reference}`,
            to: `/admin/ledger/journals/${j.id}`,
          })),
    ],
    [
      "/admin/payments",
      async () => {
        const { data } = await api.GET("/payments", {
          params: { query: { size: 100 } },
        });
        return (data?.content ?? [])
          .filter((p) => p.id.toLowerCase().includes(needle))
          .slice(0, 5)
          .map((p) => ({
            label: `Payment: ${p.id}`,
            to: `/admin/payments/${p.id}`,
          }));
      },
    ],
    [
      "/admin/customers",
      async () =>
        (
          (await api.GET("/customers", { params: { query: { q, size: 5 } } }))
            .data?.content ?? []
        ).map((c) => ({
          label: `Customer (payments): ${c.firstName} ${c.lastName}`,
          to: `/admin/customers/${c.id}`,
        })),
    ],
    [
      "/admin/orders",
      async () =>
        (
          (await api.GET("/orders", { params: { query: { q, size: 5 } } })).data
            ?.content ?? []
        ).map((o) => ({
          label: `Order (payments): ${o.orderCode}`,
          to: `/admin/orders/${o.id}`,
        })),
    ],
  ];
  const results = await Promise.allSettled(
    sources.filter(([path]) => canOpen(roles, path)).map(([, run]) => run()),
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}
