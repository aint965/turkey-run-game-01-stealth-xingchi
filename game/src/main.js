// Kabur dari Dapur — main: boot, loop fixed-step, kamera, HUD, layar, hooks.
//
// Loop: input dibaca tiap frame, sim maju langkah tetap 1/60 dtk (beberapa
// dalam frame lambat, nol dalam frame cepat), renderer melukis apa adanya.
// Determinisme: sim hanya bergantung pada langkah tetap + seed; render dan
// audio tidak memengaruhi sim. ?seed=N menetapkan seed; ?bot=win|suicidal
// menjalankan autopilot; ?shot=title|stealth|kitchen|end menata adegan
// screenshot lalu menyetel window.__shotReady.
import * as THREE from 'three';
import { clamp, dist, dist2, angleLerp, damp, makeRng } from './util.js';
import {
  MAP_W, MAP_H, START, BACK_DOOR, OVEN, OVEN_HEAT, FEATHERS, CORN,
  PATROL, zoneAt, zoneName, blockedMove, coverAt, inOvenHeat,
  buildGrid, losClear,
} from './level.js';
import { createBram, updateBram, alertLevel, stateName } from './ai.js';
import { sfx } from './audio.js';
import { Feel, FEEL_SMALL, FEEL_MEDIUM, FEEL_LARGE } from './feel.js';
import { WorldRenderer } from './render.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE } from './input.js';
import { createBot } from './bot.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const WALK_SPEED = 2.7;
const SPRINT_SPEED = 4.3;
const TURKEY_R = 0.32;
const RESPAWN = {
  yard: { x: 2.5, z: 15 },
  barn: { x: 14.8, z: 15 },
  kitchen: { x: 29.8, z: 15 },
};
const VISION = {
  yard: { range: 8, half: 1.05 },
  barn: { range: 10, half: 1.22 },
  kitchen: { range: 12, half: 1.40 },
};
const CONE_STYLE = {
  // Isi cone tipis — bahaya dibaca dari tepi + denyut (render.js), bukan
  // dari pencucian layar. Patroli tetap terbaca kuning pucat.
  patrol: { color: 0xffd23e, opacity: 0.28 },
  suspicious: { color: 0xff9a2e, opacity: 0.30 },
  chase: { color: 0xff3b2e, opacity: 0.16 },
  search: { color: 0xff9a2e, opacity: 0.30 },
};

