import { useEffect, useRef, useState } from "react";
import { SOURCES, TOTAL_CHUNKS, TOTAL_DOCS, TOTAL_GB, makeIngestRecord, type IngestRec } from "../lib/ingest";

const INITIAL = 9;
const fmt = (n: number) => n.toLocaleString("en-US");

function StageChip({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  return (
    <div className="flex-1 min-w-[150px] px-4 py-3 border-r border-line-soft last:border-r-0">
      <div className="font-mono text-[9px] tracking-[0.16em] text-dim">{label}</div>
      <div className="font-display text-xl font-bold mono-nums leading-tight" style={{ color: accent }}>
        {value}
      </div>
      <div className="font-mono text-[10px] text-dim">{sub}</div>
    </div>
  );
}

function Row({ rec, flash }: { rec: IngestRec; flash: boolean }) {
  return (
    <div
      className={`grid grid-cols-[88px_100px_1fr_96px_64px] items-center gap-x-3 px-4 py-[7px] font-mono text-[11px] border-b border-line-soft last:border-b-0 ${
        flash ? "row-flash" : ""
      }`}
    >
      <span className="text-dim mono-nums">{rec.time}</span>
      <span style={{ color: rec.src.color }}>{rec.src.prefix}·{rec.src.key.slice(0, 5)}</span>
      <span className="text-mist truncate">
        {rec.docId} <span className="text-dim">·</span> “{rec.title}”
      </span>
      <span className="text-fog mono-nums">
        {rec.chunks}ch <span className="text-dim">→ s{rec.shard}</span>
      </span>
      <span className={`text-right mono-nums ${rec.dedup ? "text-amber" : "text-teal"}`}>
        {rec.dedup ? "dedup" : `${rec.ms}ms`}
      </span>
    </div>
  );
}

export default function IngestPanel({ reduced }: { reduced: boolean }) {
  const seqRef = useRef(INITIAL);
  const [rows, setRows] = useState<IngestRec[]>(() =>
    Array.from({ length: INITIAL }, (_, i) =>
      makeIngestRecord(i + 1, new Date(Date.now() - (INITIAL - i) * 850)),
    ).reverse(),
  );
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      seqRef.current += 1;
      const rec = makeIngestRecord(seqRef.current);
      setRows((rs) => [rec, ...rs].slice(0, INITIAL));
      setSession((s) => s + 1);
    }, 850);
    return () => clearInterval(id);
  }, [reduced]);

  return (
    <div className="flex flex-col gap-4">
      {/* stage counters */}
      <div className="panel flex flex-wrap">
        <StageChip label="DOCS INGESTED" value={fmt(TOTAL_DOCS)} sub="all-time · 6 sources" accent="#e8f0fa" />
        <StageChip label="CHUNKS CUT" value={fmt(TOTAL_CHUNKS)} sub="512 tok · 64 overlap" accent="#2dd4bf" />
        <StageChip label="VECTORS WRITTEN" value={fmt(TOTAL_CHUNKS)} sub="1536-d · int8" accent="#fbbf24" />
        <StageChip label="BYTES ON DISK" value={`${TOTAL_GB.toFixed(1)} GB`} sub="bm25 + hnsw + raw" accent="#fb7185" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* live feed */}
        <div className="panel hud lg:col-span-7 flex flex-col">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 border-b border-line">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-mist">
              <span className="h-1.5 w-1.5 rounded-full bg-lime dot-live" style={{ background: "#a3e635" }} />
              LIVE FEED · topic: ingest.raw
            </span>
            <span className="ml-auto font-mono text-[10px] text-lime mono-nums">
              +{fmt(session)} docs since page load
            </span>
          </div>
          <div className="py-1">
            {rows.map((rec, i) => (
              <Row key={rec.id} rec={rec} flash={!reduced && i === 0} />
            ))}
          </div>
          <div className="mt-auto px-4 py-2 border-t border-line-soft font-mono text-[10px] text-dim">
            consumer: needle-idx-04 · exactly-once offsets · 7% dedup-skip · embed cost amortized at write time
          </div>
        </div>

        {/* corpus breakdown */}
        <div className="panel lg:col-span-5 p-5">
          <div className="flex items-baseline justify-between mb-4">
            <span className="font-mono text-[11px] tracking-[0.18em] text-mist">CORPUS BY SOURCE</span>
            <span className="font-mono text-[10px] text-dim">share of 1M docs</span>
          </div>
          <div className="flex flex-col gap-[18px]">
            {SOURCES.map((s) => (
              <div key={s.key} className="group">
                <div className="flex items-baseline gap-2 mb-1.5">
                  <span className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
                  <span className="font-display text-[13px] font-semibold text-fog group-hover:translate-x-0.5 transition-transform duration-200">
                    {s.label}
                  </span>
                  <span className="ml-auto font-mono text-[11px] mono-nums" style={{ color: s.color }}>
                    {fmt(s.docs)}
                  </span>
                </div>
                <div className="h-[5px] rounded-sm bg-ink-700/70 overflow-hidden">
                  <div
                    className="h-full rounded-sm transition-all duration-700 ease-out group-hover:brightness-125"
                    style={{ width: `${(s.docs / TOTAL_DOCS) * 100}%`, background: s.color, opacity: 0.85 }}
                  />
                </div>
                <div className="flex justify-between mt-1 font-mono text-[10px] text-dim mono-nums">
                  <span>{fmt(s.chunks)} chunks</span>
                  <span>{s.gb.toFixed(1)} GB · avg {(s.chunks / s.docs).toFixed(1)} ch/doc</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 pt-3 border-t border-line-soft font-mono text-[10px] text-dim leading-relaxed">
            Every record below was chunked → embedded → dual-written (BM25 + HNSW) at ingest.
            Queries touch the index only — never raw sources.
          </div>
        </div>
      </div>
    </div>
  );
}
