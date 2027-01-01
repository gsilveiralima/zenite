import {
  degreesLat,
  degreesLong,
  degreesToRadians,
  ecfToEci,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  geodeticToEcf,
  gstime,
  jday,
  propagate,
  radiansToDegrees,
  shadowFraction,
  sunPos,
  twoline2satrec,
  type GeodeticLocation,
} from "./sat";

export type Observer = { lat: number; lon: number; altM: number };

export type SkySample = {
  t: number;
  az: number;
  el: number;
  rangeKm: number;
  lat: number;
  lon: number;
  altKm: number;
  sunlit: boolean;
  mag: number | null;
};

export type Pass = {
  aos: number;
  los: number;
  peak: number;
  maxEl: number;
  aosAz: number;
  losAz: number;
  /** Brightest sunlit moment. Null when the whole pass is dark or in daylight. */
  brightest: { t: number; mag: number; el: number; az: number } | null;
  maxLitEl: number | null;
  twilight: boolean;
  points: SkySample[];
};

export type LiveFix = {
  t: number;
  lat: number;
  lon: number;
  altKm: number;
  az: number;
  el: number;
  rangeKm: number;
  speedKms: number;
  raHours: number;
  decDeg: number;
  sunlit: boolean;
  mag: number | null;
  sunEl: number;
};

export type GroundPoint = {
  t: number;
  lat: number;
  lon: number;
  altKm: number;
  sunlit: boolean;
};

const EL_LIMIT = 10;
const STEP_MS = 20_000;
const RAD2DEG = 180 / Math.PI;

function gd(obs: Observer): GeodeticLocation {
  return {
    longitude: degreesToRadians(obs.lon),
    latitude: degreesToRadians(obs.lat),
    height: obs.altM / 1000,
  };
}

function satrecOf(line1: string, line2: string) {
  return twoline2satrec(line1.trim(), line2.trim());
}

function elevationDeg(satrec: ReturnType<typeof satrecOf>, obs: GeodeticLocation, t: number) {
  const pv = propagate(satrec, new Date(t));
  if (!pv?.position) return null;
  const ecf = eciToEcf(pv.position, gstime(new Date(t)));
  return radiansToDegrees(ecfToLookAngles(obs, ecf).elevation);
}

function refineCrossing(
  satrec: ReturnType<typeof satrecOf>,
  obs: GeodeticLocation,
  tLo: number,
  tHi: number,
  rising: boolean,
) {
  let lo = tLo;
  let hi = tHi;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const el = elevationDeg(satrec, obs, mid);
    if (el == null) return mid;
    if (rising) {
      if (el < EL_LIMIT) lo = mid;
      else hi = mid;
    } else if (el > EL_LIMIT) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function sunContext(date: Date, obs: GeodeticLocation) {
  const sun = sunPos(jday(date));
  const gmst = gstime(date);
  const ha = gmst + obs.longitude - sun.rtasc;
  const lat = obs.latitude;
  const sinEl =
    Math.sin(lat) * Math.sin(sun.decl) + Math.cos(lat) * Math.cos(sun.decl) * Math.cos(ha);
  const sunEl = Math.asin(Math.max(-1, Math.min(1, sinEl))) * RAD2DEG;
  return { sun, gmst, sunEl };
}

/** Empirical ISS brightness. Tuned so a ~450 km, ~90° phase pass lands near −3.6. */
function issMagnitude(rangeKm: number, phaseRad: number, shadow: number) {
  const lit = 1 - Math.min(1, Math.max(0, shadow));
  if (lit < 0.45) return null;
  const phaseDeg = phaseRad * RAD2DEG;
  const base = -2.4 + 5 * Math.log10(rangeKm / 1000) + 0.0045 * phaseDeg;
  const dim = lit < 0.98 ? -2.5 * Math.log10(lit) : 0;
  return base + dim;
}

function sampleAt(
  satrec: ReturnType<typeof satrecOf>,
  obs: GeodeticLocation,
  t: number,
): (SkySample & { sunEl: number; speedKms: number; raHours: number; decDeg: number }) | null {
  const date = new Date(t);
  const pv = propagate(satrec, date);
  if (!pv?.position || !pv.velocity) return null;
  const { sun, gmst, sunEl } = sunContext(date, obs);
  const ecf = eciToEcf(pv.position, gmst);
  const look = ecfToLookAngles(obs, ecf);
  const geo = eciToGeodetic(pv.position, gmst);
  const shadow = shadowFraction(sun.rsun, pv.position);
  const obsEci = ecfToEci(geodeticToEcf(obs), gmst);
  const vx = obsEci.x - pv.position.x;
  const vy = obsEci.y - pv.position.y;
  const vz = obsEci.z - pv.position.z;
  const magv = Math.hypot(vx, vy, vz);
  const su = Math.hypot(sun.rsun.x, sun.rsun.y, sun.rsun.z) || 1;
  const cos = (vx * sun.rsun.x + vy * sun.rsun.y + vz * sun.rsun.z) / (magv * su);
  const phase = Math.acos(Math.max(-1, Math.min(1, cos)));
  const rangeKm = look.rangeSat;
  const mag = issMagnitude(rangeKm, phase, shadow);
  const { x, y, z } = pv.position;
  const r = Math.hypot(x, y, z) || 1;
  let ra = Math.atan2(y, x);
  if (ra < 0) ra += Math.PI * 2;
  return {
    t,
    az: (radiansToDegrees(look.azimuth) + 360) % 360,
    el: radiansToDegrees(look.elevation),
    rangeKm,
    lat: degreesLat(geo.latitude),
    lon: degreesLong(geo.longitude),
    altKm: geo.height,
    sunlit: shadow < 0.5,
    mag,
    sunEl,
    speedKms: Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z),
    raHours: (ra * 12) / Math.PI,
    decDeg: Math.asin(z / r) * RAD2DEG,
  };
}

