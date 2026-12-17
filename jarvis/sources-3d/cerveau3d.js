// Le cerveau 3D de Jarvis (WebGL / Three.js).
// Une CARTE, pas un décor : chaque région est une catégorie, chaque neurone un élément en cours.
// Ce fichier est la SOURCE. Le fichier utilisé par l'interface est interface/vendor/cerveau3d.js
// (Three.js y est inclus : aucun CDN au lancement). Voir sources-3d/LISEZMOI.md pour le reconstruire.
import {
  WebGLRenderer, Scene, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial,
  NormalBlending, LineSegments, InstancedMesh, SphereGeometry, MeshBasicMaterial, Object3D, Color, Vector3,
  DynamicDrawUsage, Group, Mesh, CapsuleGeometry, CylinderGeometry, TorusGeometry, MeshStandardMaterial, AmbientLight, DirectionalLight, PointLight,
} from 'three';

// ----- Les régions : place et couleur FIXES ---------------------------------------------------
export const REGIONS = {
  priorites: { nom: 'À traiter en priorité', couleur: '#f5a300', centre: [0, 0.0, 0.02], rayon: 0.4 },
  paiements: { nom: 'Paiements', couleur: '#2f7fd8', centre: [-0.66, 0.05, 0.0], rayon: 0.5 },
  rdv: { nom: 'Rendez-vous', couleur: '#12b886', centre: [0.66, 0.05, 0.0], rayon: 0.5 },
  infos: { nom: 'Infos importantes', couleur: '#7c5cf0', centre: [0, 0.36, 0.5], rayon: 0.5 },
  colis: { nom: 'Colis', couleur: '#12a4d0', centre: [0, 0.14, -0.58], rayon: 0.46 },
  verifier: { nom: 'À vérifier', couleur: '#e83e9b', centre: [0, -0.4, 0.38], rayon: 0.46 },
};
export const ORDRE = Object.keys(REGIONS);
const NIVEAU_COULEUR = [null, '#f2a900', '#ff7a1a', '#e5253a'];   // jaune, orange, rouge : réservés aux urgences

const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;

function webglDisponible() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

// ----- Géométrie : nuage de points en deux hémisphères, généré UNE fois ------------------------
function regionDe(x, y, z) {
  let meilleur = 'priorites', d2 = Infinity;
  for (const id of ORDRE) {
    const [cx, cy, cz] = REGIONS[id].centre;
    let d = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
    if (id === 'priorites') d *= 0.9;
    if (d < d2) { d2 = d; meilleur = id; }
  }
  return meilleur;
}

function genererCerveau(n, rnd) {
  const pos = new Float32Array(n * 3), reg = new Float32Array(n), graine = new Float32Array(n), taille = new Float32Array(n);
  const parRegion = Object.fromEntries(ORDRE.map((id) => [id, []]));
  for (let i = 0; i < n; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    const cosT = rnd() * 2 - 1, sinT = Math.sqrt(1 - cosT * cosT), phi = rnd() * Math.PI * 2;
    const t = rnd() < 0.62 ? 1 : Math.cbrt(rnd());                      // surface surtout, un peu de volume
    const lx = sinT * Math.cos(phi) * t, ly = cosT * t, lz = sinT * Math.sin(phi) * t;
    const plis = t > 0.9 ? 1 + 0.07 * Math.sin(6.3 * lx + 3 * ly) * Math.sin(5.1 * lz + 4 * ly) + 0.04 * Math.sin(11 * ly + 9 * lz) : 1;
    let x = lx * 0.92 * plis, y = ly * 0.64 * plis, z = lz * 0.8 * plis;   // un seul cerveau, compact
    y = y < -0.3 ? -0.3 + (y + 0.3) * 0.55 : y;                         // dessous aplati
    x *= 1 - 0.14 * Math.max(0, -z / 0.8);                              // arrière un peu plus étroit
    if (rnd() < 0.13) { x = (rnd() + rnd() + rnd() - 1.5) * 0.3; y = (rnd() + rnd() + rnd() - 1.5) * 0.26; z = 0.02 + (rnd() + rnd() + rnd() - 1.5) * 0.3; }   // le cœur : un amas dense au centre
    const r = regionDe(x, y, z);
    pos.set([x, y, z], i * 3);
    reg[i] = ORDRE.indexOf(r);
    graine[i] = rnd();
    taille[i] = (t > 0.9 ? 1 : 0.7) * (0.7 + rnd() * 0.9);
    parRegion[r].push(i);
  }
  return { pos, reg, graine, taille, parRegion };
}


// Nuage de points en forme de micro (tête arrondie, étrier en U, tige, pied) : le mini-cerveau de la commande vocale
function genererMicroForme(n, rnd) {
  const pos = new Float32Array(n * 3), reg = new Float32Array(n), graine = new Float32Array(n), taille = new Float32Array(n);
  const sph = () => { const c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c), f = rnd() * Math.PI * 2; return [s * Math.cos(f), c, s * Math.sin(f)]; };
  for (let i = 0; i < n; i++) {
    const q = rnd(); let x, y, z, r;
    if (q < 0.5) {                                   // tête : capsule, surtout en surface
      const t = rnd() < 0.8 ? 1 : Math.cbrt(rnd()), R = 0.27 * t;
      if (rnd() < 0.5) { const f = rnd() * Math.PI * 2; x = Math.cos(f) * R; z = Math.sin(f) * R; y = 0.25 + (rnd() - 0.5) * 0.34; }
      else { const [a, b, c] = sph(); x = a * R; z = c * R; y = 0.25 + (b >= 0 ? 0.17 : -0.17) + b * R; }
      r = Math.min(2, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 3));
    } else if (q < 0.72) {                           // étrier en U autour de la tête
      const a = rnd() * Math.PI, R = 0.4 + (rnd() - 0.5) * 0.05;
      x = Math.cos(a) * R; y = 0.25 - Math.sin(a) * R * 1.05; z = (rnd() - 0.5) * 0.07; r = 3;
    } else if (q < 0.82) {                           // tige
      const a = rnd() * Math.PI * 2, R = 0.045 * Math.sqrt(rnd() * 0.6 + 0.4);
      x = Math.cos(a) * R; z = Math.sin(a) * R; y = -0.17 - rnd() * 0.33; r = 4;
    } else {                                         // pied : disque
      const a = rnd() * Math.PI * 2, R = 0.32 * Math.sqrt(rnd());
      x = Math.cos(a) * R; z = Math.sin(a) * R; y = -0.55 + (R > 0.25 ? 0.015 : 0) + rnd() * 0.04; r = 5;
    }
    const k = 1.3;
    pos.set([x * k, (y - 0.07) * k, z * k], i * 3);
    reg[i] = r; graine[i] = rnd(); taille[i] = 0.75 + rnd() * 0.8;
  }
  return { pos, reg, graine, taille };
}

