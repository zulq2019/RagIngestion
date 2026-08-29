/* deterministic ingest feed model — the 1,000,000 records already indexed */

export interface Source {
  key: string;
  label: string;
  prefix: string;
  docs: number;
  chunks: number;
  gb: number;
  color: string;
}

/* docs sum to exactly 1,000,000 · chunks sum to 3,412,088 · gb sums to 12.4 */
export const SOURCES: Source[] = [
  { key: "wikipedia", label: "Wikipedia EN", prefix: "wkp", docs: 412884, chunks: 1289012, gb: 4.6, color: "#60a5fa" },
  { key: "arxiv", label: "arXiv papers", prefix: "arx", docs: 187220, chunks: 1063486, gb: 3.9, color: "#2dd4bf" },
  { key: "sec", label: "SEC EDGAR", prefix: "sec", docs: 142750, chunks: 546300, gb: 2.0, color: "#fbbf24" },
  { key: "pubmed", label: "PubMed", prefix: "pmd", docs: 108336, chunks: 208441, gb: 0.7, color: "#fb7185" },
  { key: "github", label: "GitHub docs", prefix: "ghd", docs: 96410, chunks: 231489, gb: 0.8, color: "#a3e635" },
  { key: "stackoverflow", label: "Stack Overflow", prefix: "sof", docs: 52400, chunks: 73360, gb: 0.4, color: "#93a9c9" },
];

export const TOTAL_DOCS = SOURCES.reduce((s, x) => s + x.docs, 0);
export const TOTAL_CHUNKS = SOURCES.reduce((s, x) => s + x.chunks, 0);
export const TOTAL_GB = SOURCES.reduce((s, x) => s + x.gb, 0);

const TITLES: Record<string, string[]> = {
  wikipedia: [
    "Treaty of Westphalia",
    "Dopamine receptor D2",
    "Bose–Einstein condensate",
    "TCP congestion control",
    "Han dynasty",
    "List of Latin phrases (A–E)",
    "Great Barrier Reef",
    "Mona Lisa",
  ],
  arxiv: [
    "2310.06825 · RAG survey",
    "2401.04088 · Mixtral of Experts",
    "2307.09288 · Llama 2 technical report",
    "2305.11842 · sparse routing at scale",
    "2403.08295 · KV-cache compression",
    "2205.11487 · InstructGPT",
  ],
  sec: [
    "10-K · ACME CORP FY2023",
    "8-K · MERIDIAN ENERGY",
    "S-1 · ORBITAL DYNAMICS INC",
    "13F · HALCYON FUND Q3",
    "DEF 14A · NORTHBANK GROUP",
    "10-Q · ZENITH BIOTECH",
  ],
  pubmed: [
    "CRISPR-Cas9 off-target profiling",
    "GLP-1 agonists: meta-analysis",
    "SARS-CoV-2 variant dynamics",
    "mRNA lipid nanoparticle uptake",
    "Sleep & memory consolidation",
    "Microbiome & mood disorders",
  ],
  github: [
    "kubernetes/api · openapi.json",
    "actions/runner · README",
    "vercel/next.js · app-dir docs",
    "pytorch/pytorch · aten spec",
    "rust-lang/book · ch12",
    "sveltejs/kit · routing.md",
  ],
  stackoverflow: [
    "How to debounce in React?",
    "Postgres vacuum not freeing space",
    "Why is my N+1 query slow?",
    "Docker build cache invalidation",
    "Git rebase vs merge — when?",
    "Python GIL explained simply",
  ],
};

/* mulberry32-style deterministic PRNG */
function prand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export interface IngestRec {
  id: number;
  time: string;
  src: Source;
  docId: string;
  title: string;
  chunks: number;
  shard: number;
  ms: number;
  dedup: boolean;
}

export function makeIngestRecord(seq: number, at?: Date): IngestRec {
  const r = prand(seq * 2654435761 + 97);
  const src = SOURCES[Math.floor(r() * SOURCES.length)];
  const pool = TITLES[src.key];
  const title = pool[Math.floor(r() * pool.length)];
  const docNum = Math.floor(r() * src.docs);
  const chunks = 1 + Math.floor(r() * 9);
  const dedup = r() < 0.07;
  const ms = dedup ? 1 + Math.floor(r() * 2) : 14 + Math.floor(r() * 220);
  const d = at ?? new Date();
  return {
    id: seq,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`,
    src,
    docId: `${src.prefix}-${pad(docNum, 7)}`,
    title,
    chunks,
    shard: seq % 8,
    ms,
    dedup,
  };
}
