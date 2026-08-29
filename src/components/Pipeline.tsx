import { useEffect, useRef, useState } from "react";
import type { StageDef } from "../lib/corpus";

export type StageStatus = "idle" | "active" | "done";

export const stageRealDur = (ms: number, factor = 1) =>
  Math.round(Math.min(460, Math.max(150, ms * 0.9)) * factor);

/** stage.ms may carry the *measured* latency while displayMs drives the animation */
export type LiveStage = StageDef & { displayMs?: number };

export const GROUP_COLOR: Record<StageDef["group"], string> = {
  search: "#2dd4bf",
  rerank: "#fbbf24",
  gen: "#fb7185",
};

export interface LogLine {
  t: string;
  msg: string;
  tone: "teal" | "amber" | "rose" | "mist";
}

const TONE: Record<LogLine["tone"], string> = {
  teal: "text-teal",
  amber: "text-amber",
  rose: "text-rose",
  mist: "text-mist",
};

function StageRow({ stage, status, rank }: { stage: LiveStage; status: StageStatus; rank: number }) {
  const [shown, setShown] = useState(0);
  const raf = useRef(0);
  const [frac, setFrac] = useState(0);

  useEffect(() => {
    if (status === "idle") {
      setShown(0);
      setFrac(0);
      return;
    }
    if (status === "done") {
      setShown(stage.ms);
      setFrac(1);
      return;
    }
    const dur = stageRealDur(stage.displayMs ?? stage.ms);
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      setFrac(p);
      setShown(Math.round(stage.ms * (1 - Math.pow(1 - p, 2))));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [status, stage.ms, stage.displayMs]);

  const color = GROUP_COLOR[stage.group];
  const pct = Math.min(100, frac * 100);

  return (
    <div
      className={`grid grid-cols-[26px_108px_1fr_58px] items-center gap-x-3 px-4 py-[7px] border-b border-line-soft last:border-b-0 transition-colors duration-300 ${
        status === "active" ? "bg-ink-750/60" : ""
      }`}
    >
      <span className={`font-mono text-[11px] ${status === "idle" ? "text-dim" : ""}`} style={{ color: status !== "idle" ? color : undefined }}>
        {String(rank).padStart(2, "0")}
      </span>
      <span className={`font-mono text-[11px] tracking-wide ${status === "idle" ? "text-dim" : status === "active" ? "text-fog" : "text-mist"}`}>
        {stage.name}
        {status === "active" && <span className="caret text-teal"> ▮</span>}
      </span>
      <span className="block h-[5px] rounded-sm bg-ink-700/70 overflow-hidden">
        <span
          className="block h-full rounded-sm"
          style={{
            width: `${pct}%`,
            background: color,
            boxShadow: status === "active" ? `0 0 8px ${color}` : "none",
            transition: status === "done" ? "none" : "width 60ms linear",
          }}
        />
      </span>
      <span className="font-mono text-[11px] text-right mono-nums" style={{ color: status === "idle" ? "#3d5478" : status === "done" ? color : "#e8f0fa" }}>
        {status === "idle" ? "·" : `${status === "done" && stage.ms < 10 ? stage.ms.toFixed(1) : shown}ms`}
      </span>
      <span className="col-span-4 -mt-0.5 mb-0.5 font-mono text-[10px] text-dim pl-[26px] truncate">{stage.comp}</span>
    </div>
  );
}

interface Props {
  stages: LiveStage[];
  states: Record<string, StageStatus>;
  log: LogLine[];
}

export default function Pipeline({ stages, states, log }: Props) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-line">
        <span className="font-mono text-[11px] tracking-[0.18em] text-mist">PIPELINE · 7 STAGES</span>
        <span className="font-mono text-[10px] text-dim">budget 2,000ms</span>
      </div>
      <div>
        {stages.map((s, i) => (
          <StageRow key={s.key} stage={s} status={states[s.key] ?? "idle"} rank={i + 1} />
        ))}
      </div>
      <div className="mt-auto border-t border-line bg-ink-900/70 px-4 py-2.5 min-h-[118px]">
        <div className="font-mono text-[10px] tracking-[0.18em] text-dim mb-1.5">TRACE</div>
        <div className="space-y-[3px]">
          {log.length === 0 && <div className="font-mono text-[11px] text-dim/70">— no requests this session —</div>}
          {log.slice(-6).map((l, i) => (
            <div key={i} className="font-mono text-[11px] leading-snug fadeup">
              <span className="text-dim">{l.t}</span> <span className={TONE[l.tone]}>{l.msg}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