function buildPass(
  satrec: ReturnType<typeof satrecOf>,
  obs: GeodeticLocation,
  aos: number,
  los: number,
): Pass | null {
  const points: SkySample[] = [];
  let peak = aos;
  let maxEl = -90;
  let maxLitEl: number | null = null;
  let brightest: Pass["brightest"] = null;
  let twilight = false;

  for (let t = aos; t <= los + 1000; t += 5000) {
    const s = sampleAt(satrec, obs, Math.min(t, los));
    if (!s) continue;
    points.push(s);
    if (s.el > maxEl) {
      maxEl = s.el;
      peak = s.t;
    }
    const skyDark = s.sunEl < -3;
    if (s.mag != null && s.sunlit && skyDark && s.el >= EL_LIMIT - 0.2) {
      if (maxLitEl == null || s.el > maxLitEl) maxLitEl = s.el;
      if (!brightest || s.mag < brightest.mag) {
        brightest = { t: s.t, mag: s.mag, el: s.el, az: s.az };
        twilight = s.sunEl > -6;
      }
    }
  }

  if (!brightest || points.length < 2) return null;

  let bestT = peak;
  let bestEl = maxEl;
  for (let t = peak - 8000; t <= peak + 8000; t += 400) {
    const el = elevationDeg(satrec, obs, t);
    if (el != null && el > bestEl) {
      bestEl = el;
      bestT = t;
    }
  }

  const a = sampleAt(satrec, obs, aos);
  const b = sampleAt(satrec, obs, los);
  return {
    aos,
    los,
    peak: bestT,
    maxEl: bestEl,
    aosAz: a?.az ?? points[0].az,
    losAz: b?.az ?? points[points.length - 1].az,
    brightest,
    maxLitEl,
    twilight,
    points,
  };
}

export function findPasses(line1: string, line2: string, observer: Observer, fromMs: number, days = 16) {
  const satrec = satrecOf(line1, line2);
  const obs = gd(observer);
  const end = fromMs + days * 86_400_000;
  const passes: Pass[] = [];
  let prevT = fromMs;
  let prevEl = elevationDeg(satrec, obs, fromMs);
  let open: number | null = null;

  if (prevEl == null) return passes;

  for (let t = fromMs + STEP_MS; t <= end && passes.length < 8; t += STEP_MS) {
    const el = elevationDeg(satrec, obs, t);
    if (el == null || prevEl == null) {
      prevT = t;
      prevEl = el;
      open = null;
      continue;
    }
    if (open == null && prevEl < EL_LIMIT && el >= EL_LIMIT) {
      open = refineCrossing(satrec, obs, prevT, t, true);
    }
    if (open != null && prevEl >= EL_LIMIT && el < EL_LIMIT) {
      const los = refineCrossing(satrec, obs, prevT, t, false);
      if (los > open + 30_000) {
        const pass = buildPass(satrec, obs, open, los);
        if (pass && pass.maxEl >= EL_LIMIT) passes.push(pass);
      }
      open = null;
    }
    prevT = t;
    prevEl = el;
  }
  return passes;
}

export function sampleLive(line1: string, line2: string, observer: Observer, date: Date): LiveFix | null {
  const satrec = satrecOf(line1, line2);
  const s = sampleAt(satrec, gd(observer), date.getTime());
  if (!s) return null;
  return {
    t: s.t,
    lat: s.lat,
    lon: s.lon,
    altKm: s.altKm,
    az: s.az,
    el: s.el,
    rangeKm: s.rangeKm,
    speedKms: s.speedKms,
    raHours: s.raHours,
    decDeg: s.decDeg,
    sunlit: s.sunlit,
    mag: s.el > 0 ? s.mag : null,
    sunEl: s.sunEl,
  };
}

export function groundTrack(line1: string, line2: string, fromMs: number, minutes = 96): GroundPoint[] {
  const satrec = satrecOf(line1, line2);
  const pts: GroundPoint[] = [];
  const step = 45_000;
  const end = fromMs + minutes * 60_000;
  for (let t = fromMs; t <= end; t += step) {
    const date = new Date(t);
    const pv = propagate(satrec, date);
    if (!pv?.position) continue;
    const gmst = gstime(date);
    const geo = eciToGeodetic(pv.position, gmst);
    const sun = sunPos(jday(date));
    pts.push({
      t,
      lat: degreesLat(geo.latitude),
      lon: degreesLong(geo.longitude),
      altKm: geo.height,
      sunlit: shadowFraction(sun.rsun, pv.position) < 0.5,
    });
  }
  return pts;
}

export function subsolar(date: Date) {
  const sun = sunPos(jday(date));
  const gmst = gstime(date);
  const au = 149_597_870.7;
  const geo = eciToGeodetic(
    { x: sun.rsun.x * au, y: sun.rsun.y * au, z: sun.rsun.z * au },
    gmst,
  );
  return { lat: degreesLat(geo.latitude), lon: degreesLong(geo.longitude) };
}

export function tleEpoch(line1: string): Date | null {
  const raw = line1.slice(18, 32).trim();
  const yy = Number(raw.slice(0, 2));
  const day = Number(raw.slice(2));
  if (!Number.isFinite(yy) || !Number.isFinite(day)) return null;
  const year = yy >= 57 ? 1900 + yy : 2000 + yy;
  return new Date(Date.UTC(year, 0, 1) + (day - 1) * 86_400_000);
}
