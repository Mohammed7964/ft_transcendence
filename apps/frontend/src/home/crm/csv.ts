const COLUMN_NAMES: Record<string, string> = {
  "full name": "name",
  nom: "name",
  "phone number": "phone",
  tel: "phone",
  telephone: "phone",
  "téléphone": "phone",
  mobile: "phone",
  "e-mail": "email",
  mail: "email",
  ville: "city",
};

function findSeparator(text: string): string {
  const firstLine = text.split("\n")[0];
  const commas = firstLine.split(",").length;
  const semicolons = firstLine.split(";").length;
  if (semicolons > commas) {
    return ";";
  }
  return ",";
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  if (text.startsWith("\uFEFF")) {
    text = text.slice(1);
  }
  const separator = findSeparator(text);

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
    } else if (char === separator) {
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

  const filled = lines.filter((cells) => cells.some((value) => value.trim() !== ""));
  if (filled.length === 0) {
    return [];
  }

  const header = filled[0].map((name) => {
    const clean = name.trim().toLowerCase();
    return COLUMN_NAMES[clean] ?? clean;
  });

  return filled.slice(1).map((cells) => {
    const lead: Record<string, string> = {};
    header.forEach((name, index) => {
      lead[name] = cells[index] ?? "";
    });
    return lead;
  });
}
