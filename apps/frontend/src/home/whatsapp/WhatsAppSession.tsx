import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api";

const sessionApi = "/internal/ai/whatsapp/session";

export function WhatsAppSession() {
  const [status, setStatus] = useState("LOADING");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const lastStatus = useRef("LOADING");
  const retriedPairing = useRef(false);

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function pollStatus() {
      try {
        const response = await apiFetch(sessionApi, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Could not get the WhatsApp status.");
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (data.status === "FAILED" && lastStatus.current === "SCAN_QR_CODE" && !retriedPairing.current) {
          retriedPairing.current = true;
          lastStatus.current = "FAILED";
          setStatus("STARTING");
          const recovery = await apiFetch(`${sessionApi}/start`, { method: "POST", signal: controller.signal });
          if (!recovery.ok) throw new Error("Could not refresh pairing. Try Start session.");
        } else {
          if (data.status === "WORKING") retriedPairing.current = false;
          lastStatus.current = data.status;
          setStatus(data.status);
        }
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not get the WhatsApp status.");
        }
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(() => void pollStatus(), 3000);
      }
    }
    void pollStatus();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [busy]);

  useEffect(() => {
    if (status !== "SCAN_QR_CODE" || busy) return;
    const controller = new AbortController();
    let url = "";
    let etag = "";
    let timer: number | undefined;
    async function loadQr() {
      try {
        const response = await apiFetch(`${sessionApi}/qr`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const nextTag = response.headers.get("ETag");
        if (nextTag && nextTag === etag) return;
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        etag = nextTag ?? "";
        setQr(url);
      } catch {
        // The next poll can recover while WAHA rotates the code.
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(() => void loadQr(), 3000);
      }
    }
    void loadQr();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      setQr(null);
    };
  }, [status, busy]);

  async function changeSession(action: "start" | "restart") {
    retriedPairing.current = false;
    setBusy(true);
    try {
      const response = await apiFetch(`${sessionApi}/${action}`, { method: "POST" });
      if (!response.ok) throw new Error("Could not update the WhatsApp session.");
      const data = await response.json();
      lastStatus.current = data.status || "STARTING";
      setStatus(lastStatus.current);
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
