"use client";

/** Hands a CSV string to the browser as a download. */
export function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** `applicants-2026-12-19.csv`, with "-selected" when it is part of a list. */
export function csvFilename(kind: string, selected = false) {
  const today = new Date().toISOString().slice(0, 10);
  return `${kind}${selected ? "-selected" : ""}-${today}.csv`;
}
