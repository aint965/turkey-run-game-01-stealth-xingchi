// Kabur dari Dapur — autopilot: bot yang memainkan game sungguhan untuk
// verifikasi (jalur menang + jalur kalah) dan untuk adegan screenshot.
// Bot membaca state yang sama dengan pemain dan menggerakkan kalkun lewat
// axis yang sama; ia tidak membaca variabel privat AI Bram selain state-nya
// yang memang terlihat di HUD (kewaspadaan). Zona panas oven dianggap
// terhalang di pathing bot (jalan memutar).
import { dist, dist2, clamp } from './util.js';
import {
  astar, buildGrid, coverAt, nearestCover, inOvenHeat,
  FEATHERS, zoneAt,
} from './level.js';

export function createBot(getWorld) {
  let botGrid = null;
  let botGridLocked = null;
  let path = null;
  let pathIdx = 0;
  let repathTimer = 0;
  let objective = null; // {x, z, kind: 'feather'|'door'}
  let hideUntil = 0;
  let fleeCover = null;
  let mode = 'win'; // 'win' | 'suicidal'

  function gridFor(doorLocked) {
    if (!botGrid || botGridLocked !== doorLocked) {
      botGrid = buildGrid(doorLocked);
      botGridLocked = doorLocked;
      // Oven: jalan memutar (blokir zona panas di grid bot).
      const GW = 88;
      for (let gz = 0; gz < 60; gz++) {
        for (let gx = 0; gx < GW; gx++) {
          const x = (gx + 0.5) * 0.5, z = (gz + 0.5) * 0.5;
          if (inOvenHeat(x, z)) botGrid[gz * GW + gx] = 1;
        }
      }
    }
    return botGrid;
  }

  function nextObjective(world) {
    for (let i = 0; i < FEATHERS.length; i++) {
      if (!world.feathersGot[i]) return { ...FEATHERS[i], kind: 'feather', idx: i };
    }
    // Pintu: tuju titik 0.7 m di depannya (sel pintu sendiri terhalang di grid).
    return { x: 42.5, z: 15, kind: 'door', idx: -1 };
  }

  function moveToward(world, tx, tz, sprint) {
    const dx = tx - world.turkey.x, dz = tz - world.turkey.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return { ax: 0, az: 0, sprint: false };
    return { ax: dx / d, az: dz / d, sprint };
  }

  function step(dt) {
    const world = getWorld();
    const t = world.turkey, b = world.bram;
    if (!world.playing) return { ax: 0, az: 0, sprint: false };

    // --- Mode bunuh diri (tes jalur kalah): jalan lurus ke arah Bram. ---
    if (mode === 'suicidal') {
      return moveToward(world, b.x, b.z, false);
    }

    const dBram = dist(t.x, t.z, b.x, b.z);
    const bramDanger = b.state === 'chase' || b.state === 'search';

    // --- Bahaya: Bram mengejar/menggeledah dekat -> lari ke cover terdekat,
    // lalu diam (bersembunyi) sampai keadaan reda. ---
    if ((b.state === 'chase' && dBram < 8) ||
        (b.state === 'suspicious' && dBram < 6)) {
      if (!fleeCover) fleeCover = nearestCover(t.x, t.z);
      const c = fleeCover;
      const dCover = dist(t.x, t.z, c.x, c.z);
      if (dCover > c.r - 0.2) {
        return moveToward(world, c.x, c.z, true);
      }
      // Sudah di dalam cover: diam sampai Bram kembali patroli / menjauh.
      hideUntil = world.time + 0.5;
      if (b.state === 'patrol' && dBram > 10) fleeCover = null;
      return { ax: 0, az: 0, sprint: false };
    }
    if (world.time < hideUntil) return { ax: 0, az: 0, sprint: false };
    fleeCover = null;

    // --- Objektif: bulu berikutnya, lalu pintu belakang. ---
    const obj = nextObjective(world);
    if (!objective || objective.kind !== obj.kind || objective.idx !== obj.idx) {
      objective = obj;
      path = null;
    }
    repathTimer += dt;
    if (!path || repathTimer > 0.5) {
      repathTimer = 0;
      path = astar(gridFor(world.doorLocked), { x: t.x, z: t.z }, objective);
      pathIdx = 1;
      if (!path) return { ax: 0, az: 0, sprint: false };
    }
    if (pathIdx >= path.length) {
      // Sampai: kalau pintu dan belum terbuka, tunggu (harusnya sudah terbuka).
      return { ax: 0, az: 0, sprint: false };
    }
    const wp = path[pathIdx];
    if (dist(t.x, t.z, wp.x, wp.z) < 0.3) { pathIdx++; return step(dt); }
    const far = dBram > 10 && !bramDanger;
    const sprint = far && path.length - pathIdx > 4 && zoneAt(t.x) !== 'kitchen';
    return moveToward(world, wp.x, wp.z, sprint);
  }

  return {
    step,
    setMode(m) { mode = m; },
    reset() {
      path = null; objective = null; fleeCover = null; hideUntil = 0;
      repathTimer = 0;
    },
  };
}
