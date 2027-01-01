import { previewPathPrefix } from "@/lib/preview-path-prefix";

export type Tex = { day: ImageData; night: ImageData; w: number; h: number };

export function textureUrl(path: string) {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return prefix ? `${prefix}${path}` : path;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

function imageData(img: HTMLImageElement): ImageData {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export async function loadEarth(): Promise<Tex> {
  const [day, night] = await Promise.all([
    loadImage(textureUrl("/textures/earth-day.jpg")),
    loadImage(textureUrl("/textures/earth-night.jpg")),
  ]);
  const d = imageData(day);
  const n = imageData(night);
  return { day: d, night: n, w: d.width, h: d.height };
}

function sample(img: ImageData, u: number, v: number) {
  const w = img.width;
  const h = img.height;
  const data = img.data;
  const x = (((u % 1) + 1) % 1) * (w - 1);
  const y = Math.min(h - 1.001, Math.max(0, v * (h - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % w;
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const at = (xx: number, yy: number, ch: number) => data[(yy * w + xx) * 4 + ch];
  const mix = (ch: number) => {
    const v0 = at(x0, y0, ch) * (1 - tx) + at(x1, y0, ch) * tx;
    const v1 = at(x0, y1, ch) * (1 - tx) + at(x1, y1, ch) * tx;
    return v0 * (1 - ty) + v1 * ty;
  };
  return [mix(0), mix(1), mix(2)];
}

function shade(tex: Tex, lat: number, lon: number, sunLat: number, sunLon: number, limb: number) {
  const u = (lon + 180) / 360;
  const v = (90 - lat) / 180;
  const day = sample(tex.day, u, v);
  const night = sample(tex.night, u, v);
  const φ = (lat * Math.PI) / 180;
  const λ = (lon * Math.PI) / 180;
  const sφ = (sunLat * Math.PI) / 180;
  const sλ = (sunLon * Math.PI) / 180;
  const cos =
    Math.sin(φ) * Math.sin(sφ) + Math.cos(φ) * Math.cos(sφ) * Math.cos(λ - sλ);
  const t = Math.max(0, Math.min(1, (cos + 0.08) / 0.26));
  const lum = (night[0] + night[1] + night[2]) / 3;
  const city = Math.max(0, Math.min(1, (lum - 14) / 72));
  const nr = 14 * (1 - city) + Math.min(255, 70 + night[0] * 1.35) * city;
  const ng = 10 * (1 - city) + Math.min(255, 42 + night[1] * 1.1) * city;
  const nb = 46 * (1 - city) + Math.min(255, 16 + night[2] * 0.3) * city;
  const r = (nr * (1 - t) + day[0] * t) * limb;
  const g = (ng * (1 - t) + day[1] * t) * limb;
  const b = (nb * (1 - t) + day[2] * t) * limb;
  return [r, g, b];
}

export type Scene = {
  mode: "globe" | "map";
  centerLat: number;
  centerLon: number;
  sunLat: number;
  sunLon: number;
  tracks: { pts: { lat: number; lon: number; sunlit?: boolean }[]; width: number; pass: boolean }[];
  iss: { lat: number; lon: number } | null;
  observer: { lat: number; lon: number };
};

function projectGlobe(lat: number, lon: number, lat0: number, lon0: number, cx: number, cy: number, R: number) {
  const φ = (lat * Math.PI) / 180;
  const λ = (lon * Math.PI) / 180;
  const φ0 = (lat0 * Math.PI) / 180;
  const λ0 = (lon0 * Math.PI) / 180;
  const cosc = Math.sin(φ0) * Math.sin(φ) + Math.cos(φ0) * Math.cos(φ) * Math.cos(λ - λ0);
  if (cosc < 0.03) return null;
  const x = Math.cos(φ) * Math.sin(λ - λ0);
  const y = Math.cos(φ0) * Math.sin(φ) - Math.sin(φ0) * Math.cos(φ) * Math.cos(λ - λ0);
  return { x: cx + R * x, y: cy - R * y };
}

export function paintEarth(canvas: HTMLCanvasElement, tex: Tex, scene: Scene, base: HTMLCanvasElement | null) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW < 8 || cssH < 8) return base;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return base;

  const key = [
    scene.mode,
    scene.centerLat.toFixed(2),
    scene.centerLon.toFixed(2),
    scene.sunLat.toFixed(1),
    scene.sunLon.toFixed(1),
    w,
    h,
  ].join("|");

  let layer = base && base.dataset.key === key ? base : null;
  if (!layer) {
    const maxEdge = 460;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    layer = document.createElement("canvas");
    layer.width = Math.max(2, Math.round(w * scale));
    layer.height = Math.max(2, Math.round(h * scale));
    layer.dataset.key = key;
    renderBase(layer, tex, scene);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawOverlay(ctx, cssW, cssH, scene);
  return layer;
}

function renderBase(layer: HTMLCanvasElement, tex: Tex, scene: Scene) {
  const ctx = layer.getContext("2d");
  if (!ctx) return;
  const w = layer.width;
  const h = layer.height;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  if (scene.mode === "globe") {
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.44;
    const lat0 = (scene.centerLat * Math.PI) / 180;
    const lon0 = (scene.centerLon * Math.PI) / 180;
    for (let y = 0; y < h; y++) {
      const dy = y + 0.5 - cy;
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx;
        const r2 = dx * dx + dy * dy;
        const i = (y * w + x) * 4;
        if (r2 > R * R) {
          data[i + 3] = 0;
          continue;
        }
        const nx = dx / R;
        const ny = -dy / R;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const phi = Math.asin(Math.max(-1, Math.min(1, nz * Math.sin(lat0) + ny * Math.cos(lat0))));
        const lam = lon0 + Math.atan2(nx, nz * Math.cos(lat0) - ny * Math.sin(lat0));
        const lat = (phi * 180) / Math.PI;
        let lon = ((lam * 180) / Math.PI) % 360;
        if (lon > 180) lon -= 360;
        if (lon < -180) lon += 360;
        const limb = 0.42 + 0.58 * nz;
        const [r, g, b] = shade(tex, lat, lon, scene.sunLat, scene.sunLon, limb);
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
  } else {
    const spanLon = 78;
    const spanLat = 54;
    for (let y = 0; y < h; y++) {
      const lat = scene.centerLat + spanLat / 2 - (y / (h - 1)) * spanLat;
      for (let x = 0; x < w; x++) {
        let lon = scene.centerLon - spanLon / 2 + (x / (w - 1)) * spanLon;
        lon = ((((lon + 180) % 360) + 360) % 360) - 180;
        const i = (y * w + x) * 4;
        if (lat > 82 || lat < -82) {
          data[i] = 9;
          data[i + 1] = 8;
          data[i + 2] = 12;
          data[i + 3] = 255;
          continue;
        }
        const [sr, sg, sb] = shade(tex, lat, lon, scene.sunLat, scene.sunLon, 1);
        const l = (sr + sg + sb) / 3;
        data[i] = l * 0.28 + 58;
        data[i + 1] = l * 0.34 + 74;
        data[i + 2] = l * 0.42 + 108;
        data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function strokeTrack(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  color: string,
  width: number,
  dash: boolean,
) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash(dash ? [3, 5] : []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene) {
  const cx = w / 2;
  const cy = h / 2;
  const R = Math.min(w, h) * 0.44;

  if (scene.mode === "globe") {
    const glow = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.12);
    glow.addColorStop(0, "rgba(228, 177, 92, 0)");
    glow.addColorStop(0.55, "rgba(186, 206, 255, 0.28)");
    glow.addColorStop(1, "rgba(228, 177, 92, 0)");
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.12, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(243, 215, 164, 0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const spanLon = 78;
  const spanLat = 54;
  const toScreen = (lat: number, lon: number) => {
    if (scene.mode === "globe") return projectGlobe(lat, lon, scene.centerLat, scene.centerLon, cx, cy, R);
    const x = ((lon - (scene.centerLon - spanLon / 2)) / spanLon) * w;
    const y = ((scene.centerLat + spanLat / 2 - lat) / spanLat) * h;
    if (x < -8 || x > w + 8 || y < -8 || y > h + 8) return null;
    const dlon = Math.abs(((lon - scene.centerLon + 540) % 360) - 180);
    if (dlon > spanLon / 2 + 2) return null;
    return { x, y };
  };

  for (const track of scene.tracks) {
    let run: { x: number; y: number }[] = [];
    let runLit = true;
    const flush = () => {
      const pale = !track.pass;
      const color = pale
        ? "rgba(214, 226, 255, 0.82)"
        : runLit
          ? "rgba(243, 215, 164, 0.95)"
          : "rgba(243, 215, 164, 0.35)";
      strokeTrack(ctx, run, color, pale ? 1.15 : track.width, !pale && !runLit);
      run = [];
    };
    for (let i = 0; i < track.pts.length; i++) {
      const p = track.pts[i];
      const prev = track.pts[i - 1];
      const jump = prev && Math.abs(p.lon - prev.lon) > 40;
      const q = toScreen(p.lat, p.lon);
      const lit = p.sunlit !== false;
      if (!q || jump || (run.length && lit !== runLit)) {
        flush();
        runLit = lit;
        if (q && !jump) run.push(q);
        continue;
      }
      runLit = lit;
      run.push(q);
    }
    flush();
  }

  const obs = toScreen(scene.observer.lat, scene.observer.lon);
  if (obs) {
    ctx.beginPath();
    ctx.arc(obs.x, obs.y, scene.mode === "globe" ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(186, 214, 255, 0.38)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(obs.x, obs.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f7ff";
    ctx.fill();
  }

  if (scene.iss) {
    const iss = toScreen(scene.iss.lat, scene.iss.lon);
    if (iss) {
      if (scene.mode === "map") drawStation(ctx, iss.x, iss.y);
      else {
        ctx.beginPath();
        ctx.arc(iss.x, iss.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(243, 215, 164, 0.28)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(iss.x, iss.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = "#f6efe4";
        ctx.fill();
      }
    }
  }
}

function drawStation(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(18, 28, 58, 0.88)";
  ctx.strokeStyle = "#e4b15c";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(243, 215, 164, 0.7)";
  ctx.strokeRect(-13, -3.2, 8, 6.4);
  ctx.strokeRect(5, -3.2, 8, 6.4);
  ctx.fillStyle = "#f3d7a4";
  ctx.fillRect(-3.2, -4.2, 6.4, 8.4);
  ctx.restore();
}
