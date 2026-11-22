import { useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../../auth/AuthContext";
import { apiFetch } from "../../lib/api";

export const OwnerSettingsCard = ({ accessToken }: { accessToken: string | null }) => {
  const { logout } = useAuth();
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const deleteOrganization = async () => {
    if (!password.trim()) {
      toast.error("Enter your password to delete the organization");
      return;
    }

    setDeleting(true);
    try {
      const res = await apiFetch("/organization", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(body?.message ?? "Could not delete the organization");
        return;
      }

      toast.success("Organization deleted");
      await logout();
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-red-700">Danger zone</h2>
            <p className="mt-1 text-sm text-slate-500">Permanently delete this organization and all of its data.</p>
          </div>
          {!showDangerZone && (
            <button
              type="button"
              onClick={() => setShowDangerZone(true)}
              className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              Delete organization
            </button>
          )}
        </div>

        {showDangerZone && (
          <div className="mt-6 max-w-md rounded-2xl bg-red-50 p-5">
            <p className="text-sm font-medium text-red-800">This action cannot be undone.</p>
            <label className="mt-4 mb-1.5 block text-sm font-medium text-red-800">Confirm with your password</label>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-red-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
            />
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={deleteOrganization}
                disabled={deleting || !password.trim()}
                className="rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Permanently delete"}
              </button>
              <button
                type="button"
                onClick={() => { setShowDangerZone(false); setPassword(""); }}
                disabled={deleting}
                className="rounded-full border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};