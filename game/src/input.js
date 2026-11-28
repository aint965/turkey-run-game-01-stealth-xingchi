// Kabur dari Dapur — input: aksi bernama (bukan tombol mentah), buffer edge.
//
// Gameplay membaca AKSI, bukan tombol: gerak (axis), lari (hold), jeda (edge),
// konfirmasi (edge). Edge (just-pressed) untuk aksi diskrit, hold untuk kontinu.
// Buffer aksi ~0.15 dtk waktu game; consume menghapus; mati/jeda membersihkan.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
const SPRINT_KEYS = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);

export function createInput() {
  const held = new Set();
  const edgeQueue = [];
  let buffer = { action: null, t: 0 };

  function onKey(e, down) {
    if (MOVE_KEYS[e.code] || SPRINT_KEYS.has(e.code) ||
        CONFIRM_KEYS.has(e.code) || PAUSE_KEYS.has(e.code)) {
      e.preventDefault();
    }
    if (down) {
      if (!held.has(e.code)) {
        if (CONFIRM_KEYS.has(e.code)) edgeQueue.push(ACTION_CONFIRM);
        if (PAUSE_KEYS.has(e.code)) edgeQueue.push(ACTION_PAUSE);
      }
      held.add(e.code);
    } else {
      held.delete(e.code);
    }
  }
  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => held.clear());

  return {
    // Axis gerak ternormalisasi dari tombol yang ditahan.
    axis() {
      let x = 0, z = 0;
      for (const code of held) {
        const d = MOVE_KEYS[code];
        if (d) { x += d[0]; z += d[1]; }
      }
      const len = Math.hypot(x, z);
      if (len > 1) { x /= len; z /= len; }
      return { x, z, active: len > 0 };
    },
    sprinting() {
      for (const code of held) if (SPRINT_KEYS.has(code)) return true;
      return false;
    },
    // Ambil edge sekali (buffer 0.15 dtk, consume menghapus).
    takeEdge(action) {
      const i = edgeQueue.indexOf(action);
      if (i >= 0) { edgeQueue.splice(i, 1); return true; }
      if (buffer.action === action && buffer.t > 0) {
        buffer.action = null;
        return true;
      }
      return false;
    },
    // Dipanggil tiap step sim: turunkan timer buffer, isi dari antrean.
    update(dt) {
      if (buffer.t > 0) buffer.t -= dt;
      if (!buffer.action && edgeQueue.length) {
        buffer = { action: edgeQueue.shift(), t: 0.15 };
      }
    },
    clear() { edgeQueue.length = 0; buffer = { action: null, t: 0 }; },
    // Untuk bot/driver: set tombol secara sintetis.
    setVirtual(code, down) { onKey({ code, preventDefault() {} }, down); },
    releaseAll() { held.clear(); },
  };
}
