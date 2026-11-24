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
  score: string;
  created_at: string;
  notes?: string;
};


export async function fetchLeads(token: string): Promise<Lead[]> {
  const res = await apiFetch(`/leads`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to load leads");
  return res.json();
}


export async function createLead(data: Partial<Lead>, token: string): Promise<Lead> {
  const res = await apiFetch(`/leads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to create lead");
  return res.json();
}

export async function updateLead(id: string, data: Partial<Lead>, token: string): Promise<Lead> {
  const res = await apiFetch(`/leads/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  if (!res.ok) {
    let message = "Failed to update lead";
    try {
      const payload = await res.json();
      if (payload?.message) {
        message = payload.message;
      }
    } catch {
      try {
        const text = await res.text();
        if (text) message = text;
      } catch {
        // ignore
      }
    }
    throw new Error(message);
  }

  return res.json();
}

export async function deleteLead(id: string, token: string): Promise<void> {
  const res = await apiFetch(`/leads/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to delete lead");
}

export type ImportResult = {
  imported: number;
  errors: { line: number; message: string }[];
};

export async function downloadLeads(format: "csv" | "json", token: string): Promise<void> {
  const res = await apiFetch(`/leads/export?format=${format}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to export leads");

  // Turn the answer into a file and click a hidden link to download it.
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

export async function importLeads(leads: unknown[], token: string): Promise<ImportResult> {
  const res = await apiFetch(`/leads/import`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ leads }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new Error(message || "Failed to import leads");
  }
  return data;
}
