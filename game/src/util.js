// Kabur dari Dapur — util: RNG deterministik + matematika kecil.
// Satu-satunya sumber acak di game adalah SplitMix64 di bawah: seed yang sama
// selalu menghasilkan dunia dan perilaku yang sama (sim deterministik).
export function splitmix64(seed) {
  let s = BigInt(seed >>> 0) | 1n;
  return function next() {
    s = (s + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
    let z = s;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
    z = z ^ (z >> 31n);
    return Number(z & 0xffffffffn) / 4294967296;
  };
}

export function makeRng(seed) {
  const next = splitmix64(seed);
  return {
    next,
    range(a, b) { return a + (b - a) * next(); },
    int(a, b) { return Math.floor(a + (b - a + 1) * next()); },
    pick(arr) { return arr[Math.floor(next() * arr.length)]; },
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Smoothing eksponensial framerate-independent: 1 - exp(-rate * dt).
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
// Bezier ease-in-out (kubik) untuk semua transisi.
export const easeInOut = (t) => {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
// Back-out overshoot untuk squash & stretch: berakhir TEPAT di 1.
export const easeOutBack = (t) => {
  const u = clamp(t, 0, 1);
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2);
};
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const dist2 = (ax, az, bx, bz) => {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
};
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));
// Sudut terpendek antara dua heading (radian), untuk rotasi tangen yang halus.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function angleLerp(a, b, t) {
  return a + angleDelta(a, b) * clamp(t, 0, 1);
}