function genererSynapses(pos, reg, n, rnd, rayon = 0.2) {
  const cellule = rayon, grille = new Map();
  const cle = (x, y, z) => `${Math.floor(x / cellule)},${Math.floor(y / cellule)},${Math.floor(z / cellule)}`;
  for (let i = 0; i < n; i++) { const k = cle(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); (grille.get(k) || grille.set(k, []).get(k)).push(i); }
  const voisins = Array.from({ length: n }, () => []);
  const aretes = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / cellule), cy = Math.floor(y / cellule), cz = Math.floor(z / cellule);
    const proches = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const j of grille.get(`${cx + dx},${cy + dy},${cz + dz}`) || []) {
        if (j <= i) continue;
        const d = (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2;
        if (d < rayon * rayon) proches.push([d, j]);
      }
    }
    proches.sort((a, b) => a[0] - b[0]);
    for (const [, j] of proches.slice(0, 2 + (rnd() < 0.4 ? 1 : 0))) { aretes.push([i, j]); voisins[i].push(j); voisins[j].push(i); }
  }
  // Liens courbes : chaque arête est un arc (courbe de Bézier) découpé en SEG segments, jamais une droite
  const SEG = 5;
  const p = new Float32Array(aretes.length * SEG * 6), r = new Float32Array(aretes.length * SEG * 2);
  aretes.forEach(([a, b], k) => {
    const A = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], B = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
    const lon = Math.hypot(dx, dy, dz) || 1;
    let ox = rnd() - 0.5, oy = rnd() - 0.5, oz = rnd() - 0.5;                 // direction de la courbure, perpendiculaire au lien
    const dot = (ox * dx + oy * dy + oz * dz) / (lon * lon);
    ox -= dot * dx; oy -= dot * dy; oz -= dot * dz;
    const on = Math.hypot(ox, oy, oz) || 1, amp = lon * (0.14 + rnd() * 0.22);
    const C = [(A[0] + B[0]) / 2 + (ox / on) * amp, (A[1] + B[1]) / 2 + (oy / on) * amp, (A[2] + B[2]) / 2 + (oz / on) * amp];
    const pt = (u) => [0, 1, 2].map((i) => (1 - u) * (1 - u) * A[i] + 2 * (1 - u) * u * C[i] + u * u * B[i]);
    let prec = A;
    for (let q = 1; q <= SEG; q++) {
      const cur = q === SEG ? B : pt(q / SEG);
      const o = (k * SEG + q - 1);
      p.set([...prec, ...cur], o * 6);
      r[o * 2] = reg[a]; r[o * 2 + 1] = reg[a];
      prec = cur;
    }
  });
  return { p, r, voisins, nombre: aretes.length * SEG };
}

// ----- Shaders (lueur additive maîtrisée : pas de post-traitement, donc léger) ---------------------
const COMMUN = `
uniform float uTime, uActivite, uMic, uMot, uExposition, uCam;
vec3 flux(vec3 p, float t) {   // dérive continue + tourbillon autour du cœur : même déplacement pour un point et pour les fils qui y sont attachés
  vec3 d = 0.06 * vec3(sin(t * 0.7 + p.y * 6.0 + p.z * 3.0), sin(t * 0.6 + p.z * 6.0 + p.x * 3.0), sin(t * 0.65 + p.x * 6.0 + p.y * 3.0));
  float a = (0.3 * sin(t * 0.21) + 0.12) * clamp(1.25 - length(p), 0.0, 1.0);
  float c = cos(a), s = sin(a);
  d.x += p.x * (c - 1.0) - p.z * s; d.z += p.x * s + p.z * (c - 1.0);
  return d;
}
vec3 teinte(vec3 c, float a) {   // fait tourner la couleur dans le temps (espace YIQ)
  float cs = cos(a), sn = sin(a);
  float Y = dot(c, vec3(0.299, 0.587, 0.114)), I = dot(c, vec3(0.596, -0.274, -0.322)), Q = dot(c, vec3(0.211, -0.523, 0.312));
  float I2 = I * cs - Q * sn, Q2 = I * sn + Q * cs;
  return clamp(vec3(Y + 0.956 * I2 + 0.621 * Q2, Y - 0.272 * I2 - 0.647 * Q2, Y - 1.106 * I2 + 1.703 * Q2), 0.0, 1.0);
}
uniform float uForce[6]; uniform float uRouge[6]; uniform float uVis[6]; uniform vec3 uCouleur[6];
vec3 couleurDe(int r) { return mix(uCouleur[r], vec3(0.9, 0.15, 0.22), uRouge[r]); }
`;
const VS_POINTS = COMMUN + `
uniform float uPx, uEchelle;
attribute float aRegion, aGraine, aTaille;
varying vec3 vCol; varying float vA;
void main() {
  int r = int(aRegion + 0.5);
  float f = uForce[r];
  vec3 p = position + flux(position, uTime);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float avant = clamp(0.5 + (uCam - (-mv.z)) / 1.7, 0.0, 1.0);          // profondeur de champ : l'avant est net et lumineux, l'arrière s'estompe
  float nappe = 0.5 + 0.5 * sin(dot(position, vec3(2.3, 1.4, 1.9)) * 3.2 - uTime * 0.32);   // nappes de lumière qui coulent, très lentement
  float onde = uMic * max(sin(length(position) * 9.0 - uTime * 5.0), 0.0);
  float cascade = uActivite * step(0.8, fract(aGraine * 7.0 + uTime * 0.8));
  float lum = (0.42 + 0.3 * nappe + 0.3 * avant) * uVis[r] + f * 0.9 + cascade * 0.9 + onde * 0.9 + uMot * 0.45;
  vec3 col = teinte(couleurDe(r), (1.0 - f) * 0.6 * sin(uTime * 0.11 + dot(position, vec3(1.7, 1.1, 1.3)) * 2.2));
  vCol = col; vA = clamp(lum, 0.0, 1.5);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aTaille * 0.03 * uPx * uEchelle * (0.8 + 0.5 * avant) * (1.0 + f * 0.7 + onde * 0.5) / -mv.z;
}`;
const FS_POINTS = `
varying vec3 vCol; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d); a *= a;
  gl_FragColor = vec4(pow(vCol, vec3(0.4545)), a * clamp(vA, 0.0, 1.0));
}`;
const VS_LIGNES = COMMUN + `
attribute float aRegion;
varying vec3 vCol; varying float vA;
void main() {
  int r = int(aRegion + 0.5);
  vCol = teinte(couleurDe(r), (1.0 - uForce[r]) * 0.6 * sin(uTime * 0.11 + dot(position, vec3(1.7, 1.1, 1.3)) * 2.2));
  vA = (0.62 + 0.38 * uForce[r] + 0.25 * uActivite * (0.5 + 0.5 * sin(uTime * 3.0 + float(r)))) * uVis[r];
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + flux(position, uTime), 1.0);
}`;
const FS_LIGNES = `
varying vec3 vCol; varying float vA; uniform float uExposition;
void main() { gl_FragColor = vec4(pow(vCol, vec3(0.4545)), clamp(vA, 0.0, 1.0)); }`;
const VS_IMPULSIONS = `
attribute float aTaille; attribute vec3 aCouleur; attribute float aAlpha;
uniform float uPx, uEchelle; varying vec3 vCol; varying float vA;
void main() {
  vCol = aCouleur; vA = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aTaille * uPx * uEchelle / -mv.z;
}`;

