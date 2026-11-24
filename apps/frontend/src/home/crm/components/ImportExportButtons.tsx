import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Download, Upload, X } from "lucide-react";
import { downloadLeads, importLeads } from "../../../services/crmService";
import type { ImportResult } from "../../../services/crmService";
import { parseCsv } from "../csv";

type ImportExportButtonsProps = {
  token: string;
  canImport: boolean;
  onImported: () => void;
};

const buttonStyle =
  "flex shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

const menuItemStyle = "block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50";

export function ImportExportButtons({ token, canImport, onImported }: ImportExportButtonsProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [showFormats, setShowFormats] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");

  async function handleExport(format: "csv" | "json") {
    setShowFormats(false);
    try {
      await downloadLeads(format, token);
    } catch {
      setError("Could not export your leads. Please try again.");
    }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // lets you choose the same file again later
    if (!file) return;

    try {
      setImporting(true);
      setError("");
      setResult(null);

      const text = await file.text();
      let rows: unknown[];
      if (file.name.toLowerCase().endsWith(".json")) {
        try {
          rows = JSON.parse(text);
        } catch {
          throw new Error("This file is not valid JSON.");
        }
        if (!Array.isArray(rows)) throw new Error("The JSON file must contain a list of leads.");
      } else {
        rows = parseCsv(text);
      }
      if (rows.length === 0) throw new Error("The file has no leads.");

      const answer = await importLeads(rows, token);
      setResult(answer);
      if (answer.imported > 0) onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not import this file.");
    } finally {
      setImporting(false);
    }
  }

  function closePopup() {
    setResult(null);
    setError("");
  }

  return (
    <>
      <div className="relative">
        <button onClick={() => setShowFormats(!showFormats)} className={buttonStyle}>
          <Download size={18} />
          Export
        </button>
        {showFormats && (
          <div className="absolute right-0 z-20 mt-2 w-40 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-lg">
            <button onClick={() => handleExport("csv")} className={menuItemStyle}>
              CSV file (.csv)
            </button>
            <button onClick={() => handleExport("json")} className={menuItemStyle}>
              JSON file (.json)
            </button>
          </div>
        )}
      </div>

      {canImport && (
        <>
          <button onClick={() => fileInput.current?.click()} disabled={importing} className={buttonStyle}>
            <Upload size={18} />
            {importing ? "Importing..." : "Import"}
          </button>
          <input ref={fileInput} type="file" accept=".csv,.json" onChange={handleFile} className="hidden" />
        </>
      )}

      {(result || error) && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6">
            <div className="flex items-center justify-between">
              <p className="text-lg font-bold text-slate-900">{error ? "Something went wrong" : "Import finished"}</p>
              <button
                onClick={closePopup}
                className="grid h-9 w-9 place-items-center rounded-full border border-slate-300 text-slate-600 hover:bg-slate-50"
              >
                <X size={18} />
              </button>
            </div>

            {error && <p className="mt-4 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-600">{error}</p>}

            {result && (
              <div className="mt-4 space-y-3">
                <p className="rounded-2xl bg-green-50 p-4 text-sm font-medium text-green-700">
                  {result.imported} lead{result.imported === 1 ? "" : "s"} imported
                </p>
                {result.errors.length > 0 && (
                  <div className="rounded-2xl bg-red-50 p-4">
                    <p className="text-sm font-medium text-red-600">
                      {result.errors.length} line{result.errors.length === 1 ? "" : "s"} refused:
                    </p>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm text-red-600">
                      {result.errors.map((item) => (
                        <li key={item.line}>
                          Line {item.line}: {item.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={closePopup}
              className="mt-6 w-full rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
