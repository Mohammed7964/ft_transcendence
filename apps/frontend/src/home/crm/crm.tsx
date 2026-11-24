import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import "./styles.css";
import { StatCard } from "./components/StatCard";
import { LeadsTable } from "./components/LeadsTable";
import { LeadDetails } from "./components/LeadDetails";
import { AddLeadModal } from "./components/AddLeadModal";
import { ImportExportButtons } from "./components/ImportExportButtons";
import { LeadsBarChart, LeadsLineChart, LeadsPieChart } from "./components/AnalyticsCharts";
import { AnalyticsFilters } from "./components/AnalyticsFilters";
import { DEFAULT_FILTERS, downloadText, filterLeads, getPeriod, leadsByCity, leadsByStatus, leadsPerDay, leadsToCsv } from "./analytics";
import type { Filters } from "./analytics";
import { useAuth } from "../../auth/AuthContext";
import { deleteLead, fetchLeads } from "../../services/crmService";
import type { Lead } from "../../services/crmService";

export function Crm() {
  const { accessToken, user } = useAuth();
  // Only owners and moderators may delete leads (the backend enforces it too).
  const canDelete = user?.role === "owner" || user?.role === "moderator";
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  // Changing this number loads the leads again (after an import).
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Load the leads now, then again every 10 seconds (live dashboard).
  useEffect(() => {
    async function loadLeads(token: string) {
      try {
        const data = await fetchLeads(token);
        setLeads(data);
        setLastUpdated(new Date());
        setError("");
      } catch {
        setError("Could not load your leads. Is the backend running?");
      }
    }

    if (!accessToken) return;
    loadLeads(accessToken);
    const timer = setInterval(() => loadLeads(accessToken), 10000);
    return () => clearInterval(timer);
  }, [accessToken, reloadKey]);

  function handleUpdated(updated: Lead) {
    setLeads(leads.map((lead) => (lead.id === updated.id ? updated : lead)));
    setSelectedLead(updated);
  }

  function handleDeleted(id: string) {
    setLeads(leads.filter((lead) => lead.id !== id));
    setSelectedLead(null);
  }

  async function handleDeleteMany(toDelete: Lead[]) {
    const deletedIds: string[] = [];
    for (const lead of toDelete) {
      try {
        if (accessToken) {
          await deleteLead(lead.id, accessToken);
        }
        deletedIds.push(lead.id);
      } catch {
        // keep the lead in the list if the server refused to delete it
      }
    }
    setLeads(leads.filter((lead) => !deletedIds.includes(lead.id)));
    if (deletedIds.length < toDelete.length) {
      setError("Some leads could not be deleted. Please try again.");
    }
  }

  // Everything below uses only the leads that match the filters.
  const period = getPeriod(filters, leads);
  const filtered = filterLeads(leads, filters);
  const cities = [...new Set(leads.map((lead) => lead.city).filter(Boolean))].sort();

  function countStatus(status: string) {
    return filtered.filter((lead) => lead.status === status).length;
  }

  const total = filtered.length;
  const closedCount = countStatus("Closed");
  const inProgress = countStatus("Contacted") + countStatus("Interested") + countStatus("Visit Scheduled");
  const conversion = total === 0 ? 0 : Math.round((closedCount / total) * 100);

  function exportCsv() {
    downloadText(leadsToCsv(filtered), `leads-report-${period.from}-to-${period.to}.csv`);
  }

  return (
    <div className="min-h-screen bg-slate-100 p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Leads & Customers</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your clients from first contact to closed deal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {accessToken && (
            <ImportExportButtons
              token={accessToken}
              canImport={canDelete}
              onImported={() => setReloadKey(reloadKey + 1)}
            />
          )}

          <button
            onClick={() => setShowAdd(true)}
            className="flex shrink-0 items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark"
          >
            <Plus size={18} />
            Add Lead
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-6 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-600">
          {error}
        </p>
      )}

      <div id="analytics-report">
        <p className="analytics-print-title hidden">
          Auto Estate · Leads report · {period.from} to {period.to}
        </p>

        <section className="mt-8">
          <AnalyticsFilters
            filters={filters}
            onChange={setFilters}
            cities={cities}
            lastUpdated={lastUpdated}
            onExportCsv={exportCsv}
            onExportPdf={() => window.print()}
          />
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard title="Total Leads" value={total} note="In the selected period" />
          <StatCard title="In Progress" value={inProgress} note="Contacted, interested or visiting" />
          <StatCard title="Closed Deals" value={closedCount} note="Clients who signed" />
          <StatCard title="Conversion" value={`${conversion}%`} note="Of these leads are closed" />
        </section>

        <section className="mt-6">
          <LeadsLineChart data={leadsPerDay(filtered, period.from, period.to)} />
        </section>

        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          <LeadsBarChart data={leadsByCity(filtered)} onSelectCity={(city) => setFilters({ ...filters, city })} />
          <LeadsPieChart data={leadsByStatus(filtered)} onSelectStatus={(status) => setFilters({ ...filters, status })} />
        </section>
      </div>

      <section className="mt-6">
        <LeadsTable leads={leads} onSelect={setSelectedLead} onDeleteMany={handleDeleteMany} canDelete={canDelete} />
      </section>

      {showAdd && accessToken && (
        <AddLeadModal
          token={accessToken}
          onClose={() => setShowAdd(false)}
          onCreated={(lead) => setLeads([lead, ...leads])}
        />
      )}

      {selectedLead && accessToken && (
        <LeadDetails
          lead={selectedLead}
          token={accessToken}
          onClose={() => setSelectedLead(null)}
          onUpdated={handleUpdated}
          onDeleted={handleDeleted}
          canDelete={canDelete}
        />
      )}
    </div>
  );
}
