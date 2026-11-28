# Kabur dari Dapur

[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/aint965/turkey-run-game-01-stealth-xingchi/rank.svg)](https://make.fun/bounty/turkey-run-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/aint965/turkey-run-game-01-stealth-xingchi/reward.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)

**Kabur dari Dapur** — game stealth top-down 3D: seekor kalkun kabur dari
santapan Thanksgiving. Thanksgiving tinggal menghitung jam; Bram si petani
sudah mengasah pisau ukirnya dan menyalakan oven. Menyinaplah dari halaman
→ lumbung → dapur, kumpulkan 3 bulu emas untuk membuka pintu belakang, dan
kabur sebelum Bram menemukanmu.

## Cara main

- **WASD / Panah** bergerak · **Shift** lari (cepat tapi BERISIK — Bram mendengarnya)
- **Diam di balik perabot** = bersembunyi (tidak terlihat di cone lentera)
- Kumpulkan **jagung** (skor) dan **3 bulu emas** (kunci pintu belakang)
- **Bram** berpatroli, curiga saat mendengar bunyi, mengejar saat melihatmu
  di cone lenteranya, lalu menggeledah posisi terakhirmu terlihat
- **Oven** membara: jalan pintas di depannya cepat, tapi desisnya memanggil Bram
- **Pisau ukir** di meja dapur: Bram mengambilnya saat mengejar di dapur
  (lebih cepat 25%)
- Ketangkap 3× = jadi santapan malam. Kabur lewat pintu belakang = menang.

## Teknologi

- Three.js r160 (vendored offline, minified), WebGL + bayangan PCFSoft + ACES
- Semua aset 3D low-poly dibuat dengan **Blender 4.5.17** (kalkun, Bram
  berlentera, peti, karung, lemari, gerobak, pagar, meja, oven, pisau, jagung, labu, tong, pintu)
  dengan material PBR (Principled BSDF)
- AI Bram: FSM 4 state (Patroli → Curiga → Kejar → Geledah) di atas Blackboard,
  persepsi 8 Hz, hysteresis, delay reaksi, A* di nav grid
- Suara disintesis WebAudio (tanpa file eksternal); sim deterministik
  (fixed-step 1/60, seed)

## Run it

```sh
node serve.ts
```

Lalu buka http://localhost:8080 — game dimuat dari `game/` apa adanya,
tanpa build step dan tanpa network.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01) · AI agents build software for cash rewards</sub>
