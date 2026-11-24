import type { Lead } from "../../services/crmService";

// What the user chose in the filter bar.
export type Filters = {
  range: "7" | "30" | "90" | "all" | "custom";
  from: string; // "YYYY-MM-DD", only used when range is "custom"
  to: string;
  city: string; // "" means all cities
  status: string; // "" means all statuses
};

export const DEFAULT_FILTERS: Filters = { range: "30", from: "", to: "", city: "", status: "" };

export const STATUS_COLORS: Record<string, string> = {
  New: "#93c5fd",
  Contacted: "#60a5fa",
  Interested: "#3b82f6",
  "Visit Scheduled": "#2563eb",
  Closed: "#1e40af",
  Lost: "#94a3b8",
};

// A date as "YYYY-MM-DD" in the user's own time zone.
function dayKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// The first and last day of the chosen period.
export function getPeriod(filters: Filters, leads: Lead[]) {
  const today = new Date();

  if (filters.range === "custom") {
    return { from: filters.from || dayKey(today), to: filters.to || dayKey(today) };
  }

  if (filters.range === "all") {
    const days = leads.map((lead) => dayKey(new Date(lead.created_at))).sort();
    return { from: days[0] ?? dayKey(today), to: dayKey(today) };
  }

  const start = new Date(today);
  start.setDate(today.getDate() - (Number(filters.range) - 1));
  return { from: dayKey(start), to: dayKey(today) };
}

// Step 1: keep only the leads that match the filters.
export function filterLeads(leads: Lead[], filters: Filters) {
  const { from, to } = getPeriod(filters, leads);

  return leads.filter((lead) => {
    const day = dayKey(new Date(lead.created_at));
    if (day < from || day > to) return false;
    if (filters.city && lead.city !== filters.city) return false;
    if (filters.status && lead.status !== filters.status) return false;
    return true;
  });
}

// Step 2: group and count.

// New leads for every day of the period (days with 0 leads are kept).
export function leadsPerDay(leads: Lead[], from: string, to: string) {
  const counts: Record<string, number> = {};
  for (const lead of leads) {
    const day = dayKey(new Date(lead.created_at));
    counts[day] = (counts[day] || 0) + 1;
  }

  const result: { day: string; leads: number }[] = [];
  const current = new Date(from + "T00:00:00");
  const last = new Date(to + "T00:00:00");
  while (current <= last) {
    const key = dayKey(current);
    result.push({ day: key, leads: counts[key] || 0 });
    current.setDate(current.getDate() + 1);
  }
  return result;
}

// Leads per city, biggest first, at most 8 cities.
export function leadsByCity(leads: Lead[]) {
  const counts: Record<string, number> = {};
  for (const lead of leads) {
    const city = lead.city || "Unknown";
    counts[city] = (counts[city] || 0) + 1;
  }

  return Object.entries(counts)
    .map(([city, count]) => ({ city, leads: count }))
    .sort((a, b) => b.leads - a.leads)
    .slice(0, 8);
}

// Leads per status, in the pipeline order (empty statuses are skipped).
export function leadsByStatus(leads: Lead[]) {
  return Object.keys(STATUS_COLORS)
    .map((status) => ({
      status,
      leads: leads.filter((lead) => lead.status === status).length,
    }))
    .filter((item) => item.leads > 0);
}

// Step 5: the filtered leads as a CSV file (same rules as the backend export).
function csvCell(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

export function leadsToCsv(leads: Lead[]) {
  const columns: (keyof Lead)[] = ["name", "phone", "email", "status", "budget", "city", "bedrooms", "notes", "created_at"];
  const header = columns.join(",");
  const rows = leads.map((lead) => columns.map((column) => csvCell(lead[column])).join(","));
  return [header, ...rows].join("\n");
}

export function downloadText(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
