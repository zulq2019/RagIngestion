import { useMemo, useState, type ReactNode } from "react";
import type { Hit } from "../lib/corpus";
import { Doc } from "./icons";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function Highlight({ text, tokens }: { text: string; tokens: string[] }): ReactNode {
  /* useMemo is called unconditionally: the token list can be empty on one render
     and populated on the next for the same mounted instance, so no early return
     may precede it (hook count must stay stable). */
  const re = useMemo(
    () => (tokens.length > 0 ? new RegExp(`\\b(${tokens.map(esc).join("|")})`, "gi") : null),
    [tokens],
  );
  if (!re) return text;
  const parts = text.split(re);
  return parts.map((p, i) =>
    i % 2 === 1 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>,
  );
}

interface Props {
  hits: Hit[] | null;
  queryTokens: string[];
  annMs: number | null;
  cached: boolean;
  flashId: string | null;
}

export default function ChunksPanel({ hits, queryTokens, annMs, cached, flashId }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 border-b border-line">
        <span className="font-mono text-[11px] tracking-[0.18em] text-mist">RETRIEVAL LEDGER</span>
        {hits ? (
          <span className="font-mono text-[10px] text-dim">
            6 of 40 candidates · 1,000,000 records swept in{" "}
            <b className="text-teal mono-nums">{annMs ?? 141}ms</b>
            {cached && <b className="text-amber"> · warm cache</b>}
          </span>
        ) : (
          <span className="font-mono text-[10px] text-dim">awaiting first request</span>
        )}
        <span className="ml-auto hidden sm:block font-mono text-[10px] text-dim">click a row to audit the source chunk</span>
      </div>

      {!hits && (
        <div className="px-6 py-12 text-center">
          <Doc size={26} className="mx-auto text-dim" />
          <p className="mt-3 font-mono text-[12px] text-dim">
            Nothing retrieved yet. Fire a query — six grounded chunks land here,
            <br className="hidden sm:block" /> each traceable to a record inside the million.
          </p>
        </div>
      )}

      {hits && (
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[36px_150px_1fr_74px_86px_64px_30px] gap-x-3 px-4 py-2 border-b border-line-soft font-mono text-[9px] tracking-[0.16em] text-dim">
              <span>RANK</span>
              <span>RERANK SCORE</span>
              <span>CHUNK · SOURCE</span>
              <span>SHARD</span>
              <span>UPDATED</span>
              <span className="text-right">SCAN</span>
              <span />
            </div>
            {hits.map((h, i) => {
              const open = expanded === h.id;
              return (
                <div key={h.id} id={`chunk-${i}`} className={flashId === h.id ? "row-flash" : ""}>
                  <button
                    onClick={() => setExpanded(open ? null : h.id)}
                    className={`w-full text-left grid grid-cols-[36px_150px_1fr_74px_86px_64px_30px] gap-x-3 items-center px-4 py-2.5 border-b border-line-soft transition-colors duration-200 hover:bg-ink-750/50 ${
                      open ? "bg-ink-750/40" : ""
                    }`}
                  >
                    <span className="font-mono text-[12px] text-teal mono-nums">{i + 1}</span>
                    <span className="flex items-center gap-2">
                      <span className="h-[5px] w-14 rounded-sm bg-ink-700/80 overflow-hidden shrink-0">
                        <span
                          className="block h-full rounded-sm bg-teal transition-all duration-700"
                          style={{ width: `${h.score * 100}%` }}
                        />
                      </span>
                      <span className="font-mono text-[11px] text-fog mono-nums">{h.score.toFixed(3)}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-fog truncate">{h.title}</span>
                      <span className="block font-mono text-[10px] text-dim truncate">
                        {h.id} · {h.source}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-sky">shard-{h.shard}</span>
                    <span className="font-mono text-[10px] text-mist mono-nums">{h.updated}</span>
                    <span className="font-mono text-[10px] text-right text-amber mono-nums">{h.vectorMs}ms</span>
                    <span className={`font-mono text-[12px] text-dim transition-transform duration-200 ${open ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {open && (
                    <div className="px-4 py-4 pl-[52px] border-b border-line-soft bg-ink-900/60 fadeup">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-dim mb-2.5">
                        <span>path <b className="text-teal">{h.path}</b></span>
                        <span>tokens <b className="text-mist">{h.tokens}</b></span>
                        <span>domain <b className="text-sky">{h.domainLabel}</b></span>
                        <span>embedder <b className="text-mist">nomic-embed-text-v1.5</b></span>
                        <span>offset <b className="text-mist">0x{(i * 4096 + 512).toString(16)}</b></span>
                      </div>
                      <p className="text-[13px] leading-relaxed text-mist max-w-3xl">
                        <Highlight text={h.text} tokens={queryTokens} />
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
