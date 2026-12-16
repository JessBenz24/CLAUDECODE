'use strict';
/* Jarvis : tableau de bord en HUD. Pas de framework, pas de build. */

const TYPES = {
  paiement: { label: 'Paiement' },
  remboursement: { label: 'Remboursement' },
  abonnement: { label: 'Abonnement' },
  rendez_vous: { label: 'Rendez-vous' },
  colis: { label: 'Colis' },
  commande: { label: 'Commande' },
  retour: { label: 'Retour' },
  demarche: { label: 'Démarche' },
  a_repondre: { label: 'À répondre' },
  information: { label: 'Information' },
};
const VUES = [
  ['tableau', 'Tableau'], ['en_cours', 'En cours'], ['a_verifier', 'À vérifier'], ['calendrier', 'Calendrier'],
  ['statistiques', 'Statistiques'], ['newsletters', 'Newsletters'], ['termine', 'Terminé'], ['evolution', 'Évolution'],
];
// Une couleur différente par onglet (les zones du cerveau gardent les leurs : priorités, paiements, rendez-vous, infos, colis, à vérifier)
const COULEURS = { apercu: '#5b6cff', priorites: '#f5a300', paiements: '#2f7fd8', rdv: '#12b886', infos: '#7c5cf0', colis: '#12a4d0', verifier: '#e83e9b',
  evolution: '#e83e9b', suivi: '#0d9488', statistiques: '#ff6b4a', en_cours: '#84cc16', a_verifier: '#c026d3',
  plus: '#b45309', newsletters: '#7c5cf0', termine: '#64748b', calendrier: '#12b886' };
// Région du cerveau survolée par la caméra quand on ouvre une page
const REGION_VUE = { en_cours: 'priorites', a_verifier: 'verifier', calendrier: 'rdv', statistiques: 'paiements', newsletters: 'infos', evolution: 'verifier' };
const NIVEAU_LIBELLE = ['Normal', 'Surveiller', 'Important', 'Critique'];
const STATUT_COLIS = {
  commande: 'Commandé', expedie: 'Expédié', en_livraison: 'En livraison', point_relais: 'Point relais',
  livre: 'Livré', probleme: 'Problème', retour: 'Retour',
};
const CATEGORIES_LIBELLES = {
  paiement: 'À payer', rendez_vous: 'Rendez-vous', colis: 'Colis', a_repondre: 'À répondre',
  remboursement: 'Remboursements', abonnement: 'Abonnements', information: 'Informations',
  promotion: 'Pubs', confidentiel: 'Confidentiels', autre: 'Autres',
};

let D = null;              // dernières données reçues du serveur
let vue = 'apercu';
let filtre = '';
let moisCal = new Date();
let jourChoisi = iso(new Date());
let timerConnexion = null;
let dernierHtml = '';      // on ne réécrit la page que si son contenu change
let bootFait = false;

