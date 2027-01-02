// PhotoModèle pour iPad, tablettes et téléphones. Developed by Lassaad Turki
import {visages, corps, enCache, telecharger, APK, FICHIERS_VISAGE, FICHIERS_CORPS} from './analyse.js';
import {T, LANGUES, definir, langueSysteme} from './langues.js';
const nomme = T;                                   // T désigne aussi le tiers du visage plus bas

const $ = i => document.getElementById(i);
const cv = $('c'), g = cv.getContext('2d');
const IPAD = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IOS = IPAD || /iPhone|iPod/.test(navigator.userAgent);
const REGLE = 24;

// ---------------------------------------------------------------- réglages
const DEFAUTS = {format: 'A4', orientation: 'auto', marge: 1, papier: 21, toile_l: 100, toile_h: 70, unite: 'cm', regles: true,
  pxcm: IPAD ? 52 : IOS ? 60.5 : 63, eveil: true,
  grille: true, grille_mode: 'nombre', colonnes: 8, case_cm: 2, epaisseur: 1, opacite: 80,
  couleur_grille: '#ff3b30', numeros: true, gris: false,
  visage: false, modele: 'detaille', points: true, contours: true, axes: true,
  l_boule: true, l_tiers: true, l_machoire: true, p_faces: true, p_canon: true, p_crane: true, p_ombre: false, op_visage: 100, couleur_visage: '#35e0c8',
  corps: false, sujet: 'auto', c_points: true, c_os: true, c_axes: true, c_croix: true,
  c_angles: true, c_noms: false, op_corps: 100, couleur_corps: '#ffd60a',
  bords: true, dessin: true, forme: 'libre', couleur_dessin: '#4da3ff', ep_dessin: 2, op_dessin: 100, reprise: false};
let o = {...DEFAUTS};
try {
  const s = JSON.parse(localStorage.getItem('photomodele') || '{}');
  // les anciennes versions n'existaient qu'en français : on ne change pas leur langue
  o = {...DEFAUTS, langue: Object.keys(s).length ? 'fr' : langueSysteme(), ...s};
} catch { o.langue = langueSysteme(); }
definir(o.langue);
document.documentElement.lang = o.langue;
document.documentElement.dir = o.langue === 'ar' ? 'rtl' : 'ltr';
document.querySelectorAll('[data-t]').forEach(e => { e.textContent = T(e.textContent); });
document.querySelectorAll('[aria-label]').forEach(e => e.setAttribute('aria-label', T(e.getAttribute('aria-label'))));
function garder() {
  try { localStorage.setItem('photomodele', JSON.stringify(o)); } catch { /* rien */ }
}

// ---------------------------------------------------------------- état de la vue
let image = null, couleur = [], gris = null;       // photo et ses versions réduites
let E = 1, ox = 0, oy = 0, ajuste = true;          // échelle et origine à l'écran
let W = 0, H = 0;
let lesVisages = [], lesCorps = [], jeton = 0;
let outil = false, mesures = [], debut = null, vise = null, verrou = false;
let crayon = false, formes = [], trace = null;     // repères dessinés : {t, p: [points], c: couleur, e: épaisseur}
let position = null, avant = null;                 // point dont on montre la distance aux bords
let histo = [], fichierPhoto = null, cleNotes = null, signature = null;
let demande = false;
const dessiner = () => {
  if (!demande) { demande = true; requestAnimationFrame(() => { demande = false; peindre(); }); }
};

// ---------------------------------------------------------------- feuille et mesures
const FORMATS = {A4: [21, 29.7], A3: [29.7, 42]};
function feuille() {
  if (o.format === 'toile' && image) return [o.toile_l, o.toile_h];
  const t = FORMATS[o.format];
  if (!t || !image) return null;
  const paysage = o.orientation === 'paysage' || (o.orientation === 'auto' && image.width > image.height);
  return paysage ? [t[1], t[0]] : t;
}
function largeur() {
  const t = feuille();
  const m = o.format === 'toile' ? 0 : 2 * o.marge;
  return t ? Math.min(t[0] - m, (t[1] - m) * image.width / image.height) : o.papier;
}
function page() {
  const w = image.width, h = image.height, t = feuille();
  if (!t) return {x: 0, y: 0, w, h};
  const k = w / largeur();
  return {x: (w - t[0] * k) / 2, y: (h - t[1] * k) / 2, w: t[0] * k, h: t[1] * k};
}
const pxCm = () => image.width * E / largeur();
const caseCm = () => o.grille_mode === 'taille' ? o.case_cm : largeur() / o.colonnes;
const bord = () => o.regles ? REGLE : 0;
const fr = (v, d) => o.langue === 'fr' ? v.toFixed(d).replace('.', ',') : v.toFixed(d);
const iso = t => o.langue === 'ar' ? '\u2066' + t + '\u2069' : t;   // chiffres lisibles dans un texte arabe
const nombre = (cm, unite = true) => iso(o.unite === 'mm' ? fr(cm * 10, 0) + (unite ? ' mm' : '')
  : o.unite === 'm' ? fr(cm / 100, 2) + (unite ? ' m' : '') : fr(cm, 1) + (unite ? ' cm' : ''));

// ---------------------------------------------------------------- zoom
function echelleAjustee() {
  const p = page(), b = bord(), m = feuille() ? 6 : 0;
  return Math.max(1e-4, Math.min((W - b - 2 * m) / p.w, (H - b - 2 * m) / p.h));
}
function ajuster() {
  if (!image) return;
  ajuste = true;
  E = echelleAjustee();
  const p = page(), b = bord();
  ox = (W + b) / 2 - (p.x + p.w / 2) * E;
  oy = (H + b) / 2 - (p.y + p.h / 2) * E;
  dessiner();
}
function zoomer(f, x = W / 2, y = H / 2) {
  if (!image) return;
  const reel = E * o.pxcm / pxCm();
  const e = Math.max(Math.min(echelleAjustee(), reel) * 0.25, Math.min(Math.max(20, reel * 8), E * f));
  ox = x - (x - ox) * e / E;
  oy = y - (y - oy) * e / E;
  E = e;
  ajuste = false;
  borner();
  dessiner();
}
function borner() {
  const p = page(), m = 50;
  ox = Math.max(m + bord() - (p.x + p.w) * E, Math.min(W - m - p.x * E, ox));
  oy = Math.max(m + bord() - (p.y + p.h) * E, Math.min(H - m - p.y * E, oy));
}
const versPhoto = (x, y) => [(x - ox) / E, (y - oy) / E];
const versEcran = q => [ox + q[0] * E, oy + q[1] * E];

// ---------------------------------------------------------------- photo
function toile(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  return [c, x];
}
/** Versions réduites successives : image nette même très dézoomée. */
function niveaux(c) {
  const r = [c];
  while (Math.min(c.width, c.height) > 300) {
    const [d, x] = toile(c.width / 2, c.height / 2);
    x.drawImage(c, 0, 0, d.width, d.height);
    r.push(c = d);
  }
  return r;
}
function enGris(c) {
  const [d, x] = toile(c.width, c.height);
  x.drawImage(c, 0, 0);
  for (let y = 0; y < d.height; y += 512) {        // par bandes, pour ménager la mémoire
    const z = x.getImageData(0, y, d.width, Math.min(512, d.height - y)), p = z.data;
    for (let i = 0; i < p.length; i += 4)
      p[i] = p[i + 1] = p[i + 2] = (p[i] * 11 + p[i + 1] * 16 + p[i + 2] * 5) >> 5;
    x.putImageData(z, 0, y);
  }
  return d;
}
let chargement = 0;
async function charger(blob, retour = false) {
  const n = ++chargement;
  let u = '', donnees, empreinte = null, prete;
  const im = new Image();
  try {
    donnees = await blob.arrayBuffer();
    empreinte = await sha(donnees);
    blob = new Blob([donnees], {type: blob.type});
    u = URL.createObjectURL(blob);
    im.src = u;
    await im.decode();
    const k = Math.min(1, 3600 / Math.max(im.naturalWidth, im.naturalHeight));
    const [c, x] = toile(im.naturalWidth * k, im.naturalHeight * k);
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(im, 0, 0, c.width, c.height);
    prete = c;
  } catch {
    dire(T('Cette photo ne peut pas être ouverte. Essayez en JPG ou PNG.'), 5000);
    return false;
  } finally { URL.revokeObjectURL(u); }
  const versions = niveaux(prete), sig = vignette(versions.at(-1));
  const notes = await lireNotes(empreinte, sig, prete.width / prete.height);
  if (n !== chargement) return false;              // une autre photo a été choisie entre-temps
  image = prete;
  couleur = versions;
  fichierPhoto = blob;
  signature = sig;
  cleNotes = notes?.cle || (empreinte ? 'n:' + empreinte : null);
  gris = null;
  jeton++;
  fait.visage = fait.corps = null;
  lesVisages = []; lesCorps = [];
  mesures = []; formes = []; histo = [];
  debut = vise = trace = position = avant = null;
  if (notes) reprendre(notes);
  $('vide').hidden = true;
  if (!retour && o.reprise) base('photo', blob);
  majAide(); majOutil(); ajuster(); eveiller(); analyser();
  return true;
}

