// Kabur dari Dapur — game feel: feedback berjenjang dari SATU panggilan.
// - Kecil:  trauma 0.1-0.2, tanpa hit-stop, 0-4 partikel, bunyi tik.
// - Sedang: trauma 0.3-0.5, hit-stop 0.04-0.06 dtk, 6-12 partikel, kilat.
// - Besar:  trauma 0.7-1.0, hit-stop 0.10-0.15 dtk, 20-40 partikel, kilat+zoom+pop.
// Getar = trauma^2 dari jumlah sinus (bukan random per frame), pulih dengan
// waktu nyata. Squash & stretch menjaga luas ~konstan (1.3/0.7) dan berakhir
// TEPAT di 1.0. Juice TIDAK PERNAH mengubah simulasi — hanya presentasi.
import { clamp, easeOutBack, damp } from './util.js';

export const FEEL_SMALL = 'small';
export const FEEL_MEDIUM = 'medium';
export const FEEL_LARGE = 'large';

export class Feel {
  constructor(scene) {
    this.scene = scene;
    this.trauma = 0;
    this.hitStop = 0; // detik (waktu nyata) simulasi dibekukan
    this.zoomKick = 0;
    this.time = 0;
    this.particles = [];
    this.particlePool = [];
    this.ghosts = [];
    this.ghostPool = [];
    this.squash = null; // {t, dur} — animasi scale kalkun
    this.flash = 0;
    this.flashColor = 0xffffff;
    // Geometri partikel dibagikan; material dibuat per partikel (warna beda).
    const { BoxGeometry, MeshBasicMaterial } = Feel._three;
    this._geo = new BoxGeometry(0.12, 0.12, 0.12);
    this._matCache = {};
  }
  static bindThree(THREE) { Feel._three = THREE; }

  feedback(tier, pos) {
    if (tier === FEEL_SMALL) {
      this.trauma = Math.min(1, this.trauma + 0.15);
      this.burst(pos, 3, 0xffd23e);
    } else if (tier === FEEL_MEDIUM) {
      this.trauma = Math.min(1, this.trauma + 0.4);
      this.hitStop = Math.max(this.hitStop, 0.05);
      this.flash = 0.35;
      this.flashColor = 0xffe9a8;
      this.burst(pos, 9, 0xffb03e);
    } else {
      this.trauma = 1;
      this.hitStop = Math.max(this.hitStop, 0.12);
      this.flash = 0.6;
      this.flashColor = 0xff5a3c;
      this.zoomKick = 1;
      this.burst(pos, 28, 0xffd23e);
      this.burst(pos, 12, 0xff5a3c);
    }
  }
  squashStretch() { this.squash = { t: 0, dur: 0.22 }; }

  burst(pos, n, color) {
    const THREE = Feel._three;
    for (let i = 0; i < n; i++) {
      let p = this.particlePool.pop();
      if (!p) {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
        p = { mesh: new THREE.Mesh(this._geo, mat), vel: { x: 0, y: 0, z: 0 }, life: 0 };
        this.scene.add(p.mesh);
      }
      p.mesh.material.color.setHex(color);
      p.mesh.material.opacity = 1;
      p.mesh.visible = true;
      p.mesh.position.set(pos.x, 0.4 + Math.random() * 0.4, pos.z);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 3;
      p.vel = { x: Math.cos(a) * sp, y: 2 + Math.random() * 3, z: Math.sin(a) * sp };
      p.life = 0.5 + Math.random() * 0.3;
      p.maxLife = p.life;
      this.particles.push(p);
    }
  }
  ghost(pos, rotY, scale) {
    const THREE = Feel._three;
    let g = this.ghostPool.pop();
    if (!g) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x8a6a3e, transparent: true, opacity: 0.35, depthWrite: false,
      });
      g = { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mat), life: 0 };
      this.scene.add(g.mesh);
    }
    g.mesh.visible = true;
    g.mesh.material.opacity = 0.3;
    g.mesh.position.set(pos.x, 0.42, pos.z);
    g.mesh.rotation.y = rotY;
    g.mesh.scale.set(scale.x, scale.y, scale.z);
    g.life = 0.3;
    this.ghosts.push(g);
  }
  update(dt) {
    this.time += dt;
    // Getar: trauma^2, jumlah sinus pada laju yang tidak berelasi.
    this.trauma = Math.max(0, this.trauma - dt * 1.2);
    if (this.hitStop > 0) this.hitStop -= dt;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.2);
    this.zoomKick = Math.max(0, this.zoomKick - dt * 2.5);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.particles.splice(i, 1);
        this.particlePool.push(p);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.mesh.position.x += p.vel.x * dt;
      p.mesh.position.y = Math.max(0.06, p.mesh.position.y + p.vel.y * dt);
      p.mesh.position.z += p.vel.z * dt;
      p.mesh.material.opacity = p.life / p.maxLife;
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 7;
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.life -= dt;
      if (g.life <= 0) {
        g.mesh.visible = false;
        this.ghosts.splice(i, 1);
        this.ghostPool.push(g);
        continue;
      }
      g.mesh.material.opacity = 0.3 * (g.life / 0.3);
    }
  }
  shakeOffset() {
    const t2 = this.trauma * this.trauma;
    const t = this.time;
    return {
      x: t2 * (Math.sin(t * 47.3) * 0.5 + Math.sin(t * 23.7) * 0.3) * 0.35,
      z: t2 * (Math.sin(t * 39.1) * 0.5 + Math.sin(t * 29.3) * 0.3) * 0.35,
    };
  }
  // Scale squash & stretch kalkun (luas ~konstan: 1.3/0.7), berakhir TEPAT 1.0.
  squashScale(dt) {
    if (!this.squash) return { x: 1, y: 1, z: 1 };
    this.squash.t += dt;
    const u = this.squash.t / this.squash.dur;
    if (u >= 1) { this.squash = null; return { x: 1, y: 1, z: 1 }; }
    const k = easeOutBack(u);
    const s = 1 + 0.3 * Math.sin(u * Math.PI) * (1 - u);
    void k;
    return { x: 1 / Math.sqrt(s), y: s, z: 1 / Math.sqrt(s) };
  }
  get frozen() { return this.hitStop > 0; }
  get zoom() { return 1 - this.zoomKick * 0.12; }
}
