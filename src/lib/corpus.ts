/* NEEDLE/1M — simulated retrieval engine.
   A deterministic 2,080-chunk sample stands in for a 1,000,000-record
   production index; scoring blends lexical overlap with a stable
   hash-based "vector" component so results are real and reproducible. */

export interface Chunk {
  id: string;
  domain: string;
  domainLabel: string;
  source: string;
  title: string;
  text: string;
  tokens: number;
  updated: string;
}

export interface Hit extends Chunk {
  score: number;
  shard: number;
  vectorMs: number;
  path: "dense+bm25" | "dense" | "bm25";
}

export interface StageDef {
  key: string;
  name: string;
  comp: string;
  ms: number;
  group: "search" | "rerank" | "gen";
}

export const STAGES: StageDef[] = [
  { key: "plan", name: "QUERY PLAN", comp: "parser · bm25 + dense routing", ms: 12, group: "search" },
  { key: "embed", name: "EMBED QUERY", comp: "nomic-embed-text · 1536-d · a10 gpu", ms: 38, group: "search" },
  { key: "ann", name: "ANN SEARCH", comp: "hnsw · 8 shards · ef=128 · k=40", ms: 141, group: "search" },
  { key: "fuse", name: "HYBRID FUSE", comp: "reciprocal-rank fusion + bm25", ms: 24, group: "search" },
  { key: "rerank", name: "RERANK", comp: "cross-encoder · top-40 → top-6", ms: 216, group: "rerank" },
  { key: "ctx", name: "CONTEXT BUILD", comp: "6 chunks · 1,842 tokens · dedupe", ms: 9, group: "gen" },
  { key: "llm", name: "GENERATE", comp: "llama-3.1-70b · time-to-first-token", ms: 384, group: "gen" },
];

export const SLA_MS = 2000;

/* ---------------- seeded randomness ---------------- */

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(r: () => number, arr: T[]): T => arr[Math.floor(r() * arr.length)];
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

/* ---------------- domain definitions ---------------- */

interface Domain {
  key: string;
  label: string;
  source: string;
  keywords: string[];
  titles: string[];
  sentences: string[];
}