// ---------------------------------------------------------------- notes de chaque photo
// Seuls les repères, les mesures et la feuille sont gardés, jamais la photo.
const FEUILLE = ['format', 'orientation', 'marge', 'papier', 'toile_l', 'toile_h'];
async function sha(donnees) {
  try {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', donnees))].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}
/** Miniature 24 × 24 : reconnaît la photo si le téléphone l'a réencodée. */
function vignette(c) {
  const [, x] = toile(24, 24);
  x.drawImage(c, 0, 0, 24, 24);
  return [...x.getImageData(0, 0, 24, 24).data].filter((_, i) => i % 4 !== 3);
}
async function lireNotes(empreinte, sig, forme) {
  const cle = 'n:' + empreinte, d = empreinte && await base(cle);
  if (d) return {...d, cle};
  let mieux = null, ecart = .8;
  for (const [k, v] of await toutes()) {
    if (!String(k).startsWith('n:') || v?.sig?.length !== sig.length || Math.abs(v.forme / forme - 1) > .003) continue;
    const e = sig.reduce((s, a, i) => s + Math.abs(a - v.sig[i]), 0) / sig.length;
    if (e < ecart) { ecart = e; mieux = {...v, cle: k}; }
  }
  return mieux;
}
function reprendre(d) {
  const w = image.width, pts = l => l.map(q => [q[0] * w, q[1] * w]);
  try {
    const [m, f, p] = [d.mesures.map(pts), d.formes.map(x => ({...x, p: pts(x.p)})), d.position ? pts([d.position])[0] : null];
    mesures = m; formes = f; position = p;
  } catch { return; }
  for (const c of FEUILLE) if (d.feuille?.[c] !== undefined) { o[c] = d.feuille[c]; if (champs[c]) champs[c].value = o[c]; }
  majDims();
  garder();
}
function garderNotes() {
  if (!image || !cleNotes) return;
  const w = image.width, pts = l => l.map(q => [+(q[0] / w).toFixed(6), +(q[1] / w).toFixed(6)]);
  base(cleNotes, mesures.length || formes.length || position ? {
    sig: signature, forme: image.width / image.height, mesures: mesures.map(pts), formes: formes.map(x => ({...x, p: pts(x.p)})),
    position: position && pts([position])[0], feuille: Object.fromEntries(FEUILLE.map(c => [c, o[c]]))} : null);
}
function noter() { histo = [...histo.slice(-99), [mesures.slice(), formes.slice()]]; }
function toutes() {
  return new Promise(ok => {
    try {
      const r = indexedDB.open('photomodele', 1), l = [];
      r.onupgradeneeded = () => r.result.createObjectStore('s');
      r.onerror = () => ok(l);
      r.onsuccess = () => {
        const q = r.result.transaction('s').objectStore('s').openCursor(IDBKeyRange.bound('n:', 'n;'));
        q.onsuccess = () => { if (q.result) { l.push([q.result.key, q.result.value]); q.result.continue(); } else { ok(l); r.result.close(); } };
        q.onerror = () => { ok(l); r.result.close(); };
      };
    } catch { ok([]); }
  });
}
/** Lit une valeur, l'écrit, ou la supprime si elle vaut null. */
function base(cle, valeur) {
  return new Promise(ok => {
    try {
      const r = indexedDB.open('photomodele', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('s');
      r.onerror = () => ok();
      r.onsuccess = () => {
        const t = r.result.transaction('s', valeur === undefined ? 'readonly' : 'readwrite').objectStore('s');
        const q = valeur === undefined ? t.get(cle) : valeur === null ? t.delete(cle) : t.put(valeur, cle);
        q.onsuccess = () => { ok(q.result); r.result.close(); };
        q.onerror = () => { ok(); r.result.close(); };
      };
    } catch { ok(); }
  });
}

// ---------------------------------------------------------------- analyses
const fait = {visage: null, corps: null}, pannes = {};
let occupe = false, minuteur;
function dire(t, duree = 0) {
  clearTimeout(minuteur);
  $('message').textContent = t;
  $('message').hidden = !t;
  if (duree) minuteur = setTimeout(() => dire(''), duree);
}
const cle = q => jeton + (q === 'corps' ? o.sujet : '');
async function analyser() {
  if (!image || occupe) return;
  const q = ['visage', 'corps'].find(x => o[x] && fait[x] !== cle(x));
  if (!q) return;
  occupe = true;
  const c = cle(q), pret = await enCache(q === 'visage' ? FICHIERS_VISAGE : [...FICHIERS_VISAGE.slice(0, 3), ...FICHIERS_CORPS]);
  dire(T(pret ? 'Analyse en cours…' : 'Premier usage : téléchargement du modèle, une seule fois…'));
  await new Promise(r => setTimeout(r, 40));       // laisse le message s'afficher
  let res = [], err = '';
  try {
    const k = Math.min(1, 2000 / Math.max(image.width, image.height));
    let src = image;
    if (k < 1) { const [d, x] = toile(image.width * k, image.height * k); x.drawImage(image, 0, 0, d.width, d.height); src = d; }
    res = q === 'visage' ? await visages(src) : await corps(src, o.sujet);
  } catch (e) {
    console.error(e);
    err = navigator.onLine ? T('Analyse impossible : {}', e.message || e)
      : T('Le modèle n\'est pas encore téléchargé. Connectez-vous une fois à Internet.');
  }
  occupe = false;
  if (c === cle(q)) {
    fait[q] = c;
    pannes[q] = err;
    if (q === 'visage') lesVisages = res; else lesCorps = res;
    if (err) dire(err, 8000);
    else if (!res.length && o[q]) dire(T(q === 'visage' ? 'Aucun visage détecté'
      : 'Aucun corps détecté : essayez une photo plus large ou changez « Sujet »'), 5000);
    else dire('');
  } else dire('');
  dessiner();
  analyser();
}

// ---------------------------------------------------------------- dessin
function peindre() {
  const d = Math.min(3, window.devicePixelRatio || 1);
  g.setTransform(d, 0, 0, d, 0, 0);
  g.fillStyle = '#3a3a3a';
  g.fillRect(0, 0, W, H);
  if (!image) return;
  const w = image.width * E, h = image.height * E, p = page();
  const F = {x: ox + p.x * E, y: oy + p.y * E, w: p.w * E, h: p.h * E}, C = {x: ox, y: oy, w, h};
  if (feuille()) { g.fillStyle = '#f3f2ee'; g.fillRect(F.x, F.y, F.w, F.h); }
  photo(C, d);
  if (o.grille) grille(C);
  if (o.corps) { g.globalAlpha = o.op_corps / 100; lesCorps.forEach(c => unCorps(C, c)); }
  if (o.visage) {
    g.globalAlpha = o.op_visage / 100;
    lesVisages.forEach(v => o.modele === 'loomis' ? unLoomis(C, v) : o.modele === 'plans' ? unPlans(C, v) : unVisage(C, v));
  }
  g.globalAlpha = 1;
  if (o.dessin) { g.globalAlpha = o.op_dessin / 100; formes.forEach(uneForme); g.globalAlpha = 1; }
  if (trace) uneForme(trace);
  mesures.forEach(m => uneMesure(...m));
  if (position && o.bords) unePosition(F);
  if (debut) uneMesure(debut, vise && vise.type === 'point' ? vise.p : debut);
  if (o.regles) regles(F);
  if (vise) loupe(d, vise.p);
  else if (trace && trace.t !== 'libre') loupe(d, trace.p.at(-1));
}
function photo(C, d) {
  if (o.gris && !gris) gris = niveaux(enGris(image));
  const N = o.gris ? gris : couleur;
  let n = N[0];
  for (const x of N) if (x.width >= C.w * d) n = x;
  g.imageSmoothingEnabled = E < 8;
  g.imageSmoothingQuality = 'high';
  // seulement la partie visible : une fresque peut être immense
  const k = n.width / C.w, x0 = Math.max(C.x, -60), y0 = Math.max(C.y, -60);
  const w = Math.min(C.x + C.w, W + 60) - x0, h = Math.min(C.y + C.h, H + 60) - y0;
  if (w > 0 && h > 0) g.drawImage(n, (x0 - C.x) * k, (y0 - C.y) * k, w * k, h * k, x0, y0, w, h);
}
function trait(pts, coul, ep, tirets) {
  g.beginPath();
  pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]));
  g.strokeStyle = coul; g.lineWidth = ep; g.lineCap = tirets ? 'butt' : 'round'; g.lineJoin = 'round';
  g.setLineDash(tirets || []);
  g.stroke();
  g.setLineDash([]);
}
function texte(x, y, t, coul, gauche) {
  g.direction = /[\u0600-\u06ff]/.test(t) ? 'rtl' : 'ltr';
  g.font = '600 12px system-ui,-apple-system,Roboto,sans-serif';
  const l = g.measureText(t).width + 8, a = gauche ? x : x - l / 2;
  g.fillStyle = 'rgba(0,0,0,.68)';
  g.beginPath();
  g.rect(a, y - 8, l, 16);
  g.fill();
  g.fillStyle = coul;
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(t, a + 4, y + .5);
  g.direction = 'ltr';
}
function lettre(n) {
  let s = '';
  for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}
