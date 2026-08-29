import { useEffect, useRef } from "react";

/* Ambient "vector space" — drifting embedding points with proximity links.
   Renders one static frame under prefers-reduced-motion. */

interface Props {
  energy: number; // 0..1, boosted while a query is in flight
}

const COLORS = ["45,212,191", "96,165,250", "251,191,36", "251,113,133"];

export default function VectorField({ energy }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const energyRef = useRef(energy);
  energyRef.current = energy;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;

    const N = Math.min(110, Math.floor((window.innerWidth * window.innerHeight) / 16000));
    const pts = Array.from({ length: N }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00045,
      vy: (Math.random() - 0.5) * 0.00045,
      r: 1 + Math.random() * 1.7,
      c: COLORS[i % COLORS.length],
      tw: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = (t: number) => {
      const e = energyRef.current;
      ctx.clearRect(0, 0, w, h);
      const speed = 1 + e * 2.6;

      for (const p of pts) {
        p.x += p.vx * speed;
        p.y += p.vy * speed;
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;
        if (p.y < -0.02) p.y = 1.02;
        if (p.y > 1.02) p.y = -0.02;
      }

      const linkDist = 118 + e * 30;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const dx = (a.x - b.x) * w;
          const dy = (a.y - b.y) * h;
          const d = Math.hypot(dx, dy);
          if (d < linkDist) {
            const alpha = (1 - d / linkDist) * (0.05 + e * 0.08);
            ctx.strokeStyle = `rgba(96,165,250,${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
            ctx.stroke();
          }
        }
      }

      for (const p of pts) {
        const tw = 0.5 + 0.5 * Math.sin(t / 900 + p.tw);
        const alpha = (0.22 + tw * 0.3 + e * 0.25) * 0.9;
        ctx.fillStyle = `rgba(${p.c},${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * (1 + e * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reduced) {
      draw(0);
      return () => window.removeEventListener("resize", resize);
    }

    const loop = (t: number) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="fixed inset-0 -z-10" aria-hidden="true" />;
}
