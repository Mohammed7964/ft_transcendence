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
  isExample?: boolean;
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
