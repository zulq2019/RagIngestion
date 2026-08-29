interface Props {
  running: boolean;
  runId: number;
}

const INK = "#12203a";
const LINE = "#1d3050";

function Node({
  x, y, title, sub, accent, active, w = 140,
}: {
  x: number; y: number; title: string; sub: string; accent: string; active: boolean; w?: number;
}) {
  return (
    <g>
      <rect
        x={x} y={y} width={w} height={64} rx={5}
        fill={INK}
        stroke={active ? accent : LINE}
        strokeWidth={active ? 1.4 : 1}
        style={{ transition: "stroke 400ms" }}
      />
      <rect x={x} y={y + 10} width={3} height={44} rx={1.5} fill={accent} opacity={active ? 1 : 0.55} />
      <text x={x + 13} y={y + 27} fill="#e8f0fa" fontSize="11.5" fontWeight={600} fontFamily="Space Grotesk, sans-serif">
        {title}
      </text>
      <text x={x + 13} y={y + 44} fill="#5f7799" fontSize="8.5" fontFamily="IBM Plex Mono, monospace">
        {sub}
      </text>
      {active && <circle cx={x + w - 13} cy={y + 14} r={3} fill={accent} />}
    </g>
  );
}

function Flow({ d, color, active, dashed = false }: { d: string; color: string; active: boolean; dashed?: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={active ? color : LINE}
      strokeWidth={active ? 1.6 : 1.1}
      className={active && !dashed ? "flowline" : undefined}
      strokeDasharray={dashed ? "4 6" : undefined}
      style={{ transition: "stroke 400ms" }}
    />
  );
}

function Label({ x, y, text, color = "#5f7799" }: { x: number; y: number; text: string; color?: string }) {
  return (
    <text x={x} y={y} fill={color} fontSize="8.5" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
      {text}
    </text>
  );
}

