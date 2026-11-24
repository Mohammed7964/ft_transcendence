// Turns the text of a CSV file into a list of rows.
// The first line is the header: each row becomes { name: "...", phone: "...", ... }.
// Handles values in quotes: "Big flat, sea view" and "He said ""maybe""".
export function parseCsv(text: string): Record<string, string>[] {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  // Excel sometimes adds an invisible character at the start of the file.
  if (text.startsWith("﻿")) {
    text = text.slice(1);
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      lines.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  row.push(cell);
  lines.push(row);

  // Remove empty lines at the end of the file.
  while (lines.length > 0 && lines[lines.length - 1].every((value) => value.trim() === "")) {
    lines.pop();
  }
  if (lines.length === 0) {
    return [];
  }

  const header = lines[0].map((name) => name.trim().toLowerCase());

  return lines.slice(1).map((cells) => {
    const lead: Record<string, string> = {};
    header.forEach((name, index) => {
      lead[name] = cells[index] ?? "";
    });
    return lead;
  });
}
