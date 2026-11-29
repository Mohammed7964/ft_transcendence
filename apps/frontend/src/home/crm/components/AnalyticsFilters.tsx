import type { Filters } from "../analytics";
import { STATUS_COLORS } from "../analytics";

type AnalyticsFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  cities: string[];
  lastUpdated: Date | null;
  onExportCsv: () => void;
  onExportPdf: () => void;
};

const inputStyle = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const buttonStyle = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50";

export function AnalyticsFilters({ filters, onChange, cities, lastUpdated, onExportCsv, onExportPdf }: AnalyticsFiltersProps) {
  function change(field: keyof Filters, value: string) {
    onChange({ ...filters, [field]: value });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-4">
      <select aria-label="Period" className={inputStyle} value={filters.range} onChange={(e) => change("range", e.target.value)}>
        <option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option>
        <option value="90">Last 90 days</option>
        <option value="all">All time</option>
        <option value="custom">Custom dates</option>
      </select>

      {filters.range === "custom" && (
        <>
          <input aria-label="From" type="date" className={inputStyle} value={filters.from} onChange={(e) => change("from", e.target.value)} />
          <input aria-label="To" type="date" className={inputStyle} value={filters.to} onChange={(e) => change("to", e.target.value)} />
        </>
      )}

      <select aria-label="City" className={inputStyle} value={filters.city} onChange={(e) => change("city", e.target.value)}>
        <option value="">All cities</option>
        {cities.map((city) => (
          <option key={city} value={city}>{city}</option>
        ))}
      </select>

      <select aria-label="Status" className={inputStyle} value={filters.status} onChange={(e) => change("status", e.target.value)}>
        <option value="">All statuses</option>
        {Object.keys(STATUS_COLORS).map((status) => (
          <option key={status} value={status}>{status}</option>
        ))}
      </select>

      <span className="ml-auto text-xs text-slate-500">
        Last update: {lastUpdated ? lastUpdated.toLocaleTimeString() : "-"}
      </span>
      <button onClick={onExportCsv} className={buttonStyle}>CSV</button>
      <button onClick={onExportPdf} className={buttonStyle}>PDF</button>
    </div>
  );
}