export default function Architecture({ running, runId }: Props) {
  const r0 = 40, r1 = 230, r2 = 350;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <div className="panel xl:col-span-8 p-4 overflow-hidden">
        <svg viewBox="0 0 940 470" className="w-full h-auto" role="img" aria-label="NEEDLE/1M system architecture diagram">
          {/* row captions */}
          <Label x={52} y={24} text="INGEST PLANE" color="#60a5fa" />
          <Label x={52} y={214} text="QUERY PLANE · BUDGETED PATH" color="#2dd4bf" />
          <Label x={66} y={464 - 12} text="RETURN · STREAMED TOKENS" color="#fb7185" />

          {/* ingest chain */}
          <Flow d={`M 150 ${r0 + 32} H 200`} color="#60a5fa" active={running} />
          <Flow d={`M 340 ${r0 + 32} H 390`} color="#60a5fa" active={running} />
          <Flow d={`M 530 ${r0 + 32} H 580`} color="#60a5fa" active={running} />
          <Label x={175} y={r0 + 24} text="12.4k/s" />
          <Label x={365} y={r0 + 24} text="512-tok" />
          <Label x={555} y={r0 + 24} text="1536-d" />

          {/* ingest → stores */}
          <Flow d={`M 650 ${r0 + 64} V ${r2}`} color="#60a5fa" active={running} dashed />
          <Label x={700} y={195} text="3.4M vectors · int8" />
          <Flow d={`M 460 ${r0 + 64} C 460 190, 270 210, 270 ${r2}`} color="#60a5fa" active={running} dashed />
          <Label x={395} y={160} text="raw text" />

          {/* stores → hybrid */}
          <Flow d={`M 270 ${r2} C 270 ${r2 - 40}, 455 ${r1 + 100}, 458 ${r1 + 64}`} color="#fbbf24" active={running} />
          <Label x={330} y={r1 + 108} text="bm25" />
          <Flow d={`M 615 ${r2} C 615 ${r2 - 40}, 480 ${r1 + 100}, 466 ${r1 + 64}`} color="#2dd4bf" active={running} />
          <Label x={565} y={r1 + 116} text="dense k=40" />

          {/* query chain */}
          <Flow d={`M 150 ${r1 + 32} H 200`} color="#2dd4bf" active={running} />
          <Flow d={`M 340 ${r1 + 32} H 390`} color="#2dd4bf" active={running} />
          <Flow d={`M 530 ${r1 + 32} H 580`} color="#fbbf24" active={running} />
          <Flow d={`M 720 ${r1 + 32} H 770`} color="#fb7185" active={running} />
          <Label x={175} y={r1 + 24} text="38ms" />
          <Label x={365} y={r1 + 24} text="165ms" />
          <Label x={555} y={r1 + 24} text="216ms" />
          <Label x={745} y={r1 + 24} text="384ms ttft" />

          {/* return stream */}
          <Flow d={`M 840 ${r1 + 64} C 840 445, 80 445, 80 ${r1 + 64}`} color="#fb7185" active={running} dashed />
          <Label x={460} y={430} text="stream · 1,900 tok/s · ttft 824ms p50" color="#fb7185" />

          {/* nodes: ingest */}
          <Node x={10} y={r0} title="SOURCES" sub="s3 · gcs · wiki" accent="#60a5fa" active={running} />
          <Node x={200} y={r0} title="KAFKA BUS" sub="ingest · exactly-once" accent="#60a5fa" active={running} />
          <Node x={390} y={r0} title="CHUNKER" sub="512 tok · 64 overlap" accent="#60a5fa" active={running} />
          <Node x={580} y={r0} title="EMBED POOL" sub="4× a10 · batch 256" accent="#60a5fa" active={running} />

          {/* nodes: query */}
          <Node x={10} y={r1} title="CLIENT" sub="console · sdk" accent="#fb7185" active={running} />
          <Node x={200} y={r1} title="EMBED QUERY" sub="1 vector · gpu" accent="#2dd4bf" active={running} />
          <Node x={390} y={r1} title="HYBRID SEARCH" sub="rrf · bm25 ∪ dense" accent="#2dd4bf" active={running} />
          <Node x={580} y={r1} title="RERANKER" sub="cross-encoder 40→6" accent="#fbbf24" active={running} />
          <Node x={770} y={r1} title="LLM GATEWAY" sub="llama-3.1-70b" accent="#fb7185" active={running} />

          {/* nodes: stores */}
          <Node x={200} y={r2} title="BM25 INDEX" sub="tantivy · 1M docs" accent="#fbbf24" active={running} />
          <Node x={580} y={r2} title="VECTOR SHARDS ×8" sub="hnsw m=16 · ef=128" accent="#2dd4bf" active={running} w={140} />

          {/* shard cells */}
          {Array.from({ length: 8 }, (_, i) => (
            <rect
              key={i}
              x={594 + (i % 4) * 30}
              y={r2 + 50}
              width={24} height={6} rx={2}
              fill={running ? "#2dd4bf" : "#27406b"}
              opacity={running ? 0.5 + (i % 3) * 0.18 : 0.7}
              style={{ transition: "fill 400ms" }}
            />
          ))}

          {/* packet riding the budgeted loop */}
          {running && (
            <circle key={runId} r={4.5} fill="#fb7185" opacity={0.95}>
              <animateMotion
                dur="1.9s"
                repeatCount="1"
                path={`M 80 ${r1 + 32} H 840 C 840 445, 80 445, 80 ${r1 + 64} V ${r1 + 32}`}
              />
            </circle>
          )}
        </svg>
      </div>

      <div className="xl:col-span-4 flex flex-col gap-4">
        {[
          ["Embeddings are precomputed at ingest", "The query path embeds exactly one vector (38ms). The million-record corpus never touches a GPU at read time."],
          ["HNSW is O(log N)", "Going from 10k to 1,000,000 records adds ~3 graph hops. ANN search climbs 128ms → 141ms p50, not 100×."],
          ["Eight shards, one slowest floor", "All shards answer in parallel; the straggler sets the stage at ~141ms. int8 quantization keeps each shard under 700MB."],
          ["The reranker sees 40, not 1M", "Coarse recall is cheap and parallel; the expensive cross-encoder only scores forty candidates into the final six."],
          ["Streaming buys perceived speed", "First token lands at ~824ms p50. Users read the answer while the last chunks are still being verified."],
        ].map(([t, b], i) => (
          <div key={i} className="panel p-4 flex gap-3">
            <span className="font-mono text-[11px] text-teal pt-0.5">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <div className="font-display font-semibold text-[14px] text-fog leading-tight">{t}</div>
              <p className="text-[12px] text-mist leading-relaxed mt-1">{b}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
