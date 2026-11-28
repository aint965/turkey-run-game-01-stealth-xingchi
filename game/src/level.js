// Kabur dari Dapur — level: satu rumah petani, 3 zona, room graph + beat list.
//
// ROOM GRAPH (ruangan, pintu, apa yang dibuka tiap pintu, apa yang didapat):
//   HALAMAN (x 0-14, rumput, siang-malam) --pintu timur (14, 15)--> LUMBUNG
//     dapat: bulu emas #1 (11.5, 5.5), 6 jagung. Bram patroli pelan.
//   LUMBUNG (x 14-29, lantai kayu) --pintu timur (29, 15)--> DAPUR
//     dapat: bulu emas #2 (26.5, 24.5), 5 jagung. Bram mulai curiga + menggeledah.
//   DAPUR (x 29-44, lantai ubin) --pintu belakang (43.5, 15), TERKUNCI sampai 3 bulu-->
//     KEBEBASAN (menang). Dapat: bulu emas #3 (41.5, 25.5), 4 jagung.
//     Bahaya: oven membara (zona panas di depannya) + pisau ukir di meja (Bram
//     mengambilnya saat mengejar di dapur: kecepatan +25%).
//
// BEAT LIST (pacing sawtooth: istirahat sebelum klimaks dapur):
//   1. Halaman — ajari: jalan + bersembunyi di balik perabot saat Bram patroli lewat.
//      Gagalnya murah: Bram jauh, cone sempit, banyak cover.
//   2. Lumbung — kenalan: Bram mendengar bunyi (lari berisik) lalu menggeledah.
//      Pemain belajar timing: jalan pelan di dekat Bram, lari di tempat aman.
//   3. Dapur — klimaks: cone lebih lebar, Bram lebih cepat, pisau di tangan,
//      jalan pintas melewati oven (cepat tapi memicu alarm). Istirahat terakhir:
//      tumpukan karung di (31, 12) sebelum dorongan akhir ke pintu belakang.
//   4. Kabur — pintu belakang terbuka (3 bulu), lari 10 m terakhir tanpa cover.
//
// Panduan pemain lewat cahaya / garis pandang / landmark, bukan tembok:
// cone lentera Bram, pijar oranye oven, kilau bulu emas, dan pintu belakang
// yang terang. Tidak ada soft-lock: ketiga bulu selalu bisa diambil berurutan
// dari start, dan pintu belakang hanya terkunci (bukan buntu).
import { dist2 } from './util.js';

export const MAP_W = 44; // meter, sumbu x (timur)
export const MAP_H = 30; // meter, sumbu z (selatan)
export const CELL = 0.5; // nav grid 88 x 60

export const START = { x: 2.5, z: 15 };
export const BACK_DOOR = { x: 43.2, z: 15 };
export const OVEN = { x: 36, z: 1.6 };
export const OVEN_HEAT = { x0: 34.8, z0: 2.3, x1: 37.2, z1: 5.3 };
export const KNIFE_TABLE = { x: 33, z: 8 };

// Dinding pemisah zona (1 m tebal) dengan celah pintu z 13.5-16.5.
const WALLS = [
  { x0: 13.5, z0: 0.5, x1: 14.5, z1: 13.5 },
  { x0: 13.5, z0: 16.5, x1: 14.5, z1: 29.5 },
  { x0: 28.5, z0: 0.5, x1: 29.5, z1: 13.5 },
  { x0: 28.5, z0: 16.5, x1: 29.5, z1: 29.5 },
];

// Rintangan keras: menghalangi gerak DAN garis pandang.
const HARD_RECTS = [
  { x0: 6.5, z0: 13.8, x1: 9.5, z1: 14.2, kind: 'fence' }, // pagar halaman
  { x0: 10.8, z0: 6.5, x1: 11.2, z1: 9.5, kind: 'fence' },
  { x0: 18.2, z0: 11.55, x1: 19.8, z1: 12.45, kind: 'table' },
  { x0: 23.2, z0: 17.55, x1: 24.8, z1: 18.45, kind: 'table' },
  { x0: 32.2, z0: 7.55, x1: 33.8, z1: 8.45, kind: 'table' }, // meja pisau
  { x0: 37.2, z0: 19.55, x1: 38.8, z1: 20.45, kind: 'table' },
  { x0: 35.4, z0: 1.1, x1: 36.6, z1: 2.1, kind: 'oven' },
];
const HARD_CIRCLES = [
  { x: 4, z: 20, r: 0.4, kind: 'pumpkin' },
  { x: 12, z: 10, r: 0.4, kind: 'pumpkin' },
  { x: 7, z: 5, r: 0.4, kind: 'pumpkin' },
  { x: 17, z: 6, r: 0.45, kind: 'barrel' },
  { x: 26, z: 8, r: 0.45, kind: 'barrel' },
  { x: 20, z: 24, r: 0.45, kind: 'barrel' },
  { x: 31, z: 24, r: 0.45, kind: 'barrel' },
  { x: 41, z: 8, r: 0.45, kind: 'barrel' },
];

