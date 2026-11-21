import { useState } from "react";
import type { ChangeEvent } from "react";
import { Trash2, X } from "lucide-react";
import { deleteLead, updateLead } from "../../../services/crmService";
import type { Lead, LeadStatus } from "../../../services/crmService";
import { Avatar } from "./Avatar";
import { StatusChip } from "./StatusChip";
import { STATUSES, formatBudget, formatDate } from "./leadUtils";

type LeadDetailsProps = {
  lead: Lead;
  token: string;
  onClose: () => void;
  onUpdated: (lead: Lead) => void;
  onDeleted: (id: string) => void;
  canDelete: boolean;
};

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-semibold text-slate-900">{value}</span>
    </div>
  );
}

export function LeadDetails({ lead, token, onClose, onUpdated, onDeleted, canDelete }: LeadDetailsProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (lead.isExample) {
      onDeleted(lead.id);
      return;
    }

    try {
      setDeleting(true);
      setError("");
      await deleteLead(lead.id, token);
      onDeleted(lead.id);
    } catch {
      setError("Could not delete this lead. Please try again.");
      setDeleting(false);
    }
  }

  async function handleStatusChange(event: ChangeEvent<HTMLSelectElement>) {
    const newStatus = event.target.value as LeadStatus;

    if (lead.isExample) {
      onUpdated({ ...lead, status: newStatus });
      setError("");
      return;
    }

    try {
      setSaving(true);
      setError("");
      const updated = await updateLead(lead.id, { status: newStatus }, token);
      onUpdated(updated);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not change the status. Please try again.";
      setError(message);
      console.error("Lead status update failed:", err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40">
      <button className="flex-1 cursor-default" onClick={onClose} aria-label="Close" />

      <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <Avatar name={lead.name} />
            <div>
              <p className="text-lg font-bold text-slate-900">{lead.name}</p>
              <p className="text-xs text-slate-500">Added {formatDate(lead.created_at)}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close details"
            className="grid h-9 w-9 place-items-center rounded-full border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-6 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">Status</p>
            <StatusChip status={lead.status} />
          </div>
          <select
            value={lead.status}
            onChange={handleStatusChange}
            disabled={saving}
            className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary disabled:opacity-60"
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          {saving && <p className="mt-2 text-xs text-slate-500">Saving...</p>}
          {error && <p className="mt-2 text-xs font-medium text-red-600">{error}</p>}
        </div>

        <p className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-400">Contact</p>
        <div className="mt-2 divide-y divide-slate-100">
          <InfoRow label="Phone" value={lead.phone || "—"} />
          <InfoRow label="Email" value={lead.email || "—"} />
        </div>

        <p className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-400">Looking for</p>
        <div className="mt-2 divide-y divide-slate-100">
          <InfoRow label="City" value={lead.city || "—"} />
          <InfoRow label="Budget" value={formatBudget(lead.budget)} />
          <InfoRow label="Bedrooms" value={lead.bedrooms ? String(lead.bedrooms) : "—"} />
        </div>

        {lead.notes && (
          <>
            <p className="mt-6 text-xs font-bold uppercase tracking-wider text-slate-400">Notes</p>
            <p className="mt-2 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">{lead.notes}</p>
          </>
        )}

        {canDelete && (
        <div className="mt-8 border-t border-slate-100 pt-6">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-red-200 px-5 py-3 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <Trash2 size={16} />
              Delete lead
            </button>
          ) : (
            <div className="rounded-2xl bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-700">Delete this lead? This cannot be undone.</p>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex-1 rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting ? "Deleting..." : "Yes, delete"}
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="flex-1 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        )}
      </aside>
    </div>
  );
}
