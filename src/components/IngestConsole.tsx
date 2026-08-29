import { useEffect, useRef, useState } from "react";
import { apiFetch, DOMAIN_LABEL, DOMAIN_OPTIONS, engine, type IngestEvent, type EngineStats } from "../lib/engine";
import { Bolt, Doc, Shards, Stream } from "./icons";

const fmtBytes = (b: number) =>
  b > 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : b > 1024 ? `${(b / 1024).toFixed(0)} KB` : `${b} B`;

function CountUp({ value }: { value: number }) {
  const [v, setV] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 500);
      setV(Math.round(from + (value - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="mono-nums">{v.toLocaleString("en-US")}</span>;
}

const TABS = ["PASTE", "UPLOAD", "REST API"] as const;
type Tab = (typeof TABS)[number];

const DOMAIN_COLORS: Record<string, string> = {
  eng: "#2dd4bf",
  fin: "#fbbf24",
  hr: "#60a5fa",
  legal: "#fb7185",
  sec: "#a3e635",
  product: "#f0abfc",
  user: "#e8f0fa",
};

interface Props {
  reduced: boolean;
}

export default function IngestConsole({ reduced }: Props) {
  const [tab, setTab] = useState<Tab>("PASTE");
  const [stats, setStats] = useState<EngineStats>(() => engine.stats());
  const [events, setEvents] = useState<IngestEvent[]>([]);

  /* paste form */
  const [pTitle, setPTitle] = useState("");
  const [pDomain, setPDomain] = useState("user");
  const [pText, setPText] = useState("");
  const [pBusy, setPBusy] = useState(false);
  const [pDone, setPDone] = useState<string | null>(null);

  /* upload */
  const [drag, setDrag] = useState(false);
  const [files, setFiles] = useState<{ name: string; status: string; tone: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  /* api tab */
  const [apiKey] = useState(() => `n1m_${(Math.random().toString(36).slice(2, 10))}`);
  const [apiOut, setApiOut] = useState<string | null>(null);
  const [apiBusy, setApiBusy] = useState(false);

  useEffect(() => {
    const un = engine.subscribe((ev) => {
      setEvents((e) => [ev, ...e].slice(0, 14));
      setStats(engine.stats());
    });
    return () => {
      un();
    };
  }, []);

  const doPaste = async () => {
    if (pBusy) return;
    setPBusy(true);
    setPDone(null);
    await new Promise((r) => setTimeout(r, reduced ? 0 : 260)); // perceptible beat for the stage wash
    const r = engine.ingestText({ title: pTitle, text: pText, domain: pDomain, origin: "user" });
    setPBusy(false);
    if (r.ok) {
      setPDone(`${r.docId} · ${r.chunks ?? 0} chunk${(r.chunks ?? 0) > 1 ? "s" : ""} · ${fmtBytes(r.bytes ?? 0)} · indexed in ${(r.ms ?? 0).toFixed(1)}ms · persisted`);
      setPText("");
      setPTitle("");
    } else {
      setPDone(`ERR-422 · ${r.error}`);
    }
  };

  const handleFiles = async (list: FileList | null) => {
    if (!list) return;
    const arr = Array.from(list);
    for (const f of arr) {
      const okExt = /\.(txt|md|markdown|json|csv|log)$/i.test(f.name);
      if (!okExt || f.size > 512 * 1024) {
        setFiles((s) => [...s, { name: f.name, status: okExt ? "rejected · >512KB" : "rejected · type", tone: "text-rose" }]);
        continue;
      }
      setFiles((s) => [...s, { name: f.name, status: "reading…", tone: "text-amber" }]);
      const text = await f.text();
      let body = text;
      let title = f.name;
      if (/\.json$/i.test(f.name)) {
        try {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed)) {
            for (const [i, entry] of parsed.slice(0, 25).entries()) {
              const t = typeof entry === "string" ? entry : entry?.text ?? entry?.content ?? entry?.body ?? JSON.stringify(entry);
              engine.ingestText({ title: `${f.name} [${i}]`, text: String(t), domain: "user", origin: "file" });
            }
            setFiles((s) => [...s.slice(0, -1), { name: f.name, status: `indexed · ${Math.min(parsed.length, 25)} docs`, tone: "text-teal" }]);
            continue;
          }
          if (parsed && typeof parsed === "object" && (parsed.text ?? parsed.content ?? parsed.body)) {
            body = String(parsed.text ?? parsed.content ?? parsed.body);
            title = parsed.title ?? f.name;
          }
        } catch {
          /* fall through: index the raw text */
        }
      }
      const r = engine.ingestText({ title, text: body, domain: "user", origin: "file" });
      setFiles((s) => [
        ...s.slice(0, -1),
        r.ok
          ? { name: f.name, status: `indexed · ${r.chunks} chunks · ${(r.ms ?? 0).toFixed(0)}ms`, tone: "text-teal" }
          : { name: f.name, status: `error · ${r.error}`, tone: "text-rose" },
      ]);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const testApi = async () => {
    if (apiBusy) return;
    setApiBusy(true);
    setApiOut("POST /v1/documents …");
    const res = await apiFetch("/v1/documents", {
      method: "POST",
      body: JSON.stringify({
        title: "API smoke test",
        domain: "eng",
        text: "Smoke test pushed through the REST adapter. The embedding cluster rotates cache shards every ninety seconds; latency alerts page on-call when the p99 budget is breached for five consecutive minutes.",
      }),
    });
    setApiOut(`${res.status} ${res.status === 201 ? "Created" : ""}\n${JSON.stringify(res.body, null, 2)}`);
    setApiBusy(false);
  };

  const words = pText ? pText.split(/\s+/).filter(Boolean).length : 0;
  const totalChunks = stats.chunks;
  const curl = `curl -X POST https://api.needle.example/v1/documents \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Q3 pricing memo","domain":"fin",
       "text":"Discounts above 15% require finance sign-off…"}'`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* ---------- left: ingest console ---------- */}
      <div className="panel hud lg:col-span-7 flex flex-col">
        <div className="flex items-center gap-1 px-4 pt-3 border-b border-line">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] border-b-2 -mb-px transition-colors duration-200 ${
                tab === t ? "border-teal text-teal" : "border-transparent text-dim hover:text-mist"
              }`}
            >
              {t}
            </button>
          ))}
          <span className="ml-auto font-mono text-[10px] text-dim pb-1.5 hidden sm:block">POST /v1/documents · same code path as prod</span>
        </div>

        {tab === "PASTE" && (
          <div className="p-4 flex flex-col gap-3 flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-2">
              <input
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="document title (optional)"
                className="rounded-sm border border-line bg-ink-900/80 px-3 py-2 font-mono text-[12px] text-fog placeholder:text-dim/70 outline-none focus:border-teal/60 transition-colors"
                aria-label="Document title"
              />
              <select
                value={pDomain}
                onChange={(e) => setPDomain(e.target.value)}
                className="rounded-sm border border-line bg-ink-900/80 px-3 py-2 font-mono text-[12px] text-mist outline-none focus:border-teal/60 transition-colors"
                aria-label="Domain"
              >
                {DOMAIN_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {DOMAIN_LABEL[d]}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={pText}
              onChange={(e) => setPText(e.target.value)}
              rows={9}
              placeholder={"Paste any document — a runbook, a policy, release notes…\n\nIt will be chunked at ~512 tokens (64-token overlap), embedded into a 384-d vector, and dual-written to the BM25 + vector stores. Immediately searchable from the console above."}
              className="flex-1 min-h-[160px] rounded-sm border border-line bg-ink-900/80 px-3 py-2.5 font-mono text-[12px] leading-relaxed text-fog placeholder:text-dim/60 outline-none focus:border-teal/60 transition-colors resize-y"
              aria-label="Document body"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={doPaste}
                disabled={pBusy || !pText.trim()}
                className={`inline-flex items-center gap-2 rounded-sm px-4 py-2 font-mono text-[11px] tracking-[0.14em] transition-all duration-200 ${
                  pBusy || !pText.trim()
                    ? "bg-ink-750 text-dim cursor-not-allowed"
                    : "bg-teal text-ink-950 font-semibold hover:brightness-110 active:translate-y-px"
                }`}
              >
                <Bolt size={13} />
                {pBusy ? "CHUNK → EMBED → INDEX…" : "INGEST DOCUMENT"}
              </button>
              <span className="font-mono text-[10px] text-dim mono-nums">
                {words.toLocaleString()} words · ~{Math.round(words * 1.32).toLocaleString()} tokens
              </span>
            </div>
            <div className={`min-h-[18px] font-mono text-[10.5px] ${pDone?.startsWith("ERR") ? "text-rose" : "text-teal"}`}>{pDone ?? ""}</div>
          </div>
        )}

        {tab === "UPLOAD" && (
          <div className="p-4 flex flex-col gap-3 flex-1">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileRef.current?.click()}
              className={`flex-1 min-h-[190px] rounded-sm border-2 border-dashed grid place-items-center cursor-pointer transition-all duration-200 ${
                drag ? "border-teal bg-teal/10 scale-[1.01]" : "border-line bg-ink-900/50 hover:border-teal/50"
              }`}
            >
              <div className="text-center px-4">
                <Doc size={26} className={`mx-auto ${drag ? "text-teal" : "text-dim"}`} />
                <p className="mt-2.5 font-mono text-[12px] text-mist">
                  drop files here or <span className="text-teal">browse</span>
                </p>
                <p className="mt-1 font-mono text-[10px] text-dim">.txt · .md · .json · .csv · .log — up to 512 KB each</p>
                <input ref={fileRef} type="file" multiple accept=".txt,.md,.markdown,.json,.csv,.log" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
              </div>
            </div>
            <div className="space-y-1 min-h-[54px]">
              {files.length === 0 && <p className="font-mono text-[10px] text-dim">— no files processed this session —</p>}
              {files.slice(-5).map((f, i) => (
                <div key={i} className="flex items-center gap-2 font-mono text-[10.5px] fadeup">
                  <span className="text-mist truncate">{f.name}</span>
                  <span className={`ml-auto shrink-0 ${f.tone}`}>{f.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "REST API" && (
          <div className="p-4 flex flex-col gap-3 flex-1">
            <p className="text-[12px] text-mist leading-relaxed">
              The production service exposes this REST surface. In the browser the same handlers run through an in-memory
              adapter — <span className="font-mono text-teal">apiFetch()</span> routes to the identical chunk → embed → index code path.
            </p>
            <pre className="rounded-sm border border-line bg-ink-950/80 p-3.5 font-mono text-[10.5px] leading-relaxed text-mist overflow-x-auto whitespace-pre">{curl}</pre>
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={testApi}
                disabled={apiBusy}
                className={`inline-flex items-center gap-2 rounded-sm px-4 py-2 font-mono text-[11px] tracking-[0.14em] transition-all duration-200 ${
                  apiBusy ? "bg-ink-750 text-dim" : "bg-amber text-ink-950 font-semibold hover:brightness-110 active:translate-y-px"
                }`}
              >
                <Stream size={13} />
                {apiBusy ? "REQUEST IN FLIGHT…" : "SEND TEST REQUEST"}
              </button>
              <span className="font-mono text-[10px] text-dim">session key · {apiKey}</span>
            </div>
            <pre className={`flex-1 min-h-[90px] rounded-sm border p-3.5 font-mono text-[10.5px] leading-relaxed overflow-x-auto whitespace-pre ${apiOut ? "border-line bg-ink-950/80 text-lime" : "border-line-soft bg-ink-900/40 text-dim"}`}>
              {apiOut ?? "// response lands here — real status code, real chunk count, real measured ms"}
            </pre>
          </div>
        )}
      </div>

      {/* ---------- right: census + event bus ---------- */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <div className="panel p-4">
          <div className="flex items-center gap-2 mb-3">
            <Shards size={15} className="text-sky" />
            <span className="font-mono text-[11px] tracking-[0.18em] text-mist">LIVE STORE CENSUS</span>
            <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] text-lime">
              <span className="h-1.5 w-1.5 rounded-full bg-lime dot-live" />
              real
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              ["DOCUMENTS", stats.documents, "text-fog"],
              ["CHUNKS", stats.chunks, "text-teal"],
              ["VECTORS", stats.vectors, "text-sky"],
              ["BYTES", -1, "text-amber"],
            ].map(([label, val, color]) => (
              <div key={label as string} className="rounded-sm border border-line-soft bg-ink-900/60 py-2.5">
                <div className={`font-display text-[17px] font-bold leading-none ${color}`}>
                  {(val as number) === -1 ? <span className="mono-nums">{fmtBytes(stats.bytes)}</span> : <CountUp value={val as number} />}
                </div>
                <div className="font-mono text-[8.5px] tracking-[0.14em] text-dim mt-1.5">{label}</div>
              </div>
            ))}
          </div>
          {/* composition */}
          <div className="mt-4">
            <div className="flex h-3 w-full overflow-hidden rounded-sm border border-line bg-ink-900">
              {Object.entries(stats.domains)
                .sort((a, b) => b[1] - a[1])
                .map(([d, n]) => (
                  <div
                    key={d}
                    title={`${DOMAIN_LABEL[d] ?? d} · ${n.toLocaleString()} chunks`}
                    className="h-full border-r border-ink-950/70 last:border-r-0 transition-all duration-700 ease-out hover:brightness-125"
                    style={{ width: `${(n / Math.max(1, totalChunks)) * 100}%`, background: DOMAIN_COLORS[d] ?? "#5f7799", opacity: 0.8 }}
                  />
                ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 font-mono text-[9.5px] text-mist">
              {Object.entries(stats.domains)
                .sort((a, b) => b[1] - a[1])
                .map(([d, n]) => (
                  <span key={d} className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: DOMAIN_COLORS[d] ?? "#5f7799" }} />
                    {DOMAIN_LABEL[d] ?? d} <b className="text-fog mono-nums">{n.toLocaleString()}</b>
                  </span>
                ))}
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-line-soft flex flex-wrap items-center gap-2">
            <p className="font-mono text-[9.5px] text-dim leading-relaxed flex-1 min-w-[220px]">
              user docs persist to localStorage · corpus regenerates on load<br />
              swap the store driver for pgvector + S3 in production
            </p>
            {stats.userDocs > 0 && (
              <button
                onClick={() => engine.wipeUserDocs()}
                className="rounded-sm border border-rose/40 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.12em] text-rose hover:bg-rose/10 transition-colors duration-200"
              >
                WIPE USER DATA
              </button>
            )}
          </div>
        </div>

        {/* event bus */}
        <div className="panel flex-1 flex flex-col min-h-[210px]">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line">
            <span className="font-mono text-[11px] tracking-[0.18em] text-mist">EVENT BUS · ingest.live</span>
            <span className="ml-auto font-mono text-[10px] text-dim">{events.length} events this session</span>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-2.5 space-y-[5px] max-h-[260px]">
            {events.length === 0 && <p className="font-mono text-[10.5px] text-dim">— quiet. Ingest something and watch it land. —</p>}
            {events.map((ev, i) => (
              <div key={`${ev.t}-${i}`} className="font-mono text-[10.5px] leading-snug fadeup">
                <span className="text-dim">{ev.t}</span>{" "}
                <span
                  className={
                    ev.kind === "error" || ev.kind === "delete" || ev.kind === "wipe"
                      ? "text-rose"
                      : ev.kind === "api"
                        ? "text-sky"
                        : ev.kind === "seed" || ev.kind === "restore"
                          ? "text-amber"
                          : "text-teal"
                  }
                >
                  {ev.kind.toUpperCase().padEnd(7)}
                </span>{" "}
                <span className="text-mist">{ev.title.length > 34 ? ev.title.slice(0, 34) + "…" : ev.title}</span>{" "}
                <span className="text-dim">
                  {ev.chunks > 0 && `· ${ev.chunks} chunks`} {ev.ms > 0 && `· ${ev.ms.toFixed(1)}ms`} {ev.bytes ? `· ${fmtBytes(ev.bytes)}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
