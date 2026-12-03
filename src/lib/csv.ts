// RFC-style quoted CSV; supports escaped quotes, commas and quoted newlines.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  text = text.replace(/^\uFEFF/, "");
  const endCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
  };
  const endRow = () => {
    endCell();
    if (row.some((x) => x.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += ch;
      continue;
    }
    if (ch === ",") {
      endCell();
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
      continue;
    }
    if (closed) throw new Error("Unexpected characters after a quoted CSV field");
    if (ch === '"') {
      if (cell) throw new Error("Unexpected quote in CSV field");
      quoted = true;
    } else cell += ch;
    if (cell.length > 4000) throw new Error("CSV field is too long");
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  if (row.length || cell || closed) endRow();
  if (rows.length > 101) throw new Error("Import up to 100 rows at a time");
  if (!rows.length) throw new Error("CSV is empty");
  if (rows[0].length > 80 || rows.some((r) => r.length !== rows[0].length))
    throw new Error("CSV must have consistent columns (maximum 80)");
  return rows;
}
export function csvCell(value: unknown): string {
  let s = String(value ?? "");
  // Spreadsheet formula injection prevention, including leading whitespace.
  if (/^[\s]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function encodeCsv(rows: unknown[][]) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