const DOMAINS: Domain[] = [
  {
    key: "eng",
    label: "Engineering",
    source: "eng/runbooks",
    keywords: ["latency", "cache", "shard", "replica", "timeout", "deploy", "rollback", "kubernetes", "queue", "kafka", "gpu", "embedding", "index", "memory", "retry", "backoff", "circuit", "breaker", "metrics", "alert", "throughput", "postgres", "connection", "pool"],
    titles: ["Runbook: {a} degradation", "Scaling {a} past one million ops", "Postmortem: {a} incident 2024-11", "{a} capacity model, rev 4", "On-call guide: {a} and {b}"],
    sentences: [
      "The {a} layer runs on {n} shards with synchronous replication and automatic leader election.",
      "If {a} p99 exceeds {n} ms, the {b} circuit breaker opens and traffic fails over within two heartbeat cycles.",
      "Capacity tests show {a} scales linearly to {n}k ops/s before {b} becomes the binding constraint.",
      "During the incident, {a} retries amplified load and {b} queue depth tripled in under ninety seconds.",
      "Hot {a} keys live in a {n} GB LRU cache; eviction follows access recency, not object size.",
      "Rollback is safe: the {a} migration is backward compatible across {n} release trains.",
      "Alerts page when {a} saturation holds above {n}% for five minutes, after {b} smoothing.",
    ],
  },
  {
    key: "fin",
    label: "Finance",
    source: "fin/policy",
    keywords: ["refund", "invoice", "budget", "forecast", "revenue", "expense", "payroll", "tax", "quarter", "margin", "pricing", "discount", "approval", "ledger", "audit", "annual", "plan"],
    titles: ["Policy: {a} handling", "FY25 {a} playbook", "{a} approval matrix", "Close checklist: {a}", "Memo: {a} and {b} changes"],
    sentences: [
      "Refunds on annual plans are prorated by full months remaining and posted to the original payment method within {n} business days.",
      "Every invoice above {n}k requires dual approval and a signed purchase order attached to the ledger entry.",
      "The {a} forecast refreshes weekly; variance beyond {n}% triggers an automatic re-forecast review.",
      "{a} discounts above {n}% need finance sign-off and must be logged against the quarterly margin target.",
      "Expenses under {n} are auto-approved; anything above routes to the {b} controller for review.",
      "Revenue recognition for {a} contracts follows ASC 606 and is reconciled at each quarter close.",
    ],
  },
  {
    key: "hr",
    label: "People Ops",
    source: "hr/handbook",
    keywords: ["leave", "onboarding", "benefits", "pto", "review", "salary", "remote", "policy", "training", "parental", "sabbatical", "relocation", "probation", "feedback"],
    titles: ["Handbook: {a} policy", "Guide: {a} at Needle", "{a} — manager checklist", "FAQ: {a} and {b}"],
    sentences: [
      "Full-time employees accrue {n} days of PTO per year; unused leave rolls over up to {m} days.",
      "Parental leave grants {n} weeks at full salary and applies equally to all new parents.",
      "The {a} cycle runs twice a year and is calibrated against the {b} band, not stack ranking.",
      "Remote work is approved by default; relocation stipends of up to {n} apply after the probation period.",
      "Onboarding pairs every new hire with a buddy for {n} weeks and front-loads {b} training.",
      "Sabbaticals unlock after four years: {n} weeks paid, taken in a single block.",
    ],
  },
  {
    key: "leg",
    label: "Legal & Compliance",
    source: "legal/compliance",
    keywords: ["gdpr", "privacy", "contract", "dpa", "liability", "retention", "consent", "security", "soc2", "hipaa", "subprocessor", "breach", "jurisdiction", "audit"],
    titles: ["Compliance note: {a}", "{a} — customer FAQ", "Register: {a} obligations", "Review: {a} and {b}"],
    sentences: [
      "Customer personal data is retained for {n} months after contract end, then hard-deleted across all shards and backups.",
      "A {a} addendum is mandatory for any EU customer; the standard DPA covers subprocessors listed in Annex {m}.",
      "Breach notification obligations under GDPR Art. 33 require regulator contact within {n} hours of confirmation.",
      "SOC 2 Type II evidence for {a} controls is collected continuously and sampled at each annual audit.",
      "Liability caps default to {n} months of fees unless the {b} schedule expressly states otherwise.",
      "Consent records must be immutable and exportable; the {a} service emits a signed receipt per event.",
    ],
  },
  {
    key: "prd",
    label: "Product",
    source: "product/specs",
    keywords: ["roadmap", "feature", "beta", "launch", "funnel", "retention", "experiment", "ux", "search", "ranking", "personalization", "flag", "cohort", "activation"],
    titles: ["Spec: {a} v{m}", "Launch plan: {a}", "Experiment readout: {a}", "PRD: {a} and {b}"],
    sentences: [
      "The {a} experiment lifted activation by {n}% in the treatment cohort with no regression on latency.",
      "{a} ships behind a flag to {n}% of workspaces this week; full rollout follows the launch review.",
      "Retention curves show {a} users retain at {n}% by week four, ahead of the {b} baseline.",
      "The {a} funnel loses most users between search and first result; the fix targets result ranking.",
      "Beta feedback on {a} clusters around {b}; the roadmap moves it to general availability next quarter.",
      "Personalization weights are capped so {a} ranking never suppresses an exact-match result.",
    ],
  },
  {
    key: "sup",
    label: "Support KB",
    source: "support/kb",
    keywords: ["ticket", "sla", "escalation", "refund", "password", "billing", "outage", "status", "customer", "severity", "response", "credits", "incident", "workaround"],
    titles: ["KB-{m}: {a} troubleshooting", "Escalation path: {a}", "Article: {a} for customers", "Playbook: {a} during {b}"],
    sentences: [
      "Severity-1 tickets get a {n}-minute first response around the clock; the {b} bridge opens immediately.",
      "Customers hitting the {a} issue should be offered service credits equal to {n}% of the monthly invoice.",
      "If the status page shows an {a} event, quote incident {m} and apply the documented workaround.",
      "Billing disputes route to the {b} queue; refunds under {n} can be issued without manager approval.",
      "Password reset failures almost always trace to the {a} provider; verify the SSO callback first.",
      "Escalate to engineering only after reproducing the {a} fault with logs from the last {n} minutes.",
    ],
  },
  {
    key: "sec",
    label: "Security",
    source: "sec/standards",
    keywords: ["access", "sso", "mfa", "encryption", "keys", "rotation", "vulnerability", "pentest", "iam", "secrets", "audit", "firewall", "phishing", "privilege"],
    titles: ["Standard: {a} management", "Threat model: {a}", "Procedure: {a} and {b}", "Audit finding {m}: {a}"],
    sentences: [
      "Production keys rotate every {n} days; rotation is zero-downtime and verified by the {b} canary.",
      "All human access requires SSO plus hardware MFA; break-glass accounts alert {b} on every use.",
      "Secrets are encrypted at rest with customer-held {a} and never appear in application logs.",
      "Privilege reviews run monthly; any {a} grant older than {n} days is revoked unless re-justified.",
      "The last pentest closed {n} of {m} findings; the open items track in the {b} risk register.",
      "Egress is allow-list only; new {a} destinations require security sign-off and an audit trail.",
    ],
  },
  {
    key: "ops",
    label: "Platform Ops",
    source: "ops/infra",
    keywords: ["cluster", "gpu", "embedding", "index", "hnsw", "shard", "backup", "failover", "region", "cost", "autoscaling", "spot", "storage", "compaction"],
    titles: ["Infra note: {a} topology", "Cost review: {a}", "Drill report: {b} {a}", "Guide: {a} tuning"],
    sentences: [
      "The embedding pool runs {n} A10 GPUs per region; autoscaling keys off queue wait, not CPU.",
      "Vector shards use int8 quantization, cutting the {a} footprint four-fold with recall held at {b}.",
      "Failover drills move all {a} traffic to the standby region in under {n} minutes, including warm caches.",
      "Nightly compaction reclaims {n}% of {a} storage; schedule it outside the ingest window.",
      "Spot instances back the batch index build; checkpoints every {n} minutes keep preemption cheap.",
      "Cross-region replication of the {a} index is async with a {n}-second lag budget per record.",
    ],
  },
];