// Cover lunak: kalkun BISA masuk (bersembunyi), tapi menghalangi garis pandang.
// Ronde 4: jerami DIGANTI perabot/dekorasi nyata per zona (keputusan user) —
// posisi + radius TETAP SAMA PERSIS (mekanik sembunyi + bot 4191 bergantung
// padanya), hanya visual (model) yang diganti. `kind` = nama model GLB.
//   Halaman: gerobak / peti / tong — Lumbung: peti / karung —
//   Dapur: karung (sesuai beat list) / lemari dapur (tegak 1,8 m).
const COVERS = [
  { x: 5, z: 8, r: 1.0, kind: 'cart' },
  { x: 9, z: 22, r: 1.0, kind: 'chest' },
  { x: 6.5, z: 25, r: 1.0, kind: 'barrel' },
  { x: 16, z: 22, r: 1.0, kind: 'chest' },
  { x: 25, z: 13, r: 1.0, kind: 'sack' },
  { x: 31, z: 12, r: 0.85, kind: 'sack' }, // karung di dapur
  { x: 40, z: 14, r: 0.85, kind: 'cabinet' },
];

export const FEATHERS = [
  { x: 11.5, z: 5.5, zone: 'yard' },
  { x: 26.5, z: 24.5, zone: 'barn' },
  { x: 41.5, z: 25.5, zone: 'kitchen' },
];

export const CORN = [
  { x: 3, z: 10 }, { x: 7, z: 16 }, { x: 10, z: 26 }, { x: 12, z: 18 },
  { x: 5, z: 27 }, { x: 9, z: 4 },
  { x: 15.5, z: 10 }, { x: 22, z: 7 }, { x: 27, z: 20 }, { x: 18, z: 27 },
  { x: 24, z: 25 },
  { x: 31, z: 5 }, { x: 35, z: 12 }, { x: 42, z: 22 }, { x: 38, z: 26 },
];

export const PROPS = [
  ...HARD_CIRCLES.map((c) => ({ ...c, model: c.kind })),
  ...COVERS.map((c) => ({ ...c, model: c.kind })),
  { x: 19, z: 12, r: 0, kind: 'table', model: 'table' },
  { x: 24, z: 18, r: 0, kind: 'table', model: 'table' },
  { x: 33, z: 8, r: 0, kind: 'table', model: 'table' },
  { x: 38, z: 20, r: 0, kind: 'table', model: 'table' },
  { x: 36, z: 1.6, r: 0, kind: 'oven', model: 'oven' },
  { x: 33, z: 8, r: 0, kind: 'knife', model: 'knife' },
  { x: 43.2, z: 15, r: 0, kind: 'door', model: 'door', rotY: Math.PI / 2 },
  { x: 8, z: 14, r: 0, kind: 'fence', model: 'fence' },
  { x: 11, z: 8, r: 0, kind: 'fence', model: 'fence', rotY: Math.PI / 2 },
];

// Rute patroli Bram: satu putaran besar menembus ketiga zona lewat pintu z=15.
export const PATROL = [
  { x: 3, z: 15 }, { x: 8, z: 7 }, { x: 12, z: 22 }, { x: 14, z: 15 },
  { x: 18, z: 8 }, { x: 24, z: 22 }, { x: 29, z: 15 }, { x: 33, z: 7 },
  { x: 40, z: 22 }, { x: 41, z: 12 }, { x: 36, z: 24 }, { x: 29, z: 15 },
  { x: 22, z: 10 }, { x: 16, z: 24 }, { x: 14, z: 15 }, { x: 7, z: 24 },
];

export function zoneAt(x) {
  if (x < 14) return 'yard';
  if (x < 29) return 'barn';
  return 'kitchen';
}
export function zoneName(zone) {
  return zone === 'yard' ? 'HALAMAN' : zone === 'barn' ? 'LUMBUNG' : 'DAPUR';
}
export function inRect(x, z, r) {
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}
function inCircle(x, z, c) {
  return dist2(x, z, c.x, c.z) <= c.r * c.r;
}

