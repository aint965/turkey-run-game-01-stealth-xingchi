// Kabur dari Dapur — AI Bram: FSM 4 state di atas Blackboard.
//
// ATURAN KERAS (anti-jank, dari disiplin game-ai):
// - Persepsi ditulis SEKALI di Blackboard (target, last_known_pos, can_see,
//   heard_at) pada timer 5-10 Hz; keputusan HANYA membaca fakta itu.
// - Hysteresis: masuk Kejar di 10 m, keluar di 14 m (jarak ke last-known).
// - Minimum 0,3-0,5 dtk per state; delay reaksi pertama 0,2-0,5 dtk.
// - Saat kehilangan penglihatan, kejar posisi TERAKHIR terlihat, bukan live.
// - Persepsi murah ke mahal: jarak kuadrat -> cone -> satu raycast ke 2 titik.
// - A* di nav grid; repath hanya saat target bergerak >1 sel atau tiap 0,25-0,5 dtk.
// - Kalau tidak maju ke waypoint selama 2 dtk, repath; setelah 2 repath gagal,
//   ganti state.
import { clamp, dist, dist2, angleLerp, damp } from './util.js';
import {
  PATROL, zoneAt, losClear, astar, nearestCover,
} from './level.js';

const PERCEPTION_HZ = 8; // 0.125 dtk
const MIN_STATE_TIME = 0.4;
const REACTION_DELAY = 0.35;
const CHASE_ENTER_DIST = 10;
const CHASE_EXIT_DIST = 14;
const LOST_SIGHT_TIMEOUT = 1.2;
const REPATH_INTERVAL = 0.4;
const STUCK_TIMEOUT = 2.0;

const VISION = {
  yard: { range: 8, halfCone: 1.05 }, // 60 derajat
  barn: { range: 10, halfCone: 1.22 }, // 70 derajat
  kitchen: { range: 12, halfCone: 1.40 }, // 80 derajat
};
const SPEEDS = { patrol: 1.7, suspicious: 2.2, chase: 3.5, search: 2.0 };

export function createBram(startX, startZ) {
  return {
    x: startX, z: startZ,
    facing: 0, // radian; 0 = menghadap +Z (selatan)
    state: 'patrol',
    stateTime: 0,
    patrolIdx: 0,
    path: null,
    pathIdx: 0,
    pathTarget: null,
    repathTimer: 0,
    stuckTimer: 0,
    lastProgress: { x: startX, z: startZ },
    failedRepaths: 0,
    hasKnife: false,
    // Blackboard — satu-satunya tempat persepsi ditulis.
    bb: {
      target: null, // {x, z} | null — posisi yang sedang dikejar/disambangi
      lastKnown: null, // {x, z} — posisi TERAKHIR kalkun terlihat
      canSee: false,
      heardAt: null, // {x, z} | null — posisi bunyi terakhir
      heardTime: -99,
    },
    perceptionTimer: 0,
    reactionTimer: 0,
    lostTimer: 0,
    lookTimer: 0,
    lookBase: 0,
    transitions: 0,
    transitionLog: [], // {t, from, to} — untuk tes flicker
  };
}

function setState(bram, next, time) {
  if (bram.state === next) return;
  bram.transitionLog.push({ t: time, from: bram.state, to: next });
  bram.transitions++;
  bram.state = next;
  bram.stateTime = 0;
  bram.path = null;
  bram.pathIdx = 0;
  bram.repathTimer = 0;
  bram.stuckTimer = 0;
  bram.failedRepaths = 0;
  bram.lookTimer = 0;
}

function perceive(bram, turkey, world) {
  const bb = bram.bb;
  const zone = zoneAt(bram.x);
  const vis = VISION[zone];
  const d2 = dist2(bram.x, bram.z, turkey.x, turkey.z);
  // Murah dulu: jarak kuadrat. Kalkun bersembunyi (diam di cover) = tak terlihat.
  let seen = false;
  if (d2 < vis.range * vis.range && !turkey.hidden) {
    const dx = turkey.x - bram.x, dz = turkey.z - bram.z;
    const ang = Math.atan2(dx, dz);
    let diff = ang - bram.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < vis.halfCone) {
      // Mahal terakhir: raycast ke 2 titik (kepala + dada, offset 0.3 m).
      seen = losClear(bram.x, bram.z, turkey.x, turkey.z, world.doorLocked);
    }
  }
  bb.canSee = seen;
  if (seen) {
    bb.lastKnown = { x: turkey.x, z: turkey.z };
    bb.target = { x: turkey.x, z: turkey.z };
    bram.lostTimer = 0;
  }
  // Pendengaran: lari berisik radius 6 m, jalan pelan radius 1.5 m.
  const noiseR = turkey.sprinting ? 6 : 1.5;
  if (turkey.moving && d2 < noiseR * noiseR) {
    bb.heardAt = { x: turkey.x, z: turkey.z };
    bb.heardTime = world.time;
  }
}

