import { apiFetch } from "../lib/api";

export type LeadStatus = "New" | "Contacted" | "Interested" | "Visit Scheduled" | "Closed" | "Lost";

export type Lead = {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  budget: string;
  bedrooms: number | string;
  status: LeadStatus;
  created_at: string;
  notes?: string;
};

export type ImportResult = {
  imported: number;
  errors: { line: number; message: string }[];
};

async function errorMessage(res: Response, defaultMessage: string) {
  const data = await res.json().catch(() => null);
  if (Array.isArray(data?.message)) {
    return data.message[0];
  }
  return data?.message || defaultMessage;
}

export async function fetchLeads(): Promise<Lead[]> {
  const res = await apiFetch("/leads");
  if (!res.ok) throw new Error("Failed to load leads");
  return res.json();
}

export async function createLead(data: Partial<Lead>): Promise<Lead> {
  const res = await apiFetch("/leads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Could not save the lead. Please try again."));
  return res.json();
}

export async function updateLead(id: string, data: Partial<Lead>): Promise<Lead> {
  const res = await apiFetch(`/leads/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to update lead"));
  return res.json();
}

export async function deleteLead(id: string): Promise<void> {
  const res = await apiFetch(`/leads/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete lead");
}

export async function downloadLeads(format: "csv" | "json"): Promise<void> {
  const res = await apiFetch(`/leads/export?format=${format}`);
  if (!res.ok) throw new Error("Failed to export leads");

  const file = await res.blob();
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `leads.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importLeads(leads: unknown[]): Promise<ImportResult> {
  const res = await apiFetch("/leads/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ leads }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to import leads"));
  return res.json();
}