const uniformesCommuns = () => ({
  uTime: { value: 0 }, uActivite: { value: 0 }, uMic: { value: 0 }, uMot: { value: 0 }, uExposition: { value: 1 }, uCam: { value: 3.6 },
  uForce: { value: new Array(6).fill(0) }, uRouge: { value: new Array(6).fill(0) }, uVis: { value: new Array(6).fill(1) },
  uCouleur: { value: ORDRE.map((id) => new Color(REGIONS[id].couleur)) },
});

/**
 * Crée le cerveau dans `conteneur` (un élément qui reçoit le canvas WebGL).
 * Retourne le contrôleur, ou null si WebGL n'est pas disponible (l'interface retombe alors sur le réseau 2D).
 * options : { eco, mouvementReduit, onSurvol(id|null), onClic(id|null), onEtiquettes(positions) }
 */
export function creer(conteneur, options = {}) {
  if (!webglDisponible()) return null;
  const mobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
  let eco = options.eco ?? mobile;
  const reduit = options.mouvementReduit ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  let renderer;
  try { renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' }); }
  catch { return null; }
  const canvas = renderer.domElement;
  canvas.id = 'cerveau3d';
  canvas.setAttribute('aria-hidden', 'true');
  conteneur.prepend(canvas);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 50);
  const rnd = mulberry32(20261215);
  const N = eco ? 1100 : 2600;
  const cerveau = genererCerveau(N, rnd);
  const synapses = genererSynapses(cerveau.pos, cerveau.reg, N, rnd);

  // Neurones (nuage de points)
  const unif = uniformesCommuns();
  const matPoints = new ShaderMaterial({ uniforms: { ...unif, uPx: { value: 1 }, uEchelle: { value: 1 } }, vertexShader: VS_POINTS,
    fragmentShader: FS_POINTS, transparent: true, depthWrite: false, blending: NormalBlending });
  const gPoints = new BufferGeometry();
  gPoints.setAttribute('position', new Float32BufferAttribute(cerveau.pos, 3));
  gPoints.setAttribute('aRegion', new Float32BufferAttribute(cerveau.reg, 1));
  gPoints.setAttribute('aGraine', new Float32BufferAttribute(cerveau.graine, 1));
  gPoints.setAttribute('aTaille', new Float32BufferAttribute(cerveau.taille, 1));
  const points = new Points(gPoints, matPoints);
  points.frustumCulled = false;

  // Synapses (lignes)
  const matLignes = new ShaderMaterial({ uniforms: unif, vertexShader: VS_LIGNES, fragmentShader: FS_LIGNES,
    transparent: true, depthWrite: false, blending: NormalBlending });
  const gLignes = new BufferGeometry();
  gLignes.setAttribute('position', new Float32BufferAttribute(synapses.p, 3));
  gLignes.setAttribute('aRegion', new Float32BufferAttribute(synapses.r, 1));
  const lignes = new LineSegments(gLignes, matLignes);
  lignes.frustumCulled = false;

  // Éléments en cours : un neurone par élément (InstancedMesh) + une lueur
  const MAX_ITEMS = 96;
  const instances = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ color: 0xffffff }), MAX_ITEMS);
  instances.instanceMatrix.setUsage(DynamicDrawUsage);
  instances.count = 0; instances.frustumCulled = false;
  const gLueur = new BufferGeometry();
  const lueurPos = new Float32Array(MAX_ITEMS * 3), lueurTaille = new Float32Array(MAX_ITEMS),
    lueurCouleur = new Float32Array(MAX_ITEMS * 3), lueurAlpha = new Float32Array(MAX_ITEMS);
  gLueur.setAttribute('position', new Float32BufferAttribute(lueurPos, 3).setUsage(DynamicDrawUsage));
  gLueur.setAttribute('aTaille', new Float32BufferAttribute(lueurTaille, 1).setUsage(DynamicDrawUsage));
  gLueur.setAttribute('aCouleur', new Float32BufferAttribute(lueurCouleur, 3).setUsage(DynamicDrawUsage));
  gLueur.setAttribute('aAlpha', new Float32BufferAttribute(lueurAlpha, 1).setUsage(DynamicDrawUsage));
  const matLueur = new ShaderMaterial({ uniforms: { uPx: { value: 1 }, uEchelle: { value: 1 } }, vertexShader: VS_IMPULSIONS,
    fragmentShader: FS_POINTS,
    transparent: true, depthWrite: false, blending: NormalBlending });
  const lueur = new Points(gLueur, matLueur); lueur.frustumCulled = false;

  // Impulsions : des étincelles qui voyagent le long des synapses
  const MAX_IMP = 72;
  const gImp = new BufferGeometry();
  const impPos = new Float32Array(MAX_IMP * 3), impTaille = new Float32Array(MAX_IMP), impCouleur = new Float32Array(MAX_IMP * 3), impAlpha = new Float32Array(MAX_IMP);
  gImp.setAttribute('position', new Float32BufferAttribute(impPos, 3).setUsage(DynamicDrawUsage));
  gImp.setAttribute('aTaille', new Float32BufferAttribute(impTaille, 1).setUsage(DynamicDrawUsage));
  gImp.setAttribute('aCouleur', new Float32BufferAttribute(impCouleur, 3).setUsage(DynamicDrawUsage));
  gImp.setAttribute('aAlpha', new Float32BufferAttribute(impAlpha, 1).setUsage(DynamicDrawUsage));
  const impulsionsPoints = new Points(gImp, matLueur); impulsionsPoints.frustumCulled = false;

  // Cœur : une source lumineuse blanche, fixe, au centre ; des fibres partent vers chaque région
  const gCoeur = new BufferGeometry();
  const cc = REGIONS.priorites.centre;
  const halos = [[2.4, 0.16, [1.0, 0.82, 0.35]], [1.4, 0.28, [1.0, 0.68, 0.18]], [0.75, 0.5, [1.0, 0.52, 0.06]], [0.36, 0.85, [1.0, 0.8, 0.3]], [0.14, 1.0, [1, 1, 1]]];
  gCoeur.setAttribute('position', new Float32BufferAttribute(halos.flatMap(() => cc), 3));
  gCoeur.setAttribute('aTaille', new Float32BufferAttribute(halos.map((h) => h[0] * 0.7), 1));
  gCoeur.setAttribute('aCouleur', new Float32BufferAttribute(halos.flatMap((h) => h[2]), 3));
  gCoeur.setAttribute('aAlpha', new Float32BufferAttribute(halos.map((h) => h[1]), 1));
  const coeur = new Points(gCoeur, matLueur); coeur.frustumCulled = false;
  const fibres = []; const fibresR = [];
  ORDRE.forEach((id, ri) => {
    if (id === 'priorites') return;
    const [x, y, z] = REGIONS[id].centre;
    for (let f = 0; f < 3; f++) {
      const dx = (rnd() - 0.5) * 0.28, dy = (rnd() - 0.5) * 0.28, dz = (rnd() - 0.5) * 0.28;
      let p0 = [cc[0], cc[1], cc[2]];
      for (let k = 1; k <= 10; k++) {
        const u = k / 10, b = Math.sin(u * Math.PI);
        const p1 = [cc[0] + (x - cc[0]) * u + dx * b, cc[1] + (y - cc[1]) * u + dy * b, cc[2] + (z - cc[2]) * u + dz * b];
        fibres.push(...p0, ...p1); fibresR.push(ri, ri); p0 = p1;
      }
    }
  });
  const gFibres = new BufferGeometry();
  gFibres.setAttribute('position', new Float32BufferAttribute(fibres, 3));
  gFibres.setAttribute('aRegion', new Float32BufferAttribute(fibresR, 1));
  const fibresLignes = new LineSegments(gFibres, matLignes); fibresLignes.frustumCulled = false;

  const groupe = new Object3D();
  groupe.add(lignes, fibresLignes, points, coeur, lueur, instances, impulsionsPoints);
  scene.add(groupe);

  // ----- État -----------------------------------------------------------------------------------------
  const etat = { zones: {}, formation: 0, mode: 'repos', micCible: 0, mic: 0, mot: 0, activite: 0, survol: null, focus: null,
    force: Object.fromEntries(ORDRE.map((id) => [id, 0])), niveaux: Object.fromEntries(ORDRE.map((id) => [id, 0])) };
  const impulsions = [];
  let items = [];                                   // {zone, idx, niveau, poids, id}
  let yaw = 0, pitch = 0.12, dist = 3.6, cible = new Vector3();
  const parallaxe = { x: 0, y: 0, cx: 0, cy: 0 };
  window.addEventListener('pointermove', (ev) => { parallaxe.cx = ev.clientX / window.innerWidth - 0.5; parallaxe.cy = ev.clientY / window.innerHeight - 0.5; });
  let yawC = 0, pitchC = 0.12, distC = 3.6, cibleC = new Vector3(), manuel = 0;
  const vue = { w: 1, h: 1 };
  let raf = null, dernier = 0, temps = 0, imagesFps = [], qualite = eco ? 0 : 2, actif = true, perdu = false;
  const matRegions = ORDRE.map((id) => new Vector3(...REGIONS[id].centre));
  const v = new Vector3();

  function dimensionner() {
    const w = Math.max(1, conteneur.clientWidth), h = Math.max(1, conteneur.clientHeight);
    vue.w = w; vue.h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, qualite >= 2 ? 2 : qualite === 1 ? 1.25 : 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    canvas.style.width = '100%'; canvas.style.height = '100%';
    camera.aspect = w / h;
    // sur un écran étroit (portrait), on recule pour que tout le cerveau reste visible
    camera.fov = w / h < 0.9 ? 52 : 36;
    camera.updateProjectionMatrix();
    const px = (h * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));    // pixels par unité du monde, à distance 1
    matPoints.uniforms.uPx.value = px; matLueur.uniforms.uPx.value = px;
    demanderRendu();
  }

  function placerCamera(k) {
    yaw = lerp(yaw, yawC, k); pitch = lerp(pitch, pitchC, k); dist = lerp(dist, distC, k); cible.lerp(cibleC, k);
    const cp = Math.cos(pitch);
    camera.position.set(cible.x + Math.sin(yaw) * cp * dist, cible.y + Math.sin(pitch) * dist, cible.z + Math.cos(yaw) * cp * dist);
    camera.lookAt(cible);
  }

  // Projection d'une région à l'écran, pour les étiquettes et le survol
  function projeter(id) {
    v.copy(matRegions[ORDRE.indexOf(id)]).project(camera);
    return { x: (v.x * 0.5 + 0.5) * vue.w, y: (-v.y * 0.5 + 0.5) * vue.h, z: v.z };
  }
  function regionSous(px, py) {
    let meilleur = null, d2 = Infinity;
    for (const id of ORDRE) {
      const p = projeter(id);
      const r = REGIONS[id].rayon * (vue.h / 2) / Math.tan((camera.fov * Math.PI) / 360) / Math.max(1, camera.position.distanceTo(matRegions[ORDRE.indexOf(id)].clone().add(cible).multiplyScalar(0.5)) ) * 1.1;
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < r * r && d < d2) { d2 = d; meilleur = id; }
    }
    return meilleur;
  }

  // ----- Éléments : un neurone par élément en cours ---------------------------------------------------------
  const tmp = new Object3D(), coul = new Color();
  function majDonnees(zones, formation = 0) {
    etat.zones = zones || {};
    etat.formation = formation;
    items = [];
    for (const id of ORDRE) {
      const z = etat.zones[id] || { niveau: 0, nombre: 0, items: [] };
      etat.niveaux[id] = z.niveau || 0;
      const candidats = cerveau.parRegion[id];
      (z.items || []).slice(0, 14).forEach((it, k) => {
        if (items.length >= MAX_ITEMS - 6 || !candidats.length) return;
        const idx = candidats[(Math.abs(hash(String(it.id))) + k * 37) % candidats.length];
        items.push({ zone: id, idx, niveau: it.niveau || 0, poids: clamp(it.poids ?? 0.5, 0.1, 1), id: it.id });
      });
    }
    // neurones en formation : propositions d'évolution en attente
    for (let k = 0; k < Math.min(formation, 5); k++) items.push({ zone: 'verifier', formation: true, pos: [0.95 - k * 0.09, -0.5, 0.25 + k * 0.12], niveau: 0, poids: 0.5, id: 'ev' + k });
    instances.count = items.length;
    demanderRendu();
  }
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

  function majInstances(t) {
    items.forEach((it, i) => {
      const p = it.formation ? it.pos : [cerveau.pos[it.idx * 3], cerveau.pos[it.idx * 3 + 1], cerveau.pos[it.idx * 3 + 2]];
      const battement = it.niveau >= 3 ? battementCoeur(t) : 0;
      let echelle = 0.012 + it.poids * 0.026 + battement * 0.018 + (etat.force[it.zone] || 0) * 0.008;
      let alpha = 0.55 + it.poids * 0.4;
      if (it.formation) { echelle = 0.016 + 0.006 * Math.sin(t * 2.4 + i); alpha = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 2.4 + i)); }
      const vis = etat.focus && etat.focus !== it.zone ? 0.25 : 1;
      tmp.position.set(p[0], p[1], p[2]); tmp.scale.setScalar(echelle * (reduit ? 1 : 1)); tmp.updateMatrix();
      instances.setMatrixAt(i, tmp.matrix);
      const hex = it.formation ? '#e83e9b' : it.niveau > 0 ? NIVEAU_COULEUR[it.niveau] : REGIONS[it.zone].couleur;
      coul.set(hex); instances.setColorAt(i, coul.clone().multiplyScalar(vis));
      lueurPos.set(p, i * 3);
      lueurTaille[i] = (it.niveau >= 2 ? 0.16 : 0.11) * (0.7 + it.poids) * (1 + battement * 1.2) * vis;
      lueurCouleur.set([coul.r, coul.g, coul.b], i * 3);
      lueurAlpha[i] = alpha * 0.8 * vis;
    });
    for (let i = items.length; i < MAX_ITEMS; i++) lueurAlpha[i] = 0;
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    for (const a of ['position', 'aTaille', 'aCouleur', 'aAlpha']) gLueur.getAttribute(a).needsUpdate = true;
  }

  const battementCoeur = (t) => { const f = (t * 1.1) % 1; return Math.exp(-((f * 7) ** 2)) + 0.6 * Math.exp(-(((f - 0.24) * 7) ** 2)); };

  // ----- Impulsions ------------------------------------------------------------------------------------------
  function chemin(vers) {
    const cibleP = matRegions[ORDRE.indexOf(vers)];
    const cœur = cerveau.parRegion.priorites;
    let courant = cœur.length ? cœur[Math.floor(rnd() * cœur.length)] : 0;
    const noeuds = [courant];
    for (let pas = 0; pas < 46; pas++) {
      const vs = synapses.voisins[courant];
      if (!vs.length) break;
      let meilleur = vs[0], md = Infinity;
      for (const j of vs) {
        const d = (cerveau.pos[j * 3] - cibleP.x) ** 2 + (cerveau.pos[j * 3 + 1] - cibleP.y) ** 2 + (cerveau.pos[j * 3 + 2] - cibleP.z) ** 2 + rnd() * 0.01;
        if (d < md) { md = d; meilleur = j; }
      }
      courant = meilleur; noeuds.push(courant);
      if (ORDRE[cerveau.reg[courant]] === vers && pas > 6) break;
    }
    return noeuds;
  }
  function impulsion(zone, niveau = 0) {
    if (!REGIONS[zone] || impulsions.length >= MAX_IMP - 4) return;
    const couleur = niveau >= 3 ? '#ff5d6c' : niveau === 2 ? '#ff9f43' : REGIONS[zone].couleur;
    impulsions.push({ noeuds: chemin(zone), t: 0, vitesse: 22 + rnd() * 8, zone, couleur: new Color(couleur), taille: niveau >= 2 ? 0.12 : 0.085 });
    demanderRendu();
  }

  // ----- États : repos, écoute, réflexion, parle ----------------------------------------------------------------
  function definirEtat(mode) { etat.mode = mode; if (mode !== 'ecoute') etat.micCible = 0; demanderRendu(); }
  function niveauMicro(valeur) { etat.micCible = clamp(valeur, 0, 1); }
  function mot() { etat.mot = 1; impulsion(ORDRE[Math.floor(rnd() * ORDRE.length)]); }
  let prochaineCascade = 0;

  // ----- Boucle ---------------------------------------------------------------------------------------------------
  function image(maintenant) {
    raf = null;
    if (perdu) return;
    const dt = dernier ? Math.min(0.1, (maintenant - dernier) / 1000) : 0.016;
    if (eco && dernier && maintenant - dernier < 30) { suite(); return; }           // 30 images/s sur appareil faible
    dernier = maintenant; temps += dt;
    mesurer(dt);
    miseAJour(dt);
    renderer.render(scene, camera);
    suite();
  }
  function suite() { if (!reduit && actif && !document.hidden) raf = requestAnimationFrame(image); }

  function miseAJour(dt) {
    const k = 1 - Math.exp(-dt * 4);
    parallaxe.x = lerp(parallaxe.x, parallaxe.cx, 1 - Math.exp(-dt * 1.5)); parallaxe.y = lerp(parallaxe.y, parallaxe.cy, 1 - Math.exp(-dt * 1.5));
    // caméra : rotation lente au repos (aller-retour), approche de la région choisie
    if (etat.focus) {
      const c = matRegions[ORDRE.indexOf(etat.focus)];
      cibleC.copy(c).multiplyScalar(etat.focus === 'priorites' ? 0 : 0.55);
      yawC = etat.focus === 'priorites' ? 0 : Math.atan2(c.x, c.z);
      pitchC = clamp(Math.asin(clamp(c.y / Math.max(0.5, c.length()), -1, 1)) * 0.8 + 0.05, -0.5, 0.5);
      { const t = Math.tan((camera.fov * Math.PI) / 360); distC = Math.max(etat.focus === 'priorites' ? 1.1 : 0.7, 0) / t / Math.min(1, camera.aspect * 1.1); }
    } else {
      cibleC.set(0, 0, 0);
      { const t = Math.tan((camera.fov * Math.PI) / 360); distC = Math.max(1.12 / (t * camera.aspect), 0.8 / t) * 1.04 * (camera.aspect < 0.9 ? 0.74 : 1); }
      yawC = (reduit ? 0 : Math.sin(temps * 0.17) * 0.8 + parallaxe.x * 0.4) + manuel; pitchC = 0.14 + (reduit ? 0 : Math.sin(temps * 0.12) * 0.1 - parallaxe.y * 0.15);
    }
    placerCamera(reduit ? 1 : k);
    // régions : survol, focus, battements, impulsions arrivées
    for (const id of ORDRE) {
      const i = ORDRE.indexOf(id);
      let cibleForce = etat.survol === id ? 1.0 : 0;
      if (etat.focus === id) cibleForce = 0.7;
      if (etat.niveaux[id] >= 3) { cibleForce = Math.max(cibleForce, 0.12); unif.uRouge.value[i] = lerp(unif.uRouge.value[i], 0.55, k); }   // critique : teinte rouge fixe, sans clignotement
      else unif.uRouge.value[i] = lerp(unif.uRouge.value[i], etat.niveaux[id] === 2 ? 0.25 : 0, k);
      etat.force[id] = Math.max(lerp(etat.force[id], cibleForce, k * 1.4), cibleForce > 0 ? 0 : etat.force[id] * (1 - dt * 2.2));
      unif.uForce.value[i] = etat.force[id];
      unif.uVis.value[i] = lerp(unif.uVis.value[i], etat.focus && etat.focus !== id ? 0.35 : 1, k);
    }
    // réflexion : cascade d'impulsions dans tout le cerveau
    etat.activite = lerp(etat.activite, etat.mode === 'reflexion' ? 1 : etat.mode === 'parle' ? 0.35 : 0, k);
    if (etat.mode === 'reflexion' && temps > prochaineCascade) { impulsion(ORDRE[1 + Math.floor(rnd() * 5)]); prochaineCascade = temps + 0.11; }
    etat.mic = lerp(etat.mic, etat.mode === 'ecoute' ? Math.max(0.15, etat.micCible) : 0, k * 1.6);
    etat.mot = Math.max(0, etat.mot - dt * 3.2);
    unif.uCam.value = dist; unif.uTime.value = temps; unif.uActivite.value = etat.activite; unif.uMic.value = etat.mic; unif.uMot.value = etat.mot;
    // impulsions
    let n = 0;
    for (let i = impulsions.length - 1; i >= 0; i--) {
      const p = impulsions[i];
      p.t += dt * p.vitesse;
      const seg = Math.floor(p.t);
      if (seg >= p.noeuds.length - 1) {
        etat.force[p.zone] = Math.min(1, (etat.force[p.zone] || 0) + 0.7);        // arrivée : la région s'allume
        impulsions.splice(i, 1); continue;
      }
    }
    for (const p of impulsions) {
      if (n >= MAX_IMP) break;
      const seg = Math.floor(p.t), f = p.t - seg;
      const a = p.noeuds[seg] * 3, b = p.noeuds[Math.min(seg + 1, p.noeuds.length - 1)] * 3;
      impPos.set([lerp(cerveau.pos[a], cerveau.pos[b], f), lerp(cerveau.pos[a + 1], cerveau.pos[b + 1], f), lerp(cerveau.pos[a + 2], cerveau.pos[b + 2], f)], n * 3);
      impCouleur.set([p.couleur.r, p.couleur.g, p.couleur.b], n * 3); impTaille[n] = p.taille; impAlpha[n] = 0.95; n++;
    }
    for (let i = n; i < MAX_IMP; i++) impAlpha[i] = 0;
    for (const a of ['position', 'aTaille', 'aCouleur', 'aAlpha']) gImp.getAttribute(a).needsUpdate = true;
    majInstances(temps);
    étiquettes();
  }

  let derniereEtiquette = 0;
  function étiquettes(force = false) {
    if (!options.onEtiquettes) return;
    if (!force && temps - derniereEtiquette < 0.06) return;
    derniereEtiquette = temps;
    const m = {};
    for (const id of ORDRE) { const p = projeter(id); m[id] = { x: p.x / vue.w, y: p.y / vue.h }; }
    options.onEtiquettes(m);
  }

  // Qualité : si l'appareil n'atteint pas 40 images/s, on allège (résolution, synapses, points)
  function mesurer(dt) {
    imagesFps.push(dt);
    if (imagesFps.length < 90) return;
    const moyenne = imagesFps.reduce((a, b) => a + b, 0) / imagesFps.length;
    window.__fpsCerveau = Math.round(1 / moyenne);
    imagesFps = [];
    if (!eco && 1 / moyenne < 40 && qualite > 0) { qualite--; appliquerQualite(); }
  }
  function appliquerQualite() {
    gLignes.setDrawRange(0, qualite >= 2 ? Infinity : qualite === 1 ? Math.floor(synapses.nombre * 2 * 0.6) : Math.floor(synapses.nombre * 2 * 0.4));
    gPoints.setDrawRange(0, qualite >= 1 ? Infinity : Math.floor(N * 0.7));
    dimensionner();
  }

  function demanderRendu() {
    if (perdu) return;
    if (reduit) {                      // mouvement réduit : une image fixe, redessinée seulement quand quelque chose change
      if (!demanderRendu.en_attente) {
        demanderRendu.en_attente = true;
        requestAnimationFrame(() => { demanderRendu.en_attente = false; temps = 3; dernier = 0; miseAJour(0.016); renderer.render(scene, camera); étiquettes(true); });
      }
    } else if (!raf && actif && !document.hidden) raf = requestAnimationFrame(image);
  }

  // ----- Entrées : souris, toucher, clavier ----------------------------------------------------------------------------
  function position(ev) { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  let glisse = null;
  canvas.addEventListener('pointermove', (ev) => {
    const [x, y] = position(ev);
    if (glisse && !etat.focus) { manuel = clamp(glisse.m0 + (x - glisse.x) * 0.006, -1.2, 1.2); glisse.bouge = glisse.bouge || Math.abs(x - glisse.x) > 5; demanderRendu(); return; }
    const id = regionSous(x, y);
    if (id !== etat.survol) { etat.survol = id; options.onSurvol?.(id); canvas.style.cursor = id ? 'pointer' : 'grab'; demanderRendu(); }
  });
  canvas.addEventListener('pointerleave', () => { glisse = null; if (etat.survol) { etat.survol = null; options.onSurvol?.(null); demanderRendu(); } });
  canvas.addEventListener('pointerdown', (ev) => { const [x, y] = position(ev); glisse = { x, m0: manuel, bouge: false }; canvas.setPointerCapture?.(ev.pointerId); });
  canvas.addEventListener('pointerup', (ev) => {
    const [x, y] = position(ev);
    const etaitGlisse = glisse?.bouge; glisse = null;
    if (etaitGlisse) return;
    options.onClic?.(regionSous(x, y));
  });

  function survoler(id) { etat.survol = id; demanderRendu(); }
  function focus(id) { etat.focus = id && REGIONS[id] ? id : null; if (etat.focus) manuel = 0; demanderRendu(); }

  const ro = new ResizeObserver(dimensionner); ro.observe(conteneur);
  const visibilite = () => { if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = null; } else { dernier = 0; demanderRendu(); } };
  document.addEventListener('visibilitychange', visibilite);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); perdu = true; options.onPerdu?.(); });

  function arreter() {
    actif = false; if (raf) cancelAnimationFrame(raf); raf = null; ro.disconnect();
    document.removeEventListener('visibilitychange', visibilite);
    renderer.dispose(); canvas.remove();
  }
  function pause(oui) {            // la vue n'est pas affichée : on ne dessine plus rien
    actif = !oui;
    if (oui) { if (raf) cancelAnimationFrame(raf); raf = null; } else { dernier = 0; demanderRendu(); }
  }
  function reattacher(nouveauConteneur) {
    nouveauConteneur.prepend(canvas);
    ro.disconnect(); conteneur = nouveauConteneur; ro.observe(conteneur);
    dimensionner(); étiquettes(true);
  }

  appliquerQualite();
  dimensionner();
  demanderRendu();
  return { canvas, pause, majDonnees, impulsion, etat: definirEtat, niveauMicro, mot, focus, survoler, arreter, reattacher, redimensionner: dimensionner,
    regions: REGIONS, get eco() { return eco; }, get qualite() { return qualite; }, fps: () => window.__fpsCerveau || 0, pointsNombre: N,
    synapsesNombre: synapses.nombre, regionSous, instantane: () => { temps = temps || 3; miseAJour(0.016); renderer.render(scene, camera); } };
}


