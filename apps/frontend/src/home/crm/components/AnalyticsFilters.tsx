import { useEffect, useState } from "react";
import { FileDown, Printer, RotateCcw } from "lucide-react";
import type { Filters } from "../analytics";
import { DEFAULT_FILTERS, STATUS_COLORS } from "../analytics";

type AnalyticsFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  cities: string[];
  lastUpdated: Date | null;
  onExportCsv: () => void;
  onExportPdf: () => void;
};

const selectStyle =
  "rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-primary";
const smallButton =
  "flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50";

// "● Live · updated 4s ago", recalculated every second.
function LiveLabel({ lastUpdated }: { lastUpdated: Date | null }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const seconds = lastUpdated ? Math.max(0, Math.round((now - lastUpdated.getTime()) / 1000)) : null;

  return (
    <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
      <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" />
      Live{seconds !== null && ` · updated ${seconds}s ago`}
    </span>
  );
}

export function AnalyticsFilters({ filters, onChange, cities, lastUpdated, onExportCsv, onExportPdf }: AnalyticsFiltersProps) {
  function change(field: keyof Filters, value: string) {
    onChange({ ...filters, [field]: value });
  }

  const isFiltered =
    filters.range !== DEFAULT_FILTERS.range || filters.city !== "" || filters.status !== "";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Period" className={selectStyle} value={filters.range} onChange={(e) => change("range", e.target.value)}>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="all">All time</option>
          <option value="custom">Custom dates</option>
        </select>

        {filters.range === "custom" && (
          <>
            <input aria-label="From" type="date" className={selectStyle} value={filters.from} max={filters.to || undefined} onChange={(e) => change("from", e.target.value)} />
            <span className="text-sm text-slate-400">to</span>
            <input aria-label="To" type="date" className={selectStyle} value={filters.to} min={filters.from || undefined} onChange={(e) => change("to", e.target.value)} />
          </>
        )}

        <select aria-label="City" className={selectStyle} value={filters.city} onChange={(e) => change("city", e.target.value)}>
          <option value="">All cities</option>
          {cities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>

        <select aria-label="Status" className={selectStyle} value={filters.status} onChange={(e) => change("status", e.target.value)}>
          <option value="">All statuses</option>
          {Object.keys(STATUS_COLORS).map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>

        {isFiltered && (
          <button onClick={() => onChange(DEFAULT_FILTERS)} className={smallButton}>
            <RotateCcw size={14} />
            Reset
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <LiveLabel lastUpdated={lastUpdated} />
        <button onClick={onExportCsv} className={smallButton}>
          <FileDown size={16} />
          CSV
        </button>
        <button onClick={onExportPdf} className={smallButton}>
          <Printer size={16} />
          PDF
        </button>
      </div>
    </div>
  );
}