function $(id) { return document.getElementById(id); }

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.params = new URLSearchParams(location.search);
    this.seed = parseInt(this.params.get('seed') || '20261128', 10);
    this.rng = makeRng(this.seed);
    this.renderer = new WorldRenderer(canvas);
    Feel.bindThree(THREE);
    this.feel = new Feel(this.renderer.scene);
    this.input = createInput();
    this.screen = 'loading';
    this.score = 0;
    this.cornGot = new Set();
    this.feathersGot = [false, false, false];
    this.lives = 3;
    this.elapsed = 0;
    this.doorLocked = true;
    this.grid = buildGrid(true);
    this.turkey = {
      x: START.x, z: START.z, facing: 0,
      vx: 0, vz: 0, moving: false, sprinting: false, hidden: false,
      invuln: 0, stepTimer: 0, ghostTimer: 0,
    };
    this.bram = createBram(PATROL[0].x, PATROL[0].z);
    // Animasi jalan Bram (SIM — deterministik): fase langkah dari jarak
    // tempuh, amplitudo di-ease di waktu SIM, jejak kaki dari posisi SIM.
    this.bramAnim = {
      lastX: PATROL[0].x, lastZ: PATROL[0].z,
      phase: 0, amp: 0, stepSide: 1, prints: [],
    };
    this.camTarget = { x: START.x, z: START.z };
    this.heatTimer = 0;
    this.caughtTimer = 0;
    this.toastTimer = 0;
    this.bot = createBot(() => this.botWorld());
    this.botMode = this.params.get('bot') || null;
    if (this.botMode) this.bot.setMode(this.botMode);
    this.acc = 0;
    this.lastT = 0;
    this.winStats = null;
    this.shotMode = this.params.get('shot') || null;
    this.stepsRun = 0;
  }

  botWorld() {
    return {
      playing: this.screen === 'playing',
      time: this.elapsed,
      turkey: this.turkey,
      bram: this.bram,
      feathersGot: this.feathersGot,
      doorLocked: this.doorLocked,
    };
  }

  async init() {
    await this.renderer.loadAssets();
    this.renderer.build();
    this.renderer.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', () =>
      this.renderer.resize(window.innerWidth, window.innerHeight));
    this.wireUi();
    if (this.shotMode) {
      await this.stageShot(this.shotMode);
    } else {
      this.setScreen('title');
      this.placeCamera(true);
    }
    this.lastT = performance.now();
    // Ronde 3: di mode ?shot=..., sim DIBEKUKAN tepat di akhir staging —
    // kalau tidak, frame rAF antara stageShot dan pauseSim driver terus
    // menjalankan patrol (5-21 langkah ekstra, fase acak) dan pose jepret
    // tidak deterministik. Visual (denyut oven/cone, kamera judul) tetap
    // jalan karena memakai waktu nyata, bukan sim.
    this.simPaused = !!this.shotMode; // hook debug: driver headless mematikan step rAF
    requestAnimationFrame((t) => this.frame(t));
    window.__game = this.hooks();
  }

  wireUi() {
    $('btn-start').addEventListener('click', () => { sfx.unlock(); this.startGame(); });
    $('btn-again').addEventListener('click', () => this.startGame());
    $('btn-again2').addEventListener('click', () => this.startGame());
    $('btn-resume').addEventListener('click', () => this.setScreen('playing'));
    $('btn-title').addEventListener('click', () => this.setScreen('title'));
    $('btn-mute').addEventListener('click', (e) => {
      const m = sfx.toggleMute();
      e.target.textContent = m ? 'SUARA: MATI' : 'SUARA: HIDUP';
    });
    this.canvas.addEventListener('click', () => {
      if (this.screen === 'title') { sfx.unlock(); this.startGame(); }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'playing') this.setScreen('paused');
    });
  }

  setScreen(name) {
    this.screen = name;
    for (const s of ['title', 'pause', 'win', 'over']) {
      $(`screen-${s}`).classList.toggle('hidden', s !== name &&
        !(name === 'playing' && s === 'pause'));
    }
    $('screen-title').classList.toggle('hidden', name !== 'title');
    $('screen-pause').classList.toggle('hidden', name !== 'paused');
    $('screen-win').classList.toggle('hidden', name !== 'win');
    $('screen-over').classList.toggle('hidden', name !== 'over');
    $('hud').classList.toggle('hidden', name === 'title' || name === 'loading');
    if (name === 'playing') this.input.clear();
  }

  startGame() {
    this.score = 0;
    this.cornGot.clear();
    this.feathersGot = [false, false, false];
    this.lives = 3;
    this.elapsed = 0;
    this.doorLocked = true;
    this.grid = buildGrid(true);
    this.turkey.x = START.x; this.turkey.z = START.z;
    this.turkey.facing = 0; this.turkey.vx = 0; this.turkey.vz = 0;
    this.turkey.invuln = 0;
    this.bram = createBram(PATROL[4].x, PATROL[4].z);
    this.bram.patrolIdx = 4; // Bram mulai di lumbung, jauh dari start kalkun (16 m)
    this.bramAnim.lastX = PATROL[4].x; this.bramAnim.lastZ = PATROL[4].z;
    this.bramAnim.phase = 0; this.bramAnim.amp = 0; this.bramAnim.prints = [];
    this.renderer.resetKnife();
    this.renderer.doorOpen = 0;
    this.renderer.featherMeshes.forEach((g) => { g.visible = true; });
    this.renderer.cornMeshes.forEach((g) => { g.visible = true; });
    this.bot.reset();
    this.heatTimer = 0;
    this.caughtTimer = 0;
    this.setScreen('playing');
    this.toast('Kabur sebelum Thanksgiving! Kumpulkan 3 bulu emas.', 4);
    this.updateHud(true);
  }

  toast(text, secs) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    this.toastTimer = secs || 3;
  }

  // ---- Satu langkah sim tetap (1/60 dtk) ----
  stepSim(dt) {
    this.stepsRun++;
    this.elapsed += dt;
    this.input.update(dt);
    const t = this.turkey;

    // Input: bot atau keyboard.
    let ax = 0, az = 0, sprint = false;
    if (this.botMode) {
      const b = this.bot.step(dt);
      ax = b.ax; az = b.az; sprint = b.sprint;
    } else {
      const a = this.input.axis();
      ax = a.x; az = a.z;
      sprint = this.input.sprinting() && a.active;
    }
    if (this.input.takeEdge(ACTION_PAUSE)) { this.setScreen('paused'); return; }

    // Gerakan: kecepatan di-ease menuju target (bukan teleport / geser kaku).
    const speed = sprint ? SPRINT_SPEED : WALK_SPEED;
    const tvx = ax * speed, tvz = az * speed;
    const k = damp(12, dt);
    t.vx += (tvx - t.vx) * k;
    t.vz += (tvz - t.vz) * k;
    const moving = Math.hypot(t.vx, t.vz) > 0.25;
    t.moving = moving;
    t.sprinting = sprint && moving;
    if (moving) {
      const want = Math.atan2(t.vx, t.vz);
      t.facing = angleLerp(t.facing, want, damp(10, dt));
    }
    this.tryMove(t.vx * dt, 0);
    this.tryMove(0, t.vz * dt);
    if (t.invuln > 0) t.invuln -= dt;

    // Bersembunyi: diam di dalam cover (di balik perabot).
    const cover = coverAt(t.x, t.z);
    t.hidden = !!cover && !moving;

    // Jejak hantu saat lari cepat (ekuivalen motion-blur).
    if (t.sprinting) {
      t.ghostTimer -= dt;
      if (t.ghostTimer <= 0) {
        t.ghostTimer = 0.06;
        this.feel.ghost({ x: t.x, z: t.z }, t.facing, { x: 1, y: 1, z: 1 });
      }
    }
    // Langkah kaki.
    if (moving) {
      t.stepTimer -= dt;
      if (t.stepTimer <= 0) {
        t.stepTimer = sprint ? 0.22 : 0.34;
        sfx.step();
      }
    }

    // Oven: berdiri di zona panas -> alarm (Bram mendengar desis).
    if (inOvenHeat(t.x, t.z)) {
      this.heatTimer += dt;
      if (this.heatTimer > 1.2) {
        this.heatTimer = 0;
        this.bram.bb.heardAt = { x: OVEN.x, z: OVEN.z + 2 };
        this.bram.bb.heardTime = this.elapsed;
        this.toast('Panas! Oven membara — Bram mendengar desisnya!', 2.5);
        this.feel.feedback(FEEL_SMALL, { x: t.x, z: t.z });
        sfx.suspicious();
      }
    } else {
      this.heatTimer = 0;
    }

    // Jagung + bulu.
    CORN.forEach((c, i) => {
      if (!this.cornGot.has(i) && dist2(t.x, t.z, c.x, c.z) < 0.49) {
        this.cornGot.add(i);
        this.score += 100;
        this.renderer.cornMeshes[i].visible = false;
        sfx.pickup();
        this.feel.feedback(FEEL_SMALL, { x: c.x, z: c.z });
        this.feel.squashStretch();
        this.updateHud();
      }
    });
    FEATHERS.forEach((f, i) => {
      if (!this.feathersGot[i] && dist2(t.x, t.z, f.x, f.z) < 0.64) {
        this.feathersGot[i] = true;
        this.score += 500;
        this.renderer.featherMeshes[i].visible = false;
        sfx.feather();
        this.feel.feedback(FEEL_MEDIUM, { x: f.x, z: f.z });
        this.feel.squashStretch();
        this.toast(`Bulu emas ${this.feathersGot.filter(Boolean).length}/3!`, 2);
        if (this.feathersGot.every(Boolean)) {
          this.doorLocked = false;
          this.grid = buildGrid(false);
          sfx.door();
          this.toast('Pintu belakang TERBUKA — LARI!', 3.5);
        }
        this.updateHud();
      }
    });

    // Bram.
    const events = {
      onCaught: () => this.onCaught(),
      onKnifeGrabbed: () => {
        this.renderer.grabKnife();
        this.toast('Bram mengambil pisau ukir!', 2.5);
        sfx.alert();
      },
    };
    updateBram(this.bram, t, { grid: this.grid, doorLocked: this.doorLocked, time: this.elapsed }, dt, events);

    // Animasi jalan Bram: fase dari jarak tempuh SIM (bukan jam dinding) —
    // gerakan berbasis path + eased; saat sim dijeda, pose membeku di
    // tengah langkah (bukan kembali berdiri diam).
    const ba = this.bramAnim;
    const bdx = this.bram.x - ba.lastX, bdz = this.bram.z - ba.lastZ;
    const bdist = Math.hypot(bdx, bdz);
    if (bdist > 0.5) {
      // Teleport (staging/respawn): jangan hitung sebagai langkah.
      ba.lastX = this.bram.x; ba.lastZ = this.bram.z;
    } else {
      const prevPhase = ba.phase;
      ba.phase += bdist * (Math.PI * 2 / 0.9); // 1 siklus per 0,9 m
      ba.lastX = this.bram.x; ba.lastZ = this.bram.z;
      const moving = bdist > 0.001;
      ba.amp += ((moving ? 1 : 0) - ba.amp) * damp(6, dt);
      // Jejak kaki: tiap setengah siklus (satu langkah), cap di kaki yang melangkah.
      const prevStep = Math.floor(prevPhase / Math.PI);
      const newStep = Math.floor(ba.phase / Math.PI);
      if (newStep > prevStep && moving) {
        ba.stepSide = -ba.stepSide;
        const f = this.bram.facing;
        const px = -Math.cos(f), pz = Math.sin(f); // kanan tegak lurus hadap
        ba.prints.push({
          x: this.bram.x + px * 0.13 * ba.stepSide,
          z: this.bram.z + pz * 0.13 * ba.stepSide,
          rot: f, born: this.elapsed,
        });
        if (ba.prints.length > 16) ba.prints.shift();
      }
    }

    // Menang: sampai pintu belakang dengan 3 bulu.
    if (!this.doorLocked && dist(t.x, t.z, BACK_DOOR.x, BACK_DOOR.z) < 1.4) {
      this.onWin();
    }
    this.updateHud();
  }

  tryMove(dx, dz) {
    const t = this.turkey;
    const nx = t.x + dx, nz = t.z + dz;
    if (!this.collides(nx, t.z)) t.x = nx;
    if (!this.collides(t.x, nz)) t.z = nz;
    t.x = clamp(t.x, 0.7, MAP_W - 0.7);
    t.z = clamp(t.z, 0.7, MAP_H - 0.7);
  }
  collides(x, z) {
    const r = TURKEY_R;
    return blockedMove(x + r, z, this.doorLocked) || blockedMove(x - r, z, this.doorLocked) ||
      blockedMove(x, z + r, this.doorLocked) || blockedMove(x, z - r, this.doorLocked);
  }

  onCaught() {
    const t = this.turkey;
    if (t.invuln > 0 || this.screen !== 'playing') return;
    this.lives--;
    sfx.caught();
    this.feel.feedback(FEEL_LARGE, { x: t.x, z: t.z });
    this.updateHud(true);
    if (this.lives <= 0) {
      this.winStats = null;
      sfx.lose();
      this.setScreen('over');
      $('over-stats').textContent =
        `Skor ${this.score} · Jagung ${this.cornGot.size} · Bulu ${this.feathersGot.filter(Boolean).length}/3 · Waktu ${this.elapsed.toFixed(1)} dtk`;
      return;
    }
    // Respawn di awal zona sekarang (checkpoint); Bram kembali patroli dari
    // waypoint terjauh dari kalkun (reset checkpoint, tertutup kilat tangkapan).
    const zone = zoneAt(t.x);
    const rp = RESPAWN[zone];
    this.caughtTimer = 1.2;
    this.toast(`Ketangkap! ${this.lives} nyawa tersisa — jangan jadi santapan malam!`, 2);
    t.x = rp.x; t.z = rp.z;
    t.vx = 0; t.vz = 0;
    t.invuln = 2;
    let bestWp = PATROL[0], bestD = -1, bestI = 0;
    PATROL.forEach((wp, i) => {
      const d = dist2(wp.x, wp.z, t.x, t.z);
      if (d > bestD) { bestD = d; bestWp = wp; bestI = i; }
    });
    this.bram.x = bestWp.x; this.bram.z = bestWp.z;
    this.bram.patrolIdx = bestI;
    this.bram.state = 'patrol';
    this.bram.stateTime = 0;
    this.bram.path = null;
    this.bram.bb.canSee = false;
    this.bram.bb.lastKnown = null;
    this.bram.bb.heardAt = null;
    this.renderer.resetKnife();
    this.bram.hasKnife = false;
    this.camTarget.x = t.x;
    this.camTarget.z = t.z;
  }

  onWin() {
    if (this.screen !== 'playing') return; // sekali saja (stepSim langsung tidak mengecek layar)
    const timeBonus = Math.max(0, Math.round((240 - this.elapsed) * 10));
    const lifeBonus = this.lives * 200;
    this.score += timeBonus + lifeBonus;
    this.winStats = {
      score: this.score, corn: this.cornGot.size,
      time: this.elapsed, timeBonus, lifeBonus, lives: this.lives,
    };
    sfx.win();
    this.feel.feedback(FEEL_LARGE, { x: this.turkey.x, z: this.turkey.z });
    this.setScreen('win');
    $('win-stats').textContent =
      `Skor ${this.score} · Jagung ${this.cornGot.size}/15 · Waktu ${this.elapsed.toFixed(1)} dtk ` +
      `(bonus waktu +${timeBonus}, bonus nyawa +${lifeBonus})`;
  }

  updateHud(force) {
    const t = this.turkey;
    $('hud-score').textContent = this.score;
    $('hud-corn').textContent = this.cornGot.size;
    $('hud-feather').textContent = `${this.feathersGot.filter(Boolean).length}/3`;
    $('hud-lives').textContent = '♥'.repeat(Math.max(0, this.lives)) +
      '♡'.repeat(Math.max(0, 3 - this.lives));
    $('hud-zone').textContent = zoneName(zoneAt(t.x));
    $('hud-time').textContent = `${Math.floor(this.elapsed / 60)}:${String(Math.floor(this.elapsed % 60)).padStart(2, '0')}`;
    const lvl = alertLevel(this.bram);
    $('hud-alert-fill').style.width = `${Math.round(lvl * 100)}%`;
    $('hud-alert-fill').style.background = lvl > 0.8 ? '#ff3b2e' : lvl > 0.4 ? '#ff9a2e' : '#ffd23e';
    $('hud-alert-label').textContent = stateName(this.bram);
    $('hud-hidden').classList.toggle('hidden', !t.hidden);
    void force;
  }

  // ---- Kamera: smoothing eksponensial, update SETELAH target bergerak,
  // deadzone + look-ahead yang di-ease; kamera bukan anak pemain. ----
  placeCamera(snap) {
    const t = this.turkey;
    const lookX = t.x + t.vx * 0.35, lookZ = t.z + t.vz * 0.35;
    const dx = lookX - this.camTarget.x, dz = lookZ - this.camTarget.z;
    const d = Math.hypot(dx, dz);
    if (snap || d > 0.6) {
      const k = snap ? 1 : damp(6, 1 / 60);
      this.camTarget.x += dx * k;
      this.camTarget.z += dz * k;
    }
  }
  updateCamera(dt) {
    this.placeCamera(false);
    const shake = this.feel.shakeOffset();
    const cam = this.renderer.camera;
    const zoom = this.feel.zoom;
    cam.position.set(
      this.camTarget.x + shake.x,
      17 * zoom + 2,
      this.camTarget.z + 8.5 * zoom + shake.z,
    );
    cam.lookAt(this.camTarget.x, 0, this.camTarget.z);
    const wantFov = 50 - this.feel.zoomKick * 6;
    if (Math.abs(cam.fov - wantFov) > 0.05) {
      cam.fov = wantFov;
      cam.updateProjectionMatrix();
    }
  }

  syncVisuals() {
    const t = this.turkey;
    const tg = this.renderer.turkeyGroup;
    tg.position.set(t.x, 0, t.z);
    tg.rotation.y = t.facing;
    const sq = this.feel.squashScale(1 / 60);
    tg.scale.set(sq.x, sq.y, sq.z);
    tg.visible = !(t.invuln > 0 && Math.floor(this.elapsed * 8) % 2 === 0);
    const b = this.bram;
    const fg = this.renderer.farmerGroup;
    fg.position.set(b.x, 0, b.z);
    fg.rotation.y = b.facing;
    // Animasi jalan Bram (visual saja — fase + amplitudo dari SIM):
    // bob naik-turun + goyang badan + condong ke depan + goyang lateral,
    // semua seirama langkah; lentera berayun seperti pendulum.
    const ba = this.bramAnim;
    const s = Math.sin(ba.phase);
    const amp = ba.amp;
    // Ronde 4: bob 0,045 -> 0,06 dan ayunan lentera 0,35 -> 0,45 — render
    // saja (fase/amplitudo dari SIM, tidak ada umpan balik ke sim): di
    // foto diam, gerakan Bram hanya terbaca lewat pose + jejak, jadi pose
    // di tengah langkah harus sekentara mungkin. Skor/jalur tidak berubah.
    fg.position.y = 0.06 * Math.abs(s) * amp;
    fg.rotation.z = 0.08 * s * amp;
    fg.rotation.x = 0.04 * amp + 0.02 * s * amp;
    fg.position.x = b.x - Math.cos(b.facing) * 0.07 * s * amp;
    fg.position.z = b.z + Math.sin(b.facing) * 0.07 * s * amp;
    if (this.renderer.lanternPivot) {
      this.renderer.lanternPivot.rotation.x = 0.45 * s * amp;
      this.renderer.lanternPivot.rotation.z = 0.10 * Math.sin(ba.phase * 0.5) * amp;
    }
    // Cone lentera mengikuti Bram (posisi + hadap + jangkauan zona + warna state).
    const vis = VISION[zoneAt(b.x)];
    const style = CONE_STYLE[b.state];
    this.renderer.setCone(vis.range, vis.half, style.color, style.opacity, b.state);
    const cone = this.renderer.coneMesh;
    cone.position.set(b.x, 0.05, b.z);
    cone.rotation.y = b.facing;
    // Cincin bahaya Bram: merah saat kejar, oranye saat curiga/geledah.
    const br = this.renderer.bramRing;
    br.position.set(b.x, 0.04, b.z);
    br.visible = b.state !== 'patrol';
    br.material.color.setHex(b.state === 'chase' ? 0xff3b2e : 0xff9a2e);
    // Flash feedback.
    this.renderer.flashMesh.material.opacity = this.feel.flash * 0.5;
    this.renderer.flashMesh.material.color.setHex(this.feel.flashColor);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let realDt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (realDt > MAX_FRAME) realDt = MAX_FRAME;
    if (realDt <= 0) realDt = 0.001;
    this.feel.update(realDt);
    if (this.toastTimer > 0) {
      this.toastTimer -= realDt;
      if (this.toastTimer <= 0) $('toast').classList.add('hidden');
    }
    if (this.screen === 'playing' && !this.feel.frozen && !this.simPaused) {
      this.acc += realDt;
      let n = 0;
      while (this.acc >= STEP && n < 5) {
        this.stepSim(STEP);
        this.acc -= STEP;
        n++;
        if (this.screen !== 'playing') { this.acc = 0; break; }
      }
      if (n === 5) this.acc = 0;
    } else if (this.screen === 'title') {
      // Judul: kamera melayang pelan di atas halaman (demo hidup).
      this.camTarget.x = START.x + Math.sin(now / 4000) * 3;
      this.camTarget.z = START.z + Math.cos(now / 5000) * 2;
    }
    if (this.input.takeEdge(ACTION_CONFIRM) && this.screen === 'title') {
      sfx.unlock();
      this.startGame();
    }
    if (this.screen === 'playing' && this.input.takeEdge(ACTION_PAUSE)) {
      this.setScreen('paused');
    }
    this.syncVisuals();
    this.renderer.update(realDt, {
      turkey: this.turkey, doorUnlocked: !this.doorLocked,
      time: this.elapsed, bramPrints: this.bramAnim.prints,
    });
    this.updateCamera(realDt);
    this.renderer.render();
  }

  // ---- Adegan screenshot (?shot=...) — memainkan aturan sungguhan, lalu siap. ----
  async stageShot(name) {
    const runSteps = (n) => { for (let i = 0; i < n; i++) this.stepSim(STEP); };
    this.startGame();
    if (name === 'title') {
      this.setScreen('title');
      this.placeCamera(true);
    } else if (name === 'stealth') {
      // Lumbung: kalkun bersembunyi di balik karung, Bram patroli dengan cone terlihat.
      // Waktu konsisten dengan keadaan: skor 500 (1 bulu) di ~40 dtk permainan.
      // Ronde 3: Bram berjalan 150 langkah (2,5 dtk) sebelum jepret — jejak
      // kakinya sudah terbentuk di belakangnya (~7 jejak terlihat, tersebar
      // ~3,4 m, bukan menumpuk di bawah kakinya) dan fasenya mendarat
      // dekat stride maksimum (kaki terpisah lebar, lentera terayun).
      // elapsed di-prakompensasi (37,52 + 2,5 = 40,02) supaya HUD tetap
      // 0:40 (38,5 + 1,5 = 40,0 persis, tapi akumulasi float 90x(1/60)
      // mendarat di 39,99… -> HUD terbaca 0:39) dan jejak tidak kadaluarsa
      // (umur maks 2,5 dtk; jejak tertua tepat di ujung pudar).
      this.turkey.x = 25; this.turkey.z = 13.4;
      this.bram.x = 22; this.bram.z = 11;
      this.bram.facing = Math.atan2(25 - 22, 13.4 - 11);
      this.feathersGot[0] = true;
      this.renderer.featherMeshes[0].visible = false;
      this.score = 500;
      this.elapsed = 37.52;
      runSteps(150);
      this.syncVisuals();
      this.updateCamera(1 / 60);
      this.placeCamera(true); // jepret kamera ke kalkun — bingkai pasti
    } else if (name === 'kitchen') {
      // Dapur: Bram mengejar, pisau di tangan, oven membara di belakang.
      // Waktu konsisten: skor 1100 (2 bulu + 1 jagung) di ~75 dtk permainan.
      this.feathersGot[0] = true; this.feathersGot[1] = true;
      this.renderer.featherMeshes[0].visible = false;
      this.renderer.featherMeshes[1].visible = false;
      this.score = 1000;
      this.elapsed = 75;
      this.turkey.x = 35; this.turkey.z = 12;
      this.bram.x = 31.5; this.bram.z = 8;
      this.bram.state = 'chase';
      this.bram.stateTime = 1;
      this.bram.bb.lastKnown = { x: 35, z: 12 };
      this.bram.bb.canSee = true;
      this.bram.hasKnife = true;
      this.renderer.grabKnife();
      runSteps(20); // pendek saja — Bram 6 m jauhnya, jangan sampai ketangkap saat staging
      this.syncVisuals();
      this.updateCamera(1 / 60);
      this.placeCamera(true);
    } else if (name === 'end') {
      // Layar akhir: kalkun kabur lewat pintu belakang.
      this.feathersGot = [true, true, true];
      this.renderer.featherMeshes.forEach((g) => { g.visible = false; });
      this.doorLocked = false;
      this.grid = buildGrid(false);
      this.score = 1500; // 3 bulu, 0 jagung — konsisten dengan HUD
      this.elapsed = 95; // waktu main yang wajar, bukan 0,0 dtk
      this.turkey.x = 42.6; this.turkey.z = 15;
      runSteps(30);
      this.syncVisuals();
      this.updateCamera(1 / 60);
      this.placeCamera(true);
    }
    this.updateHud(true);
    window.__shotReady = true;
  }

  hooks() {
    return {
      state: () => ({
        screen: this.screen,
        score: this.score,
        corn: this.cornGot.size,
        feathers: this.feathersGot.filter(Boolean).length,
        lives: this.lives,
        bramState: this.bram.state,
        bramTransitions: this.bram.transitions,
        transitionLog: this.bram.transitionLog,
        turkey: { x: +this.turkey.x.toFixed(2), z: +this.turkey.z.toFixed(2), hidden: this.turkey.hidden },
        bram: { x: +this.bram.x.toFixed(2), z: +this.bram.z.toFixed(2) },
        bramPhase: +this.bramAnim.phase.toFixed(2),
        bramAmp: +this.bramAnim.amp.toFixed(2),
        prints: this.bramAnim.prints.length,
        printList: this.bramAnim.prints.map((p) => ({
          x: +p.x.toFixed(2), z: +p.z.toFixed(2), born: +p.born.toFixed(2),
        })),
        time: +this.elapsed.toFixed(2),
        steps: this.stepsRun,
        doorLocked: this.doorLocked,
        renderStats: this.renderer.renderStats(),
      }),
      start: () => this.startGame(),
      pauseSim: (v) => { this.simPaused = !!v; }, // hook debug: matikan step rAF
      setBot: (mode) => {
        this.botMode = mode;
        if (mode) this.bot.setMode(mode);
        this.bot.reset();
      },
      teleport: (x, z) => { this.turkey.x = x; this.turkey.z = z; },
      setBram: (x, z, state) => {
        this.bram.x = x; this.bram.z = z;
        if (state) { this.bram.state = state; this.bram.stateTime = 0; this.bram.path = null; }
      },
      stepSim: (n) => { for (let i = 0; i < n; i++) this.stepSim(STEP); },
      renderStats: () => this.renderer.renderStats(),
      shotReady: () => !!window.__shotReady,
    };
  }
}

const game = new Game(document.getElementById('game'));
game.init();
