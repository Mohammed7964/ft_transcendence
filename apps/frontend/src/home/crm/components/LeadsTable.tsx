import { useState } from "react";
import { Search, Trash2 } from "lucide-react";
import type { Lead } from "../../../services/crmService";
import { Avatar } from "./Avatar";
import { StatusChip } from "./StatusChip";
import { STATUSES, formatBudget, formatDate } from "./leadUtils";

type LeadsTableProps = {
  leads: Lead[];
  onSelect: (lead: Lead) => void;
  onDeleteMany: (leads: Lead[]) => Promise<void>;
  canDelete: boolean;
};

export function LeadsTable({ leads, onSelect, onDeleteMany, canDelete }: LeadsTableProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [checked, setChecked] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const text = search.trim().toLowerCase();

  const shown = leads.filter((lead) => {
    const matchesFilter = filter === "All" || lead.status === filter;
    const matchesSearch =
      text === "" ||
      lead.name.toLowerCase().includes(text) ||
      lead.phone.toLowerCase().includes(text) ||
      lead.email.toLowerCase().includes(text) ||
      lead.city.toLowerCase().includes(text);
    return matchesFilter && matchesSearch;
  });

  const checkedLeads = leads.filter((lead) => checked.includes(lead.id));
  const allShownChecked = shown.length > 0 && shown.every((lead) => checked.includes(lead.id));

  function toggleOne(id: string) {
    setChecked(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]);
  }

  function toggleAllShown() {
    const shownIds = shown.map((lead) => lead.id);
    setChecked(
      allShownChecked
        ? checked.filter((id) => !shownIds.includes(id))
        : [...new Set([...checked, ...shownIds])],
    );
  }

  async function deleteChecked() {
    setDeleting(true);
    await onDeleteMany(checkedLeads);
    setChecked([]);
    setConfirmDelete(false);
    setDeleting(false);
  }

  return (
    <div className="rounded-3xl bg-white p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="font-semibold text-slate-900">All Leads</p>
          <p className="mt-1 text-xs text-slate-500">{shown.length} shown</p>
        </div>

        <div className="relative lg:w-80">
          <Search size={16} className="pointer-events-none absolute left-4 top-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email, city..."
            className="w-full rounded-full border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-primary focus:bg-white"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {["All", ...STATUSES].map((status) => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`rounded-full px-4 py-2 text-xs font-semibold ${
              filter === status
                ? "bg-primary text-white"
                : "border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {canDelete && checkedLeads.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3">
          <p className="text-sm font-semibold text-red-700">
            {confirmDelete
              ? `Delete ${checkedLeads.length} lead(s)? This cannot be undone.`
              : `${checkedLeads.length} selected`}
          </p>
          <div className="flex gap-2">
            {!confirmDelete ? (
              <>
                <button
                  onClick={() => setChecked([])}
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <Trash2 size={14} />
                  Delete selected
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={deleteChecked}
                  disabled={deleting}
                  className="rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting ? "Deleting..." : "Yes, delete"}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left">
          <thead>
            <tr className="text-xs text-slate-400">
              {canDelete && (
                <th className="w-10 pb-3">
                  <input
                    type="checkbox"
                    checked={allShownChecked}
                    onChange={toggleAllShown}
                    aria-label="Select all leads"
                    className="h-4 w-4 cursor-pointer accent-blue-600"
                  />
                </th>
              )}
              <th className="pb-3 font-medium">Client</th>
              <th className="pb-3 font-medium">Phone</th>
              <th className="pb-3 font-medium">City</th>
              <th className="pb-3 font-medium">Budget</th>
              <th className="pb-3 font-medium">Status</th>
              <th className="pb-3 font-medium">Added</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((lead) => (
              <tr
                key={lead.id}
                onClick={() => onSelect(lead)}
                className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${
                  checked.includes(lead.id) ? "bg-primary-light" : ""
                }`}
              >
                {canDelete && (
                  <td className="py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked.includes(lead.id)}
                      onChange={() => toggleOne(lead.id)}
                      aria-label={`Select ${lead.name}`}
                      className="h-4 w-4 cursor-pointer accent-blue-600"
                    />
                  </td>
                )}
                <td className="py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={lead.name} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{lead.name}</p>
                      <p className="text-xs text-slate-500">{lead.email || "No email"}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3 text-sm text-slate-600">{lead.phone}</td>
                <td className="py-3 text-sm text-slate-600">{lead.city || "—"}</td>
                <td className="py-3 text-sm font-semibold text-slate-900">{formatBudget(lead.budget)}</td>
                <td className="py-3"><StatusChip status={lead.status} /></td>
                <td className="py-3 text-sm text-slate-500">{formatDate(lead.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {shown.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">No leads found.</p>
        )}
      </div>
    </div>
  );
}
