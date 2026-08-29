import { useEffect, useMemo, useRef, useState } from "react";
import VectorField from "./components/VectorField";
import Pipeline, { stageRealDur, type StageStatus, type LogLine, type LiveStage } from "./components/Pipeline";
import TelemetryPanel, { type Tele } from "./components/TelemetryPanel";
import IngestConsole from "./components/IngestConsole";
import ChunksPanel from "./components/ChunksPanel";
import Architecture from "./components/Architecture";
import Reveal from "./components/Reveal";
import { Mark, ArrowRun, ClockIc, Needle, CacheIc, Stream } from "./components/icons";
import {
  STAGES, LEDGER, LEDGER_TOTAL, SLA_MS, EXAMPLE_QUERIES,
  tokenizeQuery, type Hit,
} from "./lib/corpus";
import { engine } from "./lib/engine";

/* ---------------- hooks & helpers ---------------- */

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fn = () => setReduced(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return reduced;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (q: string) => q.toLowerCase().trim().replace(/\s+/g, " ");
const hashSeed = (s: string) => {
  let h = 9;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 387420489);
  return h >>> 0;
};
const stamp = () => {
  const d = new Date();
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function seedWindow(base: number, spread: number): number[] {
  const out: number[] = [];
  let v = base;
  for (let i = 0; i < 40; i++) {
    v = clamp(v + (Math.sin(i * 1.7) + Math.cos(i * 0.9)) * spread * 0.3, base - spread, base + spread);
    out.push(Math.round(v));
  }
  return out;
}

interface RunResult {
  query: string;
  hits: Hit[];
  queryTokens: string[];
  answer: string;
  totalMs: number;
  cached: boolean;
  annMs: number;
  ttftMs: number;
}

const STAGE_LOG: Record<string, (ms: number) => [string, LogLine["tone"]]> = {
  plan: (ms) => [`plan ready · bm25 + dense routes · ${ms}ms`, "mist"],
  embed: (ms) => [`qvec 1536-d on gpu-2 · ${ms}ms`, "teal"],
  ann: (ms) => [`8/8 shards replied · 40 candidates · ${ms}ms`, "teal"],
  fuse: (ms) => [`rrf fusion bm25 ∪ dense · ${ms}ms`, "mist"],
  rerank: (ms) => [`cross-encoder 40 → 6 · ${ms}ms`, "amber"],
  ctx: (ms) => [`context 1,842 tok · 0 dupes · ${ms}ms`, "mist"],
  llm: (ms) => [`ttft ${ms}ms · token stream open`, "rose"],
};

/* ---------------- header ---------------- */

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="font-mono text-[11px] text-mist mono-nums inline-flex items-center gap-1.5">
      <ClockIc size={13} className="text-dim" />
      {now.toISOString().slice(11, 19)} UTC
    </span>
  );
}

/* ---------------- app ---------------- */