// ----- Mini-cerveau de la commande vocale : un petit cerveau qui tourne, avec un micro modélisé en 3D à l'intérieur -----
export function creerMini(conteneur) {
  if (!webglDisponible()) return null;
  let renderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  const canvas = renderer.domElement;
  canvas.className = 'mini-cerveau';
  canvas.setAttribute('aria-hidden', 'true');
  conteneur.prepend(canvas);
  renderer.setClearColor(0x000000, 0);
  const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 30);
  camera.position.set(0, 0.12, 3.9);
  camera.lookAt(0, 0, 0);
  const rnd = mulberry32(20261216);
  const N = 520;
  const cer = genererMicroForme(N, rnd);
  const syn = genererSynapses(cer.pos, cer.reg, N, rnd, 0.3);
  const unif = uniformesCommuns();
  unif.uForce.value = unif.uForce.value.map(() => 0.1);
  unif.uCam.value = 3.9;
  const matPoints = new ShaderMaterial({ uniforms: { ...unif, uPx: { value: 1 }, uEchelle: { value: 2.2 } }, vertexShader: VS_POINTS, fragmentShader: FS_POINTS,
    transparent: true, depthWrite: false, blending: NormalBlending });
  const gP = new BufferGeometry();
  gP.setAttribute('position', new Float32BufferAttribute(cer.pos, 3));
  gP.setAttribute('aRegion', new Float32BufferAttribute(cer.reg, 1));
  gP.setAttribute('aGraine', new Float32BufferAttribute(cer.graine, 1));
  gP.setAttribute('aTaille', new Float32BufferAttribute(cer.taille, 1));
  const points = new Points(gP, matPoints); points.frustumCulled = false;
  const matLignes = new ShaderMaterial({ uniforms: unif, vertexShader: VS_LIGNES, fragmentShader: FS_LIGNES, transparent: true, depthWrite: false, blending: NormalBlending });
  const gL = new BufferGeometry();
  gL.setAttribute('position', new Float32BufferAttribute(syn.p, 3));
  gL.setAttribute('aRegion', new Float32BufferAttribute(syn.r, 1));
  const lignes = new LineSegments(gL, matLignes); lignes.frustumCulled = false;
  const cerveauG = new Group(); cerveauG.add(lignes, points); scene.add(cerveauG);

  // Lueur dorée derrière le micro (le cœur)
  const matLueur = new ShaderMaterial({ uniforms: { uPx: { value: 1 }, uEchelle: { value: 1 } }, vertexShader: VS_IMPULSIONS, fragmentShader: FS_POINTS,
    transparent: true, depthWrite: false, blending: NormalBlending });
  const gC = new BufferGeometry();
  gC.setAttribute('position', new Float32BufferAttribute([0, 0.02, -0.4, 0, 0.02, -0.4], 3));
  gC.setAttribute('aTaille', new Float32BufferAttribute([1.6, 0.8], 1));
  gC.setAttribute('aCouleur', new Float32BufferAttribute([1.0, 0.72, 0.2, 1.0, 0.85, 0.4], 3));
  gC.setAttribute('aAlpha', new Float32BufferAttribute([0.5, 0.7], 1));
  const lueur = new Points(gC, matLueur); lueur.frustumCulled = false; scene.add(lueur);

  // Le micro, modélisé : capsule à grille, bague dorée, étrier, pied
  const micro = new Group();
  const acier = new MeshStandardMaterial({ color: 0xc9d4e6, metalness: 0.85, roughness: 0.3 });
  const marine = new MeshStandardMaterial({ color: 0x1b2c4d, metalness: 0.55, roughness: 0.4 });
  const or = new MeshStandardMaterial({ color: 0xf5a300, metalness: 0.9, roughness: 0.28 });
  const tete = new Mesh(new CapsuleGeometry(0.2, 0.34, 8, 28), marine);
  const grille = new Mesh(new CapsuleGeometry(0.207, 0.34, 8, 14), new MeshStandardMaterial({ color: 0x9fb6d8, metalness: 0.7, roughness: 0.4, wireframe: true }));
  const bague = new Mesh(new TorusGeometry(0.205, 0.026, 12, 40), or); bague.rotation.x = Math.PI / 2; bague.position.y = -0.1;
  const etrier = new Mesh(new TorusGeometry(0.31, 0.03, 12, 40, Math.PI), acier); etrier.rotation.z = Math.PI; etrier.position.y = -0.04;
  const tige = new Mesh(new CylinderGeometry(0.03, 0.03, 0.2, 14), acier); tige.position.y = -0.46;
  const pied = new Mesh(new CylinderGeometry(0.17, 0.2, 0.045, 28), marine); pied.position.y = -0.57;
  micro.add(tete, grille, bague, etrier, tige, pied);
  micro.scale.setScalar(1.05); micro.position.y = 0.1;
  scene.add(micro);
  scene.add(new AmbientLight(0xffffff, 1.5));
  const soleil = new DirectionalLight(0xffffff, 3); soleil.position.set(2, 3, 4); scene.add(soleil);
  const reflet = new PointLight(0x6aa8ff, 4, 8); reflet.position.set(-2, -1, 2); scene.add(reflet);

  const etat = { mode: 'repos', activite: 0, mic: 0, mot: 0 };
  let temps = 0, dernier = 0, raf = 0, actif = true;
  function dimensionner() {
    const w = Math.max(1, conteneur.clientWidth || 72), h = Math.max(1, conteneur.clientHeight || 72);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    canvas.style.width = '100%'; canvas.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const px = (h * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    matPoints.uniforms.uPx.value = px; matLueur.uniforms.uPx.value = px;
  }
  function image(maintenant) {
    if (!actif) return;
    const dt = dernier ? Math.min(0.1, (maintenant - dernier) / 1000) : 0.016;
    dernier = maintenant; temps += dt;
    const k = 1 - Math.exp(-dt * 5);
    etat.activite = lerp(etat.activite, etat.mode === 'reflexion' ? 1 : 0, k);
    etat.mic = lerp(etat.mic, etat.mode === 'ecoute' ? 0.7 : 0, k);
    etat.mot = lerp(etat.mot, etat.mode === 'parle' ? 0.5 + 0.5 * Math.sin(temps * 9) : 0, k);
    unif.uTime.value = temps; unif.uActivite.value = etat.activite; unif.uMic.value = etat.mic; unif.uMot.value = etat.mot;
    cerveauG.rotation.y = Math.sin(temps * 0.7) * 0.9 + temps * 0.18; cerveauG.rotation.x = Math.sin(temps * 0.5) * 0.12; cerveauG.rotation.z = Math.sin(temps * 0.9) * 0.07;
    const resp = 1 + 0.035 * Math.sin(temps * 2.2) + 0.08 * etat.mic * Math.sin(temps * 7) + 0.05 * etat.mot; cerveauG.scale.setScalar(resp);
    micro.rotation.y = -temps * 0.9; micro.rotation.z = Math.sin(temps * 0.7) * 0.08;
    micro.scale.setScalar(1.05 * (1 + 0.09 * etat.mic * (0.5 + 0.5 * Math.sin(temps * 6)) + 0.05 * etat.mot));
    renderer.render(scene, camera);
    if (!reduit && !document.hidden) raf = requestAnimationFrame(image);
  }
  const relancer = () => { if (!document.hidden && !reduit) { cancelAnimationFrame(raf); dernier = 0; raf = requestAnimationFrame(image); } };
  document.addEventListener('visibilitychange', relancer);
  new ResizeObserver(() => { dimensionner(); if (reduit) image(16); }).observe(conteneur);
  dimensionner();
  temps = 2; image(16); relancer();
  return { canvas, montrerMicro(b) { micro.visible = !!b; lueur.visible = !!b; }, etat: (m) => { etat.mode = m === 'ecoute' || m === 'parle' || m === 'reflexion' ? m : 'repos'; },
    arreter() { actif = false; cancelAnimationFrame(raf); renderer.dispose(); canvas.remove(); } };
}

if (typeof window !== 'undefined') window.Cerveau3D = { creer, creerMini, mini: null, REGIONS, ORDRE, disponible: webglDisponible, courant: null };
