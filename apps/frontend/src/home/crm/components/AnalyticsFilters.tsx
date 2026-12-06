import type { Filters } from "../analytics";
import { CustomSelect } from "../../booking/CustomSelect";
import { CustomDatePicker } from "../../booking/CustomDatePicker";
import { STATUS_COLORS } from "../analytics";

type AnalyticsFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  cities: string[];
  lastUpdated: Date | null;
  onExportCsv: () => void;
  onExportPdf: () => void;
};

const buttonStyle = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50";

const PERIOD_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom dates" },
];

export function AnalyticsFilters({ filters, onChange, cities, lastUpdated, onExportCsv, onExportPdf }: AnalyticsFiltersProps) {
  function change(field: keyof Filters, value: string) {
    onChange({ ...filters, [field]: value });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-4">
      <CustomSelect
        ariaLabel="Period"
        value={filters.range}
        onChange={(value) => change("range", value)}
        options={PERIOD_OPTIONS}
      />

      {filters.range === "custom" && (
        <>
          <CustomDatePicker className="w-40" placeholder="From" value={filters.from} onChange={(value) => change("from", value)} />
          <CustomDatePicker className="w-40" placeholder="To" value={filters.to} onChange={(value) => change("to", value)} />
        </>
      )}

      <CustomSelect
        ariaLabel="City"
        value={filters.city}
        onChange={(value) => change("city", value)}
        options={[{ value: "", label: "All cities" }, ...cities.map((city) => ({ value: city, label: city }))]}
      />

      <CustomSelect
        ariaLabel="Status"
        value={filters.status}
        onChange={(value) => change("status", value)}
        options={[{ value: "", label: "All statuses" }, ...Object.keys(STATUS_COLORS).map((status) => ({ value: status, label: status }))]}
      />

      <span className="ml-auto text-xs text-slate-500">
        Last update: {lastUpdated ? lastUpdated.toLocaleTimeString() : "-"}
      </span>
      <button onClick={onExportCsv} className={buttonStyle}>CSV</button>
      <button onClick={onExportPdf} className={buttonStyle}>PDF</button>
    </div>
  );
}
