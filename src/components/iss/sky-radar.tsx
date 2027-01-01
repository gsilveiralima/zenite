import { useEffect, useRef } from "react";
import { Info } from "lucide-react";
import type { LiveFix, Pass } from "@/lib/iss/predict";
import { bearing } from "@/lib/iss/format";

type Props = {
  pass: Pass | null;
  live: LiveFix | null;
  onHelp: () => void;
};

function polar(az: number, el: number, r: number, cx: number, cy: number) {
  const rho = ((90 - Math.max(0, Math.min(90, el))) / 90) * r;
  const theta = ((az - 90) * Math.PI) / 180;
  return { x: cx + rho * Math.cos(theta), y: cy + rho * Math.sin(theta) };
}

export function SkyRadar({ pass, live, onHelp }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const css = canvas.clientWidth;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = Math.round(css * dpr);
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = css;
    const cx = w / 2;
    const cy = w / 2;
    const r = w * 0.4;
    ctx.clearRect(0, 0, w, w);

    ctx.strokeStyle = "rgba(228, 177, 92, 0.35)";
    ctx.lineWidth = 1;
    for (const el of [0, 30, 60]) {
      ctx.beginPath();
      ctx.arc(cx, cy, ((90 - el) / 90) * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();

    ctx.fillStyle = "#7d7468";
    ctx.font = "500 12px Outfit, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", cx, cy - r - 14);
    ctx.fillText("S", cx, cy + r + 14);
    ctx.fillText("L", cx + r + 14, cy);
    ctx.fillText("O", cx - r - 14, cy);

    if (pass && pass.points.length > 1) {
      const pts = pass.points;
      let run: { x: number; y: number }[] = [];
      let runLit = pts[0].sunlit;
      const strokeRun = () => {
        if (run.length < 2) {
          run = [];
          return;
        }
        ctx.beginPath();
        ctx.moveTo(run[0].x, run[0].y);
        for (const q of run) ctx.lineTo(q.x, q.y);
        ctx.strokeStyle = runLit ? "#e4b15c" : "rgba(228, 177, 92, 0.4)";
        ctx.lineWidth = runLit ? 2.5 : 1.5;
        ctx.setLineDash(runLit ? [] : [4, 5]);
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.setLineDash([]);
        run = [];
      };
      for (const p of pts) {
        if (p.el < 0) continue;
        if (run.length && p.sunlit !== runLit) strokeRun();
        runLit = p.sunlit;
        run.push(polar(p.az, p.el, r, cx, cy));
      }
      strokeRun();

      ctx.fillStyle = "#e4b15c";
      pts.forEach((p, i) => {
        if (p.el < 8 || i % 5 !== 0) return;
        const q = polar(p.az, p.el, r, cx, cy);
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      });

      const start = polar(pass.aosAz, 10, r, cx, cy);
      const end = polar(pass.losAz, 10, r, cx, cy);
      ctx.fillStyle = "#f6efe4";
      ctx.beginPath();
      ctx.arc(start.x, start.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e4b15c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
      ctx.stroke();

      const peakI = pts.reduce((best, p, i) => (p.el > pts[best].el ? i : best), 0);
      const a = pts[Math.max(0, peakI - 1)];
      const b = pts[Math.min(pts.length - 1, peakI + 1)];
      const pa = polar(a.az, a.el, r, cx, cy);
      const pb = polar(b.az, b.el, r, cx, cy);
      const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
      const tip = polar(pts[peakI].az, pts[peakI].el, r, cx, cy);
      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(ang);
      ctx.fillStyle = "#e4b15c";
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-6, 5);
      ctx.lineTo(-6, -5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (live && live.el > 0) {
      const q = polar(live.az, live.el, r, cx, cy);
      ctx.beginPath();
      ctx.arc(q.x, q.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(228, 177, 92, 0.22)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#f6efe4";
      ctx.fill();
    }
  }, [pass, live]);

  return (
    <div>
      <div className="relative">
        <canvas ref={ref} className="aspect-square w-full" aria-label="Radar do céu da próxima passagem" />
        <button
          type="button"
          aria-label="Como ler o radar"
          onClick={onHelp}
          className="absolute top-1 right-1 grid size-11 place-items-center rounded-full border border-line text-gold"
        >
          <Info className="size-4" />
        </button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3 border-t border-line pt-3">
        <div>
          <p className="kicker">Direção inicial</p>
          <p className="readout mt-1 text-lg">{pass ? bearing(pass.aosAz, 0) : "—"}</p>
        </div>
        <div className="text-right">
          <p className="kicker">Elevação inicial</p>
          <p className="readout mt-1 text-lg">10.0°</p>
        </div>
      </div>
    </div>
  );
}