function grille(C) {
  const cote = caseCm() * pxCm(), xs = [], ys = [], R = C.x + C.w, B = C.y + C.h;
  if (cote < 3) return;
  for (let i = 0; i <= C.w / cote + 1e-3; i++) xs.push(C.x + i * cote);
  if (R - xs.at(-1) > .5) xs.push(R);
  for (let i = 0; i <= C.h / cote + 1e-3; i++) ys.push(C.y + i * cote);
  if (B - ys.at(-1) > .5) ys.push(B);
  const e = o.epaisseur, net = v => Math.round(v) + (e % 2 ? .5 : 0);
  g.beginPath();
  for (const x of xs) if (x > -5 && x < W + 5) { g.moveTo(net(x), Math.max(0, C.y)); g.lineTo(net(x), Math.min(H, B)); }
  for (const y of ys) if (y > -5 && y < H + 5) { g.moveTo(Math.max(0, C.x), net(y)); g.lineTo(Math.min(W, R), net(y)); }
  g.globalAlpha = o.opacite / 100;
  g.strokeStyle = o.couleur_grille; g.lineWidth = e; g.lineCap = 'butt';
  g.stroke();
  if (o.numeros && cote >= 20) {
    const b = bord(), haut = Math.max(b, C.y), gauche = Math.max(b, C.x), c = '#fff';
    for (let i = 0; i < xs.length - 1; i++) if (xs[i + 1] - xs[i] > 16) texte((xs[i] + xs[i + 1]) / 2, haut + 10, String(i + 1), c);
    for (let i = 0; i < ys.length - 1; i++) {
      const y = (ys[i] + ys[i + 1]) / 2;
      if (ys[i + 1] - ys[i] > 14 && y > haut + 22) texte(gauche + 11, y, lettre(i), c);
    }
  }
  g.globalAlpha = 1;
}
function regles(F) {
  const k = pxCm(), L = REGLE, P = [.1, .5, ...[...Array(7).keys()].flatMap(e => [1, 2, 5].map(m => m * 10 ** e))];
  const pas = P.find(t => t * k >= 38) || P.at(-1);
  const fin = P.find(t => t * k >= 5 && Math.abs(pas / t - Math.round(pas / t)) < 1e-6) || pas;
  const rap = Math.round(pas / fin), moitie = rap % 2 ? 0 : rap / 2;
  g.font = '10.5px system-ui,-apple-system,Roboto,sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'middle';
  for (const hz of [true, false]) {
    const long = hz ? W : H, z = hz ? F.x : F.y, a = Math.max(L, z), b = Math.min(long, z + (hz ? F.w : F.h));
    g.fillStyle = '#262626';
    hz ? g.fillRect(0, 0, long, L) : g.fillRect(0, 0, L, long);
    g.fillStyle = '#4a4a4a';
    if (b > a) hz ? g.fillRect(a, 0, b - a, L) : g.fillRect(0, a, L, b - a);
    g.beginPath();
    g.fillStyle = '#e8e8e8';
    for (let i = Math.ceil((L - z) / (fin * k)); i <= (long - z) / (fin * k); i++) {
      const x = Math.round(z + i * fin * k) + .5, gros = i % rap === 0;
      const t = gros ? 11 : moitie && i % moitie === 0 ? 8 : 4;
      hz ? (g.moveTo(x, L - t), g.lineTo(x, L)) : (g.moveTo(L - t, x), g.lineTo(L, x));
      if (gros) {
        const s = fr(i * fin * ({mm: 10, m: .01}[o.unite] || 1), 3).replace(/[.,]?0+$/, '') || '0';
        if (hz) g.fillText(s, x + 3, 7);
        else { g.save(); g.translate(7, x - 3); g.rotate(-Math.PI / 2); g.fillText(s, 0, 0); g.restore(); }
      }
    }
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = '#262626'; g.fillRect(0, 0, L, L);
  g.fillStyle = '#e8e8e8'; g.textAlign = 'center'; g.fillText(o.unite, L / 2, L / 2);
  const lc = largeur(), t = `${fr(k / o.pxcm * 100, 0)} %   ${nombre(lc, false)} × ${nombre(lc * image.height / image.width)}`;
  g.font = '12px system-ui,-apple-system,Roboto,sans-serif';
  const l = g.measureText(t).width + 14;
  g.fillStyle = 'rgba(38,38,38,.88)'; g.fillRect(W - l, L, l, 22);
  g.fillStyle = '#e8e8e8'; g.fillText(t, W - l / 2, L + 11.5);
}
function uneMesure(p, q) {
  const a = versEcran(p), b = versEcran(q), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy);
  const rond = c => {
    g.beginPath(); g.arc(c[0], c[1], outil ? 5.5 : 3.5, 0, 7);
    g.fillStyle = '#fff'; g.fill(); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.4; g.stroke();
  };
  if (n < 4) { rond(a); return; }
  trait([a, b], 'rgba(0,0,0,.7)', 4); trait([a, b], '#fff', 1.8);
  rond(a); rond(b);
  const s = dx >= 0 ? 1 : -1;
  texte((a[0] + b[0]) / 2 - dy / n * 15 * s, (a[1] + b[1]) / 2 + dx / n * 15 * s, nombre(n / pxCm()), '#fff');
}
function uneForme(f) {
  const pts = f.p.map(versEcran), noir = 'rgba(0,0,0,.45)';
  if (f.t === 'point') {
    const [x, y] = pts[0], r = 4 + f.e, p = page(), k = E / pxCm();
    for (const [c, e] of [[noir, f.e + 2], [f.c, f.e]]) {
      trait([[x - r, y - r], [x + r, y + r]], c, e); trait([[x - r, y + r], [x + r, y - r]], c, e);
    }
    texte(x + r + 5, y, `→ ${nombre((f.p[0][0] - p.x) * k, false)}  ↓ ${nombre((f.p[0][1] - p.y) * k)}`, f.c, true);
  } else if (pts.length > 1) for (const [c, e] of [[noir, f.e + 2], [f.c, f.e]]) {
    if (f.t !== 'ovale') { trait(pts, c, e); continue; }
    const [a, b] = pts;
    g.beginPath();
    g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]) / 2, Math.abs(a[1] - b[1]) / 2, 0, 0, 7);
    g.strokeStyle = c; g.lineWidth = e; g.stroke();
  }
}
/** Du point touché aux quatre bords du papier. */
function unePosition(F) {
  const [x, y] = versEcran(position), k = pxCm(), L = bord(), jaune = '#ffd60a', s = Math.sign;
  const B = [[F.x, y], [F.x + F.w, y], [x, F.y], [x, F.y + F.h]];
  for (const [c, e] of [['rgba(0,0,0,.6)', 3], [jaune, 1.3]]) B.forEach(b => trait([[x, y], [Math.max(-20, Math.min(W + 20, b[0])), Math.max(-20, Math.min(H + 20, b[1]))]], c, e));
  B.forEach((b, i) => {                            // étiquette au milieu de la partie visible
    const mx = (x + Math.max(L, Math.min(W, b[0]))) / 2, my = (y + Math.max(L, Math.min(H, b[1]))) / 2;
    const t = nombre(Math.hypot(b[0] - x, b[1] - y) / k);
    if (i < 2) texte(x + s(b[0] - x) * Math.max(38, Math.abs(mx - x)), y - 13, t, jaune);
    else texte(x, y + s(b[1] - y) * Math.max(30, Math.abs(my - y)), t, jaune);
  });
  g.beginPath(); g.arc(x, y, 5, 0, 7);
  g.fillStyle = jaune; g.fill(); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.4; g.stroke();
}
function pointer(p) {
  if (!o.bords) return;
  const q = versPhoto(...p), f = page(), s = position && versEcran(position);
  avant = position;
  position = s && Math.hypot(s[0] - p[0], s[1] - p[1]) < 22 ? null
    : q[0] >= f.x && q[0] <= f.x + f.w && q[1] >= f.y && q[1] <= f.y + f.h ? q : null;
  garderNotes(); dessiner();
}
/** Gomme : enlève le dessin ou la mesure le plus proche. */
function gommer(p) {
  const seg = (a, b) => {
    [a, b] = [versEcran(a), versEcran(b)];
    const u = [b[0] - a[0], b[1] - a[1]], v = [p[0] - a[0], p[1] - a[1]], n = u[0] ** 2 + u[1] ** 2;
    const t = n ? Math.max(0, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n)) : 0;
    return Math.hypot(v[0] - u[0] * t, v[1] - u[1] * t);
  };
  const loin = f => {
    let l = f.p;
    if (f.t === 'ovale') {
      const [a, b] = l;
      l = Array.from({length: 33}, (_, i) => [(a[0] + b[0]) / 2 + (b[0] - a[0]) / 2 * Math.cos(i * Math.PI / 16), (a[1] + b[1]) / 2 + (b[1] - a[1]) / 2 * Math.sin(i * Math.PI / 16)]);
    }
    return l.length < 2 ? seg(l[0], l[0]) : Math.min(...l.slice(1).map((q, i) => seg(l[i], q)));
  };
  const l = [...mesures.map((m, i) => [seg(...m), mesures, i]), ...formes.map((f, i) => [loin(f), formes, i])].sort((a, b) => a[0] - b[0])[0];
  if (l && l[0] < 26) { noter(); l[1].splice(l[2], 1); garderNotes(); majOutil(); dessiner(); }
}
/** Loupe : montre ce que le doigt cache. */
function loupe(d, p) {
  const [x, y] = versEcran(p), R = 58, Z = 2.6;
  const cx = Math.max(R + 6, Math.min(W - R - 6, x)), cy = y > 2 * R + 60 ? y - R - 46 : y + R + 60;
  g.save();
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
  g.fillStyle = '#3a3a3a'; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  photo({x: cx - p[0] * E * Z, y: cy - p[1] * E * Z, w: image.width * E * Z, h: image.height * E * Z}, d);
  g.restore();
  for (const [c, e] of [['rgba(0,0,0,.6)', 3], ['#fff', 1.2]]) {
    trait([[cx - 14, cy], [cx + 14, cy]], c, e); trait([[cx, cy - 14], [cx, cy + 14]], c, e);
  }
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
}

