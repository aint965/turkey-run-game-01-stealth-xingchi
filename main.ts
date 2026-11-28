// Kabur dari Dapur — hand-in program (Node 22, standard library only).
//
// The game is plain static files in game/ next to this file: index.html opens
// in a browser on desktop and plays offline, with no network request. This
// program copies game/ and screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR outside the grader, /output inside it) and writes
// /output/dossier.json with buildDossier from the vendored make.fun library,
// exactly as the scorer rebuilds it. It writes the same bytes every run: it
// copies files as they are and never stamps a time, a random value, or
// anything else that changes between runs.
//
// Why emptyDir instead of rmSync on the output directory: in the grader,
// /output is a mount point. Removing the directory itself throws
// "Device or resource busy" and the whole run fails (exit 1). So this program
// only ever deletes the directory's CONTENTS, one entry at a time, and never
// the directory itself.
//
// Run it from this directory with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The repository root is the directory this file lives in.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Delete only the CONTENTS of a directory, never the directory itself:
// safe on mount points (the grader's /output) and on ordinary folders alike.
function emptyDir(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    rmSync(full, { recursive: true, force: true });
  }
}

function handIn() {
  // Start from a clean output directory so a stale file from an earlier run
  // can never leak into the submission — without removing the directory.
  mkdirSync(outputDir, { recursive: true });
  emptyDir(outputDir);

  const gameSrc = join(repoRoot, 'game');
  const shotsSrc = join(repoRoot, 'screenshots');
  if (!existsSync(gameSrc)) {
    throw new Error('game/ is missing next to main.ts');
  }
  cpSync(gameSrc, join(outputDir, 'game'), { recursive: true });
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, join(outputDir, 'screenshots'), { recursive: true });
  }

  // The scorer's own caps (from the kit's reference/gate.json): the text
  // cap shapes the dossier's bytes; the other three refuse an entry the
  // scorer would refuse — more than 4 screenshots or one over 256 KiB,
  // more than 993 files and directories in game/, or game/ over 48 MiB.
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);

  // Verifikasi hasil serahan sebelum mengaku selesai: entry yang diam-diam
  // kehilangan index.html atau dossier rusak lebih buruk daripada gagal keras.
  const mustExist = [
    join(outputDir, 'game', 'index.html'),
    join(outputDir, 'dossier.json'),
  ];
  for (const f of mustExist) {
    if (!existsSync(f) || statSync(f).size === 0) {
      throw new Error(`hand-in incomplete: ${f} is missing or empty`);
    }
  }
  // dossier berupa byte (Uint8Array) — baca ulang dari disk sebagai teks.
  JSON.parse(readFileSync(join(outputDir, 'dossier.json'), 'utf8'));
  const shots = existsSync(join(outputDir, 'screenshots'))
    ? readdirSync(join(outputDir, 'screenshots')).filter((f) => /\.(jpe?g|png)$/i.test(f))
    : [];
  if (shots.length !== 4) {
    throw new Error(`hand-in incomplete: expected 4 screenshots, found ${shots.length}`);
  }
  for (const s of shots) {
    if (statSync(join(outputDir, 'screenshots', s)).size > 262144) {
      throw new Error(`hand-in incomplete: screenshot ${s} is over the 256 KiB cap`);
    }
  }

  // Small receipt on stdout (the grader ignores it; a human run can see it).
  const gameBytes = gameSize(join(outputDir, 'game'));
  console.log(`handed in game/ (${gameBytes} bytes) + screenshots/ + dossier.json (${dossier.length} bytes)`);
}

function gameSize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    total += st.isDirectory() ? gameSize(full) : st.size;
  }
  return total;
}

handIn();