function repath(bram, world, target) {
  const path = astar(world.grid, { x: bram.x, z: bram.z }, target);
  if (!path) {
    bram.failedRepaths++;
    return false;
  }
  // Sudah di tujuan (path 1 titik): BUKAN gagal — Bram tidak perlu bergerak.
  // Sebelumnya ini dihitung gagal, jadi 2x "gagal" berturut-turut melempar
  // Bram chase -> search dalam 0,03 dtk (flicker) saat kalkun sudah di
  // depannya. Sekarang: path 1 titik = sukses, Bram diam di tempat.
  if (path.length < 2) {
    bram.path = path;
    bram.pathIdx = 1;
    bram.pathTarget = { x: target.x, z: target.z };
    bram.failedRepaths = 0;
    bram.stuckTimer = 0;
    bram.lastProgress = { x: bram.x, z: bram.z };
    return true;
  }
  bram.path = path;
  bram.pathIdx = 1;
  bram.pathTarget = { x: target.x, z: target.z };
  bram.failedRepaths = 0;
  bram.stuckTimer = 0;
  bram.lastProgress = { x: bram.x, z: bram.z };
  return true;
}

function followPath(bram, world, dt, speed) {
  if (!bram.path || bram.pathIdx >= bram.path.length) return 0;
  const wp = bram.path[bram.pathIdx];
  const dx = wp.x - bram.x, dz = wp.z - bram.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.15) {
    bram.pathIdx++;
    return d;
  }
  // Gerakan berbasis path: posisi + rotasi tangen + kecepatan di-ease.
  const step = Math.min(d, speed * dt);
  bram.x += (dx / d) * step;
  bram.z += (dz / d) * step;
  const wantFacing = Math.atan2(dx, dz);
  bram.facing = angleLerp(bram.facing, wantFacing, damp(8, dt));
  return d;
}