// --- visage détaillé
const FERMES = [
  [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149,
    150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
  [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]];
const IRIS = [[468, 469, 471], [473, 474, 476]];
const OUVERTS = [[168, 6, 197, 195, 5, 4, 1], [129, 98, 97, 2, 326, 327, 358]];
const POINTS = [10, 152, 234, 454, 172, 397, 70, 105, 107, 336, 334, 300, 33, 133, 362, 263, 468, 473, 168, 1, 2,
  129, 358, 61, 291, 0, 17];
const LIGNES = [['Front', [10], [33, 263]], ['Sourcils', [105, 334], [105, 334]], ['Yeux', [33, 263], [33, 263]],
  ['Nez', [2], [129, 358]], ['Bouche', [61, 291], [61, 291]], ['Menton', [152], [33, 263]]];

function unVisage(C, v) {
  const pt = i => [C.x + v[i][0] * C.w, C.y + v[i][1] * C.h], col = o.couleur_visage;
  const G = pt(234), D = pt(454), k = Math.max(.4, Math.min(1, Math.hypot(D[0] - G[0], D[1] - G[1]) / 180));
  const ligne = (pts, ep) => { trait(pts, 'rgba(0,0,0,.47)', (ep + 1.4) * k); trait(pts, col, ep * k); };
  if (o.contours) {
    for (const c of FERMES) { const q = c.map(pt); q.push(q[0], q[1]); ligne(q, 1.3); }
    for (const c of OUVERTS) ligne(c.map(pt), 1.3);
    for (const [c, a, b] of IRIS) {
      const A = pt(a), B = pt(b), O = pt(c), r = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2, q = [];
      for (let i = 0; i <= 24; i++) q.push([O[0] + r * Math.cos(i * Math.PI / 12), O[1] + r * Math.sin(i * Math.PI / 12)]);
      ligne(q, 1.3);
    }
  }
  if (o.axes) {
    const h = pt(10), b = pt(152), ex = [(b[0] - h[0]) * .08, (b[1] - h[1]) * .08];
    const demi = Math.max(Math.abs(D[0] - G[0]), Math.abs(D[1] - G[1]), Math.abs(b[1] - h[1]) * .5) * .62;
    ligne([[h[0] - ex[0], h[1] - ex[1]], [b[0] + ex[0], b[1] + ex[1]]], 1.2);
    for (const [nom, pas, [i, j]] of LIGNES) {
      const A = pt(i), B = pt(j), n = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, u = [(B[0] - A[0]) / n, (B[1] - A[1]) / n];
      const m = [0, 1].map(t => pas.reduce((s, q) => s + pt(q)[t], 0) / pas.length);
      ligne([[m[0] - u[0] * demi, m[1] - u[1] * demi], [m[0] + u[0] * demi, m[1] + u[1] * demi]], 1.2);
      if (demi > 70) texte(m[0] + u[0] * demi + 3, m[1] + u[1] * demi, nom, col, true);
    }
  }
  if (o.points) for (const i of POINTS) {
    const q = pt(i);
    g.beginPath(); g.arc(q[0], q[1], 3 * k, 0, 7);
    g.fillStyle = col; g.fill(); g.strokeStyle = 'rgba(0,0,0,.78)'; g.lineWidth = k; g.stroke();
  }
}

// --- méthode Loomis, posée en 3D : x droite de l'image, y haut, z vers le spectateur
const MACHOIRE = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454];
const pdt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const moins = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norme = a => { const n = Math.sqrt(pdt(a, a)) || 1; return a.map(x => x / n); };
function loomis(v, w, h) {
  const P = v.map(a => [a[0] * w, -a[1] * h, -a[2] * w]);
  const r = norme(moins(P[454], P[234])), m = moins(P[10], P[152]), q = pdt(m, r);
  const u = norme(m.map((a, i) => a - q * r[i]));
  const f = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
  const sourcils = [105, 334, 107, 336].reduce((s, i) => s + pdt(P[i], u), 0) / 4;
  const tiers = (sourcils - pdt(P[152], u)) / 2, R = 1.5 * tiers, plan = R * Math.sqrt(1 - 4 / 9);
  const cote = (pdt(P[234], r) + pdt(P[454], r)) / 2, avant = pdt(P[9], f) - R;
  const c = r.map((_, i) => cote * r[i] + sourcils * u[i] + avant * f[i]);
  const menton = pdt(moins(P[152], c), f);
  const point = (x, y, z) => { const s = c.map((a, i) => a + x * r[i] + y * u[i] + z * f[i]); return [s[0], -s[1]]; };
  const profil = y => y >= 0 ? Math.sqrt(Math.max(0, R * R - y * y)) : R + (menton - R) * Math.min(1, -y / (2 * tiers));
  const moy = (a, b) => (pdt(P[a], u) + pdt(P[b], u)) / 2 - sourcils;
  return {P, r, u, f, c, R, tiers, plan, point, profil, nez: pdt(P[2], u) - sourcils, bouche: moy(13, 14), yeux: moy(468, 473),
    horizontale(y, demi) {
      const creux = (R - plan * .894) * (demi / plan) ** 2, s = [];
      for (let t = -12; t <= 12; t++) s.push(point(t / 12 * demi, y, profil(y) - creux * (t / 12) ** 2));
      return s;
    }};
}
// --- plans du visage : facettes du côté gauche de l'image, l'autre côté par symétrie
const PLANS_COTE = [
  [54, 103, 67, 69, 66, 105, 63, 68],
  [21, 54, 68, 63, 70, 71],
  [162, 21, 71, 70, 156, 139],
  [127, 162, 139, 156, 143, 34],
  [107, 66, 105, 63, 70, 46, 53, 52, 65, 55],
  [46, 70, 156, 143, 35, 226, 113],
  [55, 65, 52, 53, 46, 113, 226, 130, 33, 246, 161, 160, 159, 158, 157, 173, 133, 243, 193],
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 243, 233, 232, 231, 230, 229, 228, 31, 226, 130],
  [233, 232, 231, 230, 229, 228, 31, 117, 118, 101, 100, 47, 128],
  [127, 34, 143, 35, 226, 31, 111, 116, 227, 234],
  [31, 117, 118, 101, 50, 123, 116, 111],
  [47, 100, 101, 50, 205, 206, 203, 129, 49, 209, 126],
  [193, 243, 233, 128, 47, 126, 209, 49, 131, 134, 51, 3, 196, 122],
  [51, 134, 131, 49, 129, 98, 75, 79, 237, 44, 45],
  [44, 237, 79, 75, 98, 97, 2, 94, 19],
  [129, 98, 97, 167, 37, 39, 40, 185, 61, 57, 216, 206, 203],
  [50, 205, 206, 216, 57, 212, 214, 192, 187],
  [234, 227, 116, 123, 50, 187, 192, 214, 135, 172, 58, 132, 93],
  [135, 214, 212, 57, 202, 204, 211, 170, 150, 136, 172],
  [57, 61, 146, 91, 181, 84, 83, 182, 106, 43],
  [57, 43, 106, 182, 194, 204, 202],
  [182, 83, 201, 208, 171, 148, 176, 140, 32, 194],
  [204, 194, 32, 140, 176, 149, 150, 170, 211]];
const PLANS_CENTRE = [
  [67, 109, 10, 338, 297, 299, 296, 336, 9, 107, 66, 69],
  [67, 109, 10, 338, 297, 1297, 1010, 1067],
  [103, 67, 1067, 1103],
  [332, 297, 1297, 1332],
  [54, 103, 1103],
  [284, 332, 1332],
  [107, 9, 336, 285, 417, 168, 193, 55],
  [193, 168, 417, 351, 419, 248, 281, 5, 51, 3, 196, 122],
  [51, 5, 281, 275, 274, 19, 44, 45],
  [97, 2, 326, 393, 267, 0, 37, 167],
  [84, 17, 314, 313, 18, 83],
  [83, 18, 313, 421, 428, 199, 208, 201],
  [208, 199, 428, 396, 377, 152, 148, 171]];
const SYMETRIE = new Map([
  [3, 248], [7, 249], [21, 251], [31, 261], [32, 262], [33, 263], [34, 264], [35, 265], [37, 267], [39,
  269], [40, 270], [43, 273], [44, 274], [45, 275], [46, 276], [47, 277], [49, 279], [50, 280], [51,
  281], [52, 282], [53, 283], [54, 284], [55, 285], [57, 287], [58, 288], [61, 291], [63, 293], [65,
  295], [66, 296], [67, 297], [68, 298], [69, 299], [70, 300], [71, 301], [75, 305], [79, 309], [83,
  313], [84, 314], [91, 321], [93, 323], [97, 326], [98, 327], [100, 329], [101, 330], [103, 332], [105,
  334], [106, 335], [107, 336], [111, 340], [113, 342], [116, 345], [117, 346], [118, 347], [122, 351],
  [123, 352], [126, 355], [127, 356], [128, 357], [129, 358], [130, 359], [131, 360], [132, 361], [133,
  362], [134, 363], [135, 364], [136, 365], [139, 368], [140, 369], [143, 372], [144, 373], [145, 374],
  [146, 375], [148, 377], [149, 378], [150, 379], [153, 380], [154, 381], [155, 382], [156, 383], [157,
  384], [158, 385], [159, 386], [160, 387], [161, 388], [162, 389], [163, 390], [167, 393], [170, 395],
  [171, 396], [172, 397], [173, 398], [176, 400], [181, 405], [182, 406], [185, 409], [187, 411], [192,
  416], [193, 417], [194, 418], [196, 419], [201, 421], [202, 422], [203, 423], [204, 424], [205, 425],
  [206, 426], [208, 428], [209, 429], [211, 431], [212, 432], [214, 434], [216, 436], [226, 446], [227,
  447], [228, 448], [229, 449], [230, 450], [231, 451], [232, 452], [233, 453], [234, 454], [237, 457],
  [243, 463], [246, 466]]);
