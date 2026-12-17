import { useQuery, type QueryClient } from "@tanstack/react-query";
import { request } from "../../banking/client";
import type { PageResponse } from "../../commerce/types";
import type { Finance, Settlement } from "./types";

export function useFinance() {
  return useQuery({
    queryKey: ["commerce", "seller", "finance"],
    queryFn: () => request<Finance>("/seller/finance"),
    refetchOnWindowFocus: "always",
    refetchInterval: (q) =>
      q.state.data && q.state.data.inTransit !== "0" ? 5000 : false,
  });
}
export function refreshBalances(client: QueryClient) {
  for (const resource of ["finance", "payouts", "dashboard"])
    void client.invalidateQueries({
      queryKey: ["commerce", "seller", resource],
    });
  void client.invalidateQueries({ queryKey: ["bank-sim", "payouts"] });
}
export function settlements(from: string, to: string, page: number, size = 10) {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return request<PageResponse<Settlement>>(
    "/seller/finance/settlements?" + params,
  );
}
export async function exportSettlements(from: string, to: string) {
  const columns = [
    "orderNumber",
    "settledAt",
    "gross",
    "shipping",
    "commission",
    "vat",
    "refunded",
    "net",
  ] as const;
  const rows = [columns.join(",")];
  for (let page = 0; ; page++) {
    const result = await settlements(from, to, page, 100);
    for (const line of result.content) {
      rows.push(
        columns
          .map(
            (k) =>
              '"' +
              line[k].replace(/^[=+@-]/, "'$&").replaceAll('"', '""') +
              '"',
          )
          .join(","),
      );
    }
    if (page + 1 >= result.totalPages) break;
  }
  const a = document.createElement("a");
  a.download = "settlements.csv";
  a.href = URL.createObjectURL(
    new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
