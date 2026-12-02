import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

const sessionApi = "/internal/ai/whatsapp/session";

export function WhatsAppSession() {
  const [status, setStatus] = useState("LOADING");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const response = await apiFetch(sessionApi);
      if (!response.ok) throw new Error("Could not get the WhatsApp status. Are you the agency owner?");
      const data = await response.json();
      setStatus(data.status);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get WhatsApp status.");
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 5000);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  useEffect(() => {
    if (status !== "SCAN_QR_CODE") return;
    let url = "";
    let active = true;
    async function loadQr() {
      try {
        const response = await apiFetch(`${sessionApi}/qr`);
        if (!response.ok) return;
        const blob = await response.blob();
        if (!active) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        setQr(url);
      } catch {
        setError("Could not load the QR code.");
      }
    }
    void loadQr();
    const timer = window.setInterval(() => void loadQr(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [status]);

  async function changeSession(action: "start" | "restart") {
    setBusy(true);
    try {
      const response = await apiFetch(`${sessionApi}/${action}`, { method: "POST" });
      if (!response.ok) throw new Error("Could not update the WhatsApp session.");
      const data = await response.json();
      setStatus(data.status || "STARTING");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">WhatsApp</h1>
      <p className="mt-2 text-slate-600">Connect your agency’s WhatsApp to the assistant.</p>
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6">
        <p aria-live="polite">Status: <strong>{status.replaceAll("_", " ")}</strong></p>
        {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
        {status === "SCAN_QR_CODE" && <div className="mt-4">
          <p>Open WhatsApp → Linked devices → Link a device, then scan:</p>
          {qr ? <img src={qr} alt="WhatsApp QR code" className="mt-3 h-64 w-64" /> : <p>Preparing QR code…</p>}
        </div>}
        <div className="mt-6 flex gap-3">
          <button disabled={busy} onClick={() => void changeSession("start")} className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">Start session</button>
          <button disabled={busy || status === "NOT_CONFIGURED"} onClick={() => void changeSession("restart")} className="rounded border px-4 py-2 disabled:opacity-50">Restart session</button>
        </div>
      </section>
    </main>
  );
}