const $ = (s) => document.querySelector(s);
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norme = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const niveauDe = (el) => Number(el.niveau) || 0;

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function euros(v) {
  return (Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
function jourDe(texte) {
  return texte ? new Date(String(texte).slice(0, 10) + 'T00:00:00') : null;
}
function joursEntre(texte) {
  const d = jourDe(texte);
  if (!d) return null;
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  return Math.round((d - auj) / 86400000);
}
function compte(texte) {
  const j = joursEntre(texte);
  if (j === null) return '';
  if (j < 0) return `retard ${-j} j`;
  if (j === 0) return "aujourd'hui";
  if (j === 1) return 'demain';
  return `dans ${j} j`;
}
function dateCourte(texte) {
  const d = jourDe(texte);
  return d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
}
function heure(texte) {
  return texte && texte.length > 10 ? texte.slice(11, 16).replace(':', 'h') : '';
}
function majuscule(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function api(url, options = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await r.json().catch(() => ({}));
  if (!r.ok && !data.message && !data.erreur) data.message = `Erreur ${r.status}`;
  return data;
}

function toast(texte, erreur = false) {
  const t = $('#toast');
  t.textContent = texte;
  t.style.borderColor = erreur ? 'var(--critique)' : '';
  t.classList.add('visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('visible'), 3800);
}

// ----- Mouvement (GSAP) ----------------------------------------------------
// Une entrée par élément, jamais sur une action clavier, durées courtes,
// et rien si l'utilisateur réduit les mouvements.
const reduireMouvement = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouvementActif = () => !reduireMouvement && Boolean(window.gsap);
const dejaAnime = new Set();
let statsAnimees = false;

function entrer(racine = $('#principal')) {
  if (!mouvementActif()) return;
  const neufs = [...racine.querySelectorAll('[data-anim]')].filter((n) => {
    if (dejaAnime.has(n.dataset.anim)) return false;
    dejaAnime.add(n.dataset.anim);
    return true;
  });
  if (neufs.length) {
    gsap.from(neufs, { opacity: 0, y: 8, duration: 0.28, ease: 'power2.out', stagger: 0.03, clearProps: 'transform' });
  }
}

function animerHistogramme() {
  if (!mouvementActif() || statsAnimees || !document.querySelector('.histo')) return;
  statsAnimees = true;
  gsap.from('.histo .barre', { scaleY: 0.04, transformOrigin: '50% 100%', duration: 0.5, ease: 'power3.out', stagger: 0.06 });
}

// Première apparition : le cerveau s'allume, les noms des régions apparaissent un à un
function demarrageTableau() {
  if (bootFait || !mouvementActif()) return;
  bootFait = true;
  gsap.fromTo('#cerveau', { opacity: 0 }, { opacity: 1, duration: 1.1, ease: 'power2.out' });
  gsap.fromTo('.zone-cerveau', { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power2.out', stagger: 0.08, delay: 0.5 });
}

// ----- Chargement et rendu ---------------------------------------------
async function charger() {
  try {
    const avant = D;
    D = await api('/api/donnees');
    alertesNouvelles(avant);
    rendre();
  } catch (err) {
    $('#statut').textContent = 'Impossible de joindre Jarvis : ' + err.message;
    $('#statut').classList.add('erreur');
  }
}

let derniereRegion;
let dernierVueId = null;
function regionActive() { return vue === 'tableau' ? zoneOuverte : (REGION_VUE[vue] ?? null); }
function idSelection() { return vue === 'tableau' ? (zoneOuverte || 'cerveau') : vue; }
function titreSelection() {
  if (vue === 'apercu') return 'Vue d’ensemble';
  if (vue === 'tableau') return zoneOuverte ? ZONES.find((z) => z.id === zoneOuverte).nom : '';
  return (VUES.find(([id]) => id === vue) || [])[1] || '';
}


// La page « sort » du cerveau : une lueur à la couleur de la page part du centre du cerveau,
// des impulsions filent vers la région, puis la fenêtre grandit depuis le cerveau jusqu'à sa place.
function ouvrirDepuisCerveau(volet, teinte, region) {
  const cer = $('#cerveau').getBoundingClientRect();
  const cx = cer.left + cer.width / 2, cy = cer.top + cer.height / 2;
  const r = volet.getBoundingClientRect();
  const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
  const orbe = document.createElement('div');
  orbe.className = 'eclosion';
  orbe.style.cssText = `left:${cx}px;top:${cy}px;--c:${teinte}`;
  document.body.appendChild(orbe);
  gsap.fromTo(orbe, { scale: 0.15, opacity: 0.95 }, { scale: 7, opacity: 0, duration: 0.8, ease: 'power2.out', onComplete: () => orbe.remove() });
  [0, 90, 190].forEach((ms) => setTimeout(() => cerveau3d?.impulsion(region || 'priorites', 2), ms));
  gsap.killTweensOf(volet);
  gsap.fromTo(volet,
    { xPercent: -50, yPercent: -50, x: dx, y: dy, scale: 0.16, opacity: 0, transformOrigin: '50% 50%' },
    { xPercent: -50, yPercent: -50, x: 0, y: 0, scale: 1, duration: 0.72, ease: 'expo.out', clearProps: 'transform,opacity' });
  gsap.fromTo(volet, { opacity: 0 }, { opacity: 1, duration: 0.28, ease: 'power1.out', overwrite: false, clearProps: 'opacity' });
}

function rendre() {
  if (!D) return;
  const config = D.mode === 'non_connecte';
  document.body.dataset.vue = config ? 'config' : vue;
  $('#bandeau-demo').hidden = D.mode !== 'demo';
  const st = D.statut;
  $('#statut').textContent = st.erreur ? 'Erreur : ' + st.erreur
    : `${st.texte}${st.dernier_cycle ? ' · vérifié à ' + heure(st.dernier_cycle) : ''}`;
  $('#statut').classList.toggle('erreur', Boolean(st.erreur));
  rendreNavigation();
  majScene();

  const ouvert = config || vue !== 'tableau' || Boolean(zoneOuverte);
  const volet = $('#volet');
  const etaitOuvert = !volet.hidden;
  const id = config ? 'config' : idSelection();
  const teinte = COULEURS[config ? 'priorites' : (vue === 'tableau' ? zoneOuverte : vue)] || '#9fd8ff';
  volet.classList.toggle('large', !config && (vue === 'apercu' || vue === 'calendrier' || (zoneOuverte === 'rdv' || zoneOuverte === 'priorites' || zoneOuverte === 'colis')));
  volet.classList.toggle('volet-rdv', (zoneOuverte === 'rdv' || zoneOuverte === 'priorites' || zoneOuverte === 'colis') && !config);
  volet.style.setProperty('--teinte', teinte);
  if (document.body.classList.contains('volet-ouvert') !== ouvert) {      // le menu change d'échelle : on le promeut sur le GPU le temps de la transition
    const m = $('#menu'); if (m) { m.classList.add('menu-anime'); clearTimeout(m._fin); m._fin = setTimeout(() => m.classList.remove('menu-anime'), 1000); }
  }
  document.body.classList.toggle('volet-ouvert', ouvert);
  volet.hidden = !ouvert;
  $('#volet-nom').textContent = config ? 'Connexion' : titreSelection();
  $('#volet-nb').textContent = !config && vue === 'tableau' && zoneOuverte ? String(elementsZone(zoneOuverte).length) : '';

  let html = '';
  if (config) html = ecranConfig();
  else if (vue === 'tableau') html = zoneOuverte ? vueZone(zoneOuverte) : '';
  else {
    const vues = { apercu: vueApercu, en_cours: vueEnCours, a_verifier: vueVerifier, calendrier: vueCalendrier,
      statistiques: vueStats, newsletters: vueNewsletters, termine: vueTermine, evolution: vueEvolution };
    html = (vues[vue] || vueEnCours)();
  }
  if (html !== dernierHtml) {       // rien n'a changé : pas de réécriture, pas de saut visuel
    dernierHtml = html;
    $('#principal').innerHTML = html;
    entrer($('#principal'));
    if (!config && vue === 'statistiques') animerHistogramme();
  }
  if (ouvert && (!etaitOuvert || id !== dernierVueId) && mouvementActif()) {
    ouvrirDepuisCerveau(volet, teinte, config ? null : regionActive());
    $('#principal').scrollTop = 0;
  }
  dernierVueId = id;

  demarrerReseau();
  const region = config ? null : regionActive();
  if (cerveau3d && region !== derniereRegion) { derniereRegion = region; cerveau3d.focus(region); }
  demarrageTableau();
  evenements3D();
}

// Menu déroulant : toutes les rubriques, chacune avec la couleur de sa région
function rendreNavigation() {
  const nbVerif = (D.a_verifier?.propositions || []).length + (D.a_verifier?.envoi_en_attente ? 1 : 0);
  const nbEvol = (D.evolution?.propositions || []).filter((x) => x.statut === 'a_valider').length;
  const nb = { a_verifier: nbVerif || '', evolution: nbEvol || '' };
  const actif = idSelection();
  const ligne = (id, libelle, attr, valeur) => `<button class="menu-item" role="menuitem" data-region="${REGION_VUE[id] || (ZONES.some((z) => z.id === id) ? id : '')}" ${attr} style="--c:${COULEURS[id] || '#9fd8ff'}"
      ${actif === id ? 'aria-current="page"' : ''}><i class="tic" aria-hidden="true"></i><span class="nom">${e(libelle)}</span>${valeur !== '' && valeur != null ? `<span class="val">${e(valeur)}</span>` : ''}</button>`;
  const zoneLigne = (id) => {
    const z = ZONES.find((x) => x.id === id);
    const items = elementsZone(id);
    return ligne(id, z.nom, `data-zone="${id}"`, items.length);
  };
  const pageLigne = (id) => ligne(id, (VUES.find((v) => v[0] === id) || [])[1], `data-vue="${id}"`, nb[id]);
  const groupe = (cle, titre, ids) => {
    const ouvert = groupesOuverts[cle] || ids.includes(actif);
    return `<div class="groupe${ouvert ? ' ouvert' : ''}" data-groupe="${cle}">
      <button class="groupe-tete" data-groupe-toggle="${cle}" style="--c:${COULEURS[cle]}" aria-expanded="${ouvert}"><i class="tic" aria-hidden="true"></i><span>${titre}</span>
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="groupe-corps"><div>${ids.map((i) => (i === 'colis' ? zoneLigne(i) : pageLigne(i))).join('')}</div></div></div>`;
  };
  $('#menu-items').innerHTML = ligne('apercu', 'Vue d’ensemble', 'data-vue="apercu"', '')
    + ['priorites', 'rdv', 'paiements'].map(zoneLigne).join('')
    + pageLigne('evolution')
    + groupe('suivi', 'Suivi', ['colis', 'statistiques', 'en_cours', 'a_verifier'])
    + groupe('plus', 'Plus', ['newsletters', 'termine']);
}
let groupesOuverts = { suivi: false, plus: false };
$('#menu-items').addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-groupe-toggle]');
  if (!t) return;
  const cle = t.dataset.groupeToggle;
  groupesOuverts[cle] = !groupesOuverts[cle];
  const g = t.closest('.groupe');
  g.classList.toggle('ouvert', groupesOuverts[cle]);
  t.setAttribute('aria-expanded', String(groupesOuverts[cle]));
});
function menuOuvrir() {}   // le menu est toujours visible
function choisir(id) {
  menuOuvrir(false);
  if (id === 'infos') id = 'priorites';   // les infos importantes vivent dans « À traiter » (mémo)
  if (id === 'apercu') { vue = 'apercu'; zoneOuverte = null; }
  else if (id === 'tableau' || id === 'cerveau') { vue = 'tableau'; zoneOuverte = null; }
  else if (id === 'verifier' || id === 'a_verifier') { vue = 'a_verifier'; zoneOuverte = null; }
  else if (ZONES.some((z) => z.id === id)) { vue = 'tableau'; zoneOuverte = id; }
  else { vue = id; zoneOuverte = null; }
  rendre();
}
const ouvrirTiroir = choisir;
const fermerTiroir = () => { if (idSelection() !== 'cerveau') choisir('cerveau'); };

function correspond(el) {
  if (!filtre) return true;
  return norme([el.titre, el.expediteur, el.resume, el.lieu, el.raison].join(' ')).includes(norme(filtre));
}
function actifs() {
  return D.elements.filter((x) => x.statut === 'actif' && correspond(x));
}
function parType(liste, type) {
  return liste.filter((x) => x.type === type).sort((a, b) =>
    (a.echeance || a.date_debut || a.date_limite || '9999').localeCompare(b.echeance || b.date_debut || b.date_limite || '9999'));
}
// Le plus urgent d'abord, puis le plus proche
function parPriorite(a, b) {
  return niveauDe(b) - niveauDe(a) || (a.echeance || a.date_debut || '9999').localeCompare(b.echeance || b.date_debut || '9999');
}
function somme(liste) {
  return liste.reduce((t, x) => t + (Number(x.montant) || 0), 0);
}

// ----- Tableau de bord HUD (une seule page, sans défilement) ----------------
function titreHud(titre, droite = '') {
  return `<div class="hud-titre">${e(titre)}${droite !== '' ? ` <span class="nb">${e(droite)}</span>` : ''}</div>`;
}
function videHud(texte) {
  return `<p class="vide-hud">${e(texte)}</p>`;
}
function tagNiveau(el) {
  const n = niveauDe(el);
  return n >= 1 ? `<span class="tag niv-${n}">${NIVEAU_LIBELLE[n]}</span>` : '';
}
function bouton(action, id, libelle, principal = false) {
  return `<button class="btn-hud ${principal ? 'principal' : ''}" data-act="${action}" data-id="${id}">${libelle}</button>`;
}
function boutonModal(nom, id, libelle) {
  return `<button class="btn-hud" data-modal="${nom}" data-id="${id}">${libelle}</button>`;
}
function ligne(el, { heureHtml = '<span></span>', titre, sous, droite = '', actions = '' }) {
  const n = niveauDe(el);
  return `<article class="item-hud niv-${n} ${el.statut === 'fait' ? 'fait' : ''}" data-anim="c${el.id}">
    <span class="barre-niv" aria-hidden="true"></span>
    ${heureHtml}
    <div class="item-corps">
      <div class="item-titre">${e(titre)}</div>
      <div class="item-sous">${sous}</div>
    </div>
    <div class="item-droite">${droite}<div class="item-actions">${actions}</div></div>
  </article>`;
}

function lignePaiement(el) {
  return ligne(el, {
    titre: el.titre,
    sous: `${tagNiveau(el)} ${e(el.expediteur)} · ${e(compte(el.echeance))}`,
    droite: el.montant ? `<span class="item-montant">${euros(el.montant)}</span>` : '',
    actions: bouton('marquer_paye', el.id, 'Payé', true),
  });
}
function lignePriorite(el) {
  return ligne(el, {
    titre: el.titre,
    sous: `${tagNiveau(el)} ${e(el.raison || TYPES[el.type]?.label || '')}`,
    droite: el.montant ? `<span class="item-montant">${euros(el.montant)}</span>` : '',
    actions: bouton('marquer_fait', el.id, 'Fait', true) + (el.type === 'a_repondre' ? boutonModal('brouillon', el.id, 'Répondre') : ''),
  });
}
function ligneInfo(el) {
  return ligne(el, {
    titre: el.titre,
    sous: `${tagNiveau(el)} ${e(el.expediteur)}`,
    actions: bouton('marquer_fait', el.id, 'Fait') + boutonModal('corriger', el.id, 'Tri'),
  });
}
function ligneRdv(el) {
  const itineraire = el.lien_itineraire ? `<a class="btn-hud" href="${e(el.lien_itineraire)}" target="_blank" rel="noopener">Itinéraire</a>` : '';
  const agenda = el.agenda_ajoute ? '' : bouton('ajouter_agenda', el.id, 'Agenda');
  const jour = jourDe(el.date_debut)?.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) || '';
  return ligne(el, {
    heureHtml: `<div class="heure-hud">${e(heure(el.date_debut))}<small>${e(jour)}</small></div>`,
    titre: el.titre,
    sous: `${tagNiveau(el)} ${e(el.lieu || 'Lieu non précisé')}${el.trajet_minutes ? ' · ' + el.trajet_minutes + ' min' : ''}`,
    actions: agenda + itineraire,
  });
}
function ligneColis(el) {
  const rang = { commande: 0, expedie: 1, retour: 1, en_livraison: 2, point_relais: 2, probleme: 2, livre: 3 }[el.statut_colis] ?? 0;
  const alerte = el.statut_colis === 'point_relais' || el.statut_colis === 'probleme';
  const barres = [0, 1, 2, 3].map((i) => `<span class="${i <= rang ? 'fait' : ''} ${alerte && i === rang ? 'alerte' : ''}"></span>`).join('');
  const etat = STATUT_COLIS[el.statut_colis] || 'En cours';
  const limite = el.date_limite ? ` · retrait avant le ${dateCourte(el.date_limite)}` : '';
  return ligne(el, {
    titre: el.titre,
    sous: `${tagNiveau(el)} ${[e(el.transporteur || ''), e(etat)].filter(Boolean).join(' · ')}${e(limite)}`,
    droite: `<div class="colis-barre" style="width:96px">${barres}</div>`,
    actions: el.lien_suivi ? `<a class="btn-hud" href="${e(el.lien_suivi)}" target="_blank" rel="noopener">Suivre</a>` : '',
  });
}

// ----- Zones du cerveau : chaque rubrique occupe une région -----------------
// Positions en pourcentage de la scène ; zoneAt() reprend le même découpage pour le survol du canvas.
const ZONES = [
  { id: 'priorites', nom: 'À traiter', x: 50, y: 50 },
  { id: 'paiements', nom: 'Paiements', x: 16, y: 44 },
  { id: 'rdv', nom: 'Calendrier', x: 84, y: 44 },
  { id: 'infos', nom: 'Infos importantes', x: 50, y: 13 },
  { id: 'colis', nom: 'Livraison', x: 50, y: 87 },
  { id: 'verifier', nom: 'À vérifier', x: 70, y: 80 },
];
const FILTRE_ZONE = {
  priorites: (x) => niveauDe(x) >= 1,
  paiements: (x) => x.type === 'paiement',
  rdv: (x) => x.type === 'rendez_vous',
  infos: (x) => x.type === 'information' || x.type === 'demarche',
  colis: (x) => ['colis', 'commande', 'retour'].includes(x.type),
  verifier: () => false,           // alimentée par les propositions (voir elementsZone)
};
const ROW_ZONE = {
  priorites: lignePriorite, paiements: lignePaiement, rdv: ligneRdv, infos: ligneInfo, colis: ligneColis,
  verifier: ligneProposition,
};
let zoneOuverte = null;    // zone dont le détail est affiché dans le panneau
let zoneSurvol = null;     // zone survolée (canvas ou bouton)
let niveauxZones = {};     // niveau d'alerte le plus haut de chaque zone : seul cas où la couleur apparaît
let dernierTiroir = '';

function zoneAt(nx, ny) {
  if (Math.abs(nx - 0.5) < 0.17 && Math.abs(ny - 0.5) < 0.2) return 'priorites';
  if (ny < 0.3) return 'infos';
  if (nx < 0.36) return 'paiements';
  if (nx > 0.64) return 'rdv';
  return 'colis';
}
function elementsZone(id) {
  if (id === 'verifier') return (D.a_verifier?.propositions || []).map((p) => ({ ...p, statut: 'actif', niveau: 1 }));
  return actifs().filter(FILTRE_ZONE[id]).sort(parPriorite);
}

// Un petit réseau de neurones animé, dessiné sur canvas.
// Les noeuds dérivent, les liens s'éclairent quand deux noeuds se rapprochent,
// des impulsions voyagent le long des liens. Une seule instance à la fois.
let reseauActif = null;
let cerveau3d = null;        // le cerveau WebGL : créé une fois, déplacé d'un rendu à l'autre
let derniereImpulsion = null;
function demarrerReseau() {
  const canvas = document.querySelector('#reseau');
  if (!canvas) return;
  if (reseauActif) return;
  const calque = canvas.parentElement;
  const wanted3d = window.Cerveau3D && !window.__sans3d && new URLSearchParams(location.search).get('3d') !== '0';
  if (wanted3d) {
    try {
      const eco = new URLSearchParams(location.search).get('eco');
      if (!cerveau3d) {
        cerveau3d = window.Cerveau3D.creer(calque, {
          eco: eco === null ? undefined : eco === '1',
          onSurvol: (id) => { zoneSurvol = id; marquerSurvol(id); },
          onClic: (id) => { if (id) choisir(id); else fermerTiroir(); },
          onEtiquettes: placerEtiquettes,
          onPerdu: () => { window.__sans3d = true; cerveau3d = null; demarrerReseau(); },
        });
        if (cerveau3d) window.Cerveau3D.courant = cerveau3d;
      } else {
      }
      if (cerveau3d) {
        canvas.remove();                               // le canvas 2D n'est plus utile
        $('#cerveau').classList.add('est-3d');
        cerveau3d.pause(false);
        pousserDonnees3D();
        cerveau3d.focus(regionActive());
        return;
      }
    } catch (err) { console.warn('Cerveau 3D indisponible, repli 2D', err); cerveau3d = null; }
  }
  reseauActif = creerReseau(canvas, Number(canvas.dataset.niveau) || 0);
  const position = (ev) => {
    const r = canvas.getBoundingClientRect();
    return zoneAt((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
  };
  canvas.addEventListener('pointermove', (ev) => { zoneSurvol = position(ev); canvas.classList.add('pointe'); });
  canvas.addEventListener('pointerleave', (ev) => {
    if (!ev.relatedTarget?.closest?.('[data-zone]')) zoneSurvol = null;
    canvas.classList.remove('pointe');
  });
  canvas.addEventListener('click', (ev) => ouvrirTiroir(position(ev)));
}
function creerReseau(canvas, niveau) {
  const ctx = canvas.getContext('2d');
  const base = '74, 116, 166';          // neurones : bleu graphite sur fond blanc
  const pulse = '47, 127, 216';
  const ROUGE = '255, 93, 108', ORANGE = '255, 159, 67', BLANC = '20, 70, 140';   // zone active : bleu profond
  let w = 0, h = 0, noeuds = [], impulsions = [], liens = [], raf = null, dernier = 0;
  let lienMax = 60;

  // Des points répartis dans une silhouette de cerveau : deux hémisphères, une scissure au milieu.
  function placer(n) {
    const cx = w / 2, cy = h / 2, rx = w * 0.46, ry = h * 0.44;
    const points = [];
    while (points.length < n) {
      const x = cx + (Math.random() * 2 - 1) * rx;
      const y = cy + (Math.random() * 2 - 1) * ry;
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;               // hors du contour
      if (Math.abs(x - cx) < w * 0.025) continue;        // scissure entre les hémisphères
      points.push({ x, y });
    }
    return points;
  }

  function dimensionner() {
    // clientWidth/Height ignorent le zoom appliqué au calque : la taille du réseau reste stable
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ancienW = w, ancienH = h;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lienMax = Math.max(58, Math.min(w, h) * 0.3);
    if (noeuds.length && ancienW && ancienH) {        // redimensionnement : le réseau garde sa forme
      const sx = w / ancienW, sy = h / ancienH;
      for (const n of noeuds) { n.x *= sx; n.y *= sy; }
    }
    if (!noeuds.length) {
      // Environ 120 à 170 neurones selon la taille, dont un cinquième de relais plus gros
      const n = Math.max(80, Math.min(170, Math.round((w * h) / 620)));
      noeuds = placer(n).map((p, i) => ({
        x: p.x, y: p.y,
        vx: (Math.random() - 0.5) * 0.16, vy: (Math.random() - 0.5) * 0.16,
        relais: i % 5 === 0,
        r: i % 5 === 0 ? 2.2 + Math.random() * 0.8 : 1.0 + Math.random() * 0.6,
      }));
    }
  }

  function avancer(temps) {
    for (const n of noeuds) {
      n.x += n.vx * temps; n.y += n.vy * temps;
      if (n.x < 0 || n.x > w) n.vx *= -1;
      if (n.y < 0 || n.y > h) n.vy *= -1;
      n.x = Math.min(Math.max(n.x, 0), w); n.y = Math.min(Math.max(n.y, 0), h);
      n.zone = zoneAt(n.x / w, n.y / h);
    }
    liens = [];
    for (let i = 0; i < noeuds.length; i++) {
      for (let j = i + 1; j < noeuds.length; j++) {
        const d = Math.hypot(noeuds[i].x - noeuds[j].x, noeuds[i].y - noeuds[j].y);
        if (d < lienMax) liens.push([i, j, 1 - d / lienMax]);
      }
    }
    // Des impulsions partent souvent des relais, et remontent le réseau en cascade
    if (liens.length && impulsions.length < 46 && Math.random() < 0.3 * temps) {
      const [i, j] = liens[Math.floor(Math.random() * liens.length)];
      impulsions.push({ i, j, p: 0, v: 0.012 + Math.random() * 0.014, sens: Math.random() < 0.5 });
    }
    impulsions = impulsions.filter((p) => (p.p += p.v * temps) < 1);
  }

  function dessiner() {
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 0.6;
    const hl = zoneSurvol || zoneOuverte;   // la zone mise en avant s'illumine
    const focus = zoneOuverte;              // une rubrique ouverte : le reste du cerveau s'estompe
    for (const [i, j, force] of liens) {
      const a = noeuds[i], b = noeuds[j];
      const actif = hl && (a.zone === hl || b.zone === hl);
      const k = focus && a.zone !== focus && b.zone !== focus ? 0.3 : 1;
      ctx.strokeStyle = `rgba(${actif ? BLANC : base}, ${(force * (actif ? 0.85 : 0.42) * k).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (const p of impulsions) {
      const a = noeuds[p.i], b = noeuds[p.j];
      if (!a || !b) continue;
      const t = p.sens ? p.p : 1 - p.p;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 6);
      g.addColorStop(0, `rgba(${pulse}, 0.95)`);
      g.addColorStop(1, `rgba(${pulse}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    }
    for (const n of noeuds) {
      const niv = niveauxZones[n.zone] || 0;
      const col = niv >= 3 ? ROUGE : niv === 2 ? ORANGE : base;
      const actif = hl && n.zone === hl;
      const k = focus && n.zone !== focus ? 0.3 : 1;
      if (n.relais || actif) {
        ctx.fillStyle = `rgba(${col}, ${(actif ? 0.22 : 0.12) * k})`;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * (actif ? 4 : 3), 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = `rgba(${actif ? BLANC : col}, ${(actif ? 1 : (n.relais ? 0.95 : 0.7)) * k})`;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function boucle(temps) {
    if (!canvas.isConnected) return arreter();
    const delta = dernier ? Math.min(3, (temps - dernier) / 16.7) : 1;
    dernier = temps;
    if (!document.hidden) { avancer(delta); dessiner(); }
    raf = requestAnimationFrame(boucle);
  }

  function arreter() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    window.removeEventListener('resize', dimensionner);
    if (reseauActif && reseauActif.canvas === canvas) reseauActif = null;
  }

  dimensionner();
  window.addEventListener('resize', dimensionner);
  if (reduireMouvement) {
    avancer(1); dessiner();           // une image fixe suffit pour qui réduit les mouvements
    return { canvas, arreter };
  }
  raf = requestAnimationFrame(boucle);
  return { canvas, arreter };
}

// ----- Cerveau 3D : données, étiquettes, impulsions --------------------------------
function pousserDonnees3D() {
  if (!cerveau3d || !D) return;
  const zones = {};
  for (const z of ZONES) {
    const items = elementsZone(z.id);
    zones[z.id] = {
      niveau: items.reduce((m, x) => Math.max(m, niveauDe(x)), 0), nombre: items.length,
      items: [],
    };
  }
  zones.priorites.niveau = niveauxZones.priorites || 0;
  const formation = (D.evolution?.propositions || []).filter((x) => ['proposee', 'a_valider'].includes(x.statut)).length;
  cerveau3d.majDonnees(zones, 0 * formation);
}
function placerEtiquettes(pos) {
  const bornes = (v) => Math.min(92, Math.max(8, v * 100));
  for (const [id, p] of Object.entries(pos)) {
    if (id === 'priorites') continue;
    const bouton = document.querySelector(`.zone-cerveau[data-zone="${id}"]`);
    if (bouton) { bouton.style.left = bornes(p.x) + '%'; bouton.style.top = bornes(p.y) + '%'; }
  }
}
function marquerSurvol(id) {
  document.querySelectorAll('.zone-cerveau').forEach((b) => b.classList.toggle('survol', b.dataset.zone === id));
  document.querySelector('.cerveau canvas')?.classList.toggle('pointe', Boolean(id));
}
// Un nouvel événement (mail reçu, proposition…) fait partir une impulsion du centre vers sa région
function evenements3D() {
  if (!D || !D.evenements) return;
  const maxId = D.evenements.reduce((m, x) => Math.max(m, x.id), 0);
  if (derniereImpulsion === null) { derniereImpulsion = maxId; return; }     // première lecture : rien à rejouer
  const nouveaux = D.evenements.filter((x) => x.id > derniereImpulsion).sort((a, b) => a.id - b.id);
  derniereImpulsion = Math.max(derniereImpulsion, maxId);
  nouveaux.slice(-6).forEach((ev, i) => setTimeout(() => {
    cerveau3d?.impulsion(ev.zone === 'evolution' ? 'verifier' : ev.zone, ev.niveau);
  }, i * 260));
}

// Étiquettes sur le cerveau : un nom et un chiffre, sans cadre, de la couleur de la région.
// Les éléments sont créés une fois ; ensuite on ne change que le texte (3D les repositionne à chaque image).
function majScene() {
  const liste = actifs();
  const prioritaires = liste.filter((x) => niveauDe(x) >= 1);
  niveauxZones = {};
  const conteneur = $('#etiquettes');
  for (const z of ZONES) {
    const items = elementsZone(z.id);
    niveauxZones[z.id] = items.reduce((m, x) => Math.max(m, niveauDe(x)), 0);
    if (z.id === 'priorites') continue;
    let b = conteneur.querySelector(`[data-zone="${z.id}"]`);
    if (!b) {
      b = document.createElement('button');
      b.dataset.zone = z.id;
      b.style.left = z.x + '%'; b.style.top = z.y + '%';
      b.style.setProperty('--c', COULEURS[z.id]);
      b.innerHTML = '<i class="zone-point" aria-hidden="true"></i><span class="zone-nom"></span><span class="zone-val"></span>';
      conteneur.appendChild(b);
    }
    b.className = `zone-cerveau niv-${niveauxZones[z.id]}`;
    b.querySelector('.zone-nom').textContent = z.nom;
    b.querySelector('.zone-val').textContent = items.length;
    b.setAttribute('aria-pressed', String(regionActive() === z.id));
  }
  const c = $('#compteur-prio');
  c.textContent = prioritaires.length;
  const budget = D.budget || {};
  const auj = iso(new Date());
  const rdvAuj = parType(liste, 'rendez_vous').filter((x) => (x.date_debut || '').slice(0, 10) === auj).length;
  const aPayer = parType(liste, 'paiement').length;
  const nbVerif = (D.a_verifier?.propositions || []).length;
  const pluriel = (n, un, plus) => `${n} ${n > 1 ? plus : un}`;
  const lignes = [
    ['critique', pluriel(prioritaires.filter((x) => niveauDe(x) >= 3).length, 'point critique', 'points critiques'), prioritaires.some((x) => niveauDe(x) >= 3)],
    ['important', pluriel(prioritaires.filter((x) => niveauDe(x) === 2).length, 'important', 'importants'), true],
    ['rdv', pluriel(rdvAuj, 'rendez-vous aujourd’hui', 'rendez-vous aujourd’hui'), true],
    ['paiement', pluriel(aPayer, 'paiement à réaliser', 'paiements à réaliser'), aPayer > 0],
    ['repondre', pluriel(parType(liste, 'a_repondre').length, 'mail à répondre', 'mails à répondre'), true],
    ['verifier', `${nbVerif} à vérifier`, nbVerif > 0],
    ['budget', `Budget IA ${euros(budget.utilise || 0)} / ${budget.maximum ?? 20} €`, true],
  ];
  const html = lignes.filter((l) => l[2]).map((l) => `<li class="pt-${l[0]}"><i aria-hidden="true"></i><span>${e(l[1])}</span></li>`).join('');
  if ($('#points').innerHTML !== html) $('#points').innerHTML = html;
  $('#cerveau').classList.toggle('focus', Boolean(regionActive()));
  pousserDonnees3D();
}


// Vue d'ensemble : un tableau de bord avec l'essentiel (agenda, à traiter, paiements, colis)
function miniLigne(zone, niv, titre, sous, droite = '', chip = false) {
  const puce = chip && niv >= 1 ? `<span class="tag niv-${niv}">${NIVEAU_LIBELLE[niv]}</span>` : '';
  return `<button class="mini-ligne niv-${niv}" data-zone="${zone}">
    <span class="ml-corps"><span class="ml-titre">${e(titre)}</span><span class="ml-sous">${e(sous)}</span></span>${droite ? `<span class="ml-droite">${e(droite)}</span>` : ''}${puce}</button>`;
}
function carteDash(zone, titre, nombre, contenu, pied = '') {
  return `<section class="carte-dash" style="--c:${COULEURS[zone]}" data-anim="d-${zone}">
    <header><i aria-hidden="true"></i><h3>${e(titre)}</h3><span class="nb">${e(nombre)}</span>
      <button class="voir" data-zone="${zone}">Tout voir</button></header>
    <div class="dash-liste">${contenu || '<p class="vide-hud">Rien pour le moment.</p>'}</div>${pied}</section>`;
}
function vueApercu() {
  const liste = actifs();
  const auj = iso(new Date());
  const rdvs = parType(liste, 'rendez_vous').filter((x) => x.date_debut && x.date_debut.slice(0, 10) >= auj).sort((x, y) => x.date_debut.localeCompare(y.date_debut));
  const prio = liste.filter((x) => niveauDe(x) >= 1).sort(parPriorite);
  const pay = parType(liste, 'paiement').sort((x, y) => (x.echeance || '').localeCompare(y.echeance || ''));
  const colis = parType(liste, 'colis');
  const jourLib = (d) => jourDe(d)?.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) || '';
  const agenda = rdvs.slice(0, 4).map((x) => miniLigne('rdv', niveauDe(x), x.titre, `${jourLib(x.date_debut)} · ${x.lieu || 'Lieu non précisé'}`, heure(x.date_debut))).join('');
  const aTraiter = prio.slice(0, 5).map((x) => miniLigne('priorites', niveauDe(x), x.titre, x.raison || TYPES[x.type]?.label || '', x.montant ? euros(x.montant) : '', true)).join('');
  const aPayer = pay.slice(0, 4).map((x) => miniLigne('paiements', niveauDe(x), x.titre, `${x.expediteur || ''} · ${compte(x.echeance)}`, x.montant ? euros(x.montant) : '', true)).join('');
  const enCours = colis.slice(0, 4).map((x) => miniLigne('colis', niveauDe(x), x.titre, `${x.transporteur || ''} · ${STATUT_COLIS[x.statut_colis] || 'En cours'}`)).join('');
  const mois = majuscule(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
  return `<div class="dash">
    <p class="dash-date">${e(mois)}</p>
    ${carteDash('rdv', 'Agenda', rdvs.length, agenda)}
    ${carteDash('priorites', 'À traiter', prio.length, aTraiter)}
    ${carteDash('paiements', 'Paiements à réaliser', pay.length, aPayer)}
    ${carteDash('colis', 'Livraisons en cours', colis.length, enCours)}
  </div>`;
}

// Contenu du volet quand on choisit une zone : la liste de ses éléments
function vueZone(id) {
  if (id === 'rdv') return vueCalendrier('rdv');
  const items = elementsZone(id);
  let memo = '';
  if (id === 'priorites') {
    const ids = new Set(items.map((x) => x.id));
    const infos = elementsZone('infos').filter((x) => !ids.has(x.id));
    memo = `<div class="memo"><h3 class="titre-section">Mémo <small>à retenir, rien à faire</small></h3>
      <div class="liste-hud">${infos.length ? infos.map(ligneInfo).join('') : videHud('Rien de particulier à retenir.')}</div></div>`;
  }
  if (id === 'colis') {
    const sec = (titre, arr, vide) => `<div class="colonne-livraison"><h3 class="titre-section">${titre} <small>${arr.length}</small></h3>
      <div class="liste-hud">${arr.length ? arr.map(ROW_ZONE.colis).join('') : videHud(vide)}</div></div>`;
    return `<div class="traiter-deux deux-egal">${sec('Livraisons', items.filter((x) => x.type !== 'retour'), 'Aucune livraison en cours.')}${sec('Retours', items.filter((x) => x.type === 'retour'), 'Aucun retour en cours.')}</div>`;
  }
  const liste = `<div class="liste-hud">${items.length ? items.map(ROW_ZONE[id]).join('') : videHud('Rien à afficher pour le moment.')}</div>`;
  if (id === 'priorites') return `<div class="traiter-deux"><div class="traiter-liste">${liste}</div>${memo}</div>`;
  return liste;
}

// ----- Autres vues -------------------------------------------------------
function carte(el) {
  const niv = niveauDe(el);
  const fait = el.statut === 'fait';
  const badges = [`<span class="badge">${e(TYPES[el.type]?.label || 'Information')}</span>`];
  if (el.confidentiel) badges.push('<span class="badge">Confidentiel</span>');
  if (el.origine === 'manuel') badges.push('<span class="badge">Ajouté à la main</span>');
  if (el.demo) badges.push('<span class="badge">Démo</span>');

  const faits = [];
  if (el.type === 'paiement' && el.echeance) faits.push(`<span>Échéance ${dateCourte(el.echeance)} · ${compte(el.echeance)}</span>`);
  if (el.type === 'abonnement' && el.periodicite) faits.push(`<span>${e(el.periodicite)}</span>`);
  if (el.type === 'remboursement') faits.push(`<span>${el.statut === 'recu' ? 'Reçu' : 'Attendu'}</span>`);
  if (el.transporteur) faits.push(`<span>${e(el.transporteur)}${el.numero_suivi ? ' · ' + e(el.numero_suivi) : ''}</span>`);
  if (el.dernier_suivi) faits.push(`<span>${e(el.dernier_suivi)}</span>`);

  let corps = '';
  if (el.type === 'rendez_vous' && el.date_debut) corps = blocRdv(el);
  if (el.type === 'colis') corps = etapesColis(el.statut_colis);

  const secondaires = [];
  if (el.lien_mail) secondaires.push(`<a href="${e(el.lien_mail)}" target="_blank" rel="noopener">Mail</a>`);
  if (el.lien_itineraire) secondaires.push(`<a href="${e(el.lien_itineraire)}" target="_blank" rel="noopener">Itinéraire</a>`);
  if (el.lien_suivi) secondaires.push(`<a href="${e(el.lien_suivi)}" target="_blank" rel="noopener">Suivre</a>`);
  if (el.type === 'rendez_vous' && !el.agenda_ajoute && !fait)
    secondaires.push(`<button data-act="ajouter_agenda" data-id="${el.id}">Ajouter à l'agenda</button>`);
  if (el.type === 'a_repondre' && !fait)
    secondaires.push(`<button data-modal="brouillon" data-id="${el.id}">Préparer une réponse</button>`);
  if (el.brouillon_lien) secondaires.push(`<a href="${e(el.brouillon_lien)}" target="_blank" rel="noopener">Brouillon</a>`);
  secondaires.push(`<button data-modal="corriger" data-id="${el.id}">Corriger le tri</button>`);

  const principal = fait
    ? `<button class="bouton petit" data-act="remettre" data-id="${el.id}">Remettre</button>`
    : el.type === 'paiement'
      ? `<button class="bouton principal petit" data-act="marquer_paye" data-id="${el.id}">Payé</button>`
      : `<button class="bouton principal petit" data-act="marquer_fait" data-id="${el.id}">C'est fait</button>`;

  return `<article class="carte niv-${niv} ${fait ? 'fait' : ''}" data-anim="c${el.id}">
    <div class="carte-haut">
      <div><h4 class="carte-titre">${e(el.titre)}</h4><div class="carte-exp">${e(el.expediteur)}</div></div>
      ${el.montant ? `<div class="montant">${euros(el.montant)}</div>` : ''}
    </div>
    <div class="rangee-liens">${badges.join('')}</div>
    ${niv >= 1 && el.raison ? `<div class="raison">${e(el.raison)}</div>` : ''}
    ${el.resume ? `<p class="resume">${e(el.resume)}</p>` : ''}
    ${faits.length ? `<div class="faits">${faits.join('')}</div>` : ''}
    ${corps}
    <div class="actions-carte">
      <div class="actions-secondaires">${secondaires.join('')}</div>${principal}
    </div>
  </article>`;
}

function blocRdv(el) {
  const d = new Date(el.date_debut);
  const mois = d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  return `<div class="calendrier-rdv">
    <div class="bloc-date"><div class="m">${e(mois)}</div><div class="j">${d.getDate()}</div>
      <div class="h">${e(heure(el.date_debut))}</div></div>
    <div class="faits">
      <span>${e(el.lieu || 'Lieu non précisé')}</span>
      <span>${e(compte(el.date_debut))}</span>
      ${el.trajet_minutes ? `<span>Trajet ≈ ${el.trajet_minutes} min</span>` : ''}
      ${el.agenda_ajoute ? '<span>Dans l’agenda</span>' : ''}
    </div></div>`;
}

function etapesColis(statut) {
  const etapes = ['Commandé', 'Expédié', 'En livraison', 'Livré'];
  const rang = { commande: 0, expedie: 1, retour: 1, en_livraison: 2, point_relais: 2, probleme: 2, livre: 3 }[statut] ?? 0;
  const barres = etapes.map((_, i) => `<span class="${i <= rang ? 'fait' : ''}"></span>`).join('');
  const libelles = etapes.map((x) => `<div>${x}</div>`).join('');
  const texte = { point_relais: 'Disponible en point relais', probleme: 'Problème de livraison' }[statut] || '';
  return `<div><div class="colis-etapes">${barres}</div><div class="colis-legende">${libelles}</div>
    ${texte ? `<div class="raison">${texte}</div>` : ''}</div>`;
}

function vueCalendrier(mode = 'page') {
  const annee = moisCal.getFullYear();
  const mois = moisCal.getMonth();
  const premierJour = (new Date(annee, mois, 1).getDay() + 6) % 7;
  const nbJours = new Date(annee, mois + 1, 0).getDate();
  const aujourdhui = iso(new Date());
  const couleurs = { rendez_vous: 'var(--hud)', paiement: 'var(--texte)', colis: 'var(--texte-2)' };
  const parJour = {};
  for (const el of actifs()) {
    const ajouts = [];
    if (el.type === 'rendez_vous' && el.date_debut) ajouts.push([el.date_debut.slice(0, 10), couleurs.rendez_vous]);
    if (el.type === 'paiement' && el.echeance) ajouts.push([el.echeance.slice(0, 10), couleurs.paiement]);
    if (el.type === 'colis' && el.date_limite) ajouts.push([el.date_limite.slice(0, 10), couleurs.colis]);
    for (const [jour, couleur] of ajouts) {
      (parJour[jour] = parJour[jour] || []).push({ el, couleur });
    }
  }
  const nomMois = majuscule(moisCal.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
  const entetes = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => `<div class="cal-jour-nom">${j}</div>`).join('');
  let cases = '';
  for (let i = 0; i < premierJour; i++) cases += '<div></div>';
  for (let n = 1; n <= nbJours; n++) {
    const cle = `${annee}-${String(mois + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    const points = (parJour[cle] || []).slice(0, 5).map((x) => `<span class="point" style="background:${x.couleur}"></span>`).join('');
    cases += `<button class="cal-case ${cle === aujourdhui ? 'aujourdhui' : ''} ${cle === jourChoisi ? 'choisi' : ''}"
      data-jour="${cle}" aria-label="${n} ${nomMois}"><span class="cal-num">${n}</span><div class="points">${points}</div></button>`;
  }
  const entete = `
    <div class="cal-entete">
      <div style="display:flex;gap:8px;align-items:center">
        <button class="bouton" data-cal="-1" aria-label="Mois précédent">‹</button>
        <strong class="cal-mois">${e(nomMois)}</strong>
        <button class="bouton" data-cal="1" aria-label="Mois suivant">›</button>
      </div>
      <button class="bouton" data-cal="0">Aujourd’hui</button>
    </div>
    <div class="cal-grille">${entetes}${cases}</div>`;
  const titreJour = `Le ${e(jourDe(jourChoisi)?.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) || '')}`;
  if (mode === 'rdv') {
    // Le calendrier d'un côté, la journée choisie de l'autre
    const ligneJour = (el) => (el.type === 'rendez_vous' ? ligneRdv(el) : el.type === 'paiement' ? lignePaiement(el) : ligneColis(el));
    const duJour = (parJour[jourChoisi] || []).map((x) => x.el);
    const aVenir = actifs().filter((x) => x.type === 'rendez_vous' && x.date_debut && x.date_debut.slice(0, 10) > jourChoisi).sort((x, y) => x.date_debut.localeCompare(y.date_debut)).slice(0, 3);
    return `<div class="rdv-deux">
      <div class="rdv-cal">${entete}</div>
      <div class="rdv-jour">
        <h3 class="titre-section">${titreJour}</h3>
        <div class="liste-hud">${duJour.length ? duJour.map(ligneJour).join('') : '<p class="vide-hud">Rien de prévu ce jour-là.</p>'}</div>
        ${aVenir.length ? `<h3 class="titre-section">À venir</h3><div class="liste-hud">${aVenir.map(ligneRdv).join('')}</div>` : ''}
      </div></div>`;
  }
  const jour = (parJour[jourChoisi] || []).map((x) => carte(x.el)).join('');
  return `${entete}
    <h3 class="titre-section">${titreJour}</h3>
    <div class="liste-jour">${jour || '<p class="vide">Rien ce jour-là.</p>'}</div>`;
}

function vueStats() {
  const s = D.stats;
  const b = D.budget;
  const maxBudget = parseFloat(b.maximum) || 20;
  const pct = Math.min(100, (b.utilise / maxBudget) * 100);
  const historique = s.historique || [];
  const max = Math.max(1, ...historique.map((h) => h.total));
  const moyenne = historique.reduce((t, h) => t + h.total, 0) / Math.max(1, historique.length);
  const colonnes = historique.map((h, i) => {
    const actuel = i === historique.length - 1;
    return `<div class="colonne" title="${e(h.libelle)} : ${euros(h.total)}">
      <div class="valeur">${euros(h.total)}</div>
      <div class="barre ${actuel ? 'actuel' : ''}" style="height:${(h.total / max) * 120}px"></div>
      <div class="libelle">${e(h.libelle)}</div></div>`;
  }).join('');
  const categories = (s.categories || []);
  const maxCat = Math.max(1, ...categories.map((c) => c[1]));
  const barresCat = categories.map(([nom, n]) => `<div class="barre-cat">
      <span>${e(CATEGORIES_LIBELLES[nom] || nom)}</span>
      <div class="fond"><span style="width:${(n / maxCat) * 100}%"></span></div><span>${n}</span></div>`).join('')
    || '<p class="vide">Pas encore de mails analysés ce mois-ci.</p>';
  const top = (s.top || []).map((t) => `<tr><td>${e(t.libelle || t.expediteur)}</td><td>${euros(t.montant)}</td></tr>`).join('')
    || '<tr><td colspan="2">Aucune dépense ce mois-ci.</td></tr>';
  const chiffres = historique.map((h) => `<tr><td>${e(h.libelle)}</td><td>${euros(h.total)}</td></tr>`).join('');

  return `
    <h1 class="salut">Statistiques</h1>
    <div class="stats-tuiles">
      <div class="tuile"><div class="etiquette">Mails analysés ce mois</div><div class="grand">${s.analyses}</div>
        <div class="petit-texte">dont ${s.confidentiels} confidentiels, triés sans IA</div></div>
      <div class="tuile"><div class="etiquette">Temps gagné (estimé)</div><div class="grand">${s.temps_gagne_min} min</div>
        <div class="petit-texte">environ 30 s par mail</div></div>
      <div class="tuile"><div class="etiquette">Abonnements</div><div class="grand">${euros(s.abonnements_mois)}</div>
        <div class="petit-texte">par mois · ${euros(s.abonnements_an)} par an</div></div>
      <div class="tuile"><div class="etiquette">Coût de l’IA ce mois-ci</div><div class="grand">${euros(b.utilise)}</div>
        <div class="petit-texte">sur ${euros(maxBudget)} de budget</div>
        <div class="jauge" aria-label="${Math.round(pct)} % du budget"><span style="width:${pct}%"></span></div></div>
    </div>
    <div class="deux-colonnes">
      <div class="panneau cadre">
        <h4>Dépenses sur 6 mois · moyenne ${euros(moyenne)}</h4>
        <div class="histo">${colonnes}
          <div class="ligne-moyenne" style="bottom:${(moyenne / max) * 120 + 26}px"></div></div>
        <details style="margin-top:12px"><summary class="petit-texte" style="cursor:pointer">Voir les chiffres</summary>
          <table class="tableau-chiffres">${chiffres}</table></details>
      </div>
      <div class="panneau cadre">
        <h4>Mails par catégorie ce mois-ci</h4>
        <div class="barres-cat">${barresCat}</div>
        <h4 style="margin-top:22px">Top 5 des dépenses du mois</h4>
        <table class="tableau-chiffres">${top}</table>
        <p class="petit-texte">Dépenses du mois : ${euros(s.depenses_mois)}</p>
      </div>
    </div>`;
}

function vueNewsletters() {
  const liste = (D.newsletters || []).filter((n) => norme(n.nom + ' ' + n.adresse).includes(norme(filtre)));
  if (!liste.length) return '<h1 class="salut">Newsletters</h1><p class="vide">Aucune newsletter détectée pour le moment.</p>';
  return `<h1 class="salut">Newsletters</h1>
    <p class="synthese">Jarvis les repère et les marque comme lues. Vous pouvez vous désabonner en un clic.</p>
    <div class="liste cadre">${liste.map((n) => `<div class="ligne">
      <div><div class="nom">${e(n.nom)}</div>
        <div class="sous">${n.nombre} mail${n.nombre > 1 ? 's' : ''} · dernier le ${dateCourte(n.dernier)}</div></div>
      <div class="actions-secondaires">
        ${n.lien_desabo ? `<a href="${e(n.lien_desabo)}" target="_blank" rel="noopener">Lien de désabonnement</a>
          <button class="bouton petit" data-act="desabonner" data-adresse="${e(n.adresse)}">Se désabonner</button>` : ''}
        <button class="bouton petit" data-act="garder" data-adresse="${e(n.adresse)}">Garder</button>
      </div></div>`).join('')}</div>`;
}

function vueTermine() {
  const finis = D.elements.filter((x) => x.statut === 'fait' && correspond(x))
    .sort((a, b) => (b.fait_le || '').localeCompare(a.fait_le || ''));
  return `<h1 class="salut">Terminé</h1>
    <p class="synthese">Les éléments terminés restent ici pendant 30 jours.</p>
    ${finis.length ? `<div class="grille">${finis.map(carte).join('')}</div>` : '<p class="vide">Rien de terminé pour le moment.</p>'}`;
}


// ----- v4 : En cours, À vérifier, Évolution ------------------------------------------------
const GENRE_PROPOSITION = { classer: 'Classement', agenda: 'Agenda' };
const SENSIBLE = { confidentiel: 'Confidentiel', emploi: 'Recherche d’emploi' };
const STATUT_EVOLUTION = {
  proposee: 'Proposée', a_valider: 'À valider', bloquee: 'Bloquée par l’audit', echec_essai: 'Échec de l’essai',
  echec_tests: 'Échec des tests', installee: 'Installée', annulee: 'Annulée', refusee: 'Refusée',
};
const RISQUE = { faible: 'Risque faible', moyen: 'Risque moyen', eleve: 'Risque élevé', bloquant: 'Risque bloquant' };
const depuis = (j) => (j === null || j === undefined ? '' : j === 0 ? 'depuis aujourd’hui' : `depuis ${j} j`);
const quand = (t) => (t ? `${dateCourte(t)} ${heure(t)}`.trim() : '');

function ligneProposition(p) {
  return ligne(p, {
    titre: p.titre,
    sous: `<span class="tag niv-1">${e(GENRE_PROPOSITION[p.genre] || 'Proposition')}</span> ${p.sensible ? `<span class="tag">${e(SENSIBLE[p.sensible] || p.sensible)}</span> ` : ''}${e(p.detail || '')}`,
    actions: bouton('verifier_valider', p.id, 'Valider', true) + bouton('verifier_refuser', p.id, 'Refuser'),
  });
}

function vueEnCours() {
  const liste = (D.en_cours || []).filter((x) => correspond({ titre: x.titre, expediteur: x.type }));
  const lignes = liste.map((x) => ligne({ id: 'ec' + x.genre + x.id, niveau: x.niveau, statut: 'actif' }, {
    titre: x.titre,
    sous: `<span class="tag">${e(x.type === 'a_verifier' ? 'À vérifier' : (TYPES[x.type]?.label || x.type))}</span> <b>Prochaine étape :</b> ${e(x.etape)}`,
    droite: `<span class="item-sous">${e(depuis(x.depuis_jours))}</span>`,
    actions: x.lien ? `<a class="btn-hud" href="${e(x.lien)}" target="_blank" rel="noopener">Ouvrir</a>` : '',
  })).join('');
  return `<h1 class="salut">Ce que j’ai en cours</h1>
    <p class="synthese">Colis, commandes, retours, remboursements, démarches en attente et dossiers à vérifier, du plus ancien au plus récent.</p>
    <div class="liste-hud pleine">${lignes || videHud('Rien en cours pour le moment.')}</div>`;
}

function vueVerifier() {
  const A = D.a_verifier;
  const attente = A.propositions.map(ligneProposition).join('');
  const classements = A.classements.map((c) => ligne({ id: 'cl' + c.id, niveau: 0, statut: c.annule_le ? 'fait' : 'actif' }, {
    titre: `${c.sujet || 'Mail'} → Jarvis/${c.dossier}`,
    sous: `${e(c.expediteur)} · ${e(quand(c.cree_le))}${c.annule_le ? ' · annulé' : ''}`,
    actions: c.annule_le ? '' : bouton('annuler_classement', c.id, 'Annuler'),
  })).join('');
  const agenda = A.agenda.map((a) => ligne({ id: 'ag' + a.id, niveau: 0, statut: a.annule_le ? 'fait' : 'actif' }, {
    titre: `Agenda : ${a.titre}`,
    sous: `${e(quand(a.debut))}${a.note ? ' · ' + e(a.note) : ''}${a.annule_le ? ' · annulé' : ''}`,
    actions: a.annule_le ? '' : bouton('annuler_agenda', a.id, 'Annuler'),
  })).join('');
  const attenteEnvoi = A.envoi_en_attente;
  const carteEnvoi = attenteEnvoi ? `<div class="cadre bloc-envoi">
      <div class="hud-titre">Mail prêt, en attente de votre « oui »</div>
      <p><b>À :</b> ${e(attenteEnvoi.nom)} &lt;${e(attenteEnvoi.destinataire)}&gt;<br><b>Objet :</b> ${e(attenteEnvoi.objet)}</p>
      <pre class="texte-mail">${e(attenteEnvoi.corps)}</pre>
      ${attenteEnvoi.sensible ? '<p class="petit-texte">Sujet sensible : relisez bien le texte complet avant d’envoyer.</p>' : ''}
      <div class="item-actions">${bouton('envoi_confirmer', attenteEnvoi.id, 'Envoyer', true)}${bouton('envoi_refuser', attenteEnvoi.id, 'Ne pas envoyer')}</div></div>` : '';
  return `<h1 class="salut">À vérifier</h1>
    <p class="synthese">Banque, impôts, France Travail, État et recherche d’emploi : Jarvis propose, vous validez. Rien n’est fait sans votre accord.</p>
    <div class="liste-hud pleine">${attente || videHud('Rien à vérifier pour le moment.')}</div>
    ${titreHud('Envoyer un mail', '')}
    ${carteEnvoi}
    <form class="cadre formulaire-envoi" data-form="envoi">
      <p class="petit-texte">Jarvis rédige, relit le mail à voix haute, puis demande « Je l’envoie ? ». Il n’envoie qu’après un « oui » explicite.</p>
      <div class="champ"><label for="e-dest">Destinataire (nom d’une personne qui vous a déjà écrit, ou adresse)</label><input id="e-dest" name="destinataire" required></div>
      <div class="champ"><label for="e-msg">Ce que je dois dire</label><textarea id="e-msg" name="message" required placeholder="Ex. : je viens samedi"></textarea></div>
      <button class="bouton principal" type="submit">Préparer le mail</button>
    </form>
    ${titreHud('Fait automatiquement (annulable)', classements ? '' : '')}
    <div class="liste-hud pleine">${classements + agenda || videHud('Rien de classé ni ajouté pour le moment.')}</div>`;
}

function vueEvolution() {
  const E = D.evolution;
  const etapes = (ev) => `<ol class="etapes-evo" aria-label="Étapes">${ev.etapes.map((n, i) =>
    `<li class="${i + 1 < ev.etape ? 'fait' : i + 1 === ev.etape ? 'en-cours' : ''}">${e(n)}</li>`).join('')}</ol>`;
  const boutonsEvo = (ev) => {
    const b = (sous, libelle, principal) => `<button class="btn-hud ${principal ? 'principal' : ''}" data-act="evolution" data-sous="${sous}" data-id="${ev.id}">${libelle}</button>`;
    if (ev.statut === 'proposee') return b('preparer', 'Auditer et essayer', true) + b('refuser', 'Refuser');
    if (ev.statut === 'a_valider') return b('valider', 'Valider et installer', true) + b('refuser', 'Refuser');
    if (ev.statut === 'installee') return b('annuler', 'Revenir en arrière');
    return '';
  };
  const carteEvo = (ev) => `<article class="cadre carte-evo ${ev.statut}">
      <div class="entete-evo"><h3>${e(ev.nom)}</h3><span class="tag ${ev.risque === 'eleve' || ev.risque === 'bloquant' ? 'niv-3' : ev.risque === 'moyen' ? 'niv-1' : ''}">${e(RISQUE[ev.risque] || 'Pas encore audité')}</span>
        <span class="tag">${e(STATUT_EVOLUTION[ev.statut] || ev.statut)}</span></div>
      ${ev.resume3.map((l) => `<p class="item-sous">${e(l)}</p>`).join('')}
      ${ev.note ? `<p class="petit-texte">${e(ev.note)}</p>` : ''}
      ${etapes(ev)}
      <div class="item-actions">${boutonsEvo(ev)}</div></article>`;
  const actives = E.propositions.filter((x) => ['proposee', 'a_valider', 'bloquee', 'echec_essai', 'echec_tests'].includes(x.statut));
  const histo = E.propositions.filter((x) => ['installee', 'annulee', 'refusee'].includes(x.statut));
  const journal = E.journal.map((j) => `<div class="cadre journal-evo"><div class="item-sous">${e(j.semaine)}</div>
      <p>${e(j.texte).replace(/\n/g, '<br>')}</p></div>`).join('');
  const fiches = E.fiches.map((f) => ligne({ id: 'fi' + f.id, niveau: 0, statut: 'actif' }, {
    titre: f.titre,
    sous: `<span class="tag">Source ${f.rang} sur 4 : ${e(f.source)}</span> ${e(f.interet || '')}<br><span class="petit-texte">${f.popularite ? f.popularite + ' étoiles · ' : ''}mis à jour ${e(dateCourte(f.maj) || 'inconnu')} · Risques : ${e(f.risques || 'aucun signal')}</span>`,
    actions: `<button class="btn-hud principal" data-act="evolution" data-sous="proposer_fiche" data-fiche="${f.id}">Proposer l’installation</button>`
      + (f.url && f.origine !== 'demo' ? `<a class="btn-hud" href="${e(f.url)}" target="_blank" rel="noopener">Voir</a>` : ''),
  })).join('');
  return `<h1 class="salut">Évolution</h1>
    <p class="synthese"><b>À quoi ça sert :</b> Jarvis s’améliore avec le temps. Chaque semaine, il note ce qu’il a appris sur tes mails (Journal) et cherche de nouvelles compétences utiles (Veille). Quand il en trouve une, il te la propose ici : tu lis, puis tu valides ou tu refuses. Rien n’est installé sans ton accord, et tout peut être annulé.</p>
    ${titreHud('Propositions', actives.length)}
    <div class="grille-evo">${actives.map(carteEvo).join('') || '<p class="vide-hud">Aucune proposition en attente.</p>'}</div>
    ${titreHud('Journal d’apprentissage', '')}
    <div class="grille-evo">${journal || '<p class="vide-hud">Le premier journal sera écrit cette semaine.</p>'}</div>
    ${titreHud('Veille', E.fiches.length)}
    <div class="item-actions"><button class="btn-hud" data-act="evolution" data-sous="veille">Lancer la veille maintenant</button>
      <span class="petit-texte">${E.derniere_veille ? 'Dernière veille : ' + e(quand(E.derniere_veille)) + ' · ' : ''}par défaut le dimanche à 10 h</span></div>
    <div class="liste-hud pleine">${fiches || videHud('Aucune découverte pour le moment.')}</div>
    ${histo.length ? titreHud('Historique des versions', histo.length) + `<div class="grille-evo">${histo.map(carteEvo).join('')}</div>` : ''}`;
}

// ----- Configuration (première connexion) -------------------------------
function ecranConfig() {
  const c = D.config;
  const etapes = [
    ['Identifiant Microsoft (MICROSOFT_CLIENT_ID dans reglages.txt)', c.client_id],
    ['Clé Claude (CLAUDE_API_KEY, facultatif : sans elle, mode simple)', c.cle_claude],
    ['Connexion à Outlook', c.connecte],
  ];
  return `<h1 class="salut">Connectez votre boîte mail</h1>
    <p class="synthese">Suivez le guide pas à pas dans LISEZMOI.md. Les étapes se cochent toutes seules.</p>
    <div class="panneau cadre" style="max-width:560px">
      <div class="etapes-config">${etapes.map(([t, ok]) => `<div class="etape ${ok ? 'ok' : ''}">
        <span class="coche"></span><span>${e(t)}</span></div>`).join('')}</div>
      <div class="rangee-liens">
        <button class="bouton principal" id="btn-connexion">Se connecter à Outlook</button>
        <button class="bouton" id="btn-rester-demo">Rester en démonstration</button>
      </div>
      <div id="zone-code" style="margin-top:18px"></div>
    </div>`;
}

async function connecter() {
  try {
    const r = await api('/api/connexion', { method: 'POST' });
    if (r.erreur) return toast(r.erreur, true);
    $('#zone-code').innerHTML = `<p>Ouvrez <a href="${e(r.url)}" target="_blank" rel="noopener">${e(r.url)}</a>
      et tapez ce code :</p><div class="code-device">${e(r.code)}</div>`;
    clearInterval(timerConnexion);
    timerConnexion = setInterval(async () => {
      const etat = await api('/api/connexion');
      if (etat.etat === 'connecte') {
        clearInterval(timerConnexion);
        toast('Outlook est connecté.');
        charger();
      } else if (etat.etat === 'erreur') {
        clearInterval(timerConnexion);
        toast(etat.erreur || 'Connexion annulée', true);
      }
    }, 3000);
  } catch (err) {
    toast('Connexion impossible : ' + err.message, true);
  }
}

// ----- Actions -------------------------------------------------------------
async function faire(action, params = {}) {
  const r = await api('/api/action', { method: 'POST', body: JSON.stringify({ action, ...params }) });
  if (r.message) toast(r.message, !r.ok);
  if (r.ouvrir) window.open(r.ouvrir, '_blank', 'noopener');
  if (r.naviguer) vue = r.naviguer;
  if (r.rechercher !== undefined) { filtre = r.rechercher; $('#recherche').value = filtre; }
  if (r.actualiser) setTimeout(charger, 4000);
  await charger();
  return r;
}

async function changerMode(demo) {
  await api('/api/mode', { method: 'POST', body: JSON.stringify({ demo }) });
  toast(demo ? 'Mode démonstration activé.' : 'Mode réel : Jarvis va lire votre boîte.');
  charger();
}

// ----- Fenêtres ----------------------------------------------------------
function ouvrirFenetre(titre, html) {
  $('#fenetre-titre').textContent = titre;
  $('#fenetre-contenu').innerHTML = html;
  $('#fond-fenetre').hidden = false;
  if (mouvementActif()) {
    gsap.fromTo('#fond-fenetre', { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'power2.out' });
    gsap.fromTo('.fenetre', { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.22, ease: 'power2.out' });
  }
  const premier = $('#fenetre-contenu input, #fenetre-contenu select, #fenetre-contenu textarea');
  if (premier) premier.focus();
}
function fermerFenetre() {
  $('#fond-fenetre').hidden = true;
  $('#fenetre-contenu').innerHTML = '';
}

function ouvrirModal(nom, id) {
  const el = D.elements.find((x) => String(x.id) === String(id));
  const types = Object.keys(TYPES).map((k) => `<option value="${k}">${TYPES[k].label}</option>`).join('');
  if (nom === 'ajout') {
    ouvrirFenetre('Ajouter un élément', `<form data-form="ajout">
      <div class="champ"><label for="f-type">Type</label><select id="f-type" name="type">${types}</select></div>
      <div class="champ"><label for="f-titre">Titre</label><input id="f-titre" name="titre" required maxlength="80"></div>
      <div class="champ"><label for="f-date">Date (facultatif)</label><input id="f-date" name="date_debut" type="datetime-local"></div>
      <div class="champ"><label for="f-montant">Montant en euros (facultatif)</label><input id="f-montant" name="montant" inputmode="decimal"></div>
      <div class="champ"><label for="f-lieu">Lieu (facultatif)</label><input id="f-lieu" name="lieu"></div>
      <div class="champ"><label for="f-note">Note (facultatif)</label><textarea id="f-note" name="note"></textarea></div>
      <div class="boutons-fenetre"><button type="button" class="bouton" data-fermer>Annuler</button>
        <button class="bouton principal" type="submit">Ajouter</button></div></form>`);
  } else if (nom === 'corriger' && el) {
    ouvrirFenetre('Corriger le tri', `<p class="petit-texte">« ${e(el.titre)} » est classé comme :</p>
      <form data-form="corriger" data-id="${el.id}">
      <div class="champ"><label for="f-nouveau">Bon type</label><select id="f-nouveau" name="nouveau_type">${types}
        <option value="ignorer">Pas important : ignorer</option></select></div>
      <div class="boutons-fenetre"><button type="button" class="bouton" data-fermer>Annuler</button>
        <button class="bouton principal" type="submit">Enregistrer</button></div></form>`);
    $('#f-nouveau').value = el.type;
  } else if (nom === 'brouillon' && el) {
    ouvrirFenetre('Préparer une réponse', `<form data-form="brouillon" data-id="${el.id}">
      <p class="petit-texte">Jarvis rédige un brouillon. Il n'est jamais envoyé : vous le relisez dans Outlook.</p>
      <div class="champ"><label for="f-consigne">Consigne (facultatif)</label>
        <textarea id="f-consigne" name="consigne" placeholder="Ex. : dire que je viens samedi"></textarea></div>
      <div class="boutons-fenetre"><button type="button" class="bouton" data-fermer>Annuler</button>
        <button class="bouton principal" type="submit">Préparer le brouillon</button></div></form>`);
  }
}

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-form]');
  if (!form) return;
  ev.preventDefault();
  const donnees = Object.fromEntries(new FormData(form).entries());
  const type = form.dataset.form;
  fermerFenetre();
  if (type === 'ajout') await faire('ajouter', donnees);
  if (type === 'corriger') await faire('corriger', { id: form.dataset.id, nouveau_type: donnees.nouveau_type });
  if (type === 'brouillon') await faire('brouillon', { id: form.dataset.id, consigne: donnees.consigne });
  if (type === 'envoi') await faire('envoi_preparer', { destinataire: donnees.destinataire, message: donnees.message });
});

// Survol : une zone du cerveau s'illumine, qu'on la survole sur le canvas ou sur son bouton
document.addEventListener('pointerover', (ev) => {
  const z = ev.target.closest?.('[data-zone]');
  if (z) { zoneSurvol = z.dataset.zone; cerveau3d?.survoler(zoneSurvol); }
});
document.addEventListener('pointerout', (ev) => {
  const z = ev.target.closest?.('[data-zone]');
  if (z && !z.contains(ev.relatedTarget)) { zoneSurvol = null; cerveau3d?.survoler(null); }
});

// ----- Clics ---------------------------------------------------------------
document.addEventListener('click', async (ev) => {
  const cible = ev.target.closest('[data-vue]:not(body),[data-jour],[data-cal],[data-modal],[data-act],[data-fermer],[data-mode],[data-zone],[data-tiroir-fermer]');
  if (!cible) return;
  const d = cible.dataset;
  if (d.zone) return choisir(d.zone);
  if (d.tiroirFermer !== undefined) return fermerTiroir();
  if (d.vue) return choisir(d.vue);
  if (d.jour) { jourChoisi = d.jour; rendre(); return; }
  if (d.cal !== undefined) {
    const n = Number(d.cal);
    moisCal = n === 0 ? new Date() : new Date(moisCal.getFullYear(), moisCal.getMonth() + n, 1);
    if (n === 0) jourChoisi = iso(new Date());
    rendre();
    return;
  }
  if (d.modal) return ouvrirModal(d.modal, d.id);
  if (d.fermer !== undefined) return fermerFenetre();
  if (d.mode) return changerMode(d.mode === 'demo');
  if (d.act) await faire(d.act, { id: d.id, adresse: d.adresse, sous: d.sous, fiche: d.fiche, confirme: d.confirme });
});

$('#fenetre-fermer').addEventListener('click', fermerFenetre);
$('#fond-fenetre').addEventListener('click', (ev) => { if (ev.target.id === 'fond-fenetre') fermerFenetre(); });
// Menu : l'écriture grossit sous la souris, les voisins suivent en s'atténuant ; la région du cerveau s'allume
const listeMenu = $('#menu-liste');
listeMenu.addEventListener('pointermove', (ev) => {
  if (reduireMouvement) return;
  listeMenu.querySelectorAll('.menu-item, .groupe-tete').forEach((it) => {
    const g = it.closest('.groupe');
    if (g && !g.classList.contains('ouvert') && it.classList.contains('menu-item')) { gsap.set(it, { scale: 1, x: 0, rotationY: 0 }); return; }
    const r = it.getBoundingClientRect();
    const d = (ev.clientY - (r.top + r.height / 2)) / 105;   // large courbe : la taille diminue progressivement avec la distance
    const w = Math.exp(-d * d);
    const fort = !document.body.classList.contains('volet-ouvert');   // fenêtre ouverte : mouvement plus discret, pour ne jamais la chevaucher
    gsap.to(it, { scale: 0.95 + (fort ? 0.27 : 0.17) * w, x: (fort ? 14 : 5) * w, rotationY: -(fort ? 14 : 8) * w, transformPerspective: 600, transformOrigin: '0 50%', duration: 0.2, ease: 'power2.out', overwrite: 'auto' });
  });
});
listeMenu.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-groupe-toggle]')) gsap.set('#menu-items .menu-item, #menu-items .groupe-tete', { scale: 1, x: 0, rotationY: 0 });
}, true);
listeMenu.addEventListener('pointerleave', () => {
  if (!reduireMouvement) gsap.to('#menu-items .menu-item, #menu-items .groupe-tete', { scale: 1, x: 0, rotationY: 0, duration: 0.3, ease: 'power2.out', overwrite: 'auto' });
});
listeMenu.addEventListener('pointerover', (ev) => {
  const it = ev.target.closest('.menu-item');
  cerveau3d?.survoler(it && it.dataset.region ? it.dataset.region : null);
});
$('#btn-actualiser').addEventListener('click', () => faire('actualiser'));
$('#btn-ajout').addEventListener('click', () => ouvrirModal('ajout'));
$('#btn-quitter-demo').addEventListener('click', () => changerMode(false));
async function simuler(critique) {
  await api('/api/demo/mail', { method: 'POST', body: JSON.stringify({ critique }) });
  await charger();
}
$('#btn-simuler').addEventListener('click', () => simuler(false));
$('#btn-simuler-urgence').addEventListener('click', () => simuler(true));
$('#btn-alertes').addEventListener('click', async () => {
  if (!('Notification' in window)) return toast('Ce navigateur ne permet pas les alertes.', true);
  const r = await Notification.requestPermission();
  toast(r === 'granted' ? 'Alertes activées dans le navigateur.' : 'Alertes refusées.', r !== 'granted');
});
$('#recherche').addEventListener('input', (ev) => { filtre = ev.target.value; rendre(); });
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { fermerFenetre(); fermerTiroir(); }
  if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    ev.preventDefault();
    $('#recherche').focus();
  }
});
document.addEventListener('click', (ev) => {
  if (ev.target.id === 'btn-connexion') connecter();
  if (ev.target.id === 'btn-rester-demo') changerMode(true);
});

// ----- Alertes du navigateur (nouvelles urgences uniquement) ---------------
function alertesNouvelles(avant) {
  const vus = new Set(JSON.parse(localStorage.getItem('jarvis_vus') || '[]'));
  const urgents = D.elements.filter((x) => x.statut === 'actif' && niveauDe(x) >= 2);
  if (avant) {
    for (const el of urgents) {
      if (!vus.has(String(el.id))) {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`Jarvis · ${niveauDe(el) >= 3 ? 'Critique' : 'Important'}`, { body: el.titre });
        }
        if (window.jarvisAnnoncer) window.jarvisAnnoncer(el);
      }
    }
  }
  localStorage.setItem('jarvis_vus', JSON.stringify(urgents.map((x) => String(x.id))));
}

// ----- Démarrage -------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  charger();
  setInterval(() => { if ($('#fond-fenetre').hidden) charger(); }, 20000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
});

// Accès pour la voix (jarvis-voix.js)

// ----- Mini-réseau du menu : un petit cerveau-réseau qui remplace la barre verticale ----------
// Un nœud par ligne visible (onglets et menus déroulants traités de la même façon), reliés par
// des liens courbes qui bougent doucement, comme dans le cerveau principal.
(function menuReseau() {
  const liste = document.getElementById('menu-liste');
  if (!liste) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'menu-reseau';
  canvas.setAttribute('aria-hidden', 'true');
  liste.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let survol = null;
  liste.addEventListener('mouseover', (ev) => { survol = ev.target.closest('.menu-item, .groupe-tete'); });
  liste.addEventListener('mouseleave', () => { survol = null; });
  const L = 46;
  const hexAlpha = (c, a) => {                // '#rrggbb' → 'rgba(r,g,b,a)'
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c) || [0, '2f', '7f', 'd8'];
    return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
  };
  function dessiner(ms) {
    if (document.hidden) return requestAnimationFrame(dessiner);
    const r = liste.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = liste.offsetWidth ? r.width / liste.offsetWidth : 1;   // le menu peut être agrandi (transform) : on travaille dans son repère
    const h = Math.round(liste.offsetHeight);
    if (canvas.width !== L * dpr || canvas.height !== h * dpr) { canvas.width = L * dpr; canvas.height = h * dpr; canvas.style.height = h + 'px'; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L, h);
    const t = calme ? 0 : ms / 1000;
    const lignes = [...liste.querySelectorAll('.menu-item, .groupe-tete')].filter((el) => {
      const g = el.closest('.groupe');
      return el.offsetHeight > 0 && !(g && !g.classList.contains('ouvert') && el.classList.contains('menu-item'));
    });
    const noeuds = lignes.map((el, i) => {
      const b = el.getBoundingClientRect();
      const actif = el.getAttribute('aria-current') === 'page' || (el.classList.contains('groupe-tete') && el.getAttribute('aria-expanded') === 'true');
      const c = (el.style.getPropertyValue('--c') || '#2f7fd8').trim();
      return { x: 17 + Math.sin(t * 0.8 + i * 1.9) * 5.5, y: (b.top - r.top + b.height / 2) / k + Math.cos(t * 0.65 + i * 2.3) * 2.4, c, actif, vol: el === survol };
    });
    ctx.lineCap = 'round';
    if (noeuds.length > 1) {                       // un trait fin, droit, derrière le réseau
      const hautY = noeuds[0].y, basY = noeuds[noeuds.length - 1].y;
      const rail = ctx.createLinearGradient(0, hautY, 0, basY);
      rail.addColorStop(0, 'rgba(60,90,140,0)'); rail.addColorStop(0.12, 'rgba(60,90,140,0.30)'); rail.addColorStop(0.88, 'rgba(60,90,140,0.30)'); rail.addColorStop(1, 'rgba(60,90,140,0)');
      ctx.globalAlpha = 1; ctx.strokeStyle = rail; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(17, hautY - 8); ctx.lineTo(17, basY + 8); ctx.stroke();
    }
    const lien = (a, b, k, al) => {
      const mx = (a.x + b.x) / 2 + Math.sin(t * 0.5 + k) * 7 + (k % 2 ? 9 : -2);
      const my = (a.y + b.y) / 2;
      const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      g.addColorStop(0, a.c); g.addColorStop(1, b.c);
      ctx.globalAlpha = al; ctx.strokeStyle = g; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); ctx.stroke();
      return [mx, my];
    };
    for (let i = 0; i < noeuds.length - 1; i++) {
      const [mx, my] = lien(noeuds[i], noeuds[i + 1], i, 0.55);
      if (!calme) {                                   // une impulsion lumineuse qui voyage sur le lien
        const u = (t * 0.45 + i * 0.37) % 1, a = noeuds[i], b = noeuds[i + 1];
        const x = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * mx + u * u * b.x;
        const y = (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * my + u * u * b.y;
        const pg = ctx.createRadialGradient(x, y, 0, x, y, 4.5); pg.addColorStop(0, hexAlpha(a.c, 0.95)); pg.addColorStop(1, hexAlpha(a.c, 0));
        ctx.globalAlpha = 1; ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 6.3); ctx.fill();
      }
      if (i < noeuds.length - 2 && i % 2 === 0) lien(noeuds[i], noeuds[i + 2], i + 40, 0.22);
    }
    // nœuds : mêmes taches floues et lumineuses que les points du cerveau (dégradé gaussien, aucun contour net)
    for (const n of noeuds) {
      const rayon = n.vol ? 11 : n.actif ? 9.5 : 7;
      const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, rayon);
      g.addColorStop(0, n.c); g.addColorStop(0.28, n.c); g.addColorStop(0.6, hexAlpha(n.c, 0.4)); g.addColorStop(1, hexAlpha(n.c, 0));
      ctx.globalAlpha = n.actif || n.vol ? 0.95 : 0.78; ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(n.x, n.y, rayon, 0, 6.3); ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(dessiner);
  }
  requestAnimationFrame(dessiner);
})();

window.jarvis = {
  faire,
  charger,
  naviguer(v) { choisir(v); },
  rechercher(t) { filtre = t; $('#recherche').value = t; rendre(); },
  toast,
  donnees: () => D,
};
