import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { MessageCircle, Send } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { BOOKING_TIME_ZONE } from "../booking/bookingHelpers";

type Evidence = { title: string; detail: string };
type Turn = { question: string; reply: string; evidence: Evidence[]; complete: boolean; error?: string };
type StreamEvent =
  | { type: "text"; data: { text: string } }
  | { type: "error"; data: { message: string } }
  | { type: "done" }
  | { type: "tool"; data: { name: string; result: {
      error?: string;
      properties?: { title?: string; city: string; price: number }[];
      sources?: { title: string; content: string }[];
      slots?: { starts_at: string; agent_name: string }[];
    } } };

async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("تقطع الاتصال قبل ما يكمل الجواب. عاود صيفط السؤال.");
      buffer += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const lines = buffer.slice(0, end).split("\n");
        buffer = buffer.slice(end + 2);
        const type = lines.find(line => line.startsWith("event: "))?.slice(7);
        const payload = lines.find(line => line.startsWith("data: "))?.slice(6);
        if (type && payload) yield { type, data: JSON.parse(payload) } as StreamEvent;
        if (type === "done") return;
      }
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

function evidenceFor({ name, result }: Extract<StreamEvent, {type: "tool"}>["data"]): Evidence[] {
  if (result.error) return [{ title: "ما قدرناش نجيبو هاد المعلومة", detail: "عاود جرّب من بعد." }];
  if (name === "search_agency_knowledge")
    return (result.sources ?? []).map(s => ({ title: s.title, detail: s.content }));
  if (name === "search_properties")
    return (result.properties ?? []).map(p => ({ title: p.title || "عقار", detail: p.city + " · " + p.price.toLocaleString("ar-MA") + " درهم" }));
  return [];
}

const starters = ["شنو العقارات اللي متوفرين عندكم دابا؟", "عندي زيارة نهار السبت فالمعاريف. فين نتلاقى مع السمسار وشحال خاصني نسبق؟"];

export function AssistantChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (thread.current && follow.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const history = turns.filter(t => t.complete).slice(-10).flatMap(t => [
      { role: "user", content: t.question }, { role: "assistant", content: t.reply.slice(0, 4000) },
    ]);
    const index = turns.length;
    const update = (change: (turn: Turn) => Turn) =>
      setTurns(current => current.map((turn, i) => i === index ? change(turn) : turn));
    follow.current = true;
    setSending(true);
    setDraft("");
    setTurns(current => [...current, { question, reply: "", evidence: [], complete: false }]);
    try {
      const response = await apiFetch("/knowledge/preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }), signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        if (response.status === 429) throw new Error("تسنى شوية وعاود صيفط السؤال.");
        if (response.status === 401 || response.status === 403) throw new Error("دخل بحساب مول الوكالة باش تجرّب الشات.");
        throw new Error("المساعد ما متوفرش دابا. عاود جرّب من بعد.");
      }
      for await (const item of events(response.body)) {
        if (item.type === "error") throw new Error("المساعد ما قدرش يكمل الجواب. عاود جرّب من بعد.");
        if (item.type === "text") update(t => ({ ...t, reply: t.reply + item.data.text }));
        if (item.type === "tool") {
          const evidence = evidenceFor(item.data);
          const slots = item.data.result.slots ?? [];
          const times = slots.map((s, i) => (i + 1) + ". " + new Date(s.starts_at).toLocaleString("ar-MA", {
            timeZone: BOOKING_TIME_ZONE, hour: "2-digit", minute: "2-digit", month: "short", day: "numeric",
          }) + " · " + s.agent_name);
          update(t => ({ ...t, evidence: [...t.evidence, ...evidence],
            reply: times.length ? t.reply + times.join("\n") + "\n" : t.reply }));
        }
        if (item.type === "done") update(t => ({ ...t, complete: true }));
      }
    } catch (error) {
      if (!controller.signal.aborted) update(t => ({ ...t, error: error instanceof Error && /[\u0600-\u06ff]/.test(error.message) ? error.message : "تقطع الاتصال. عاود جرّب." }));
    } finally {
      active.current = null;
      setSending(false);
    }
  }

  return <section lang="ary" dir="rtl" aria-label="جرّب شات الواتساب" className="overflow-hidden rounded-2xl border border-emerald-200 bg-white">
    <header className="flex items-center gap-3 bg-emerald-900 px-5 py-4 text-white">
      <MessageCircle aria-hidden="true" />
      <div><h2 className="font-semibold">جرّب شات الواتساب</h2>
        <p className="text-sm text-emerald-100">شوف كيفاش كيجاوب المساعد ديال وكالتك</p></div>
    </header>
    <div ref={thread} onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}
      className="max-h-[50vh] min-h-40 space-y-4 overflow-y-auto bg-stone-100 p-4">
      {!turns.length && <div className="space-y-3"><p className="text-sm text-slate-700">جرّب تسول بحال شي زبون</p>
        {starters.map(s => <button key={s} type="button" onClick={() => setDraft(s)}
          className="block rounded-xl border border-emerald-200 bg-white px-3 py-2 text-start text-sm text-emerald-900">{s}</button>)}</div>}
      {turns.map((turn, i) => <div key={i} className="space-y-2">
        <div className="me-auto w-fit max-w-[88%] whitespace-pre-wrap wrap-anywhere rounded-xl rounded-tr-sm bg-emerald-100 px-4 py-2">
          <span className="block text-xs font-semibold text-emerald-800">نتا · الزبون</span>{turn.question}</div>
        <div className="ms-auto w-fit max-w-[88%] rounded-xl rounded-tl-sm bg-white px-4 py-2 shadow-sm">
          <span className="block text-xs font-semibold text-slate-500">مساعد الوكالة</span>
          <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{turn.reply || (!turn.error && "كيحضّر الجواب…")}</p>
          {turn.evidence.length > 0 && <details className="mt-2 text-sm"><summary className="cursor-pointer text-emerald-800">المصادر ({turn.evidence.length})</summary>
            {turn.evidence.map((source, j) => <blockquote key={j} className="mt-2 border-s-2 border-emerald-200 ps-2">
              <strong dir="auto">{source.title}</strong><p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{source.detail}</p></blockquote>)}</details>}
          {turn.error && <p role="alert" className="text-sm text-red-700">{turn.error}</p>}
        </div>
      </div>)}
    </div>
    <form onSubmit={send} className="flex gap-2 border-t border-slate-200 p-3">
      <input aria-label="ميساج الزبون" placeholder="كتب سؤالك هنا…" maxLength={4000} value={draft}
        onChange={e => setDraft(e.target.value)} className="min-w-0 flex-1 rounded-full bg-slate-100 px-4 py-2" />
      <button disabled={sending || !draft.trim()} aria-label="صيفط" className="rounded-full bg-emerald-800 p-3 text-white disabled:opacity-50"><Send className="-scale-x-100" size={18} /></button>
    </form>
  </section>;
}
