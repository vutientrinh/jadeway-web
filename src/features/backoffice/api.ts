import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "../banking/client";
import type {
  AdminNote,
  FinancePaymentDetail,
  FinancePaymentRow,
  FinanceRefundRow,
  FinanceSummary,
  PageResponse,
  PaymentsByDay,
  StaffNotification,
  SupportSummary,
} from "./types";

type Params = Record<string, string | number | undefined>;

export const backofficeKeys = {
  all: ["backoffice"] as const,
  notes: (subjectType: string, subjectId: string) =>
    ["backoffice", "notes", subjectType, subjectId] as const,
  notifications: ["backoffice", "notifications"] as const,
};

function query(params: Params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== "") search.set(key, String(value));
  return search.size ? `?${search}` : "";
}

export const useInternalNotes = (
  subjectType: AdminNote["subjectType"],
  subjectId: string,
  enabled = true,
) =>
  useQuery({
    queryKey: backofficeKeys.notes(subjectType, subjectId),
    queryFn: () =>
      request<AdminNote[]>(`/admin/notes${query({ subjectType, subjectId })}`),
    enabled: enabled && !!subjectId,
  });

export const useAddNote = (
  subjectType: AdminNote["subjectType"],
  subjectId: string,
) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      request<AdminNote>("/admin/notes", {
        method: "POST",
        body: JSON.stringify({ subjectType, subjectId, text }),
      }),
    meta: { suppressSuccessToast: true },
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: backofficeKeys.notes(subjectType, subjectId),
      }),
  });
};

export const useSupportSummary = () =>
  useQuery({
    queryKey: [...backofficeKeys.all, "support-summary"],
    queryFn: () => request<SupportSummary>("/admin/support/summary"),
  });

export const useFinanceSummary = () =>
  useQuery({
    queryKey: [...backofficeKeys.all, "finance-summary"],
    queryFn: () => request<FinanceSummary>("/admin/finance/summary"),
  });

export const useFinanceRefunds = (params: Params) =>
  useQuery({
    queryKey: [...backofficeKeys.all, "refunds", params],
    queryFn: () =>
      request<PageResponse<FinanceRefundRow>>(
        `/admin/finance/refunds${query(params)}`,
      ),
  });

export const useFinancePayments = (params: Params) =>
  useQuery({
    queryKey: [...backofficeKeys.all, "payments", params],
    queryFn: () =>
      request<PageResponse<FinancePaymentRow>>(
        `/admin/finance/payments${query(params)}`,
      ),
  });

export const useFinancePayment = (id: string) =>
  useQuery({
    queryKey: [...backofficeKeys.all, "payment", id],
    queryFn: () =>
      request<FinancePaymentDetail>(`/admin/finance/payments/${id}`),
    enabled: !!id,
  });

export const usePaymentsByDay = (params: Params) =>
  useQuery({
    queryKey: [...backofficeKeys.all, "payments-by-day", params],
    queryFn: () =>
      request<PaymentsByDay>(
        `/admin/finance/reports/payments-by-day${query(params)}`,
      ),
  });

export const useStaffNotifications = (params: Params = { size: 50 }) =>
  useQuery({
    queryKey: [...backofficeKeys.notifications, "list", params],
    queryFn: () =>
      request<PageResponse<StaffNotification>>(
        `/admin/notifications${query(params)}`,
      ),
  });

export const useStaffUnreadCount = () =>
  useQuery({
    queryKey: [...backofficeKeys.notifications, "unread"],
    queryFn: () =>
      request<{ count: number }>("/admin/notifications/unread-count"),
  });

export const useMarkStaffNotificationsRead = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids: string[] } | { all: true }) =>
      request<void>("/admin/notifications/read", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    meta: { suppressSuccessToast: true },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: backofficeKeys.notifications }),
  });
};