const PLANS = [...PLANS_COTE, ...PLANS_COTE.map(p => p.map(i => SYMETRIE.get(i) ?? i)), ...PLANS_CENTRE];
function unPlans(C, v) {
  const L = loomis(v, C.w, C.h), {P, R, tiers: T, f: F, c: O} = L, col = o.couleur_visage;
  const k = Math.max(.4, Math.min(1.2, R / 170)), pt = i => [P[i][0] + C.x, C.y - P[i][1]];
  const dec = q => [q[0] + C.x, q[1] + C.y];
  const ligne = (pts, ep, tirets) => {
    if (!tirets) trait(pts, 'rgba(0,0,0,.43)', (ep + 1.3) * k);
    trait(pts, col, ep * k, tirets && [5 * k, 4 * k]);
  };
  for (const i of [10, 67, 297, 103, 332]) {        // front prolongé jusqu'aux cheveux
    const d = moins(P[i], O), x = pdt(d, L.r), h = pdt(d, L.u), z = pdt(d, F), haut = T * (1 - .3 * (x / L.plan) ** 2);
    P[1000 + i] = O.map((c, j) => c + .97 * x * L.r[j] + haut * L.u[j] + (z - .3 * (haut - h)) * F[j]);
  }
  const arriere = O.map((c, i) => c - .5 * R * F[i]), faces = [];
  for (const p of PLANS) {
    const q = p.map(i => P[i]);
    let n = [0, 0, 0];
    q.forEach((a, i) => {                           // normale moyenne (Newell)
      const b = q[(i + 1) % q.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    n = norme(n);
    const m = [0, 1, 2].map(i => q.reduce((s, a) => s + a[i], 0) / q.length);
    if (pdt(n, moins(m, arriere)) < 0) n = n.map(x => -x);
    if (n[2] > .03) faces.push([p, Math.max(0, pdt(n, [-.49, .56, .67]))]);
  }
  if (o.p_ombre) for (const [f, lum] of faces) {
    const t = Math.round(35 + 215 * lum);
    g.beginPath(); f.forEach((i, j) => g[j ? 'lineTo' : 'moveTo'](...pt(i))); g.closePath();
    g.fillStyle = `rgba(${t},${t},${t},.8)`; g.fill();
  }
  const x = i => pdt(moins(P[i], O), L.r), z = i => pdt(moins(P[i], O), F);
  const dedans = (x(362) - x(133)) / 2, dehors = (x(263) - x(33)) / 2, mil = (x(362) + x(133)) / 2;
  const b = 2 * dehors - dedans, bas = -2 * T, sommet = 2 * L.yeux - bas;   // yeux à mi-hauteur
  const prof = (z(33) + z(133) + z(362) + z(263)) / 4;
  if (o.p_canon) {
    const X = [-b, -dehors, -dedans, dedans, dehors, b].map(a => mil + a);
    for (const [nom, h, ep] of [['Sommet', sommet, 1.6], ['Cheveux', T, 1.1], ['Sourcils', 0, 1.1], ['Yeux 1/2', L.yeux, 1.6],
      ['Nez', L.nez, 1.1], ['Bouche 1/3', L.nez + (bas - L.nez) / 3, 1.1], ['Menton', bas, 1.6]]) {
      const A = dec(L.point(X[0], h, prof)), B = dec(L.point(X[5], h, prof)), D = A[0] > B[0] ? A : B;
      ligne([A, B], ep);
      if (R > 70) texte(D[0] + 5, D[1], nomme(nom), col, true);
    }
    [...X, mil].forEach((a, i) => {
      const plein = i === 0 || i > 4;
      ligne([dec(L.point(a, sommet, prof)), dec(L.point(a, bas, prof))], plein ? 1.6 : 1.1, !plein);
    });
    if (R > 70) for (let i = 0; i < 5; i++) {
      const q = dec(L.point((X[i] + X[i + 1]) / 2, bas, prof));
      texte(q[0], q[1] + 13, String(i + 1), col);
    }
  }
  if (o.p_crane) {
    const demi = (x(454) - x(234)) / 2 * 1.02, fc = z(234), q = [];
    for (let a = 0; a <= 180; a += 5) {
      const c = Math.cos(a * Math.PI / 180), s = Math.max(0, Math.sin(a * Math.PI / 180));
      q.push(dec(L.point(Math.sign(c) * Math.abs(c) ** .8 * demi, L.yeux + (sommet - L.yeux) * s ** .85, fc + (prof - fc) * s)));
    }
    ligne(q, 1.8);
  }
  if (o.p_faces) {
    const vus = new Map();
    for (const [f] of faces) f.forEach((i, j) => {
      const e = [i, f[(j + 1) % f.length]].sort((m, n) => m - n);
      vus.set(e.join(), e);
    });
    for (const [c, e] of [['rgba(0,0,0,.43)', 2.7], [col, 1.4]]) {
      g.beginPath();
      for (const [a, d] of vus.values()) { g.moveTo(...pt(a)); g.lineTo(...pt(d)); }
      g.strokeStyle = c; g.lineWidth = e * k; g.lineCap = 'round'; g.stroke();
    }
    for (const f of FERMES.slice(5, 7)) ligne([...f, f[0]].map(pt), 1.2);
    for (const [c, a, d] of IRIS) {
      const A = pt(a), B = pt(d), q = pt(c);
      g.beginPath(); g.arc(q[0], q[1], Math.hypot(B[0] - A[0], B[1] - A[1]) / 2, 0, 7); g.lineWidth = 1.2 * k; g.stroke();
    }
  }
}
function unLoomis(C, v) {
  const L = loomis(v, C.w, C.h), {R, plan, tiers: T} = L, col = o.couleur_visage;
  const k = Math.max(.5, Math.min(1.2, R / 150)), dec = q => [q[0] + C.x, q[1] + C.y];
  const ligne = (pts, ep, tirets) => {
    pts = pts.map(dec);
    if (!tirets) trait(pts, 'rgba(0,0,0,.47)', (ep + 1.4) * k);
    trait(pts, col, ep * k, tirets && [5 * k, 4 * k]);
  };
  const rad = a => a * Math.PI / 180;
  if (o.l_boule) {
    const O = L.point(0, 0, 0), q = [];
    for (let a = 0; a <= 360; a += 4) q.push([O[0] + R * Math.cos(rad(a)), O[1] + R * Math.sin(rad(a))]);
    ligne(q, 1.8);
    for (const s of [-1, 1]) if (s * L.r[2] > -.1) {
      const x = s * plan, c = R * 2 / 3, e = [];
      for (let a = 0; a <= 360; a += 8) e.push(L.point(x, c * Math.sin(rad(a)), c * Math.cos(rad(a))));
      ligne(e, 1.6);
      ligne([L.point(x, c, 0), L.point(x, -c, 0)], 1, true);
      ligne([L.point(x, 0, -c), L.point(x, 0, c)], 1, true);
    }
  }
  if (o.l_machoire) ligne(MACHOIRE.map(i => [L.P[i][0], -L.P[i][1]]), 1.8);
  if (o.l_tiers) {
    const c = [];
    for (let i = 0; i < 19; i++) c.push(L.point(0, R * Math.sin(rad(90 - i * 5)), R * Math.cos(rad(90 - i * 5))));
    for (let i = 1; i < 9; i++) c.push(L.point(0, -T * i / 4, L.profil(-T * i / 4)));
    ligne(c, 1.6);
    for (const [nom, y, d] of [['Cheveux', T, .72], ['Sourcils', 0, 1], ['Nez', L.nez, .86], ['Menton', -2 * T, .42]]) {
      const q = L.horizontale(y, plan * d);
      ligne(q, 1.6);
      if (R > 70) { const b = dec(q.reduce((m, x) => x[0] > m[0] ? x : m)); texte(b[0] + 5, b[1], nomme(nom), col, true); }
    }
    ligne(L.horizontale(L.yeux, plan * .8), 1, true);
    ligne(L.horizontale(L.bouche, plan * .45), 1, true);
  }
}

// --- corps
const cotes = (...p) => p.flatMap(([a, b]) => [' g', ' d'].map(s => [a + s, b + s]));
const OS = {
  humain: [['tête', 'cou'], ['cou', 'bassin'], ['épaule g', 'épaule d'], ['hanche g', 'hanche d'],
    ...cotes(['épaule', 'coude'], ['coude', 'poignet'], ['poignet', 'main'], ['hanche', 'genou'],
      ['genou', 'cheville'], ['cheville', 'talon'], ['talon', 'pied'], ['cheville', 'pied'])],
  animal: [['œil g', 'œil d'], ['œil g', 'nez'], ['œil d', 'nez'], ['nez', 'encolure'], ['encolure', 'queue'],
    ['encolure', 'épaule g'], ['encolure', 'épaule d'], ['queue', 'hanche g'], ['queue', 'hanche d'],
    ...cotes(['épaule', 'coude'], ['coude', 'patte av.'], ['hanche', 'genou'], ['genou', 'patte arr.'])]};
const ANGLES = {humain: [['épaule', 'coude', 'poignet'], ['hanche', 'genou', 'cheville']],
  animal: [['épaule', 'coude', 'patte av.'], ['hanche', 'genou', 'patte arr.']]};
const MEMBRES = {
  humain: [...cotes(['épaule', 'coude'], ['coude', 'poignet'], ['hanche', 'genou'], ['genou', 'cheville']), ['cou', 'bassin']],
  animal: cotes(['épaule', 'coude'], ['coude', 'patte av.'], ['hanche', 'genou'], ['genou', 'patte arr.'])};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
function croisement(a, b, c, d) {
  const r = sub(b, a), s = sub(d, c), n = r[0] * s[1] - r[1] * s[0], e = sub(c, a);
  if (Math.abs(n) < 1e-6) return null;
  const t = (e[0] * s[1] - e[1] * s[0]) / n, u = (e[0] * r[1] - e[1] * r[0]) / n;
  return t > .03 && t < .97 && u > .03 && u < .97 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null;
}
function unCorps(C, {genre, pts}) {
  const P = {}, col = o.couleur_corps, noms = Object.keys(pts);
  for (const n of noms) P[n] = [C.x + pts[n][0] * C.w, C.y + pts[n][1] * C.h];
  const xs = noms.map(n => P[n][0]), ys = noms.map(n => P[n][1]);
  const taille = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const k = Math.max(.45, Math.min(1.3, taille / 420)), details = taille > 170, places = [];
  const ligne = (a, b, ep, tirets) => {
    if (!tirets) trait([a, b], 'rgba(0,0,0,.47)', (ep + 1.6) * k);
    trait([a, b], col, ep * k, tirets && tirets.map(t => t * k));
  };
  const ecrire = (x, y, t) => {                    // sans recouvrir les étiquettes précédentes
    while (places.some(e => Math.abs(x - e[0]) < 64 && Math.abs(y - e[1]) < 17)) y += 17;
    places.push([x, y]);
    texte(x, y, t, col, true);
  };
  const droite = (a, b) => {
    const d = sub(b, a), n = Math.hypot(...d);
    if (n < 1) return;
    const e = Math.max(n * .35, taille * .08) / n;
    ligne([a[0] - d[0] * e, a[1] - d[1] * e], [b[0] + d[0] * e, b[1] + d[1] * e], 1.3, [7, 5]);
  };
  const incl = (a, b) => {
    const d = b[0] >= a[0] ? sub(b, a) : sub(a, b);
    return iso(fr(Math.abs(Math.atan2(d[1], d[0]) * 180 / Math.PI), 0) + '°');
  };
  if (o.c_os) for (const [a, b] of OS[genre]) if (P[a] && P[b]) ligne(P[a], P[b], 2.4, pts[a][2] && pts[b][2] ? null : [3, 5]);
  if (o.c_axes) {
    if (genre === 'humain') {
      for (const [a, b, t] of [['épaule g', 'épaule d', 'Épaules {}'], ['hanche g', 'hanche d', 'Hanches {}']]) {
        if (!P[a] || !P[b]) continue;
        droite(P[a], P[b]);
        const q = P[a][0] > P[b][0] ? P[a] : P[b];
        if (details) ecrire(q[0] + taille * .09, q[1], T(t, incl(P[a], P[b])));
      }
      if (P.cou && P.bassin) {                     // aplomb : verticale du cou ; rejet : écart du bassin
        const c = P.cou, b = P.bassin, bas = Math.max(...ys) + taille * .03;
        ligne(c, [c[0], bas], 1.3, [9, 4, 2, 4]);
        ligne([c[0], b[1]], b, 3.2);
        if (details) {
          ecrire(c[0] + 6, b[1] + 14, T('Rejet {}', nombre(Math.abs(b[0] - c[0]) / pxCm())));
          ecrire(c[0] + 6, bas, T('Aplomb'));
        }
      }
    } else {
      for (const [a, b] of [['encolure', 'queue'], ['nez', 'encolure']]) if (P[a] && P[b]) droite(P[a], P[b]);
      if (details && P.encolure && P.queue)
        ecrire((P.encolure[0] + P.queue[0]) / 2, (P.encolure[1] + P.queue[1]) / 2 - 14, T('Dos {}', incl(P.encolure, P.queue)));
    }
  }
  if (o.c_croix) {
    const m = MEMBRES[genre].filter(([a, b]) => P[a] && P[b]);
    m.forEach(([a, b], i) => m.slice(i + 1).forEach(([c, d]) => {
      const q = new Set([a, b, c, d]).size === 4 && croisement(P[a], P[b], P[c], P[d]);
      if (!q) return;
      const t = 6 * k, L = [[q[0], q[1] - t], [q[0] + t, q[1]], [q[0], q[1] + t], [q[0] - t, q[1]], [q[0], q[1] - t]];
      trait(L, 'rgba(0,0,0,.63)', 4 * k); trait(L, '#fff', 2 * k);
    }));
  }
  if (o.c_points) for (const n of noms) {
    g.beginPath(); g.arc(P[n][0], P[n][1], 4.5 * k, 0, 7);
    g.fillStyle = pts[n][2] ? col : '#282828'; g.fill();
    g.strokeStyle = pts[n][2] ? 'rgba(0,0,0,.78)' : col; g.lineWidth = (pts[n][2] ? 1 : 1.5) * k; g.stroke();
  }
  if (o.c_angles && details) for (const s of [' g', ' d']) for (const [a, b, c] of ANGLES[genre]) {
    const A = P[a + s], B = P[b + s], D = P[c + s];
    if (!A || !B || !D) continue;
    const u = sub(A, B), v = sub(D, B);
    ecrire(B[0] + 9, B[1], fr(Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 / Math.PI), 0) + '°');
  }
  if (o.c_noms && details) for (const n of noms) ecrire(P[n][0] + 9, P[n][1] + 12, T(n));
}

// ---------------------------------------------------------------- gestes
const doigts = new Map();
let stylet = null;                                 // stylet posé : la paume est ignorée
let pince = null, tape = 0, bouge = false, depart = null;
const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function etatPince() {
  const [a, b] = [...doigts.values()];
  return {d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2};
}
cv.addEventListener('pointerdown', e => {
  if (!image || verrou) return;
  if (stylet !== null && e.pointerType === 'touch') return;
  if (e.pointerType === 'pen') { stylet = e.pointerId; doigts.clear(); trace = vise = null; }
  try { cv.setPointerCapture(e.pointerId); } catch { /* rien */ }
  const p = pos(e);
  doigts.set(e.pointerId, p);
  if (doigts.size === 2) { vise = trace = null; bouge = true; pince = etatPince(); dessiner(); return; }
  if (doigts.size > 2) return;
  bouge = false;
  depart = p;
  if (crayon && o.forme !== 'gomme') {
    trace = {t: o.forme, p: [versPhoto(...p)], c: o.couleur_dessin, e: o.ep_dessin};
    dessiner();
  } else if (outil) {
    // reprendre l'extrémité d'une mesure, sinon viser un nouveau point
    const seuil = e.pointerType === 'mouse' ? 10 : 24;
    let pres = null;
    if (!debut) mesures.forEach((m, i) => m.forEach((q, j) => {
      const s = versEcran(q), d = Math.hypot(s[0] - p[0], s[1] - p[1]);
      if (d < seuil && (!pres || d < pres.d)) pres = {d, i, j};
    }));
    vise = pres ? {type: 'bout', ...pres, avant: mesures[pres.i][pres.j], p: mesures[pres.i][pres.j]} : {type: 'point', p: versPhoto(...p)};
    dessiner();
  }
});
cv.addEventListener('pointermove', e => {
  if (!doigts.has(e.pointerId)) return;
  const av = doigts.get(e.pointerId), p = pos(e);
  doigts.set(e.pointerId, p);
  if (doigts.size >= 2) {
    if (doigts.size > 2) return;
    const n = etatPince();
    ox += n.x - pince.x; oy += n.y - pince.y;
    zoomer(n.d / pince.d, n.x, n.y);
    pince = n;
    return;
  }
  if (Math.hypot(p[0] - depart[0], p[1] - depart[1]) > 8) bouge = true;
  if (trace) {
    if (trace.t === 'libre') {
      const l = e.getCoalescedEvents?.() || [];
      for (const v of l.length ? l : [e]) {
        const q = versPhoto(...pos(v)), z = trace.p.at(-1);
        if (Math.hypot(q[0] - z[0], q[1] - z[1]) * E >= 1.5) trace.p.push(q);
      }
    } else trace.p = trace.t === 'point' ? [versPhoto(...p)] : [trace.p[0], versPhoto(...p)];
    dessiner();
  } else if (vise) {
    if (vise.type === 'bout') {
      vise.p = [vise.p[0] + (p[0] - av[0]) / E, vise.p[1] + (p[1] - av[1]) / E];
      mesures[vise.i] = mesures[vise.i].map((q, j) => j === vise.j ? vise.p : q);
    } else vise.p = versPhoto(...p);
    dessiner();
  } else if (!outil && !crayon && bouge) {
    ox += p[0] - av[0]; oy += p[1] - av[1];
    ajuste = false; borner(); dessiner();
  }
});
function fin(e) {
  if (e.pointerId === stylet) stylet = null;
  if (!doigts.has(e.pointerId)) return;
  doigts.delete(e.pointerId);
  if (doigts.size === 2) pince = etatPince();
  if (doigts.size) { depart = [...doigts.values()][0]; return; }
  if (trace) {
    const f = trace, l = i => f.p.map(q => q[i]);
    trace = null;
    const taille = Math.max(...[0, 1].map(i => l(i).reduce((a, b) => Math.max(a, b)) - l(i).reduce((a, b) => Math.min(a, b)))) * E;
    if (e.type === 'pointerup' && (f.t === 'point' || taille > 6)) { noter(); formes.push(f); garderNotes(); }
    majOutil();
    dessiner();
  } else if (crayon) {
    if (!bouge && e.type === 'pointerup') gommer(depart);
  } else if (vise) {
    if (e.type === 'pointercancel') {
      if (vise.type === 'bout') mesures[vise.i] = mesures[vise.i].map((q, j) => j === vise.j ? vise.avant : q);
    } else if (vise.type === 'point') {
      if (!debut) debut = vise.p;
      else if (Math.hypot(vise.p[0] - debut[0], vise.p[1] - debut[1]) * E > 5) { noter(); mesures.push([debut, vise.p]); debut = null; }
    }
    vise = null;
    garderNotes();
    majOutil();
    dessiner();
  } else if (!bouge && !outil && e.type === 'pointerup') {
    const t = performance.now();
    if (t - tape < 320) { position = avant; garderNotes(); ajuster(); tape = 0; }   // le premier toucher ne comptait pas
    else { tape = t; pointer(depart); }
  }
}
cv.addEventListener('pointerup', fin);
cv.addEventListener('pointercancel', fin);
cv.addEventListener('wheel', e => { e.preventDefault(); if (!verrou) zoomer(Math.exp(-e.deltaY * .0015), ...pos(e)); }, {passive: false});
for (const t of ['gesturestart', 'gesturechange', 'contextmenu']) document.addEventListener(t, e => e.preventDefault());

// ---------------------------------------------------------------- barre d'outils
const ICONES = {
  ouvrir: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 17l5-4 3 2.5L16 11l5 5"/>',
  ajuster: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  reel: '<path d="M6 8l2-1.5V17M16 8l2-1.5V17M12 10v.01M12 14v.01"/>',
  gris: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>',
  grille: '<rect x="4" y="4" width="16" height="16"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
  visage: '<circle cx="12" cy="9.5" r="6"/><path d="M6.8 12.5L8.5 18l2.4 2.5h2.2l2.4-2.5 1.7-5.5M6 9.5h12M12 3.5v17"/>',
  corps: '<circle cx="12" cy="4.5" r="2"/><path d="M12 6.5V14M6 10l6-2 6 2M12 14l-3.5 7M12 14l3.5 7"/>',
  regles: '<path d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4"/>',
  mesurer: '<path d="M5 19L19 5"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
  dessiner: '<path d="M4 20l1.2-4.6L16.5 4.1l3.4 3.4L8.6 18.8zM14 6.6l3.4 3.4"/>',
  verrou: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  reglages: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  masquer: '<path d="M4 5h16v14H4zM8 15h8"/><path d="M12 8v4M10.3 10.5L12 12.2l1.7-1.7"/>'};
const boutons = {};
function bouton(id, nom, fn, bascule) {
  const b = document.createElement('button');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[id]}</svg><span>${T(nom).replace('&', '&amp;')}</span>`;
  b.onclick = fn;
  if (bascule !== undefined) b.setAttribute('aria-pressed', !!bascule);
  $('barre').append(b);
  return boutons[id] = b;
}
const presse = (id, v) => boutons[id].setAttribute('aria-pressed', v);
function basculer(c) {
  regler(c, !o[c]);
  presse(c, o[c]);
  if (c === 'regles' && ajuste) ajuster();
  if (c === 'visage' || c === 'corps') {
    if (o[c] && pannes[c]) fait[c] = null;         // nouvel essai après une panne
    if (!o[c]) dire('');
    analyser();
  }
}
const ouvrir = () => $('fichier').click();
bouton('ouvrir', 'Ouvrir', ouvrir);
bouton('grille', 'Grille', () => basculer('grille'), o.grille);
bouton('visage', 'Visage', () => basculer('visage'), o.visage);
bouton('corps', 'Corps', () => basculer('corps'), o.corps);
bouton('gris', 'N&B', () => basculer('gris'), o.gris);
bouton('mesurer', 'Mesurer', () => {
  outil = !outil; crayon = false; debut = vise = trace = null;
  presse('mesurer', outil); presse('dessiner', false); majOutil(); dessiner();
}, false);
bouton('dessiner', 'Dessiner', () => {
  crayon = !crayon; outil = false; debut = vise = trace = null;
  if (crayon && !o.dessin) { regler('dessin', true); champs.dessin.checked = true; }
  presse('dessiner', crayon); presse('mesurer', false); majOutil(); dessiner();
}, false);
bouton('reglages', 'Réglages', () => panneau($('panneau').hidden), false);
bouton('verrou', 'Verrouiller', () => {
  verrou = !verrou; doigts.clear();
  presse('verrou', verrou);
  dire(verrou ? T('Photo verrouillée : votre main ne la déplacera pas') : '', 2500);
}, false);
bouton('masquer', 'Masquer', () => plein(true));
bouton('ajuster', 'Ajuster', ajuster);
bouton('reel', 'Taille 1:1', () => image && zoomer(o.pxcm / pxCm()));
bouton('regles', 'Règles', () => basculer('regles'), o.regles);

function panneau(v) { $('panneau').hidden = !v; presse('reglages', v); }
function plein(v) {
  if (v) panneau(false);
  $('barre').hidden = v;
  $('rendre').hidden = !v;
}
function majOutil() {
  $('outils').hidden = !(outil || crayon) || !image;
  $('consigne').hidden = crayon;
  $('forme').hidden = $('encre').hidden = !crayon;
  $('consigne').textContent = T(debut ? 'Second point' : 'Premier point');
  $('annuler').disabled = !debut && !histo.length;
  $('effacer').disabled = crayon ? !formes.length : !debut && !mesures.length;
}
$('rendre').onclick = () => plein(false);
$('fermer').firstChild.onclick = () => panneau(false);
$('annuler').onclick = () => {
  if (debut) debut = null; else if (histo.length) [mesures, formes] = histo.pop();
  garderNotes(); majOutil(); dessiner();
};
$('effacer').onclick = () => {
  noter();
  if (crayon) formes = []; else { debut = null; mesures = []; }
  garderNotes(); majOutil(); dessiner();
};
for (const [v, t] of [['libre', 'Tracé libre'], ['trait', 'Trait'], ['ovale', 'Ovale'], ['point', 'Point'], ['gomme', 'Gomme']]) $('forme').append(new Option(T(t), v));
$('forme').value = o.forme;
$('forme').onchange = () => regler('forme', $('forme').value);
$('encre').value = o.couleur_dessin;
$('encre').oninput = () => regler('couleur_dessin', $('encre').value);
$('ouvrir2').onclick = ouvrir;
$('fichier').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) charger(f); };
document.addEventListener('paste', e => { const f = [...e.clipboardData.files].find(x => x.type.startsWith('image/')); if (f) charger(f); });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) charger(f); });

// ---------------------------------------------------------------- réglages
const suivis = [], champs = {};                    // champs à mettre à jour quand une photo reprend ses réglages
function regler(c, v) { o[c] = v; garder(); majAide(); dessiner(); }
function reglerFeuille(c, v) { regler(c, v); ajuster(); garderNotes(); }
function titre(t) { const h = document.createElement('h2'); h.textContent = T(t); $('panneau').append(h); }
function ligne(t, ...el) {
  const l = document.createElement('label');
  l.className = 'l';
  const s = document.createElement('span');
  s.textContent = T(t);
  l.append(s, ...el);
  $('panneau').append(l);
  return l;
}
function entree(type, attrs) { return Object.assign(document.createElement('input'), {type, ...attrs}); }
function curseur(t, c, min, max, suf = '') {
  const i = entree('range', {min, max}), s = document.createElement('output');
  i.value = o[c];
  s.textContent = iso(o[c] + suf);
  i.oninput = () => { s.textContent = iso(i.value + suf); regler(c, +i.value); };
  return ligne(t, i, s);
}
function cm(t, c, min, max, fn) {
  const i = champs[c] = entree('number', {min, max, step: .1, inputMode: 'decimal'});
  i.value = o[c];
  i.onchange = () => {
    const v = parseFloat(i.value);
    if (v >= 0) fn(c, Math.max(min, Math.min(max, v)));
    i.value = o[c];
  };
  return ligne(T(t) + ' (cm)', i);
}
/** Longueur sans limite, gardée en cm, saisie en mètres si l'unité est le mètre. */
const dims = [];
const majDims = () => dims.forEach(f => f());
function dim(t, c, min, fn) {
  const i = entree('number', {min: 0, step: 'any', inputMode: 'decimal'}), l = ligne(t, i), k = () => o.unite === 'm' ? 100 : 1;
  const montrer = () => { i.value = +(o[c] / k()).toFixed(4); l.firstChild.textContent = `${T(t)} (${iso(k() > 1 ? 'm' : 'cm')})`; };
  i.onchange = () => {
    const v = parseFloat(i.value) * k();
    if (v > 0 && isFinite(v)) fn(c, Math.max(min, v));
    montrer();
  };
  dims.push(montrer);
  montrer();
  return l;
}
function choix(t, c, vals, fn) {
  const s = champs[c] = document.createElement('select');
  for (const [v, n] of vals) s.append(new Option(T(n), v));
  s.value = o[c];
  s.onchange = () => fn(c, s.value);
  return ligne(t, s);
}
function cocher(t, c, fn = regler) {
  const i = champs[c] = entree('checkbox', {checked: o[c]});
  i.onchange = () => fn(c, i.checked);
  return ligne(t, i);
}
function teinte(t, c) {
  const i = entree('color', {value: o[c]});
  i.oninput = () => regler(c, i.value);
  return ligne(t, i);
}
function action(t, fn) {
  const b = document.createElement('button');
  b.className = 'b'; b.textContent = T(t); b.onclick = fn;
  $('panneau').append(b);
  return b;
}
function aide(t = '') {
  const p = document.createElement('p');
  p.className = 'aide'; p.textContent = t;
  $('panneau').append(p);
  return p;
}
const actif = (l, f) => suivis.push(() => { l.classList.toggle('non', !f()); l.querySelector('input,select').disabled = !f(); });
const visible = (l, f) => suivis.push(() => { l.hidden = !f(); });

titre('Feuille et mesures');
choix('Format', 'format', [['A4', 'A4'], ['A3', 'A3'], ['toile', 'Toile'], ['libre', 'Libre']], reglerFeuille);
const papier = () => o.format === 'A4' || o.format === 'A3', toileOk = () => o.format === 'toile';
choix('Unité', 'unite', [['mm', 'mm'], ['cm', 'cm'], ['m', 'm']], (c, v) => { regler(c, v); majDims(); });
visible(choix('Orientation', 'orientation', [['auto', 'Automatique'], ['portrait', 'Portrait'], ['paysage', 'Paysage']], reglerFeuille), papier);
visible(cm('Marge', 'marge', 0, 8, reglerFeuille), papier);
visible(dim('Largeur de la toile', 'toile_l', 1, reglerFeuille), toileOk);
visible(dim('Hauteur de la toile', 'toile_h', 1, reglerFeuille), toileOk);
visible(action('Hauteur selon la photo', () => {
  if (!image) return;
  reglerFeuille('toile_h', +(o.toile_l * image.height / image.width).toFixed(4));
  majDims();
}), toileOk);
visible(aide(T('Toile, mur ou fresque : aucune limite de taille. La photo est centrée sans être déformée.')), toileOk);
visible(dim('Largeur du dessin', 'papier', 1, reglerFeuille), () => o.format === 'libre');
action('Calibrer la taille réelle…', () => {
  $('calib').hidden = false;
  $('calibVal').value = o.pxcm;
  $('calibVal').oninput();
});
titre('Grille');
choix('Régler par', 'grille_mode', [['nombre', 'Nombre'], ['taille', 'Taille']], regler);
visible(curseur('Cases en largeur', 'colonnes', 2, 200), () => o.grille_mode === 'nombre');
visible(dim('Côté des cases', 'case_cm', .1, regler), () => o.grille_mode === 'taille');
curseur('Épaisseur', 'epaisseur', 1, 6);
curseur('Opacité', 'opacite', 10, 100, ' %');
teinte('Couleur', 'couleur_grille');
cocher('Numéroter les cases', 'numeros');
const tracer = aide();
titre('Dessin');
cocher('Distances aux bords au toucher', 'bords');
aide(T('Touchez un endroit de la photo : ses distances aux quatre bords du papier s\'affichent. Touchez-le de nouveau pour les enlever.'));
cocher('Afficher mes repères', 'dessin');
curseur('Épaisseur', 'ep_dessin', 1, 8);
curseur('Opacité', 'op_dessin', 10, 100, ' %');
aide(T('Vos repères et mesures sont gardés pour chaque photo, sans copier la photo.'));
titre('Repères du visage');
choix('Modèle', 'modele', [['detaille', 'Détaillé'], ['loomis', 'Loomis'], ['plans', 'Plans']], (c, v) => { regler(c, v); if (!o.visage) basculer('visage'); });
for (const [m, t, c] of [['detaille', 'Points', 'points'], ['detaille', 'Contours', 'contours'],
  ['detaille', 'Lignes de proportion', 'axes'], ['loomis', 'Boule et plans de côté', 'l_boule'],
  ['loomis', 'Axe et tiers du visage', 'l_tiers'], ['loomis', 'Mâchoire', 'l_machoire'],
  ['plans', 'Plans du visage', 'p_faces'], ['plans', 'Ombrer les plans', 'p_ombre'],
  ['plans', 'Grille de proportions', 'p_canon'], ['plans', 'Contour du crâne', 'p_crane']])
  visible(cocher(t, c), () => o.modele === m);
curseur('Opacité', 'op_visage', 10, 100, ' %');
teinte('Couleur', 'couleur_visage');
titre('Structure du corps');
choix('Sujet', 'sujet', [['auto', 'Automatique'], ['humain', 'Humain'], ['animal', 'Animal']], (c, v) => { regler(c, v); analyser(); });
for (const [t, c] of [['Articulations', 'c_points'], ['Squelette', 'c_os'], ['Axes, aplomb et rejet', 'c_axes'],
  ['Points de croisement', 'c_croix'], ['Angles', 'c_angles'], ['Noms', 'c_noms']]) cocher(t, c);
curseur('Opacité', 'op_corps', 10, 100, ' %');
teinte('Couleur', 'couleur_corps');
titre('Appareil');
choix('Langue', 'langue', LANGUES, async (c, v) => { regler(c, v); if (fichierPhoto) await base('photo', fichierPhoto); location.reload(); });
cocher('Rouvrir la dernière photo au démarrage (garde une copie)', 'reprise', (c, v) => { regler(c, v); base('photo', v && fichierPhoto ? fichierPhoto : null); });
cocher('Garder l\'écran allumé', 'eveil', (c, v) => { regler(c, v); eveiller(); });
const horsLigne = action('Tout télécharger pour l\'usage hors ligne', async () => {
  horsLigne.disabled = true;
  try {
    await telecharger(TOUT, (n, t) => { horsLigne.textContent = T('Téléchargement {} / {}…', n, t); });
    await navigator.storage?.persist?.();
    horsLigne.textContent = T('Prêt pour l\'usage hors ligne');
  } catch {
    horsLigne.textContent = T('Échec : vérifiez la connexion et réessayez');
    horsLigne.disabled = false;
  }
});
const TOUT = [...FICHIERS_VISAGE, ...FICHIERS_CORPS];
if (APK) horsLigne.hidden = true;
enCache(TOUT).then(v => { if (v) { horsLigne.textContent = T('Prêt pour l\'usage hors ligne'); horsLigne.disabled = true; } });
if (window.AndroidPM?.licence) {
  titre('Licence');
  const l = JSON.parse(AndroidPM.licence());
  aide(l.mode === 'trial' ? T('Version d\'essai, jours restants : {}', l.jours)
    : T('Licence activée') + (l.proprietaire ? ` (${iso(l.proprietaire)})` : ''));
  action(l.mode === 'trial' ? 'Acheter ou saisir une clé…' : 'Gérer la licence…', () => AndroidPM.pageLicence());
}
aide('Developed by Lassaad Turki');

function majAide() {
  suivis.forEach(f => f());
  if (!image) { tracer.textContent = ''; return; }
  const lc = largeur(), hc = lc * image.height / image.width, c = caseCm(), f = feuille();
  tracer.textContent = T('À tracer : cases de {}, photo de {}', iso(o.unite === 'mm' ? fr(c * 10, 1) + ' mm' : o.unite === 'm' ? fr(c / 100, 3) + ' m' : fr(c, 2) + ' cm'),
    iso(nombre(lc, false) + ' × ' + nombre(hc)));
  if (f) tracer.textContent = T('{}, à {} du bord gauche et {} du haut', tracer.textContent, nombre((f[0] - lc) / 2), nombre((f[1] - hc) / 2));
  tracer.textContent += '.';
}
$('calibVal').oninput = () => { $('carte').style.width = $('calibVal').value * 5.398 + 'px'; };
$('calibOk').onclick = () => { regler('pxcm', +$('calibVal').value); $('calib').hidden = true; if (image) zoomer(o.pxcm / pxCm()); };

// ---------------------------------------------------------------- écran allumé, installation, démarrage
let veille = null;
async function eveiller() {
  if (window.AndroidPM) { AndroidPM.ecran(!!(o.eveil && image)); return; }
  try {
    if (o.eveil && image && document.visibilityState === 'visible') {
      if (!veille || veille.released) veille = await navigator.wakeLock.request('screen');
    } else if (veille && !o.eveil) { await veille.release(); veille = null; }
  } catch { /* non pris en charge ou batterie faible */ }
}
document.addEventListener('visibilitychange', eveiller);

const installe = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!installe && !APK) {
  let invite = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('installer').hidden = false; $('aideInstall').hidden = true; });
  $('installer').onclick = async () => { await invite?.prompt(); $('installer').hidden = true; };
  addEventListener('appinstalled', () => { $('installer').hidden = true; $('aideInstall').hidden = true; });
  $('aideInstall').hidden = false;
  $('aideInstall').textContent = T(IOS ? 'Pour installer : dans Safari, touchez Partager, puis « Sur l\'écran d\'accueil ».'
    : 'Pour installer : menu ⋮ du navigateur, puis « Installer l\'application ».');
}
new ResizeObserver(() => {
  const r = $('scene').getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1);
  W = r.width; H = r.height;
  cv.width = Math.round(W * d); cv.height = Math.round(H * d);
  if (image) { if (ajuste) ajuster(); else borner(); }
  demande = false;
  peindre();
}).observe($('scene'));

if (!APK && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
majAide();
majOutil();
(async () => {
  // photo présente : option cochée, changement de langue, ou version précédente de l'application
  const [p, m] = [await base('photo'), await base('mesures')];
  if (p && !image && await charger(p, true) && Array.isArray(m) && m.length && !mesures.length) {
    mesures = m; garderNotes(); majOutil(); dessiner();
  }
  base('mesures', null);
  if (p && !o.reprise) base('photo', null);
})();
/** Bouton Retour d'Android : vrai s'il restait quelque chose à fermer. */
window.retour = () => {
  if (!$('calib').hidden) $('calib').hidden = true;
  else if (!$('panneau').hidden) panneau(false);
  else if ($('barre').hidden) plein(false);
  else if (outil) boutons.mesurer.click();
  else if (crayon) boutons.dessiner.click();
  else if (position) { position = null; garderNotes(); dessiner(); }
  else return false;
  return true;
};
window.__pm = {get etat() { return {E, ox, oy, W, H, mesures, formes, position, trace, cleNotes, debut, lesVisages, lesCorps, occupe, o, image, verrou, ajuste}; }, pxCm: () => pxCm(), largeur, page};
