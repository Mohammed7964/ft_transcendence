import { useState, useEffect } from "react";
import { apiFetch } from "../../lib/api";
import toast from "react-hot-toast";
import { Building2, Pencil } from "lucide-react";

export const OrganizationNameCard = ({
  name,
  canEdit,
  accessToken,
  onSaved,
}: {
  name: string;
  canEdit: boolean;
  accessToken: string | null;
  onSaved: (name: string) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => setValue(name), [name]);

  const startEdit = () => {
    setValue(name);
    setError(undefined);
    setEditing(true);
  };

  const cancelEdit = () => {
    setValue(name);
    setError(undefined);
    setEditing(false);
  };

  const handleSave = async () => {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setError("Agency name must be at least 2 characters");
      return;
    }
    if (trimmed.length > 150) {
      setError("Agency name must be at most 150 characters");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch("/organization/us", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ organizationName: trimmed }),
      });

      if (!res.ok) {
        toast.error("Could not update the agency name");
        return;
      }

      onSaved(trimmed);
      setEditing(false);
      toast.success("Agency name updated");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full min-w-0 rounded-2xl bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-slate-900">Agency name</h2>
          <p className="mt-1 text-xs text-slate-500">
            This is the name your team and clients see.
          </p>
        </div>

        {canEdit && !editing && (
          <button
            type="button"
            onClick={startEdit}
            className="flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark sm:w-auto"
          >
            <Pencil size={16} />
            Edit name
          </button>
        )}
      </div>

      <div className="mt-5">
        {editing ? (
          <div>
            <div className="relative w-full sm:w-96">
              <Building2
                size={16}
                className="pointer-events-none absolute left-4 top-3.5 text-slate-400"
              />
              <input
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSave();
                  if (e.key === "Escape") cancelEdit();
                }}
                placeholder="Agency name"
                aria-label="Agency name"
                aria-invalid={Boolean(error)}
                className={`w-full rounded-full border bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none focus:bg-white ${
                  error
                    ? "border-red-500 focus:border-red-500"
                    : "border-slate-200 focus:border-primary"
                }`}
              />
            </div>

            {error && (
              <p role="alert" className="mt-2 pl-4 text-xs text-red-600">
                {error}
              </p>
            )}

            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  void handleSave();
                }}
                disabled={saving}
                className="rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
              <Building2 size={18} />
            </span>
            <p className="min-w-0 wrap-break-word text-sm font-semibold text-slate-900">
              {name || "—"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
