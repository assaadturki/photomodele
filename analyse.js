// PhotoModèle : détection du visage et du corps, entièrement sur l'appareil
const BASE = new URL('./', import.meta.url);
const url = f => new URL(f, BASE).href;

export const FICHIERS_VISAGE = ['lib/vision.js', 'lib/vision_wasm_internal.js',
  'lib/vision_wasm_internal.wasm', 'modeles/face_landmarker.task'];
export const FICHIERS_CORPS = ['lib/ort.js', 'lib/ort-wasm.js', 'lib/ort-wasm.wasm',
  'modeles/pose_landmarker_full.task', 'modeles/yolox_tiny.onnx', 'modeles/rtmpose_ap10k.onnx'];
export const CACHE = 'photomodele-modeles-1';
// dans l'APK Android, tous les fichiers sont déjà dans l'application
export const APK = location.hostname === 'appassets.androidplatform.net';

// lit un fichier depuis l'appareil, ou le télécharge une seule fois
async function octets(f) {
  let c = null;
  if (!APK) try {
    c = await caches.open(CACHE);
    const r = await c.match(url(f));
    if (r) return new Uint8Array(await r.arrayBuffer());
  } catch { /* navigation privée */ }
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f} : ${r.status}`);
  if (c) await c.put(url(f), r.clone()).catch(() => {});
  return new Uint8Array(await r.arrayBuffer());
}
export async function enCache(liste) {
  if (APK) return true;
  try {
    const c = await caches.open(CACHE);
    for (const f of liste) if (!await c.match(url(f))) return false;
    return true;
  } catch { return false; }
}
export async function telecharger(liste, avance) {
  const c = await caches.open(CACHE);
  let n = 0;
  for (const f of liste) {
    if (!await c.match(url(f))) await c.add(url(f));
    avance(++n, liste.length);
  }
}

const pause = () => new Promise(r => setTimeout(r, 0));
function toile(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d', {willReadFrequently: true});
  x.imageSmoothingQuality = 'high';
  return [c, x];
}

let vision, visage, pose, det, ani;
async function chargerVision() {
  if (!vision) {
    const m = await import(url('lib/vision.js'));
    const f = await m.FilesetResolver.forVisionTasks(url('lib'));
    vision = {m, f};
  }
  return vision;
}

// ---------------------------------------------------------------- visage
export async function visages(img) {
  if (!visage) {
    const {m, f} = await chargerVision();
    visage = await m.FaceLandmarker.createFromOptions(f, {
      baseOptions: {modelAssetBuffer: await octets('modeles/face_landmarker.task'), delegate: 'CPU'},
      runningMode: 'IMAGE', numFaces: 6, minFaceDetectionConfidence: 0.4,
      minFacePresenceConfidence: 0.4});
  }
  const w = img.width, h = img.height;
  // photo entière, puis zones de plus en plus petites si le visage est petit
  for (const n of [1, 2, 3, 5]) {
    const res = [], tw = Math.floor(w * 2 / (n + 1)), th = Math.floor(h * 2 / (n + 1));
    if (n > 1 && Math.min(tw, th) < 60) break;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = Math.floor((w - tw) * i / Math.max(1, n - 1));
      const y = Math.floor((h - th) * j / Math.max(1, n - 1));
      const [c, g] = toile(tw, th);
      g.drawImage(img, x, y, tw, th, 0, 0, tw, th);
      for (const lm of visage.detect(c).faceLandmarks) {
        // x, y et profondeur z (même unité que x)
        const p = lm.map(q => [(x + q.x * tw) / w, (y + q.y * th) / h, q.z * tw / w]);
        const larg = Math.abs(p[454][0] - p[234][0]) + Math.abs(p[454][1] - p[234][1]);
        if (!res.some(v => Math.abs(p[1][0] - v[1][0]) + Math.abs(p[1][1] - v[1][1]) < larg * 0.6))
          res.push(p);
      }
      await pause();
    }
    if (res.length) return res;
  }
  return [];
}

// ---------------------------------------------------------------- corps
const IDX_HUMAIN = {'nez': 0, 'oreille g': 7, 'oreille d': 8, 'épaule g': 11, 'épaule d': 12,
  'coude g': 13, 'coude d': 14, 'poignet g': 15, 'poignet d': 16, 'main g': 19, 'main d': 20,
  'hanche g': 23, 'hanche d': 24, 'genou g': 25, 'genou d': 26, 'cheville g': 27, 'cheville d': 28,
  'talon g': 29, 'talon d': 30, 'pied g': 31, 'pied d': 32};
const IDX_ANIMAL = {'œil g': 0, 'œil d': 1, 'nez': 2, 'encolure': 3, 'queue': 4, 'épaule g': 5,
  'coude g': 6, 'patte av. g': 7, 'épaule d': 8, 'coude d': 9, 'patte av. d': 10, 'hanche g': 11,
  'genou g': 12, 'patte arr. g': 13, 'hanche d': 14, 'genou d': 15, 'patte arr. d': 16};
const MIROIR = [1, 0, 2, 3, 4, 8, 9, 10, 5, 6, 7, 14, 15, 16, 11, 12, 13];
const ANIMAUX = [15, 16, 17, 18, 19, 20, 21, 22, 23];

function script(src) {
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error('chargement de ' + src));
    document.head.append(s);
  });
}

async function sujets(img) {
  const T = 416, w = img.width, h = img.height, r = Math.min(T / w, T / h);
  const [c, g] = toile(T, T);
  g.fillStyle = 'rgb(114,114,114)';
  g.fillRect(0, 0, T, T);
  g.drawImage(img, 0, 0, Math.max(1, Math.floor(w * r)), Math.max(1, Math.floor(h * r)));
  const d = g.getImageData(0, 0, T, T).data, N = T * T, x = new Float32Array(3 * N);
  for (let i = 0; i < N; i++) {
    x[i] = d[4 * i + 2]; x[N + i] = d[4 * i + 1]; x[2 * N + i] = d[4 * i];
  }
  const out = await det.run({[det.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, T, T])});
  const s = out[det.outputNames[0]].data, boites = [], sh = [], sa = [];
  let k = 0;
  for (const p of [8, 16, 32]) {
    const n = T / p;
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++, k += 85) {
      const cx = (s[k] + gx) * p / r, cy = (s[k + 1] + gy) * p / r;
      const bw = Math.exp(s[k + 2]) * p / r / 2, bh = Math.exp(s[k + 3]) * p / r / 2;
      boites.push([cx - bw, cy - bh, cx + bw, cy + bh]);
      sh.push(s[k + 5] * s[k + 4]);
      sa.push(Math.max(...ANIMAUX.map(a => s[k + 5 + a])) * s[k + 4]);
    }
  }
  return [boites, sh, sa];
}

function trier(boites, scores, seuil, maxi = 6) {
  const garde = [];
  const ordre = scores.map((s, i) => i).filter(i => scores[i] >= seuil).sort((a, b) => scores[b] - scores[a]);
  for (const i of ordre) {
    if (garde.length >= maxi) break;
    const b = boites[i];
    if (!garde.some(a => {
      const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      const ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      const inter = Math.max(0, iw) * Math.max(0, ih);
      return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter) > 0.5;
    })) garde.push(b);
  }
  return garde;
}

async function humain(img, b) {
  const w = img.width, h = img.height, mx = (b[2] - b[0]) * 0.2, my = (b[3] - b[1]) * 0.12;
  const x0 = Math.max(0, Math.floor(b[0] - mx)), y0 = Math.max(0, Math.floor(b[1] - my));
  const zw = Math.min(w, Math.floor(b[2] + mx)) - x0, zh = Math.min(h, Math.floor(b[3] + my)) - y0;
  if (Math.min(zw, zh) < 20) return null;
  const [c, g] = toile(zw, zh);
  g.drawImage(img, x0, y0, zw, zh, 0, 0, zw, zh);
  const r = pose.detect(c), lm = r.landmarks[0];
  await pause();
  if (!lm) return null;
  const pts = {};
  for (const [nom, i] of Object.entries(IDX_HUMAIN)) {
    const x = (x0 + lm[i].x * zw) / w, y = (y0 + lm[i].y * zh) / h;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1 && lm[i].visibility > 0.15)
      pts[nom] = [x, y, lm[i].visibility > 0.5];
  }
  for (const [nom, a, d] of [['tête', 'oreille g', 'oreille d'], ['cou', 'épaule g', 'épaule d'],
                             ['bassin', 'hanche g', 'hanche d']]) {
    const A = pts[a], D = pts[d];
    if (A && D) pts[nom] = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2, A[2] || D[2]];
  }
  delete pts['oreille g'];
  delete pts['oreille d'];
  return Object.keys(pts).length >= 3 ? {genre: 'humain', pts} : null;
}

async function animal(img, b) {
  const w = img.width, h = img.height, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  const k = 256 / (Math.max(b[2] - b[0], b[3] - b[1]) * 1.25), N = 65536;
  const [, g] = toile(256, 256);
  g.fillRect(0, 0, 256, 256);
  g.setTransform(k, 0, 0, k, 128 - cx * k, 128 - cy * k);
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, 256, 256).data;
  const M = [123.675, 116.28, 103.53], S = [58.395, 57.12, 57.375];
  const sx = new Float32Array(17 * 512), sy = new Float32Array(17 * 512);
  for (const miroir of [false, true]) {               // moyenne avec l'image retournée
    const x = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) {
      const j = miroir ? (i - i % 256) + 255 - i % 256 : i;
      for (let c = 0; c < 3; c++) x[c * N + i] = (d[4 * j + c] - M[c]) / S[c];
    }
    const r = await ani.run({[ani.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 256, 256])});
    const a = r.simcc_x.data, o = r.simcc_y.data;
    for (let p = 0; p < 17; p++) for (let t = 0; t < 512; t++) {
      const q = miroir ? MIROIR[p] : p;
      sx[p * 512 + t] += a[q * 512 + (miroir ? (1022 - t) % 512 : t)] / 2;
      sy[p * 512 + t] += o[q * 512 + t] / 2;
    }
  }
  const pts = {}, pic = (s, p) => {
    let m = 0;
    for (let t = 1; t < 512; t++) if (s[p * 512 + t] > s[p * 512 + m]) m = t;
    return [m / 2, s[p * 512 + m]];
  };
  for (const [nom, i] of Object.entries(IDX_ANIMAL)) {
    const [X, a] = pic(sx, i), [Y, o] = pic(sy, i), conf = Math.min(a, o);
    const x = ((X - 128) / k + cx) / w, y = ((Y - 128) / k + cy) / h;
    if (conf > 0.25 && x >= 0 && x <= 1 && y >= 0 && y <= 1) pts[nom] = [x, y, conf > 0.45];
  }
  return Object.keys(pts).length >= 5 ? {genre: 'animal', pts} : null;
}

export async function corps(img, mode) {
  if (!pose) {
    const {m, f} = await chargerVision();
    pose = await m.PoseLandmarker.createFromOptions(f, {
      baseOptions: {modelAssetBuffer: await octets('modeles/pose_landmarker_full.task'), delegate: 'CPU'},
      runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3});
  }
  if (!ani) {
    if (!window.ort) await script(url('lib/ort.js'));
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';
    ort.env.wasm.wasmPaths = {mjs: url('lib/ort-wasm.js'), wasm: url('lib/ort-wasm.wasm')};
    det = await ort.InferenceSession.create(await octets('modeles/yolox_tiny.onnx'), {executionProviders: ['wasm']});
    ani = await ort.InferenceSession.create(await octets('modeles/rtmpose_ap10k.onnx'), {executionProviders: ['wasm']});
  }
  const [boites, sh, sa] = await sujets(img);
  await pause();
  const res = [];
  if (mode !== 'animal') for (const b of trier(boites, sh, 0.35)) res.push(await humain(img, b));
  if (mode !== 'humain') for (const b of trier(boites, sa, 0.3)) res.push(await animal(img, b));
  const bons = res.filter(Boolean);
  if (bons.length) return bons;

  // rien de net : on insiste sur le meilleur candidat, puis sur toute la photo
  const maxi = s => s.reduce((m, v, i) => v > s[m] ? i : m, 0), essais = [];
  const ih = maxi(sh), ia = maxi(sa), tout = [0, 0, img.width, img.height];
  if (mode !== 'animal' && sh[ih] > 0.05) essais.push([sh[ih], humain, boites[ih]]);
  if (mode !== 'humain' && sa[ia] > (mode === 'animal' ? 0.05 : 0.1)) essais.push([sa[ia], animal, boites[ia]]);
  essais.sort((a, b) => b[0] - a[0]);
  essais.push([0, mode === 'animal' ? animal : humain, tout]);
  for (const [, f, b] of essais) {
    const r = await f(img, b);
    if (r) return [r];
  }
  return [];
}
