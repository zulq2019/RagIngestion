import { useEffect, useRef, useState } from "react";
import Sparkline from "./Sparkline";
import { SLA_MS, STAGES, STATS, type StageDef } from "../lib/corpus";
import { GROUP_COLOR } from "./Pipeline";
import { Gauge, Pulse, Shards } from "./icons";

export interface Tele {
  p50: number[];
  p95: number[];
  p99: number[];
  qps: number;
}

function CountUp({ value, fmt, reduced }: { value: number; fmt: string; reduced: boolean }) {
  const [v, setV] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      setV(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 1300;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      setV(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  let out: string;
  switch (fmt) {
    case "int": out = Math.round(v).toLocaleString("en-US"); break;
    case "gb": out = `${v.toFixed(1)} GB`; break;
    case "pct3": out = v.toFixed(3); break;
    case "pct1": out = `${v.toFixed(1)}%`; break;
    default: out = String(Math.round(v));
  }
  return <span className="mono-nums">{out}</span>;
}

const ACCENT: Record<string, string> = {
  teal: "text-teal",
  sky: "text-sky",
  amber: "text-amber",
  lime: "text-lime",
  rose: "text-rose",
};

interface Props {
  tele: Tele;
  lastStages: { key: string; ms: number; group: StageDef["group"] }[] | null;
  cached: boolean;
  bench: { active: boolean; msg: string | null };
  onBench: () => void;
  reduced: boolean;
}

export default function TelemetryPanel({ tele, lastStages, cached, bench, onBench, reduced }: Props) {
  const segs = lastStages ?? STAGES.map((s) => ({ key: s.key, ms: s.ms, group: s.group }));
  const total = segs.reduce((s, x) => s + x.ms, 0);
  const qpsRef = useRef(tele.qps);
  const bumpKey = qpsRef.current !== tele.qps ? tele.qps : qpsRef.current;
  qpsRef.current = tele.qps;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* latency budget */}
      <div className="panel hud lg:col-span-5 p-5">
        <div className="flex items-center gap-2 mb-1">
          <Gauge size={15} className="text-amber" />
          <span className="font-mono text-[11px] tracking-[0.18em] text-mist">LATENCY BUDGET — 2,000 MS SLA</span>
        </div>
        <p className="text-[12px] text-dim mb-4">
          {lastStages ? "Measured on the last live request." : "Design budget (p50). Run a query to measure it live."}
        </p>
        <div className="relative">
          <div className="flex h-7 w-full overflow-hidden rounded-sm border border-line bg-ink-900">
            {segs.map((s) => (
              <div
                key={s.key}
                title={`${s.key} · ${s.ms}ms`}
                className="h-full border-r border-ink-950/70 last:border-r-0 transition-all duration-700 ease-out hover:brightness-125"
                style={{ width: `${(s.ms / SLA_MS) * 100}%`, background: GROUP_COLOR[s.group], opacity: 0.82 }}
              />
            ))}
            <div className="h-full flex-1 bg-ink-900 relative">
              <span className="absolute inset-0 grid place-items-center font-mono text-[10px] text-dim">
                headroom {(SLA_MS - total).toLocaleString()}ms
              </span>
            </div>
          </div>
          <div className="absolute -top-1.5 -bottom-1.5 right-0 w-[2px] bg-amber" />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 font-mono text-[10px]">
          {(["search", "rerank", "gen"] as const).map((g) => (
            <span key={g} className="inline-flex items-center gap-1.5 text-mist">
              <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: GROUP_COLOR[g] }} />
              {g === "search" ? "retrieval" : g === "rerank" ? "rerank" : "generation"}
            </span>
          ))}
          <span className="ml-auto text-fog mono-nums">
            total <b className="text-amber">{total.toLocaleString()}ms</b>
            {lastStages && cached && <em className="not-italic text-teal"> · cache hit</em>}
          </span>
        </div>

        <button
          onClick={onBench}
          disabled={bench.active}
          className={`mt-5 w-full rounded-sm border px-3 py-2 font-mono text-[11px] tracking-[0.14em] transition-all duration-200 ${
            bench.active
              ? "border-line text-dim cursor-wait"
              : "border-amber/40 text-amber hover:bg-amber/10 hover:border-amber active:translate-y-px"
          }`}
        >
          {bench.active ? "BENCH RUNNING · 64 QUERIES…" : "▸ RUN 64-QUERY LOAD BENCH"}
        </button>
        <div className="h-[16px] mt-1.5 font-mono text-[10px] text-lime mono-nums">{bench.msg ?? ""}</div>
      </div>

      {/* live telemetry */}
      <div className="panel lg:col-span-4 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Pulse size={15} className="text-teal" />
          <span className="font-mono text-[11px] tracking-[0.18em] text-mist">LIVE TELEMETRY</span>
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] text-teal">
            <span className="h-1.5 w-1.5 rounded-full bg-teal dot-live" />
            streaming
          </span>
        </div>
        <div className="flex items-end gap-3 mb-4 pb-4 border-b border-line-soft">
          <span key={bumpKey} className="bump font-display text-4xl font-bold text-fog mono-nums leading-none">
            {tele.qps}
          </span>
          <span className="font-mono text-[10px] text-dim mb-0.5">req/s<br />sustained</span>
          <span className="ml-auto font-mono text-[10px] text-mist text-right mono-nums">
            ingest<br /><b className="text-lime">12.4k docs/s</b>
          </span>
        </div>
        {(
          [
            ["p50", tele.p50, "#2dd4bf"],
            ["p95", tele.p95, "#fbbf24"],
            ["p99", tele.p99, "#fb7185"],
          ] as const
        ).map(([label, data, color]) => (
          <div key={label} className="grid grid-cols-[34px_64px_1fr] items-center gap-2 py-[5px]">
            <span className="font-mono text-[11px]" style={{ color }}>{label}</span>
            <span className="font-mono text-[12px] text-fog mono-nums">{Math.round(data[data.length - 1] ?? 0)}ms</span>
            <Sparkline data={data} stroke={color} min={300} max={2050} height={26} />
          </div>
        ))}
        <p className="mt-2 font-mono text-[10px] text-dim">window · 40s · tail stays inside the 2,000ms SLA</p>
      </div>

      {/* index census */}
      <div className="panel lg:col-span-3 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Shards size={15} className="text-sky" />
          <span className="font-mono text-[11px] tracking-[0.18em] text-mist">INDEX CENSUS</span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-4">
          {STATS.map((s) => (
            <div key={s.label}>
              <div className={`font-display text-[22px] font-bold leading-none ${ACCENT[s.accent]}`}>
                <CountUp value={s.value} fmt={s.fmt} reduced={reduced} />
              </div>
              <div className="font-mono text-[9px] tracking-[0.14em] text-dim mt-1.5">{s.label}</div>
            </div>
          ))}
        </div>
        <div className="mt-5 pt-3 border-t border-line-soft font-mono text-[10px] text-dim leading-relaxed">
          hnsw m=16 · ef_c=200 · int8<br />1536-d · 8 shards × 426k vectors
        </div>
      </div>
    </div>
  );
}
