export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number;
}

function escapeCsvCell(value: string | number): string {
  let s = String(value);
  // Neutralise spreadsheet formula injection (cells starting with = + - @).
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  // Quote any cell containing a comma, quote, or newline; escape embedded quotes by doubling them.
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const header = columns.map((c) => escapeCsvCell(c.header)).join(",");
  const body = rows.map((row) => columns.map((c) => escapeCsvCell(c.value(row))).join(","));
  return [header, ...body].join("\r\n");
}

/** Trigger a browser download of `content` as a file named `filename`. */
export function downloadFile(filename: string, content: string, mimeType: string): void {
  // Inside the Android app a WebView can't download blob: URLs, so hand the
  // file to the app, which saves it to Downloads.
  const bridge = (window as unknown as { SitareAndroid?: { saveFile(name: string, mime: string, text: string): void } }).SitareAndroid;
  if (bridge) {
    bridge.saveFile(filename, mimeType, content);
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCsv<T>(filename: string, rows: T[], columns: CsvColumn<T>[]): void {
  downloadFile(filename, toCsv(rows, columns), "text/csv;charset=utf-8;");
}