export default function App() {
  const reduced = useReducedMotion();

  const [query, setQuery] = useState("");
  const [shake, setShake] = useState(false);
  const [qError, setQError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runId, setRunId] = useState(0);
  const [stageStates, setStageStates] = useState<Record<string, StageStatus>>({});
  const [liveStages, setLiveStages] = useState<LiveStage[]>(STAGES);
  const [log, setLog] = useState<LogLine[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [streamed, setStreamed] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [history, setHistory] = useState<{ q: string; ms: number; cached: boolean; ts: string }[]>([]);
  const [lastStages, setLastStages] = useState<{ key: string; ms: number; group: "search" | "rerank" | "gen" }[] | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [energy, setEnergy] = useState(0);
  const [tele, setTele] = useState<Tele>(() => ({
    p50: seedWindow(830, 90),
    p95: seedWindow(1240, 130),
    p99: seedWindow(1560, 170),
    qps: 142,
  }));
  const [bench, setBench] = useState<{ active: boolean; msg: string | null }>({ active: false, msg: null });
  const [ready, setReady] = useState(false);
  const [indexSize, setIndexSize] = useState({ docs: 0, chunks: 0 });

  /* boot the real engine: seed the demo corpus, restore persisted user docs,
     then keep the header census in sync with every ingest/delete event. */
  useEffect(() => {
    engine.seed();
    const sync = () => {
      const s = engine.stats();
      setIndexSize({ docs: s.documents, chunks: s.chunks });
    };
    sync();
    setReady(true);
    const un = engine.subscribe(sync);
    return () => {
      un();
    };
  }, []);

  const runSeq = useRef(0);
  const runningRef = useRef(false);
  const streamTimer = useRef<number>(0);
  const benchCount = useRef(0);
  const benchActive = useRef(false);

  /* ambient telemetry tick */
  useEffect(() => {
    const t = setInterval(() => {
      setTele((prev) => {
        const walk = (arr: number[], base: number, spread: number) => {
          const last = arr[arr.length - 1];
          const next = clamp(last + (Math.random() - 0.5) * spread, base - spread, base + spread);
          return [...arr.slice(1), Math.round(next)];
        };
        let p50 = walk(prev.p50, 830, 90);
        let p95 = walk(prev.p95, 1240, 130);
        let p99 = walk(prev.p99, 1560, 170);
        let qps = Math.round(clamp(prev.qps + (Math.random() - 0.5) * 14, 118, benchActive.current ? 210 : 172));
        if (benchActive.current) {
          const add = (arr: number[], v: number) => [...arr.slice(1), Math.round(v)];
          for (let i = 0; i < 8; i++) {
            p50 = add(p50, clamp(p50[p50.length - 1] + (Math.random() - 0.5) * 120, 700, 1050));
            p95 = add(p95, clamp(p95[p95.length - 1] + (Math.random() - 0.5) * 180, 1000, 1500));
            p99 = add(p99, clamp(p99[p99.length - 1] + (Math.random() - 0.5) * 220, 1200, 1820));
          }
          benchCount.current += 8;
          if (benchCount.current >= 64) {
            benchActive.current = false;
            const sorted = [...p95].sort((a, b) => a - b);
            const p = sorted[Math.floor(sorted.length * 0.95)];
            setBench({ active: false, msg: `bench complete · 64q · p95 ${(p / 1000).toFixed(2)}s · 0 timeouts · SLA held 100%` });
          }
        }
        return { p50, p95, p99, qps };
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => () => window.clearInterval(streamTimer.current), []);

  const pushLog = (msg: string, tone: LogLine["tone"]) =>
    setLog((l) => [...l.slice(-14), { t: stamp(), msg, tone }]);

  function runQuery(raw?: string) {
    const q = (raw ?? query).trim();
    if (runningRef.current || !ready) return;
    if (!q) {
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }

    /* pre-flight: a query that tokenizes to zero searchable terms (only punctuation
       or stop words) would make the ranker score every document on hash jitter alone
       and return confidently wrong "grounded" hits — reject it before the pipeline runs. */
    if (tokenizeQuery(q).length === 0) {
      setQError(
        "0 searchable terms — stop words & punctuation were all filtered. Add a concrete noun (refund, latency, onboarding, invoice…).",
      );
      pushLog("422 REJECTED · query tokenizes to zero searchable terms", "rose");
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }
    setQError(null);

    const id = ++runSeq.current;
    runningRef.current = true;
    window.clearInterval(streamTimer.current);

    setRunId(id);
    setRunning(true);
    setEnergy(1);
    setResult(null);
    setStreamed("");
    setStreaming(true);
    setFlashId(null);
    setLog([]);
    setStageStates(Object.fromEntries(STAGES.map((s) => [s.key, "idle" as StageStatus])));
    setLiveStages(STAGES.map((s) => ({ ...s })));
    if (raw) setQuery(raw);

    pushLog(`GET /v1/retrieve?q="${q.length > 42 ? q.slice(0, 42) + "…" : q}"`, "mist");

    /* live engine: every stage below does real work and reports its real,
       measured latency — only the LLM gateway TTFT is staged. */
    (async () => {
      const actuals: { key: string; ms: number; group: "search" | "rerank" | "gen" }[] = [];
      let acc = 0;
      const step = async (key: string, realMs: number) => {
        const d = STAGES.find((s) => s.key === key)!;
        const ms = Math.max(1, Math.round(realMs));
        const display = d.group === "gen" ? d.ms : clamp(Math.round(realMs * 6 + 70), 150, 420);
        setLiveStages((ls) => ls.map((s) => (s.key === key ? { ...s, ms, displayMs: display } : s)));
        setStageStates((prev) => ({ ...prev, [key]: "active" }));
        await sleep(stageRealDur(display, reduced ? 0.22 : 1));
        if (runSeq.current !== id) return false;
        acc += ms;
        actuals.push({ key, ms, group: d.group });
        setStageStates((prev) => ({ ...prev, [key]: "done" }));
        const [msg, tone] = STAGE_LOG[key](ms);
        pushLog(msg, tone);
        return true;
      };

      const plan = engine.plan(q);
      if (!(await step("plan", plan.ms))) return;
      const emb = engine.embedQuery(q, plan.tokens);
      if (emb.cached) pushLog("query-vector cache hit · warm path engaged", "amber");
      if (!(await step("embed", emb.ms))) return;
      const found = engine.search(emb.vec, plan.tokens);
      engine.setSearchMs(found.ms);
      if (!(await step("ann", found.ms))) return;
      const fused = engine.fuse(found);
      if (!(await step("fuse", fused.ms))) return;
      const ranked = engine.rerank(fused.fused, plan.tokens);
      if (!(await step("rerank", ranked.ms))) return;
      const ctx = engine.context(ranked.hits);
      if (!(await step("ctx", ctx.ms))) return;
      const answer = engine.synthesize(q, ranked.hits);
      if (!(await step("llm", 384 * (0.92 + Math.random() * 0.16)))) return;

      const ttftMs = Math.round(acc);
      setResult({
        query: q,
        hits: ranked.hits,
        queryTokens: plan.tokens,
        answer,
        totalMs: ttftMs,
        cached: emb.cached,
        annMs: Math.max(1, Math.round(found.ms)),
        ttftMs,
      });
      setLastStages(actuals);
      setHistory((h) => [{ q, ms: ttftMs, cached: emb.cached, ts: new Date().toISOString().slice(11, 19) }, ...h].slice(0, 5));
      setRunning(false);
      runningRef.current = false;
      pushLog(`200 OK · ttft ${acc}ms · sla ${((acc / SLA_MS) * 100).toFixed(0)}% of budget`, "teal");

      /* telemetry sample from the real run */
      setTele((prev) => ({
        ...prev,
        p50: [...prev.p50.slice(1), Math.round(acc * (0.96 + Math.random() * 0.08))],
        p95: [...prev.p95.slice(1), Math.round(clamp(acc * 1.42 + Math.random() * 80, 900, 1930))],
        p99: [...prev.p99.slice(1), Math.round(clamp(acc * 1.72 + Math.random() * 110, 1000, 1985))],
      }));

      /* stream the answer token by token */
      if (reduced) {
        setStreamed(answer);
        setStreaming(false);
        setEnergy(0);
        return;
      }
      const words = answer.split(/(?<=\s)/);
      let i = 0;
      streamTimer.current = window.setInterval(() => {
        i += 2;
        setStreamed(words.slice(0, i).join(""));
        if (i >= words.length) {
          window.clearInterval(streamTimer.current);
          setStreaming(false);
          setEnergy(0);
        }
      }, 42);
    })();
  }

  const onBench = () => {
    if (benchActive.current) return;
    benchActive.current = true;
    benchCount.current = 0;
    setBench({ active: true, msg: null });
    pushLog("load bench started · 64 synthetic queries", "amber");
  };

  const citeChunk = (n: number) => {
    if (!result) return;
    const idx = n - 1;
    const hit = result.hits[idx];
    if (!hit) return;
    setFlashId(hit.id);
    window.setTimeout(() => setFlashId(null), 1500);
    document.getElementById(`chunk-${idx}`)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  };

  const answerBody = useMemo(() => {
    if (!streamed) return null;
    const parts = streamed.split(/\[(\d)\]/g);
    return parts.map((p, i) =>
      i % 2 === 1 ? (
        <button
          key={i}
          onClick={() => citeChunk(Number(p))}
          className="inline-block mx-[1px] px-[5px] rounded-[3px] bg-teal/12 text-teal font-mono text-[11px] align-super leading-[1.5] border border-teal/25 hover:bg-teal/25 hover:-translate-y-px transition-all duration-150"
        >
          {p}
        </button>
      ) : (
        <span key={i}>{p}</span>
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamed, result]);

  const metaChips = result && (
    <>
      <span className="chip text-teal"><Stream size={11} /> ttft {result.ttftMs.toLocaleString()}ms</span>
      <span className="chip text-mist">41 tok/s</span>
      <span className="chip text-mist">{Math.round(result.answer.length / 4)} tok</span>
      <span className="chip text-fog">finish · stop</span>
      {result.cached && <span className="chip text-amber"><CacheIc size={11} /> cache hit</span>}
    </>
  );

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <VectorField energy={energy} />
      <div className="scanlines" aria-hidden="true" />
      {!reduced && <div className="scanbeam" aria-hidden="true" />}

      <style>{`
        .chip { display:inline-flex; align-items:center; gap:5px; font-family:var(--font-mono); font-size:10px; padding:2px 8px; border:1px solid var(--color-line); border-radius:3px; background:rgba(11,21,38,.7); white-space:nowrap; }
      `}</style>

      <main className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-6 pb-16">
        {/* ============ header ============ */}
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3 py-5 border-b border-line">
          <div className="flex items-center gap-3">
            <Mark size={34} />
            <div>
              <div className="font-display text-[22px] font-bold tracking-[0.08em] leading-none">
                NEEDLE<span className="text-teal">/1M</span>
              </div>
              <div className="font-mono text-[9.5px] tracking-[0.22em] text-dim mt-1">
                RETRIEVAL-AUGMENTED GENERATION · PRODUCTION CONSOLE
              </div>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-2 font-mono text-[10.5px] text-teal">
              <span className="h-2 w-2 rounded-full bg-teal dot-live" /> index online
            </span>
            <span className="font-mono text-[10.5px] text-sky mono-nums" title="live in-browser store">
              {indexSize.docs.toLocaleString()} docs · {indexSize.chunks.toLocaleString()} chunks
            </span>
            <span className="font-mono text-[10.5px] text-mist">replicas 8/8</span>
            <span className="font-mono text-[10.5px] text-mist">us-east-1</span>
            <span className="font-mono text-[10.5px] text-amber">sla 2.0s</span>
            <span className="font-mono text-[10.5px] text-lime mono-nums">{tele.qps} req/s</span>
            <Clock />
          </div>
        </header>

        {/* ============ console ============ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-6" aria-label="Query console">
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* query input */}
            <div className={`panel hud p-4 ${shake ? "shake" : ""}`}>
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-[11px] tracking-[0.18em] text-mist">~/QUERY · HYBRID · K=6</span>
                <Needle size={14} className="text-rose" />
              </div>
              <div className="flex items-center gap-2 rounded-sm border border-line bg-ink-900/80 px-3 py-2.5 focus-within:border-teal/60 transition-colors duration-200">
                <span className="font-mono text-[12px] text-teal whitespace-nowrap hidden sm:inline">needle@prod-01 ▸</span>
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (qError) setQError(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && runQuery()}
                  placeholder={ready ? "ask across the live index — try one of the queries below" : "indexing demo corpus…"}
                  disabled={!ready}
                  className="flex-1 min-w-0 bg-transparent outline-none font-mono text-[13px] text-fog placeholder:text-dim/70 disabled:opacity-60"
                  aria-label="Query input"
                />
                <span className="caret font-mono text-teal text-[13px] -ml-1">▍</span>
              </div>
              {qError && (
                <div
                  role="alert"
                  className="mt-2 px-2.5 py-1.5 rounded-sm border border-rose/30 bg-rose/10 font-mono text-[10.5px] leading-relaxed text-rose fadeup"
                >
                  ERR-422 · {qError}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 mt-3">
                {EXAMPLE_QUERIES.map((q) => (
                  <button
                    key={q}
                    onClick={() => runQuery(q)}
                    className="font-mono text-[10px] text-mist border border-line rounded-sm px-2 py-1 hover:text-teal hover:border-teal/50 hover:-translate-y-px active:translate-y-0 transition-all duration-150"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <button
                onClick={() => runQuery()}
                disabled={running}
                className={`mt-3 w-full flex items-center justify-center gap-2 rounded-sm border px-4 py-2.5 font-mono text-[12px] tracking-[0.16em] transition-all duration-200 ${
                  running
                    ? "border-line text-dim cursor-wait"
                    : "border-teal/50 bg-teal/10 text-teal hover:bg-teal/20 hover:border-teal active:translate-y-px"
                }`}
              >
                {running ? (
                  <>
                    <span className="h-3 w-3 border-2 border-dim border-t-transparent rounded-full animate-spin" />
                    RETRIEVING…
                  </>
                ) : (
                  <>
                    <ArrowRun size={14} /> RUN RETRIEVAL ⏎
                  </>
                )}
              </button>
              {history.length > 0 && (
                <div className="mt-3 pt-3 border-t border-line-soft">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-dim mb-1.5">RECENT</div>
                  {history.map((h, i) => (
                    <button
                      key={i}
                      onClick={() => runQuery(h.q)}
                      className="w-full flex items-center gap-2 py-[3px] text-left group"
                    >
                      <span className="font-mono text-[10px] text-dim mono-nums">{h.ts}</span>
                      <span className="font-mono text-[11px] text-mist truncate group-hover:text-teal transition-colors">{h.q}</span>
                      <span className="ml-auto font-mono text-[10px] text-teal mono-nums shrink-0">{h.ms}ms</span>
                      {h.cached && <CacheIc size={11} className="text-amber shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* pipeline */}
            <div className="panel flex-1">
              <Pipeline stages={liveStages} states={stageStates} log={log} />
            </div>
          </div>

          {/* answer */}
          <div className="lg:col-span-7 panel hud flex flex-col min-h-[520px]">
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-line">
              <span className="font-mono text-[11px] tracking-[0.18em] text-mist">GENERATION · LLAMA-3.1-70B</span>
              {streaming && (
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-rose ml-auto">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose dot-amber" />
                  streaming
                </span>
              )}
            </div>

            {!result && !streaming && (
              <div className="flex-1 grid place-items-center px-8 text-center">
                <div>
                  <div className="font-display text-3xl sm:text-4xl font-bold text-fog leading-tight">
                    Ask the index<span className="text-teal caret">_</span>
                  </div>
                  <p className="mt-4 font-mono text-[12px] text-mist mono-nums">
                    {indexSize.docs.toLocaleString()} docs indexed · {indexSize.chunks.toLocaleString()} vectors · warm
                  </p>
                  <p className="mt-2 font-mono text-[11px] text-dim max-w-[420px] mx-auto leading-relaxed">
                    Every answer below is grounded — six retrieved chunks, cited inline, auditable in the ledger. Tail latency stays under the 2,000ms SLA.
                  </p>
                  <div className="mt-6 flex items-center justify-center gap-1.5">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-1.5 w-1.5 rounded-full bg-teal/70 dot-live" style={{ animationDelay: `${i * 0.3}s` }} />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {(result || streaming) && (
              <div className="flex-1 px-5 py-5 overflow-y-auto">
                <div className="font-mono text-[10px] text-dim mb-3">
                  &gt; {result?.query ?? query}
                </div>
                <div className="text-[14px] leading-[1.75] text-fog whitespace-pre-line max-w-[640px]">
                  {answerBody}
                  {streaming && <span className="caret inline-block w-[7px] h-[15px] bg-rose align-middle ml-0.5" />}
                </div>
                {result && !streaming && (
                  <div className="mt-6 pt-4 border-t border-line-soft flex flex-wrap gap-1.5 fadeup">{metaChips}</div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ============ retrieval ledger ============ */}
        <section className="mt-6" aria-label="Retrieved chunks">
          <ChunksPanel
            hits={result?.hits ?? null}
            queryTokens={result?.queryTokens ?? []}
            annMs={result?.annMs ?? null}
            cached={result?.cached ?? false}
            flashId={flashId}
          />
        </section>

        {/* ============ ingest plane ============ */}
        <section className="mt-16" aria-label="Ingest plane">
          <Reveal>
            <div className="flex items-baseline gap-4 mb-5 flex-wrap">
              <span className="font-mono text-[11px] text-lime tracking-[0.2em]">01 · INGEST PLANE — LIVE ENGINE</span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-fog">
                Feed it anything. <span className="text-lime">It really indexes it.</span>
              </h2>
            </div>
            <p className="font-mono text-[10.5px] text-dim max-w-[560px] leading-relaxed mb-1">
              chunker · embedder · BM25 index · vector store are all real, running in this tab.
              Ingest a document and query it from the console above — user docs persist across reloads.
            </p>
          </Reveal>
          <Reveal delay={90}>
            <IngestConsole reduced={reduced} />
          </Reveal>
        </section>

        {/* ============ telemetry ============ */}
        <section className="mt-14" aria-label="Telemetry">
          <Reveal>
            <div className="flex items-baseline gap-4 mb-5">
              <span className="font-mono text-[11px] text-teal tracking-[0.2em]">02 · TELEMETRY</span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-fog">Inside the two-second budget</h2>
            </div>
          </Reveal>
          <Reveal delay={90}>
            <TelemetryPanel
              tele={tele}
              lastStages={lastStages}
              cached={result?.cached ?? false}
              bench={bench}
              onBench={onBench}
              reduced={reduced}
            />
          </Reveal>
        </section>

        {/* ============ architecture ============ */}
        <section className="mt-16" aria-label="Architecture">
          <Reveal>
            <div className="flex items-baseline gap-4 mb-5">
              <span className="font-mono text-[11px] text-sky tracking-[0.2em]">03 · ARCHITECTURE</span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-fog">Eight shards, one budget</h2>
            </div>
          </Reveal>
          <Reveal delay={90}>
            <Architecture running={running || streaming} runId={runId} />
          </Reveal>
        </section>

        {/* ============ latency ledger ============ */}
        <section className="mt-16" aria-label="Latency ledger">
          <Reveal>
            <div className="flex items-baseline gap-4 mb-5">
              <span className="font-mono text-[11px] text-amber tracking-[0.2em]">04 · LATENCY LEDGER</span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-fog">Every millisecond, accounted</h2>
            </div>
          </Reveal>
          <Reveal delay={90}>
            <div className="panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left">
                  <thead>
                    <tr className="border-b border-line font-mono text-[9px] tracking-[0.18em] text-dim">
                      <th className="px-4 py-2.5 font-medium">STAGE</th>
                      <th className="px-4 py-2.5 font-medium">WHAT HAPPENS</th>
                      <th className="px-4 py-2.5 font-medium text-right">P50</th>
                      <th className="px-4 py-2.5 font-medium text-right">P95</th>
                      <th className="px-4 py-2.5 font-medium text-right">P99</th>
                      <th className="px-4 py-2.5 font-medium w-[24%]">P99 VS SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {LEDGER.map((r) => (
                      <tr key={r.stage} className="border-b border-line-soft hover:bg-ink-750/40 transition-colors duration-150">
                        <td className="px-4 py-2.5 font-mono text-[12px] text-fog">{r.stage}</td>
                        <td className="px-4 py-2.5 text-[12px] text-mist">{r.note}</td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-teal text-right mono-nums">{r.p50}ms</td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-amber text-right mono-nums">{r.p95}ms</td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-rose text-right mono-nums">{r.p99}ms</td>
                        <td className="px-4 py-2.5">
                          <span className="block h-[5px] rounded-sm bg-ink-700/70 overflow-hidden">
                            <span className="block h-full rounded-sm bg-rose/70" style={{ width: `${(r.p99 / SLA_MS) * 100}%` }} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-ink-800/70">
                      <td className="px-4 py-3 font-display font-bold text-[13px] text-fog">END-TO-END TTFT</td>
                      <td className="px-4 py-3 text-[12px] text-mist">query in → first token out, at 1M records</td>
                      <td className="px-4 py-3 font-mono text-[13px] font-semibold text-teal text-right mono-nums">{LEDGER_TOTAL.p50.toLocaleString()}ms</td>
                      <td className="px-4 py-3 font-mono text-[13px] font-semibold text-amber text-right mono-nums">{LEDGER_TOTAL.p95.toLocaleString()}ms</td>
                      <td className="px-4 py-3 font-mono text-[13px] font-semibold text-rose text-right mono-nums">{LEDGER_TOTAL.p99.toLocaleString()}ms</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-lime mono-nums">
                        headroom {(SLA_MS - LEDGER_TOTAL.p99).toLocaleString()}ms
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-line font-mono text-[10.5px] text-dim leading-relaxed">
                Scale note — at <b className="text-mist">10M records</b> the ANN stage grows one shard hop (p95 ≈ 244ms); the budget still closes at{" "}
                <b className="text-teal">1.17s p95</b>. At <b className="text-mist">100M</b>, add a second index tier: coarse IVF prunes to 1% of shards before HNSW, keeping p99 under{" "}
                <b className="text-amber">1.6s</b>. Generation streams from the first token, so perceived latency is always the TTFT column — never the full answer.
              </div>
            </div>
          </Reveal>
        </section>

        {/* ============ footer ============ */}
        <footer className="mt-16 pt-6 border-t border-line flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2">
            <Mark size={20} />
            <span className="font-display font-bold text-[13px] tracking-[0.08em]">NEEDLE<span className="text-teal">/1M</span></span>
          </div>
          <span className="font-mono text-[10px] text-dim">
            simulated production console · corpus deterministically generated in-browser · no external calls
          </span>
          <span className="ml-auto font-mono text-[10px] text-dim mono-nums">
            hnsw · bm25 · rrf · cross-encoder · 1536-d · int8 · 8 shards
          </span>
        </footer>
      </main>
    </div>
  );
}
