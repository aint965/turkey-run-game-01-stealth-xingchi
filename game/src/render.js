// Kabur dari Dapur — render: Three.js r160, cahaya + bayangan + aset Blender.
//
// Cahaya (disiplin threejs-materials-lighting): hemisphere fill + SATU directional
// key intensitas ~2-3; bayangan di 3 tempat (renderer.shadowMap + light.castShadow
// + mesh cast/receive); shadow camera mengikuti pemain, map 2048, bias kecil
// negatif + normalBias; ACES tone mapping sekali.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.min.js';
import { PROPS, FEATHERS, CORN, MAP_W, MAP_H, OVEN, BACK_DOOR } from './level.js';

const ZONE_FLOOR = {
  yard: { color: 0x4d7031, x0: 0, x1: 14 },
  barn: { color: 0x6e4f2a, x0: 14, x1: 29 },
  kitchen: { color: 0x9a8468, x0: 29, x1: 44 },
};

// Tekstur lantai prosedural (canvas, deterministik — PRNG seed tetap) supaya
// lantai tidak lagi hamparan warna datar. Visual saja, sim tidak tersentuh.
function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function floorTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const rnd = seededRand(kind === 'barn' ? 11 : kind === 'kitchen' ? 23 : 37);
  if (kind === 'barn') {
    // Papan kayu: baris horizontal, variasi terang per papan + celah gelap.
    g.fillStyle = '#6e4f2a'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      const v = 0.85 + rnd() * 0.3;
      g.fillStyle = `rgb(${Math.round(110 * v)},${Math.round(79 * v)},${Math.round(42 * v)})`;
      g.fillRect(0, y, 256, 30);
      g.fillStyle = 'rgba(30,18,8,0.85)';
      g.fillRect(0, y + 30, 256, 2);
      const jx = Math.floor(rnd() * 256);
      g.fillRect(jx, y, 2, 30);
      if (rnd() < 0.5) {
        g.fillStyle = 'rgba(40,24,10,0.5)';
        g.beginPath();
        g.ellipse(40 + rnd() * 176, y + 15, 5, 3, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (kind === 'kitchen') {
    // Ubin: kotak + garis nat.
    g.fillStyle = '#9a8468'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const v = 0.9 + rnd() * 0.2;
        g.fillStyle = `rgb(${Math.round(154 * v)},${Math.round(132 * v)},${Math.round(104 * v)})`;
        g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      }
    }
    g.strokeStyle = 'rgba(70,54,34,0.8)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke();
    }
  } else {
    // Rumput: bintik gelap-terang.
    g.fillStyle = '#4d7031'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const v = 0.75 + rnd() * 0.5;
      g.fillStyle = `rgb(${Math.round(77 * v)},${Math.round(112 * v)},${Math.round(49 * v)})`;
      g.fillRect(Math.floor(rnd() * 256), Math.floor(rnd() * 256), 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(kind === 'barn' ? 3 : kind === 'kitchen' ? 5 : 6,
    kind === 'barn' ? 6 : kind === 'kitchen' ? 4 : 6);
  return tex;
}

// Dressing lantai (visual saja — TIDAK masuk collision/A*: jalur bot dan
// skor tidak berubah). Diletakkan di tepi zona (dekat dinding utara/selatan,
// jauh dari koridor bot: pintu z=15, bulu, dan garis A* antar-objektif),
// tidak menutupi jagung/bulu emas, tidak mengubah cover yang sudah ada.
// Ronde 4: 'hay'/'straw' (jerami) DIHAPUS — diganti perabot nyata; PLUS
// dressing baru supaya lantai lumbung/dapur tidak kosong (keputusan user):
// dapur: rak piring, panci, keranjang sayur, toples, meja kecil + kursi;
// lumbung: karung, peti, hamparan jerami kering DATAR (bukan gundukan,
// bukan cover), perkakas tani; halaman: pot tanaman, tumpukan kayu.
// Semua prop tegak/berdiri (sisi samping + bayangan jatuh terlihat).
const DRESSING = [
  // Halaman — sudut + tepi.
  { x: 2, z: 3, kind: 'woodpile', s: 1 }, { x: 12, z: 3, kind: 'plantpot', s: 1 },
  { x: 7, z: 3, kind: 'barrel', s: 1 },
  { x: 2, z: 27, kind: 'sack', s: 1 }, { x: 12, z: 27, kind: 'crate', s: 1 },
  // Lumbung — tepi utara/selatan.
  { x: 16, z: 3.5, kind: 'chest', s: 0.8 }, { x: 20, z: 4, kind: 'crate', s: 1 },
  { x: 27, z: 3.5, kind: 'sack', s: 1 }, { x: 15.5, z: 27, kind: 'chest', s: 0.8 },
  { x: 21, z: 26.5, kind: 'crate', s: 1 }, { x: 27.5, z: 27, kind: 'sack', s: 1 },
  { x: 15, z: 20, kind: 'strawpatch', s: 1 },
  { x: 24, z: 1.2, kind: 'tools', s: 1 },
  { x: 26, z: 26, kind: 'strawpatch', s: 1 },
  // Dapur — tepi utara/selatan.
  { x: 31, z: 27, kind: 'sack', s: 1 }, { x: 35, z: 27.5, kind: 'crate', s: 1 },
  { x: 40, z: 27, kind: 'barrel', s: 1 },
  { x: 31, z: 3.5, kind: 'rack', s: 1 }, { x: 33, z: 3.5, kind: 'jar', s: 1 },
  { x: 38, z: 4, kind: 'pan', s: 1 }, { x: 40, z: 4, kind: 'basket', s: 1 },
  { x: 42, z: 4, kind: 'plantpot', s: 1 },
  { x: 36.5, z: 26.5, kind: 'table', s: 0.7 }, { x: 36.5, z: 25.2, kind: 'chair', s: 1 },
];

// Opasitas dasar tepi cone per state Bram (isi cone sengaja tipis sekarang).
const CONE_EDGE_BASE = { patrol: 0.35, suspicious: 0.5, search: 0.5, chase: 0.85 };

export class WorldRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1020); // malam
    this.scene.fog = new THREE.Fog(0x0b1020, 30, 55);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);
    this.loader = new GLTFLoader();
    this.models = {};
    this.renderMs = [];
    this.featherMeshes = [];
    this.cornMeshes = [];
    this.knifeMesh = null;
    this.knifeInHand = false;
    this.doorGroup = null;
    this.doorOpen = 0;
    this.time = 0;
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  async loadAssets() {
    // Ronde 4: 'haystack' DIHAPUS (jerami diganti perabot) — diganti
    // 'chest', 'cabinet', 'cart', 'sack'. Semua prop kini melempar
    // bayangan (isyarat tegak: bayangan jatuh menunjukkan tinggi).
    const names = ['turkey', 'farmer', 'fence', 'table', 'oven',
      'knife', 'corn', 'pumpkin', 'barrel', 'door',
      'chest', 'cabinet', 'cart', 'sack'];
    const loaded = await Promise.all(names.map((n) =>
      this.loader.loadAsync(`./assets/${n}.glb`).then((g) => [n, g.scene])));
    for (const [n, scene] of loaded) {
      scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.models[n] = scene;
    }
  }

  build() {
    const S = this.scene;
    // Hemisphere fill + SATU directional key.
    S.add(new THREE.HemisphereLight(0xffe6b3, 0x4a3421, 0.60));
    const sun = new THREE.DirectionalLight(0xffd9a0, 2.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    S.add(sun);
    S.add(sun.target);
    this.sun = sun;
    // Cahaya bulan: directional dingin redup TANPA bayangan — mengangkat
    // area yang tidak tersentuh matahari (halaman kiri paling gelap),
    // suasana tetap malam (biru dingin, bukan siang). Ronde 3: 0,7 -> 0,95
    // (halaman kiri tetap zona paling redup, mean ~25).
    const moon = new THREE.DirectionalLight(0x9db8ff, 0.95);
    moon.position.set(-14, 26, -12);
    moon.target.position.set(14, 0, 15);
    S.add(moon);
    S.add(moon.target);
    // Lampu pagar halaman: dua titik hangat redup di pagar — halaman kiri
    // terbaca (kalkun, jagung, tempat sembunyi) tanpa mengubah malam.
    // Ronde 3: lampu ketiga di (4,5, 15) — strip paling kiri (x 0-5) adalah
    // area tergelap yang tersisa; lampu ini mengangkatnya tanpa siang.
    for (const [lx, lz] of [[8, 14], [11, 8], [4.5, 15]]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.06, 1.3, 8),
        new THREE.MeshStandardMaterial({ color: 0x2e2012, roughness: 0.9 }),
      );
      post.position.set(lx, 0.65, lz);
      post.castShadow = true;
      S.add(post);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xffc46b, emissive: 0xff9a2e, emissiveIntensity: 2.2,
        }),
      );
      bulb.position.set(lx, 1.35, lz);
      S.add(bulb);
      const lampLight = new THREE.PointLight(0xffb347, 3.5, 8, 1.8);
      lampLight.position.set(lx, 1.35, lz);
      S.add(lampLight);
    }
    // Lantai per zona (tekstur prosedural, bukan warna datar).
    for (const [kind, z] of Object.entries(ZONE_FLOOR)) {
      const w = z.x1 - z.x0;
      const geo = new THREE.PlaneGeometry(w, MAP_H);
      const mat = new THREE.MeshStandardMaterial({
        color: z.color, roughness: 0.95, map: floorTexture(kind),
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((z.x0 + z.x1) / 2, 0, MAP_H / 2);
      m.receiveShadow = true;
      S.add(m);
    }
    // Tanah luar rumah (gelap malam) — menutup void hitam di luar dinding.
    // Ronde 3: 0x16260f -> 0x1d3018. Ronde 4: 0x1d3018 -> 0x30492e — sudut
    // dapur/akhir di luar peta masih terbaca hitam pekat di shot; lebih
    // terang lagi, tetap malam (hijau gelap, bukan siang).
    // Ronde 4 lanjutan: 0x30492e -> 0x3d5c3a — sisi kanan shot akhir masih
    // terbaca hitam pekat menembus overlay layar menang 0,72.
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 100),
      new THREE.MeshStandardMaterial({ color: 0x3d5c3a, roughness: 1 }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(MAP_W / 2, -0.02, MAP_H / 2);
    S.add(outer);
    // Dinding luar + pemisah zona (kayu gelap, tinggi 2.2 m).
    // Ronde 4: warna 0x3a2a18 -> 0x54402a — sisi tembok yang membelakangi
    // matahari terbaca seperti lubang hitam di shot; kayu lebih terang
    // mengangkat sisi bayangan tanpa mengubah malam. Plus "beam cap":
    // balok tipis di puncak tiap tembok dengan emissive hangat redup —
    // tepi atas tembok menangkap cahaya dan memecah siluet hitamnya.
    // Ronde 4 lanjutan: muka atas kini terang, tapi sisi yang membelakangi
    // bulan tetap pita nyaris-hitam di crop 2x (muka vertikal hanya dapat
    // 50% hemisphere). Emissive sangat redup (0x2a1c0e) sebagai lantai
    // kecerahan: sisi bayangan terbaca cokelat gelap, bukan hitam pekat.
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x54402a, roughness: 0.9,
      emissive: 0x2a1c0e, emissiveIntensity: 1,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x6b4a26, roughness: 0.85,
      emissive: 0xff8c2e, emissiveIntensity: 0.35,
    });
    const wall = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), wallMat);
      m.position.set(x, 1.1, z);
      m.castShadow = true;
      m.receiveShadow = true;
      S.add(m);
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.06, 0.08, d + 0.06), capMat);
      cap.position.set(x, 2.24, z);
      cap.receiveShadow = true;
      S.add(cap);
    };
    wall(MAP_W / 2, 0.25, MAP_W, 0.5);
    wall(MAP_W / 2, MAP_H - 0.25, MAP_W, 0.5);
    wall(0.25, MAP_H / 2, 0.5, MAP_H);
    wall(MAP_W - 0.25, 7, 0.5, 13.5);
    wall(MAP_W - 0.25, 23, 0.5, 13.5);
    wall(14, 7, 1, 13.5);
    wall(14, 23, 1, 13.5);
    wall(29, 7, 1, 13.5);
    wall(29, 23, 1, 13.5);
    // Props dari Blender.
    for (const p of PROPS) {
      const src = this.models[p.model];
      if (!src) continue;
      const g = src.clone(true);
      g.position.set(p.x, 0, p.z);
      if (p.rotY) g.rotation.y = p.rotY;
      if (p.model === 'knife') {
        this.knifeMesh = g; this.knifeHome = { x: p.x, y: 0.81, z: p.z };
        g.position.y = 0.81; // di atas meja dapur (alas baru 0,80), bukan di lantai
      }
      if (p.model === 'door') {
        this.doorGroup = g;
        // Bingkai emas di lantai depan pintu — pintu belakang gampang dikenali.
        const frameMat = new THREE.MeshBasicMaterial({ color: 0xffc93e });
        const frame = new THREE.Group();
        const bar = (w, d, x, z) => {
          const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), frameMat);
          b.position.set(x, 0.02, z);
          frame.add(b);
        };
        bar(1.7, 0.12, 0, -0.6); bar(1.7, 0.12, 0, 0.6);
        bar(0.12, 1.3, -0.8, 0); bar(0.12, 1.3, 0.8, 0);
        frame.position.set(BACK_DOOR.x - 0.9, 0, BACK_DOOR.z);
        frame.visible = false;
        S.add(frame);
        this.doorFrame = frame;
      }
      S.add(g);
    }
    // Karpet dapur — memecah lantai kosong di depan pintu belakang.
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 3.5),
      new THREE.MeshStandardMaterial({ color: 0x6e2b26, roughness: 1 }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(37, 0.015, 15);
    rug.receiveShadow = true;
    S.add(rug);
    // Dressing lantai (visual saja — tidak masuk collision/A*).
    // GLB: barrel/chest/table (clone dari model). Prosedural: crate/sack/
    // pot + jenis baru ronde 4 (rack/pan/basket/jar/chair/tools/plantpot/
    // woodpile/strawpatch). Semua tegak/berdiri + melempar bayangan.
    const woodDress = new THREE.MeshStandardMaterial({ color: 0x6b4a26, roughness: 0.9 });
    const sackDress = new THREE.MeshStandardMaterial({ color: 0x8a6f45, roughness: 1 });
    const ironDress = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.5, metalness: 0.7 });
    const std = (color, rough = 0.9, metal = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    const mkBox = (w, h, d, material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      return m;
    };
    const mkCyl = (r, h, material, x = 0, y = 0, z = 0, seg = 12) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), material);
      m.position.set(x, y, z);
      return m;
    };
    for (const d of DRESSING) {
      let m = null;
      if (d.kind === 'barrel' || d.kind === 'chest' || d.kind === 'table') {
        m = this.models[d.kind].clone(true);
      } else if (d.kind === 'crate') {
        m = mkBox(0.7, 0.7, 0.7, woodDress, 0, 0.35, 0);
      } else if (d.kind === 'sack') {
        m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), sackDress);
        m.scale.set(1, 0.62, 1);
      } else if (d.kind === 'pot') {
        m = mkCyl(0.26, 0.36, ironDress, 0, 0.18, 0);
      } else if (d.kind === 'strawpatch') {
        // Hamparan jerami kering DATAR di lantai (bukan gundukan, bukan
        // cover): elips tipis + beberapa bilah rebah — dekorasi lantai.
        m = new THREE.Group();
        const patch = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16),
          std(0xa8874f, 1));
        patch.rotation.x = -Math.PI / 2;
        patch.position.y = 0.02;
        m.add(patch);
        for (let i = 0; i < 4; i++) {
          const blade = mkBox(0.4, 0.012, 0.03, std(0xc9a227, 1),
            (i - 1.5) * 0.18, 0.03, (i % 2 ? 0.12 : -0.12));
          blade.rotation.y = i * 0.7;
          m.add(blade);
        }
      } else if (d.kind === 'rack') {
        // Rak piring: ambalan + piring berdiri tegak di atasnya.
        m = new THREE.Group();
        m.add(mkBox(0.9, 0.05, 0.3, woodDress, 0, 0.5, 0));
        m.add(mkBox(0.05, 0.5, 0.3, woodDress, -0.43, 0.25, 0));
        m.add(mkBox(0.05, 0.5, 0.3, woodDress, 0.43, 0.25, 0));
        for (let i = 0; i < 4; i++) {
          m.add(mkBox(0.02, 0.2, 0.18, std(0xe8e0cc, 0.6), -0.3 + i * 0.2, 0.62, 0));
        }
        m.add(mkCyl(0.09, 0.12, std(0x8a5a2e, 0.8), 0.3, 0.58, 0));
      } else if (d.kind === 'pan') {
        // Panci di lantai: badan + gagang.
        m = new THREE.Group();
        m.add(mkCyl(0.22, 0.18, ironDress, 0, 0.09, 0));
        m.add(mkBox(0.25, 0.03, 0.04, ironDress, 0.32, 0.12, 0));
      } else if (d.kind === 'basket') {
        // Keranjang sayur: anyaman + 3 sayur bulat di atasnya.
        m = new THREE.Group();
        m.add(mkCyl(0.28, 0.25, std(0x7a5a30, 0.95), 0, 0.125, 0));
        m.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), std(0xd06018, 0.7)));
        m.children[1].position.set(-0.1, 0.28, 0.05);
        m.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), std(0x4d8a2a, 0.8)));
        m.children[2].position.set(0.1, 0.28, -0.05);
        m.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), std(0xc03030, 0.7)));
        m.children[3].position.set(0.02, 0.28, 0.12);
      } else if (d.kind === 'jar') {
        // Toples: badan kaca-kecokelatan + tutup.
        m = new THREE.Group();
        m.add(mkCyl(0.10, 0.28, std(0x9a7a4a, 0.4), 0, 0.14, 0));
        m.add(mkCyl(0.11, 0.03, woodDress, 0, 0.29, 0));
      } else if (d.kind === 'chair') {
        // Kursi: dudukan + sandaran + 4 kaki.
        m = new THREE.Group();
        m.add(mkBox(0.45, 0.05, 0.45, woodDress, 0, 0.45, 0));
        m.add(mkBox(0.45, 0.5, 0.05, woodDress, 0, 0.72, -0.2));
        for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) {
          m.add(mkBox(0.04, 0.45, 0.04, woodDress, lx, 0.225, lz));
        }
      } else if (d.kind === 'tools') {
        // Perkakas tani bersandar di dinding utara: garpu + cangkul.
        m = new THREE.Group();
        const fork = mkBox(0.05, 1.4, 0.05, woodDress, 0, 0.7, 0);
        fork.rotation.x = 0.22;
        m.add(fork);
        for (let i = -1; i <= 1; i++) {
          const tine = mkBox(0.03, 0.25, 0.03, ironDress, i * 0.06, 1.45, 0.14);
          tine.rotation.x = 0.22;
          m.add(tine);
        }
        const hoe = mkBox(0.04, 1.2, 0.04, woodDress, 0.25, 0.6, 0);
        hoe.rotation.x = 0.22;
        hoe.rotation.z = -0.15;
        m.add(hoe);
      } else if (d.kind === 'plantpot') {
        // Pot tanaman: pot tanah liat + semak hijau.
        m = new THREE.Group();
        m.add(mkCyl(0.18, 0.30, std(0x9a5a30, 0.9), 0, 0.15, 0));
        m.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), std(0x3d7a26, 1)));
        m.children[1].position.set(0, 0.45, 0);
        m.children[1].scale.set(1, 0.85, 1);
      } else if (d.kind === 'woodpile') {
        // Tumpukan kayu bakar: 3 batang piramida.
        m = new THREE.Group();
        for (const [wx, wy, wz] of [[-0.25, 0.09, 0], [0.25, 0.09, 0], [0, 0.25, 0]]) {
          const log = mkCyl(0.09, 0.9, woodDress, wx, wy, wz);
          log.rotation.z = Math.PI / 2;
          m.add(log);
        }
      }
      if (!m) continue;
      m.position.x = d.x;
      m.position.z = d.z;
      m.rotation.y = (d.x * 7.3 + d.z * 3.1) % Math.PI;
      m.scale.multiplyScalar(d.s);
      m.castShadow = true;
      m.receiveShadow = true;
      S.add(m);
    }
    // Oven: pijar oranye + cahaya api.
    const ovenLight = new THREE.PointLight(0xff6a1a, 12, 9, 1.6);
    ovenLight.position.set(OVEN.x, 1.2, OVEN.z + 1.2);
    S.add(ovenLight);
    this.ovenLight = ovenLight;
    const glowGeo = new THREE.CircleGeometry(1.2, 24);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1a, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(OVEN.x, 0.06, OVEN.z + 2.2);
    S.add(glow);
    this.ovenGlow = glow;
    // Bulu emas: kerucut emas + cahaya kecil, berputar + mengambang.
    const featherMat = new THREE.MeshStandardMaterial({
      color: 0xffc93e, metalness: 0.9, roughness: 0.25,
      emissive: 0x664400, emissiveIntensity: 0.6,
    });
    for (const f of FEATHERS) {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 8), featherMat);
      cone.rotation.x = Math.PI / 3;
      cone.position.y = 0.9;
      cone.castShadow = true;
      const halo = new THREE.PointLight(0xffc93e, 3, 4, 1.8);
      halo.position.y = 1;
      g.add(cone);
      g.add(halo);
      g.position.set(f.x, 0, f.z);
      S.add(g);
      this.featherMeshes.push(g);
    }
    // Jagung: model Blender, mengambang pelan.
    for (const c of CORN) {
      const g = this.models.corn.clone(true);
      g.position.set(c.x, 0.15, c.z);
      g.scale.setScalar(1.6);
      S.add(g);
      this.cornMeshes.push(g);
    }
    // Kalkun + Bram (grup; model ditempel di sini).
    this.turkeyGroup = new THREE.Group();
    this.turkeyGroup.add(this.models.turkey.clone(true));
    S.add(this.turkeyGroup);
    // Cincin emas di bawah kalkun — pemain selalu mudah ditemukan dari atas.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.58, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffc93e, transparent: true, opacity: 0.75,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    ring.renderOrder = 3;
    S.add(ring);
    this.playerRing = ring;
    // Cincin bahaya di bawah Bram — petani mudah ditemukan saat mengejar
    // (merah) atau curiga/menggeledah (oranye); sembunyi saat patroli.
    const bring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.64, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff3b2e, transparent: true, opacity: 0.85,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    bring.rotation.x = -Math.PI / 2;
    bring.position.y = 0.04;
    bring.renderOrder = 3;
    bring.visible = false;
    S.add(bring);
    this.bramRing = bring;
    // Jejak kaki Bram: 16 cap kaki yang muncul saat melangkah lalu memudar
    // (posisi + waktu lahir dari SIM — deterministik; render hanya menampilkan).
    // Ronde 3: LEBIH BESAR (r 0,11 -> 0,16), LEBIH TERANG (0x8a6a42 ->
    // 0xa8874f) dan opasitas 0,75 — di crop 2x jejak ronde 2 praktis tak
    // terlihat (kecil + pudar di lantai gelap). SIM tidak berubah: posisi,
    // umur 2,5 dtk, dan jumlah jejak tetap dari bramAnim.
    this.printPool = [];
    const printGeo = new THREE.CircleGeometry(0.16, 10);
    printGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const pm = new THREE.Mesh(printGeo, new THREE.MeshBasicMaterial({
        color: 0xa8874f, transparent: true, opacity: 0, depthWrite: false,
      }));
      pm.scale.set(1, 1, 1.7);
      pm.position.y = 0.03;
      pm.renderOrder = 1;
      pm.visible = false;
      S.add(pm);
      this.printPool.push(pm);
    }
    this.farmerGroup = new THREE.Group();
    const farmerModel = this.models.farmer.clone(true);
    this.farmerGroup.add(farmerModel);
    S.add(this.farmerGroup);
    // Lentera Bram: gagang ayun (pivot di tangan kanan) — lentera + cahaya
    // berayun seperti pendulum saat Bram berjalan, jadi geraknya terbaca
    // dari kamera atas (bukan diam seperti tidur).
    // Ronde 4: pivot (0,38, 1,02, 0,34) -> (0,42, 1,30, 0,30) — model
    // petani dibangun ulang dengan lengan terangkat: tangan + lentera kini
    // setinggi dada, terangkat jelas dari badan.
    this.lanternPivot = new THREE.Group();
    this.lanternPivot.position.set(0.42, 1.30, 0.30);
    const lanternParts = [];
    farmerModel.traverse((o) => {
      if (o.isMesh && o.name.startsWith('lantern_')) lanternParts.push(o);
    });
    for (const part of lanternParts) this.lanternPivot.attach(part);
    if (lanternParts.length !== 3) {
      console.warn('[render] lantern parts found:', lanternParts.length);
    }
    this.farmerGroup.add(this.lanternPivot);
    // Lentera Bram: cahaya hangat yang mengikuti petani.
    // Ronde 4: offset lokal (0,-0,16,0) -> (0,-0,08,0) — kaca lentera kini
    // di y 1,22, pivot di 1,30.
    const lamp = new THREE.PointLight(0xffb347, 14, 12, 1.7);
    lamp.position.set(0, -0.08, 0);
    this.lanternPivot.add(lamp);
    this.lamp = lamp;
    // Cone penglihatan lentera: kipas tembus pandang di lantai.
    this.coneMesh = this.makeConeMesh(0xffd23e, 0.28);
    S.add(this.coneMesh);
    // Tepi cone: dua strip tepi + busur ujung, satu material bersama
    // (warnanya mengikuti state Bram). Isi cone sengaja tipis; bahaya
    // dibaca dari tepi yang jelas + denyut saat mengejar.
    this.coneEdgeMat = new THREE.MeshBasicMaterial({
      color: 0xffd23e, transparent: true, opacity: 0.35,
      depthWrite: false, side: THREE.DoubleSide,
    });
    this.coneEdgeGroup = new THREE.Group();
    this.coneMesh.add(this.coneEdgeGroup);
    this.coneMode = 'patrol';
    this.coneEdgeBase = 0.35;
    this.coneRange = null;
    this.coneHalf = null;
    // Flash fullscreen untuk feedback (plane menempel kamera).
    this.flashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthTest: false,
      }),
    );
    this.flashMesh.position.z = -0.5;
    this.flashMesh.renderOrder = 999;
    this.camera.add(this.flashMesh);
    S.add(this.camera);
  }

  makeConeMesh(color, opacity) {
    const shape = new THREE.Shape();
    const R = 10, HALF = 1.05, SEG = 24;
    shape.moveTo(0, 0);
    for (let i = 0; i <= SEG; i++) {
      const a = -HALF + (2 * HALF * i) / SEG;
      // Bentuk (sin a, -cos a): setelah rotateX(-90°) kipas menunjuk +Z,
      // searah hadap model (facing = atan2(dx, dz)).
      shape.lineTo(Math.sin(a) * R, -Math.cos(a) * R);
    }
    shape.lineTo(0, 0);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
      side: THREE.DoubleSide,
    }));
    mesh.position.y = 0.05;
    mesh.renderOrder = 2;
    return mesh;
  }

  setCone(range, halfAngle, color, opacity, mode) {
    // Warna/isi/mode berubah tiap frame (murah); geometri + tepi hanya
    // dibangun ulang saat jangkauan/sudut berubah (ganti zona).
    // Ronde 3: cone DIGAMBAR 12% lebih ramping dari sudut deteksi SIM
    // (faktor visual 0,88). Ronde 4: 0,88 -> 0,80 — cone kejar masih
    // menutupi sebagian lantai dapur di shot; ramping lagi, tetap terbaca
    // jelas sebagai bahaya (tepi + denyut + cincin bahaya). Deteksi di
    // ai.js TIDAK berubah: logika AI, jalur bot dan skor tidak tersentuh.
    const vHalf = halfAngle * 0.80;
    this.coneMesh.material.color.setHex(color);
    this.coneMesh.material.opacity = opacity;
    this.coneEdgeMat.color.setHex(color);
    if (mode) {
      this.coneMode = mode;
      this.coneEdgeBase = CONE_EDGE_BASE[mode] ?? 0.35;
    }
    if (range === this.coneRange && halfAngle === this.coneHalf) return;
    this.coneRange = range;
    this.coneHalf = halfAngle;
    const shape = new THREE.Shape();
    const SEG = 24;
    shape.moveTo(0, 0);
    for (let i = 0; i <= SEG; i++) {
      const a = -vHalf + (2 * vHalf * i) / SEG;
      shape.lineTo(Math.sin(a) * range, -Math.cos(a) * range);
    }
    shape.lineTo(0, 0);
    this.coneMesh.geometry.dispose();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    this.coneMesh.geometry = geo;
    this.buildConeEdges(range, vHalf);
  }

  // Dua strip tepi + busur ujung cone, dalam ruang lokal cone
  // (apex di origin, +Z searah hadap; coneMesh diputar rotation.y = facing).
  buildConeEdges(range, halfAngle) {
    while (this.coneEdgeGroup.children.length) {
      const ch = this.coneEdgeGroup.children.pop();
      ch.geometry.dispose();
    }
    const w = 0.16;
    const y = 0.015;
    const mkQuad = (a) => {
      const dx = Math.sin(a), dz = Math.cos(a);
      const px = Math.cos(a), pz = -Math.sin(a);
      const v = new Float32Array([
        px * w / 2, y, pz * w / 2,
        -px * w / 2, y, -pz * w / 2,
        dx * range - px * w / 2, y, dz * range - pz * w / 2,
        dx * range + px * w / 2, y, dz * range + pz * w / 2,
      ]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, this.coneEdgeMat);
      m.renderOrder = 4;
      return m;
    };
    this.coneEdgeGroup.add(mkQuad(-halfAngle));
    this.coneEdgeGroup.add(mkQuad(halfAngle));
    // Busur ujung: RingGeometry (x,y) -> rotateX(-90°) jadi (x,0,-y);
    // butuh (r sin a, 0, r cos a) => sudut theta = a - PI/2.
    const arcGeo = new THREE.RingGeometry(range - 0.3, range, 28, 1,
      -halfAngle - Math.PI / 2, 2 * halfAngle);
    arcGeo.rotateX(-Math.PI / 2);
    const arc = new THREE.Mesh(arcGeo, this.coneEdgeMat);
    arc.position.y = y;
    arc.renderOrder = 4;
    this.coneEdgeGroup.add(arc);
  }

  // Pindahkan pisau dari meja ke tangan Bram (saat mengejar di dapur).
  grabKnife() {
    if (!this.knifeMesh || this.knifeInHand) return;
    this.knifeInHand = true;
    this.scene.remove(this.knifeMesh);
    this.knifeMesh.position.set(0.38, 1.0, 0.4);
    this.knifeMesh.rotation.set(0.6, 0, 0);
    this.knifeMesh.scale.setScalar(1.4);
    this.farmerGroup.add(this.knifeMesh);
  }
  resetKnife() {
    if (!this.knifeMesh || !this.knifeInHand) return;
    this.knifeInHand = false;
    this.farmerGroup.remove(this.knifeMesh);
    // Ronde 4: dulu y=0 (pisau jatuh ke lantai bawah meja setelah reset) —
    // kembali ke atas meja (knifeHome.y).
    this.knifeMesh.position.set(this.knifeHome.x, this.knifeHome.y, this.knifeHome.z);
    this.knifeMesh.rotation.set(0, 0, 0);
    this.knifeMesh.scale.setScalar(1);
    this.scene.add(this.knifeMesh);
  }

  update(dt, state) {
    this.time += dt;
    const t = this.time;
    // Bulu emas berputar + mengambang; jagung berputar pelan.
    this.featherMeshes.forEach((g, i) => {
      if (!g.visible) return;
      g.rotation.y = t * 1.2 + i;
      g.position.y = 0.15 + Math.sin(t * 2 + i * 2) * 0.1;
    });
    this.cornMeshes.forEach((g, i) => {
      if (!g.visible) return;
      g.rotation.y = t * 0.8 + i;
      g.position.y = 0.15 + Math.sin(t * 1.6 + i) * 0.06;
    });
    // Api oven berdenyut; lentera berkedip halus.
    const flick = 0.85 + 0.15 * Math.sin(t * 9.3) * Math.sin(t * 5.1);
    this.ovenLight.intensity = 12 * flick;
    this.ovenGlow.material.opacity = 0.10 + 0.04 * flick;
    this.lamp.intensity = 14 * (0.92 + 0.08 * Math.sin(t * 7.7));
    // Denyut tepi cone saat kejar (bahaya terasa, isi tetap tipis).
    if (this.coneEdgeMat) {
      const pulse = this.coneMode === 'chase' ? 0.75 + 0.25 * Math.sin(t * 6) : 1;
      this.coneEdgeMat.opacity = this.coneEdgeBase * pulse;
    }
    // Jejak kaki Bram: tampilkan dari data SIM (posisi + waktu lahir).
    if (state && state.bramPrints && state.time !== undefined) {
      const tNow = state.time;
      for (let i = 0; i < this.printPool.length; i++) {
        const pm = this.printPool[i];
        const pr = state.bramPrints[i];
        if (!pr) { pm.visible = false; continue; }
        const age = tNow - pr.born;
        if (age < 0 || age > 2.5) { pm.visible = false; continue; }
        pm.visible = true;
        pm.position.x = pr.x;
        pm.position.z = pr.z;
        pm.rotation.y = pr.rot;
        pm.material.opacity = 0.75 * (1 - age / 2.5);
      }
    }
    // Matahari mengikuti pemain agar bayangan tetap di area main.
    if (state && state.turkey) {
      this.sun.position.set(state.turkey.x + 12, 22, state.turkey.z + 8);
      this.sun.target.position.set(state.turkey.x, 0, state.turkey.z);
      this.sun.target.updateMatrixWorld();
      this.playerRing.position.set(state.turkey.x, 0.04, state.turkey.z);
    }
    // Bingkai emas pintu muncul saat pintu terbuka.
    if (this.doorFrame) this.doorFrame.visible = !!(state && state.doorUnlocked);
    // Pintu belakang terbuka bertahap.
    if (this.doorGroup && this.doorOpen < 1 && state && state.doorUnlocked) {
      this.doorOpen = Math.min(1, this.doorOpen + dt * 0.8);
      this.doorGroup.rotation.y = -this.doorOpen * 1.8;
    }
  }

  render() {
    const t0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    const ms = performance.now() - t0;
    this.renderMs.push(ms);
    if (this.renderMs.length > 600) this.renderMs.shift();
  }
  renderStats() {
    if (!this.renderMs.length) return { avg: 0, p95: 0, n: 0 };
    const s = [...this.renderMs].sort((a, b) => a - b);
    const avg = s.reduce((a, b) => a + b, 0) / s.length;
    return { avg, p95: s[Math.floor(s.length * 0.95)], n: s.length };
  }
}