/* ---------------- corpus generation ---------------- */

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

function fill(tpl: string, r: () => number, _kws: string[], a: string, b: string): string {
  return tpl
    .replace(/\{a\}/g, a)
    .replace(/\{b\}/g, b)
    .replace(/\{n\}/g, String(int(r, 3, 96)))
    .replace(/\{m\}/g, String(int(r, 2, 30)));
}

function buildCorpus(): Chunk[] {
  const out: Chunk[] = [];
  for (const d of DOMAINS) {
    const r = mulberry32(hashStr("corpus:" + d.key));
    for (let i = 0; i < 260; i++) {
      const a = pick(r, d.keywords);
      let b = pick(r, d.keywords);
      if (b === a) b = d.keywords[(d.keywords.indexOf(a) + 3) % d.keywords.length];
      const title = fill(pick(r, d.titles), r, d.keywords, a, b);
      const sentences: string[] = [];
      const used = new Set<number>();
      const count = int(r, 3, 4);
      while (sentences.length < count) {
        const idx = int(r, 0, d.sentences.length - 1);
        if (used.has(idx)) {
          if (used.size >= d.sentences.length) break;
          continue;
        }
        used.add(idx);
        sentences.push(fill(d.sentences[idx], r, d.keywords, a, b));
      }
      const text = sentences.join(" ");
      const y = 2024 + (r() > 0.45 ? 1 : 0);
      const mo = int(r, 1, 12);
      const day = int(r, 1, 28);
      out.push({
        id: `${d.key}-${String(i).padStart(4, "0")}`,
        domain: d.key,
        domainLabel: d.label,
        source: d.source,
        title,
        text,
        tokens: Math.round(text.split(/\s+/).length * 1.32),
        updated: `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      });
    }
  }
  return out;
}

export const CORPUS: Chunk[] = buildCorpus();
export const TOTAL_RECORDS = 1_000_000;

/* precomputed token sets for fast scoring */
const STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "what", "how", "why", "when", "where", "who", "are", "was", "were", "our", "your", "about", "does", "did", "can", "will", "last", "into", "out"]);
const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => t.length > 2 && !STOP.has(t));

/** Unique searchable terms after stop-word / length filtering.
    Exported so the console can pre-flight queries before spending the pipeline budget. */
export const tokenizeQuery = (s: string) => [...new Set(tokenize(s))];

interface Indexed {
  chunk: Chunk;
  title: Set<string>;
  text: Set<string>;
}
const INDEX: Indexed[] = CORPUS.map((chunk) => ({
  chunk,
  title: new Set(tokenize(chunk.title)),
  text: new Set(tokenize(chunk.text)),
}));

const DOMAIN_KEYWORDS: Record<string, string[]> = Object.fromEntries(
  DOMAINS.map((d) => [d.key, d.keywords]),
);

/* ---------------- search ---------------- */

export interface SearchResult {
  hits: Hit[];
  candidates: number;
  queryTokens: string[];
}

export function searchCorpus(query: string, k = 6): SearchResult {
  const qTokens = tokenizeQuery(query);
  /* No searchable terms → never run the ranking pass: with an empty token set every
     document would score on hash jitter alone and the UI would fabricate "grounded"
     hits. Return an empty result set instead. */
  if (qTokens.length === 0) return { hits: [], candidates: 0, queryTokens: [] };
  const scored: { c: Chunk; raw: number; lex: boolean }[] = [];

  for (const ix of INDEX) {
    let raw = 0;
    let lex = false;
    for (const qt of qTokens) {
      if (ix.title.has(qt)) {
        raw += 3.1;
        lex = true;
      } else if (ix.text.has(qt)) {
        raw += 1.55;
        lex = true;
      } else {
        const kws = DOMAIN_KEYWORDS[ix.chunk.domain];
        if (kws.some((kw) => kw.includes(qt) || qt.includes(kw))) raw += 0.5;
      }
    }
    raw += ((hashStr(qTokens.join("|") + ix.chunk.id) % 1000) / 1000) * 0.34;
    scored.push({ c: ix.chunk, raw, lex });
  }

  scored.sort((x, y) => y.raw - x.raw);
  const candidates = scored.slice(0, 40);
  const hits: Hit[] = candidates.slice(0, k).map((s, i) => {
    const jit = (hashStr(query + s.c.id + "j") % 100) / 100;
    return {
      ...s.c,
      score: Math.min(0.987, Math.max(0.54, 0.982 - i * 0.041 - jit * 0.014)),
      shard: hashStr(s.c.id) % 8,
      vectorMs: 92 + (hashStr(s.c.id + "v") % 118),
      path: s.lex ? "dense+bm25" : "dense",
    };
  });
  return { hits, candidates: 40, queryTokens: qTokens };
}

/* ---------------- grounded answer synthesis ---------------- */

export function buildAnswer(query: string, hits: Hit[], seed: number): string {
  const r = mulberry32(seed);
  const q = query.trim().replace(/\s+/g, " ");
  const domains = [...new Set(hits.slice(0, 4).map((h) => h.domainLabel))];
  const openers = [
    `Retrieved and grounded against ${domains.join(", ")} sources — here is what the index holds on “${q}”.`,
    `“${q}” resolves to ${domains.length} knowledge area${domains.length > 1 ? "s" : ""} (${domains.join(", ")}). The strongest evidence:`,
    `Hybrid search ranks ${domains.join(" + ")} records highest for “${q}”. Synthesis from the top chunks:`,
  ];
  const bullets = hits
    .slice(0, 4)
    .map((h, i) => {
      const first = h.text.split(/(?<=\.)\s+/)[0];
      return `• ${first} [${i + 1}]`;
    })
    .join("\n");
  const closers = [
    `Confidence ${(0.86 + r() * 0.11).toFixed(2)} — answer is grounded in ${hits.length} of 1,000,000 records; the full retrieval ledger is below.`,
    `Grounded in ${hits.length} chunks out of 1,000,000 records, with citations wired to the ledger. Nothing above is hallucinated — every claim traces to a chunk id.`,
    `${hits.length} citations, ${(0.87 + r() * 0.1).toFixed(2)} reranker confidence, zero ungrounded claims. Expand any ledger row to audit the source text.`,
  ];
  return `${pick(r, openers)}\n${bullets}\n${pick(r, closers)}`;
}

/* ---------------- meta: ledger, stats, examples ---------------- */

export interface LedgerRow {
  stage: string;
  note: string;
  p50: number;
  p95: number;
  p99: number;
}

export const LEDGER: LedgerRow[] = [
  { stage: "Query plan", note: "parse · route bm25 + dense", p50: 12, p95: 18, p99: 31 },
  { stage: "Embed query", note: "1 vector · 1536-d · GPU", p50: 38, p95: 51, p99: 74 },
  { stage: "ANN search", note: "8 shards in parallel · ef=128", p50: 141, p95: 212, p99: 336 },
  { stage: "Hybrid fuse", note: "RRF over bm25 ∪ dense", p50: 24, p95: 31, p99: 48 },
  { stage: "Rerank", note: "cross-encoder · 40 → 6", p50: 216, p95: 301, p99: 444 },
  { stage: "Context build", note: "1,842 tokens · dedupe", p50: 9, p95: 12, p99: 19 },
  { stage: "LLM TTFT", note: "llama-3.1-70b · prefill", p50: 384, p95: 512, p99: 628 },
];

export const LEDGER_TOTAL = {
  p50: LEDGER.reduce((s, r) => s + r.p50, 0),
  p95: LEDGER.reduce((s, r) => s + r.p95, 0),
  p99: LEDGER.reduce((s, r) => s + r.p99, 0),
};

export const STATS = [
  { label: "RECORDS INDEXED", value: 1_000_000, fmt: "int", accent: "teal" },
  { label: "VECTOR CHUNKS", value: 3_412_806, fmt: "int", accent: "sky" },
  { label: "INDEX FOOTPRINT", value: 5.2, fmt: "gb", accent: "amber" },
  { label: "SHARDS ONLINE", value: 8, fmt: "plain", accent: "teal" },
  { label: "RECALL@10", value: 0.984, fmt: "pct3", accent: "lime" },
  { label: "CACHE HIT RATE", value: 94.2, fmt: "pct1", accent: "rose" },
] as const;

export const EXAMPLE_QUERIES = [
  "Why did checkout latency spike last November?",
  "What is the refund policy for annual plans?",
  "How often do we rotate encryption keys?",
  "GDPR data retention requirements",
  "Postmortem: embedding cluster failover drill",
];

export function runTotalMs(cached: boolean, seed: number): number {
  const r = mulberry32(seed);
  const jit = 0.92 + r() * 0.16;
  const base = STAGES.reduce((s, st) => s + st.ms, 0);
  return Math.round((cached ? base - 96 : base) * jit);
}
