'use strict';
/* Jarvis vocal : micro, réponses à voix haute, panneau de conversation et orbe. */
(function () {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synthese = 'speechSynthesis' in window ? window.speechSynthesis : null;
  // Mot d'éveil, avec ses variantes de transcription
  const MOT_D_EVEIL = /\b(d?jarvi?s?|jarvi)\b/i;

  let reco = null;
  let ecoute = false;
  let parlant = false;
  let mainsLibres = false;           // non mémorisé : repart à « non » à chaque ouverture
  let voixActive = localStorage.getItem('jarvis_voix') !== 'non';
  let annonces = localStorage.getItem('jarvis_annonces') !== 'non';
  let attenteJusquA = 0;             // après un « Jarvis » seul : 8 secondes pour parler
  const historique = [];

  const $ = (s) => document.querySelector(s);
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ----- Construction de l'interface vocale --------------------------------
  const orbe = document.createElement('button');
  orbe.id = 'jarvis-bouton';
  orbe.className = 'jarvis-bouton';
  orbe.innerHTML = '<span class="halo"></span><span class="halo"></span><span class="anneau"></span><span class="coeur"><svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="mb-f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3edfb"/></linearGradient><linearGradient id="mb-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c5cf0"/><stop offset="0.5" stop-color="#2f7fd8"/><stop offset="1" stop-color="#12b886"/></linearGradient><radialGradient id="mb-c"><stop offset="0" stop-color="#ffd25a" stop-opacity="0.95"/><stop offset="1" stop-color="#ffb21a" stop-opacity="0"/></radialGradient></defs><path d="M32 8c-10-2-20 4-20 15-6 4-5 14 1 17 0 10 12 16 19 14 7 2 19-4 19-14 6-3 7-13 1-17 0-11-10-17-20-15z" fill="url(#mb-f)" stroke="url(#mb-s)" stroke-width="2.2" stroke-linejoin="round"/><path d="M19 24c5-3 9 1 13-2M45 24c-5-3-9 1-13-2M17 38c5 2 9-1 15 2M47 38c-5 2-9-1-15 2" fill="none" stroke="url(#mb-s)" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/><circle cx="19" cy="31" r="2" fill="#2f7fd8"/><circle cx="45" cy="31" r="2" fill="#12b886"/><circle cx="32" cy="15" r="2" fill="#7c5cf0"/><circle cx="32" cy="50" r="2" fill="#e83e9b"/><circle cx="24" cy="46" r="1.6" fill="#12a4d0"/><circle cx="32" cy="32" r="13" fill="url(#mb-c)"/><rect x="28.6" y="23.5" width="6.8" height="12" rx="3.4" fill="#0c1a2e"/><path d="M25.5 32a6.5 6.5 0 0 0 13 0M32 38.5V42M28.5 42h7" fill="none" stroke="#0c1a2e" stroke-width="1.8" stroke-linecap="round"/></svg></span>';
  orbe.querySelector('.coeur').insertAdjacentHTML('beforeend', '<span class="mv"><span class="mv-anneau"></span><span class="mv-noeuds"><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="mv-onde"><b></b><b></b><b></b><b></b><b></b></span><svg class="mv-mic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span>');
  // Choix temporaire du style du micro (à comparer, puis on garde un seul)
  const choix = document.createElement('div');
  choix.className = 'micro-choix';
  choix.innerHTML = '<span>Style du micro</span>' + [['hybride','Cerveau verre'],['verre','Verre'],['actuel','Actuel 3D']].map(([k,n]) => '<button type="button" data-micro="'+k+'">'+n+'</button>').join('');
  document.body.appendChild(choix);
  const poserMicro = (k) => { document.body.dataset.micro = k; if (window.Cerveau3D && window.Cerveau3D.mini && window.Cerveau3D.mini.montrerMicro) window.Cerveau3D.mini.montrerMicro(k === 'actuel'); try { localStorage.setItem('jarvis-micro2', k); } catch (_) {} choix.querySelectorAll('button').forEach((b) => b.classList.toggle('actif', b.dataset.micro === k)); };
  choix.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) poserMicro(b.dataset.micro); });
  
  orbe.title = 'Parler à Jarvis (touche J)';
  orbe.setAttribute('aria-label', 'Parler à Jarvis');
  document.body.appendChild(orbe);
  // Mini-cerveau 3D (avec un micro modélisé) à la place du dessin : repli sur le dessin si WebGL est absent
  try {
    const mini = window.Cerveau3D && window.Cerveau3D.creerMini && window.Cerveau3D.creerMini(orbe.querySelector('.coeur'));
    if (mini) { window.Cerveau3D.mini = mini; orbe.classList.add('est-3d'); }
  } catch (err) { console.warn('Mini-cerveau indisponible', err); }
  { let microInit = 'hybride'; try { const m = localStorage.getItem('jarvis-micro2'); if (m) microInit = m; } catch (_) {} poserMicro(microInit); }

  const panneau = document.createElement('section');
  panneau.className = 'panneau-jarvis';
  panneau.hidden = true;
  panneau.setAttribute('aria-label', 'Conversation avec Jarvis');
  panneau.innerHTML = `
    <div class="tete">
      <strong>Jarvis</strong>
      <div class="interrupteurs">
        <label><input type="checkbox" id="jv-mains"> Mains libres</label>
        <label><input type="checkbox" id="jv-voix" ${voixActive ? 'checked' : ''}> Voix</label>
        <label><input type="checkbox" id="jv-annonces" ${annonces ? 'checked' : ''}> Annonces</label>
      </div>
      <button class="bouton-icone" id="jv-fermer" aria-label="Fermer">&times;</button>
    </div>
    <div class="fil" id="jv-fil" aria-live="polite"></div>
    <div class="suggestions">
      <button data-q="Résumé de ma journée">Résumé de ma journée</button>
      <button data-q="Qu'est-ce qui est urgent ?">Qu’est-ce qui est urgent ?</button>
      <button data-q="Où en sont mes colis ?">Où en sont mes colis ?</button>
      <button data-q="Mes rendez-vous de la semaine">Mes rendez-vous</button>
    </div>
    <form class="saisie-jarvis" id="jv-form">
      <input id="jv-texte" type="text" placeholder="Écrivez à Jarvis…" autocomplete="off" aria-label="Message pour Jarvis">
      <button class="bouton principal" type="button" id="jv-micro" aria-label="Parler">Micro</button>
      <button class="bouton principal" type="submit">Envoyer</button>
    </form>`;
  document.body.appendChild(panneau);

  // ----- Affichage ----------------------------------------------------------
  function bulle(qui, texte) {
    const div = document.createElement('div');
    div.className = 'bulle ' + (qui === 'moi' ? 'moi' : 'jarvis');
    div.textContent = texte;
    const fil = $('#jv-fil');
    fil.appendChild(div);
    fil.scrollTop = fil.scrollHeight;
    return div;
  }
  // ----- Orbe animé (GSAP) : cinq états, chacun avec un mouvement qui le signifie -----
  const reduire = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tlOrbe = null;
  function animerOrbe(quoi) {
    if (!window.gsap || reduire) return;
    if (tlOrbe) tlOrbe.kill();
    const coeur = orbe.querySelector('.coeur');
    const halos = orbe.querySelectorAll('.halo');
    const anneau = orbe.querySelector('.anneau');
    gsap.set([coeur, anneau], { clearProps: 'all' });
    gsap.set(halos, { opacity: 0, scale: 1 });
    gsap.set(anneau, { opacity: 0 });
    tlOrbe = gsap.timeline();
    if (quoi === 'repos') {
      // Respiration lente : le signe que Jarvis est là et prêt
      tlOrbe.to(coeur, { scale: 1.05, duration: 1.8, ease: 'sine.inOut', repeat: -1, yoyo: true });
    } else if (quoi === 'ecoute') {
      // Ondes qui partent du centre : il vous écoute
      tlOrbe.fromTo(halos, { opacity: 0.6, scale: 1 }, { opacity: 0, scale: 1.7, duration: 1.4, ease: 'power1.out', repeat: -1, stagger: 0.45 });
    } else if (quoi === 'reflexion') {
      // Anneau qui tourne : il réfléchit
      gsap.set(anneau, { opacity: 1 });
      tlOrbe.to(anneau, { rotation: 360, duration: 1.1, ease: 'none', repeat: -1 });
    } else if (quoi === 'parle') {
      // Pulsation rapide : il répond
      tlOrbe.to(coeur, { scale: 1.12, duration: 0.32, ease: 'sine.inOut', repeat: -1, yoyo: true });
    }
  }
  function etat(classe) {
    orbe.classList.remove('ecoute', 'parle', 'reflexion');
    if (classe) orbe.classList.add(classe);
    animerOrbe(classe || 'repos');
    if (window.Cerveau3D && window.Cerveau3D.mini) window.Cerveau3D.mini.etat(classe || 'repos');
    const cerveau = window.Cerveau3D && window.Cerveau3D.courant;       // le cerveau 3D suit l'état de la voix
    if (cerveau) cerveau.etat(classe || 'repos');
    if (classe === 'ecoute') ecouterNiveau(); else arreterNiveau();
  }

  // Ondes du cerveau qui suivent le micro (Web Audio). Facultatif : sans accès au micro, le cerveau reste calme.
  let audio = null;
  async function ecouterNiveau() {
    if (audio || !navigator.mediaDevices?.getUserMedia || reduire) return;
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyseur = ctx.createAnalyser();
      analyseur.fftSize = 256;
      ctx.createMediaStreamSource(flux).connect(analyseur);
      const donnees = new Uint8Array(analyseur.frequencyBinCount);
      audio = { flux, ctx, boucle: 0 };
      const lire = () => {
        analyseur.getByteFrequencyData(donnees);
        const moyenne = donnees.reduce((a, b) => a + b, 0) / donnees.length / 128;
        window.Cerveau3D?.courant?.niveauMicro(Math.min(1, moyenne * 1.6));
        audio.boucle = requestAnimationFrame(lire);
      };
      lire();
    } catch (_) { audio = null; }
  }
  function arreterNiveau() {
    if (!audio) return;
    cancelAnimationFrame(audio.boucle);
    audio.flux.getTracks().forEach((t) => t.stop());
    audio.ctx.close().catch(() => {});
    audio = null;
    window.Cerveau3D?.courant?.niveauMicro(0);
  }
  function ouvrir(afficher = true) {
    panneau.hidden = !afficher;
    if (afficher) {
      $('#jv-texte').focus();
      if (window.gsap && !reduire) {
        gsap.fromTo(panneau, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.2, ease: 'power2.out' });
      }
    }
  }

  // ----- Synthèse vocale ------------------------------------------------------
  function parler(texte) {
    if (!voixActive || !synthese || !texte) return;
    synthese.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR';
    u.rate = 1.02;
    const voix = synthese.getVoices();
    const choisie = voix.find((v) => /^fr/i.test(v.lang) && /Thomas|Paul|Henri|Google|Microsoft/i.test(v.name))
      || voix.find((v) => /^fr/i.test(v.lang));
    if (choisie) u.voice = choisie;
    u.onstart = () => { parlant = true; arreterMicro(); etat('parle'); };
    u.onboundary = () => window.Cerveau3D?.courant?.mot();       // le réseau s'allume au rythme des mots
    u.onend = () => { parlant = false; etat(null); if (mainsLibres) demarrerMicro(); };
    u.onerror = () => { parlant = false; etat(null); };
    synthese.speak(u);
  }

  // ----- Reconnaissance vocale -------------------------------------------------
  function creerReconnaissance() {
    if (!SR) return null;
    const r = new SR();
    r.lang = 'fr-FR';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (ev) => {
      let fin = '';
      let provisoire = '';
      for (const resultat of ev.results) {
        if (resultat.isFinal) fin += resultat[0].transcript;
        else provisoire += resultat[0].transcript;
      }
      $('#jv-texte').value = (fin + provisoire).trim();
      if (ev.results[ev.results.length - 1].isFinal) gererPhrase(fin.trim());
    };
    r.onerror = (ev) => {
      const messages = {
        'not-allowed': 'Le micro est refusé. Autorisez-le dans les réglages du navigateur.',
        'service-not-allowed': 'Le micro est refusé. Autorisez-le dans les réglages du navigateur.',
        network: 'Pas de réseau : la reconnaissance vocale ne répond pas. Vous pouvez écrire.',
        'audio-capture': 'Aucun micro détecté.',
      };
      if (messages[ev.error]) {
        bulle('jarvis', messages[ev.error]);
        mainsLibres = false;
        $('#jv-mains').checked = false;
      }
    };
    r.onend = () => {
      ecoute = false;
      etat(null);
      if (mainsLibres && !parlant) setTimeout(demarrerMicro, 300);
    };
    return r;
  }

  function demarrerMicro() {
    if (!SR) {
      bulle('jarvis', 'La voix n’est pas disponible dans ce navigateur. Utilisez Edge ou Chrome, ou écrivez.');
      return;
    }
    if (!window.isSecureContext && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
      bulle('jarvis', 'Le micro est bloqué en accès non sécurisé (http). Vous pouvez écrire à la place.');
      return;
    }
    if (ecoute || parlant) return;
    reco = reco || creerReconnaissance();
    try {
      reco.start();
      ecoute = true;
      etat('ecoute');
    } catch (_) { /* déjà démarré */ }
  }

  function arreterMicro() {
    if (reco && ecoute) {
      try { reco.abort(); } catch (_) { /* rien à arrêter */ }
    }
    ecoute = false;
  }

  function bip() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      o.frequency.value = 880;
      o.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.12);
    } catch (_) { /* son facultatif */ }
  }

  // Décide quoi faire d'une phrase reconnue
  function gererPhrase(texte) {
    if (!texte) return;
    if (!mainsLibres) return traiter(texte);
    const m = texte.match(MOT_D_EVEIL);
    if (m) {
      const reste = texte.slice(m.index + m[0].length).trim();
      if (reste) return traiter(reste);
      bip();
      attenteJusquA = Date.now() + 8000;
      return;
    }
    if (Date.now() < attenteJusquA) {
      attenteJusquA = 0;
      traiter(texte);
    }
  }

  // ----- Conversation ------------------------------------------------------------
  async function traiter(texte) {
    if (!texte) return;
    ouvrir(true);
    bulle('moi', texte);
    $('#jv-texte').value = '';
    etat('reflexion');
    let r;
    try {
      const rep = await fetch('/api/jarvis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texte, historique: historique.slice(-8) }),
      });
      r = await rep.json();
    } catch (_) {
      r = { reponse: 'Je n’arrive pas à joindre le tableau de bord. Vérifiez que Jarvis est lancé.', actions: [] };
    }
    const reponse = r.reponse || 'Je n’ai pas compris.';
    historique.push({ role: 'user', texte }, { role: 'assistant', texte: reponse });
    bulle('jarvis', reponse);
    const actions = r.actions || [];
    for (const a of actions) {
      if (a.naviguer && window.jarvis) window.jarvis.naviguer(a.naviguer);
      if (a.rechercher !== undefined && window.jarvis) window.jarvis.rechercher(a.rechercher);
      if (a.ouvrir) window.open(a.ouvrir, '_blank', 'noopener');
    }
    if (actions.length && window.jarvis) window.jarvis.charger();
    etat(null);
    parler(reponse);
  }

  // Annonce à voix haute une nouvelle urgence (si la page est ouverte)
  window.jarvisAnnoncer = (el) => {
    if (!annonces) return;
    const texte = `Attention. ${el.titre}.`;
    if (!panneau.hidden) bulle('jarvis', texte);
    parler(texte);
  };

  // ----- Événements --------------------------------------------------------------
  orbe.addEventListener('click', () => {
    if (panneau.hidden) ouvrir(true);
    else if (ecoute) arreterMicro();
    else demarrerMicro();
  });
  $('#jv-fermer').addEventListener('click', () => ouvrir(false));
  $('#jv-micro').addEventListener('click', () => (ecoute ? arreterMicro() : demarrerMicro()));
  $('#jv-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    traiter($('#jv-texte').value.trim());
  });
  panneau.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => traiter(b.dataset.q)));
  $('#jv-mains').addEventListener('change', (ev) => {
    mainsLibres = ev.target.checked;
    if (mainsLibres) {
      bulle('jarvis', 'Mains libres activées. Dites « Jarvis » suivi de votre demande.');
      demarrerMicro();
    } else {
      arreterMicro();
    }
  });
  $('#jv-voix').addEventListener('change', (ev) => {
    voixActive = ev.target.checked;
    localStorage.setItem('jarvis_voix', voixActive ? 'oui' : 'non');
    if (!voixActive && synthese) synthese.cancel();
  });
  $('#jv-annonces').addEventListener('change', (ev) => {
    annonces = ev.target.checked;
    localStorage.setItem('jarvis_annonces', annonces ? 'oui' : 'non');
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key.toLowerCase() !== 'j' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    ev.preventDefault();
    if (panneau.hidden) ouvrir(true);
    if (ecoute) arreterMicro(); else demarrerMicro();
  });

  if (!SR) {
    orbe.title = 'Voix indisponible dans ce navigateur (utilisez Edge ou Chrome)';
  }
  animerOrbe('repos');
})();