export function blockedMove(x, z, doorLocked) {
  if (x < 0.6 || x > MAP_W - 0.6 || z < 0.6 || z > MAP_H - 0.6) return true;
  for (const w of WALLS) if (inRect(x, z, w)) return true;
  for (const r of HARD_RECTS) if (inRect(x, z, r)) return true;
  for (const c of HARD_CIRCLES) if (inCircle(x, z, c)) return true;
  // Pintu belakang: tembok sampai 3 bulu terkumpul.
  if (doorLocked && x > 42.9 && z > 13.6 && z < 16.4) return true;
  return false;
}
export function blockedSight(x, z, doorLocked) {
  if (blockedMove(x, z, doorLocked)) return true;
  for (const c of COVERS) if (inCircle(x, z, c)) return true;
  return false;
}
// Cover tempat kalkun berada (untuk mekanik bersembunyi).
export function coverAt(x, z) {
  for (const c of COVERS) {
    if (dist2(x, z, c.x, c.z) <= (c.r - 0.15) * (c.r - 0.15)) return c;
  }
  return null;
}
export function nearestCover(x, z) {
  let best = null, bestD = Infinity;
  for (const c of COVERS) {
    const d = dist2(x, z, c.x, c.z);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}
export function inOvenHeat(x, z) {
  const h = OVEN_HEAT;
  return x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1;
}

// ---- Nav grid + A* (sel 0.5 m; rintangan digelembungkan 0.3 m untuk radius kalkun)
const GW = Math.ceil(MAP_W / CELL), GH = Math.ceil(MAP_H / CELL);
export function buildGrid(doorLocked) {
  const grid = new Uint8Array(GW * GH);
  for (let gz = 0; gz < GH; gz++) {
    for (let gx = 0; gx < GW; gx++) {
      const x = (gx + 0.5) * CELL, z = (gz + 0.5) * CELL;
      grid[gz * GW + gx] = blockedMoveInflated(x, z, doorLocked) ? 1 : 0;
    }
  }
  return grid;
}
function blockedMoveInflated(x, z, doorLocked) {
  const m = 0.3;
  if (x < 0.6 + m || x > MAP_W - 0.6 - m || z < 0.6 + m || z > MAP_H - 0.6 - m) return true;
  for (const w of WALLS) {
    if (x >= w.x0 - m && x <= w.x1 + m && z >= w.z0 - m && z <= w.z1 + m) return true;
  }
  for (const r of HARD_RECTS) {
    if (x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m) return true;
  }
  for (const c of HARD_CIRCLES) {
    if (dist2(x, z, c.x, c.z) <= (c.r + m) * (c.r + m)) return true;
  }
  if (doorLocked && x > 42.9 - m && z > 13.6 - m && z < 16.4 + m) return true;
  return false;
}
function cellOf(x, z) {
  return {
    gx: Math.max(0, Math.min(GW - 1, Math.floor(x / CELL))),
    gz: Math.max(0, Math.min(GH - 1, Math.floor(z / CELL))),
  };
}
export function astar(grid, from, to) {
  const s = cellOf(from.x, from.z);
  let t = cellOf(to.x, to.z);
  const idx = (gx, gz) => gz * GW + gx;
  // Target di sel terhalang (mis. tepat di pintu): cari sel bebas terdekat.
  if (grid[idx(t.gx, t.gz)] === 1) {
    let found = null;
    for (let r = 1; r <= 4 && !found; r++) {
      for (let dz = -r; dz <= r && !found; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = t.gx + dx, nz = t.gz + dz;
          if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
          if (grid[idx(nx, nz)] === 0) { found = { gx: nx, gz: nz }; break; }
        }
      }
    }
    if (!found) return null;
    t = found;
  }
  const open = [{ gx: s.gx, gz: s.gz, g: 0, f: 0, parent: null }];
  const gScore = new Map([[idx(s.gx, s.gz), 0]]);
  const closed = new Set();
  const h = (gx, gz) => {
    const dx = Math.abs(gx - t.gx), dz = Math.abs(gz - t.gz);
    return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
  };
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ci = idx(cur.gx, cur.gz);
    if (closed.has(ci)) continue;
    closed.add(ci);
    if (cur.gx === t.gx && cur.gz === t.gz) {
      const path = [];
      let n = cur;
      while (n) {
        path.push({ x: (n.gx + 0.5) * CELL, z: (n.gz + 0.5) * CELL });
        n = n.parent;
      }
      path.reverse();
      return smoothPath(path, grid);
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cur.gx + dx, nz = cur.gz + dz;
        if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
        if (grid[idx(nx, nz)] === 1) continue;
        // Jangan potong sudut dinding (diagonal butuh kedua sisi lurus bebas).
        if (dx && dz && (grid[idx(cur.gx + dx, cur.gz)] === 1 ||
                         grid[idx(cur.gx, cur.gz + dz)] === 1)) continue;
        const step = (dx && dz) ? 1.4142 : 1;
        const ng = cur.g + step;
        const ni = idx(nx, nz);
        if (gScore.has(ni) && gScore.get(ni) <= ng) continue;
        gScore.set(ni, ng);
        open.push({ gx: nx, gz: nz, g: ng, f: ng + h(nx, nz), parent: cur });
      }
    }
  }
  return null;
}
// Perhalus path: lompat waypoint yang terlihat langsung (LOS di grid gerak).
function smoothPath(path, grid) {
  if (path.length < 3) return path;
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = path.length - 1;
    for (; j > i + 1; j--) {
      if (gridLos(path[i], path[j], grid)) break;
    }
    out.push(path[j]);
    i = j;
  }
  return out;
}
function gridLos(a, b, grid) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const c = cellOf(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    if (grid[c.gz * GW + c.gx] === 1) return false;
  }
  return true;
}
// Garis pandang dunia nyata: dua probe (kepala + dada, offset 0.3 m) di grid pandang.
export function losClear(ax, az, bx, bz, doorLocked) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) return true;
  const px = -dz / len * 0.3, pz = dx / len * 0.3;
  return probe(ax, az, bx, bz, doorLocked) || probe(ax, az, bx + px, bz + pz, doorLocked);
}
function probe(ax, az, bx, bz, doorLocked) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (blockedSight(ax + (bx - ax) * t, az + (bz - az) * t, doorLocked)) return false;
  }
  return true;
}
