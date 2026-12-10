import type { PaymentsByDay } from "./types";

export const CSV_HEADER =
  "date,intents,succeeded,failed,expired,cancelled,volume_vnd,refunded_vnd";

/** Payments-by-day report as CSV. Every cell is a date, an integer or a whole-VND string, so nothing needs quoting. */
export function paymentsByDayCsv(report: PaymentsByDay): string {
  const line = (label: string, r: PaymentsByDay["totals"]) =>
    [
      label,
      r.intents,
      r.succeeded,
      r.failed,
      r.expired,
      r.cancelled,
      r.volume,
      r.refunded,
    ].join(",");
  return [
    CSV_HEADER,
    ...report.rows.map((row) => line(row.date, row)),
    line("total", report.totals),
  ].join("\r\n");
}

export const paymentsByDayFileName = (report: PaymentsByDay) =>
  `payments-by-day_${report.from}_${report.to}.csv`;

/** Byte order mark so Excel reads the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

/** Starts a browser download of `text` as a CSV file. */
export function downloadCsv(fileName: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([BOM, `${text}\r\n`], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