export function updateBram(bram, turkey, world, dt, events) {
  bram.stateTime += dt;
  const bb = bram.bb;

  // --- Persepsi 8 Hz ---
  bram.perceptionTimer += dt;
  if (bram.perceptionTimer >= 1 / PERCEPTION_HZ) {
    bram.perceptionTimer = 0;
    perceive(bram, turkey, world);
  }

  // --- Reaksi pertama: butuh 0.35 dtk melihat sebelum mengejar ---
  if (bb.canSee && bram.state !== 'chase') {
    bram.reactionTimer += dt;
  } else {
    bram.reactionTimer = 0;
  }

  const speedBase = SPEEDS[bram.state];
  let speed = speedBase;
  if (bram.state === 'chase') {
    if (zoneAt(bram.x) === 'kitchen') speed *= 1.1;
    if (bram.hasKnife) speed *= 1.25;
  }

  switch (bram.state) {
    case 'patrol': {
      if (bb.canSee && bram.reactionTimer >= REACTION_DELAY &&
          dist(bram.x, bram.z, turkey.x, turkey.z) <= CHASE_ENTER_DIST) {
        setState(bram, 'chase', world.time);
        break;
      }
      if (bb.heardAt && world.time - bb.heardTime < 3 && bram.stateTime > MIN_STATE_TIME) {
        setState(bram, 'suspicious', world.time);
        break;
      }
      // Patroli: waypoint berikut, repath kalau target berpindah >1 sel.
      const wp = PATROL[bram.patrolIdx];
      if (!bram.path) {
        if (!repath(bram, world, wp)) { bram.patrolIdx = (bram.patrolIdx + 1) % PATROL.length; }
      } else if (bram.pathIdx >= bram.path.length) {
        bram.patrolIdx = (bram.patrolIdx + 1) % PATROL.length;
        bram.path = null;
      } else {
        followPath(bram, world, dt, speed);
      }
      break;
    }
    case 'suspicious': {
      if (bb.canSee && bram.reactionTimer >= REACTION_DELAY) {
        setState(bram, 'chase', world.time);
        break;
      }
      const target = bb.heardAt || bb.lastKnown;
      if (!target) {
        if (bram.stateTime > MIN_STATE_TIME) setState(bram, 'patrol', world.time);
        break;
      }
      bram.repathTimer += dt;
      if (!bram.path || bram.repathTimer > REPATH_INTERVAL) {
        bram.repathTimer = 0;
        if (!repath(bram, world, target) && bram.failedRepaths >= 2 &&
            bram.stateTime > MIN_STATE_TIME) {
          setState(bram, 'patrol', world.time);
          break;
        }
      }
      const d = followPath(bram, world, dt, speed);
      if (bram.path && bram.pathIdx >= bram.path.length) {
        // Sampai di sumber bunyi: menoleh kiri-kanan 1.5 dtk, lalu kembali patroli.
        bram.lookTimer += dt;
        bram.facing += Math.sin(bram.lookTimer * 3.2) * 1.6 * dt;
        if (bram.lookTimer > 1.5 && bram.stateTime > MIN_STATE_TIME) {
          bb.heardAt = null;
          setState(bram, 'patrol', world.time);
        }
      }
      void d;
      break;
    }
    case 'chase': {
      // Pisau: di dapur, Bram mengambil pisau ukir dari meja (sekali per kejar).
      if (!bram.hasKnife && zoneAt(bram.x) === 'kitchen') {
        bram.hasKnife = true;
        if (events.onKnifeGrabbed) events.onKnifeGrabbed();
      }
      if (!bb.canSee) {
        bram.lostTimer += dt;
        const dLast = bb.lastKnown
          ? dist(bram.x, bram.z, bb.lastKnown.x, bb.lastKnown.z) : 99;
        if ((bram.lostTimer > LOST_SIGHT_TIMEOUT || dLast > CHASE_EXIT_DIST) &&
            bram.stateTime > MIN_STATE_TIME) {
          setState(bram, 'search', world.time);
          break;
        }
      } else {
        bram.lostTimer = 0;
      }
      // Kejar posisi TERAKHIR terlihat — bukan posisi live pemain.
      const target = bb.lastKnown || bb.target;
      if (!target) {
        if (bram.stateTime > MIN_STATE_TIME) setState(bram, 'search', world.time);
        break;
      }
      bram.repathTimer += dt;
      const moved = !bram.pathTarget ||
        dist2(target.x, target.z, bram.pathTarget.x, bram.pathTarget.z) > 0.25;
      if (!bram.path || moved || bram.repathTimer > REPATH_INTERVAL) {
        bram.repathTimer = 0;
        if (!repath(bram, world, target) && bram.failedRepaths >= 2 &&
            bram.stateTime > MIN_STATE_TIME) {
          setState(bram, 'search', world.time);
          break;
        }
      }
      followPath(bram, world, dt, speed);
      // Ketangkap: jarak < 0.9 m saat mengejar.
      if (dist(bram.x, bram.z, turkey.x, turkey.z) < 0.9) {
        if (events.onCaught) events.onCaught();
      }
      break;
    }
    case 'search': {
      if (bb.canSee && bram.reactionTimer >= REACTION_DELAY) {
        setState(bram, 'chase', world.time);
        break;
      }
      const target = bb.lastKnown;
      if (!target) {
        if (bram.stateTime > MIN_STATE_TIME) setState(bram, 'patrol', world.time);
        break;
      }
      bram.repathTimer += dt;
      if (!bram.path || bram.repathTimer > REPATH_INTERVAL) {
        bram.repathTimer = 0;
        if (!repath(bram, world, target) && bram.failedRepaths >= 2 &&
            bram.stateTime > MIN_STATE_TIME) {
          setState(bram, 'patrol', world.time);
          break;
        }
      }
      followPath(bram, world, dt, speed);
      if (bram.path && bram.pathIdx >= bram.path.length) {
        // Geledah: sapu pandangan 2.5 dtk di posisi terakhir terlihat.
        bram.lookTimer += dt;
        if (bram.lookTimer < 0.1) bram.lookBase = bram.facing;
        bram.facing = bram.lookBase + Math.sin(bram.lookTimer * 2.4) * 1.9;
        if (bram.lookTimer > 2.5 && bram.stateTime > MIN_STATE_TIME) {
          setState(bram, 'patrol', world.time);
        }
      }
      break;
    }
    default:
      break;
  }

  // Anti-macet: tidak maju ke waypoint selama 2 dtk -> repath paksa.
  const moved2 = dist2(bram.x, bram.z, bram.lastProgress.x, bram.lastProgress.z);
  if (moved2 > 0.04) {
    bram.stuckTimer = 0;
    bram.lastProgress = { x: bram.x, z: bram.z };
  } else {
    bram.stuckTimer += dt;
    if (bram.stuckTimer > STUCK_TIMEOUT && bram.path) {
      bram.path = null;
      bram.stuckTimer = 0;
    }
  }
  return speed;
}

// Meter kewaspadaan 0..1 untuk HUD (0 patroli tenang, 1 kejar penuh).
export function alertLevel(bram) {
  if (bram.state === 'chase') return 1;
  if (bram.state === 'search') return 0.7;
  if (bram.state === 'suspicious') return 0.45;
  return bram.bb.canSee ? 0.3 : 0.08;
}
export function stateName(bram) {
  return { patrol: 'PATROLI', suspicious: 'CURIGA', chase: 'MENGEJAR!', search: 'MENGELEDAH' }[bram.state];
}
export { nearestCover };
