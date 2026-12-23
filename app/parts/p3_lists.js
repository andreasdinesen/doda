'use strict';
/* doda - listerne: Next Actions, Inbox, elementraekken og detaljeruden. */

const sideState = { fokusId: null };

/* --------------------------------------------------------- optegning */

/* Optegning + sideoversigten i hoejre side. Oversigten skal bygges EFTER
   indholdet, og der er mange veje ud af tegnSideIndhold - derfor ét sted
   her i stedet for et kald i hver gren. */
/*
 * En STILLE gentegning henter friske data uden at siden blinker: ingen
 * "Loading…"-skelet, og en fejl efterlader det, der staar, i fred.
 *
 * Baggrunden er den samme som ved offline-handlinger (RUNE-ERFARINGER, v11):
 * henter man data og taber forbindelsen, bliver listen ellers erstattet af en
 * fejlside - brugeren aabner appen paa sin telefon og ser sit arbejde
 * forsvinde. En baggrunds-synk maa kun kunne goere siden NYERE, aldrig tommere.
 */
let stilleGentegning = false;

async function tegnSide() {
  await tegnSideIndhold();
  byggToc();
}

async function tegnSideIndhold() {
  const host = document.getElementById('pageHost');
  if (!host) return;
  const view = viewById(state.view);

  if (view.id === 'settings') { host.innerHTML = sideSettings(); bindSettings(); return; }
  if (view.id === 'guide') { host.innerHTML = sideGuide(); bindGuide(); return; }
  if (view.id === 'contexts') { host.innerHTML = sideContexts(); bindContexts(); return; }
  if (view.id === 'repeat') { await sideRepeat(); return; }
  if (view.id === 'waiting') { await sideStatusliste('waiting', 'Waiting For'); return; }
  if (view.id === 'someday') { await sideStatusliste('someday', 'Someday'); return; }
  if (view.id === 'all') { await sideAlle(); return; }
  if (view.id === 'week') { await sideUge(); return; }
  if (view.id === 'notes') { await sideNoter(); return; }
  if (view.id === 'log') { await sideLog(); return; }
  if (view.id === 'review') { await sideReview(); return; }
  if (view.id === 'focus') { host.innerHTML = sideFokus(); bindFokus(); tegnFokus(); return; }
  if (view.id === 'projects') {
    if (state.openProject) { await sideProjekt(state.openProject); return; }
    host.innerHTML = await sideProjects();
    document.getElementById('newProject').addEventListener('click', () => redigerProjekt(null));
    document.getElementById('manageAreas').addEventListener('click', administrerOmraader);
    document.querySelectorAll('.item-row[data-project]').forEach((el) => {
      el.addEventListener('click', () => gaaTilProjekt(el.dataset.project));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') gaaTilProjekt(el.dataset.project); });
    });
    return;
  }
  if (view.fase) { host.innerHTML = sidePlaceholder(view); return; }

  if (!stilleGentegning) {
    host.innerHTML = `<section class="page"><div class="page-head">
      <h1>${esc(view.label)}</h1><p class="lead">${esc(BESKRIVELSER[view.id])}</p>
    </div><div class="skeleton">Loading…</div></section>`;
  }

  try {
    if (view.id === 'inbox') {
      /* 'queued' med: den er noternes hvileplads, men en OPGAVE kan have
         faaet den (den var i statusvaelgeren indtil v36, og et genaabnet
         projekt vaekker sine opgaver dertil). Uden dette laa de usynlige i
         hver eneste liste. Inbox er det rigtige sted: de er uafklarede. */
      const d = await api('GET', '/api/v1/items?status=inbox,queued&kind=task');
      state.items = d.items;
      host.innerHTML = sideInbox();
    } else {
      // `sort=urgent`: stjernen oeverst, saa det, klokken loeber fra.
      // ALLE hentes - kontekstfilteret er flervalg og sker i `sideNext`, saa
      // et klik paa et filter ikke skal vente paa serveren.
      const d = await api('GET', '/api/v1/items?status=next&hideDeferred=1&sort=urgent');
      state.items = d.items;
      host.innerHTML = sideNext();
    }
    bindListe();
  } catch (ex) {
    if (ex.status === 401) { state.user = null; render(); return; }
    // Under en stille synk beholder vi det, der staar. Se noten ved flaget.
    if (stilleGentegning) return;
    host.innerHTML = `<section class="page"><div class="empty"><p>${esc(ex.message)}</p></div></section>`;
  }
}

function sidePlaceholder(view) {
  return `<section class="page">
    <div class="page-head"><h1>${esc(view.label)}</h1>
      <p class="lead">${esc(BESKRIVELSER[view.id] || '')}</p></div>
    <div class="empty">${icon('calm', 34)}
      <p class="empty-title">Coming in ${esc(view.fase)}</p>
      <p>The shell is ready. This screen gets built in that phase.</p></div>
  </section>`;
}

/* ------------------------------------------------------------ Inbox */

function sideInbox() {
  const items = state.items;
  return `<section class="page">
    <div class="page-head"><h1>Inbox</h1><p class="lead">${esc(BESKRIVELSER.inbox)}</p></div>
    ${items.length ? `
      <p class="meta" style="margin-bottom:12px">${items.length} item${items.length === 1 ? '' : 's'} · oldest first</p>
      <div class="list" data-keynav>${items.map((it, i) => elementRaekke(it, i)).join('')}</div>
      <p class="hintline meta">↑↓ select · enter open · space done · n next · w waiting · s someday · x delete · esc leave</p>
    ` : tomInbox()}
  </section>`;
}

/* Tom inbox skal foeles som en beloenning, ikke som en tom kasse
   (handover §5.2). Ingen tal, ingen farve, ingen opfordring. */
function tomInbox() {
  return `<div class="empty">${icon('calm', 34)}
    <p class="empty-title">Inbox is empty</p>
    <p>Nothing is waiting on you. Type anywhere to capture the next thing.</p></div>`;
}

/* ----------------------------------------------------- Next Actions */

function sideNext() {
  /*
   * ÉN samlet liste, ikke grupper pr. kontekst (Andreas, 30-10-2026): »den
   * bliver for lang«. Filteret er flervalg - Mail og huti paa samme tid - og
   * et element vises, hvis det har BARE én af de valgte kontekster.
   *
   * Raekkefoelgen er serverens `sort=urgent` (§6x): stjernen oeverst, saa
   * efter dato, resten i den raekkefoelge, man selv har trukket paa plads.
   * Klienten sorterer IKKE om - saa ville to steder skulle vaere enige.
   */
  const valgte = new Set(state.filterContexts);
  const items = valgte.size
    ? state.items.filter((it) => it.contexts.some((c) => valgte.has(c.id)))
    : state.items;
  const filtre = state.contexts.map((c) => `
    <button class="pill${valgte.has(c.id) ? ' on' : ''}" data-ctx="${esc(c.id)}"
      aria-pressed="${valgte.has(c.id)}">#${esc(c.name)}</button>`).join('');
  const piller = state.contexts.length ? `<div class="pills">
    <button class="pill${valgte.size ? '' : ' on'}" data-ctx="">All</button>${filtre}</div>` : '';

  if (!items.length) {
    return `<section class="page">
      <div class="page-head"><h1>Next Actions</h1><p class="lead">${esc(BESKRIVELSER.next)}</p></div>
      ${piller}
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">${valgte.size ? 'Nothing here right now' : 'Nothing to do right now'}</p>
        <p>${valgte.size ? 'No next actions in these contexts.' : 'Clarify something from your inbox, or capture something new.'}</p></div>
    </section>`;
  }

  return `<section class="page">
    <div class="page-head"><h1>Next Actions</h1><p class="lead">${esc(BESKRIVELSER.next)}</p></div>
    ${piller}
    <p class="meta" style="margin-bottom:12px">${items.length} action${items.length === 1 ? '' : 's'}</p>
    <div class="list" data-keynav>${items.map((it, i) => elementRaekke(it, i)).join('')}</div>
    <p class="hintline meta">↑↓ select · enter open · space done · esc leave</p>
  </section>`;
}

/* -------------------------------------------------------- elementet */

function elementRaekke(it, i) {
  const projekt = it.project_id ? state.projects.find((p) => p.id === it.project_id) : null;
  // Venter der en offline-handling paa den, skal raekken sige det. Ellers
  // ser et tik ud til at blive glemt, indtil nettet kommer tilbage.
  const venter = afventende().get(it.id);
  const meta = [];
  if (venter) {
    meta.push(venter.type === 'complete' ? 'done — waiting to send'
      : venter.type === 'delete' ? 'deleted — waiting to send'
        : `→ ${statusNavn(venter.status)} — waiting to send`);
  }
  if (projekt) meta.push(esc(projekt.name));
  if (it.due_date) meta.push(`${visDato(it.due_date)}${it.due_time ? ` ${it.due_time}` : ''}`);
  if (it.contexts.length) meta.push(it.contexts.map((c) => `#${esc(c.name)}`).join(' '));
  const uddrag = beskrivelsesUddrag(it.note, it.title);

  return `<div class="item-row${venter ? ' venter' : ''}" tabindex="0" data-id="${esc(it.id)}" data-i="${i}">
    ${it.kind === 'note'
    // En note er reference, ikke arbejde (DESIGN.md §3). Den skal derfor
    // heller ikke TILBYDE at blive markeret udfoert - samme valg som i
    // detaljeruden, hvor noten far sit ikon i stedet for afkrydsningsringen.
    ? `<span class="tick note-mark" aria-hidden="true">${icon('note', 14)}</span>`
    : `<button class="tick${it.status === 'done' || (venter && venter.type === 'complete') ? ' on' : ''}" data-done="${esc(it.id)}"
      aria-label="Mark done" title="Mark done"></button>`}
    <div class="item-main">
      <div class="item-title">${it.starred
    ? `<span class="stjerne" title="Starred — kept at the top">${icon('star', 14)}</span> ` : ''}${linkify(it.title)}</div>
      ${uddrag ? `<div class="item-desc">${linkify(uddrag)}</div>` : ''}
      ${meta.length ? `<div class="item-meta meta">${meta.join(' · ')}</div>` : ''}
    </div>
    ${it.link_url ? `<a class="item-flag" href="${esc(it.link_url)}" target="_blank" rel="noopener noreferrer"
      title="${esc(it.link_url)}" data-stop>${icon('link', 15)}</a>` : ''}
    ${it.id === state.reviewTaskId ? `<a class="item-flag" href="?view=review" data-stop data-goreview
      title="Open the weekly review">${icon('review', 15)}</a>` : ''}
    ${it.note && !uddrag ? `<span class="item-flag" title="Has a description">${icon('note', 15)}</span>` : ''}
    ${it.attachment_count ? `<span class="item-flag" title="${it.attachment_count} attachment(s)">${icon('link', 15)}</span>` : ''}
    ${/*
      * Tidtagningen staar YDERST til hoejre - efter flagene, ikke mellem dem.
      * Flagene er oplysninger om opgaven; det her er den eneste ting i
      * raekken ud over afkrydsningen, man kan GOERE. De to handlinger hoerer
      * i hver sin ende, saa et fejlklik ikke rammer den anden.
      */ ''}${timerKnapHtml(it, 15)}
  </div>`;
}

/* ------------------------------------------------------- haendelser */

function bindListe() {
  // Et klik slaar konteksten til eller fra; »All« rydder. Listen er allerede
  // hentet, saa der tegnes bare om - ingen tur til serveren.
  // `gentegnRaekke` koerer `bindListe()` igen uden at tegne pillerne om; en
  // lytter mere ville faa ét klik til at slaa til OG fra. Derfor kun én gang.
  document.querySelectorAll('.pill[data-ctx]:not([data-bundet])').forEach((el) => {
    el.dataset.bundet = '1';
    el.addEventListener('click', () => {
      const id = el.dataset.ctx;
      const valgte = new Set(state.filterContexts);
      if (!id) valgte.clear();
      else if (valgte.has(id)) valgte.delete(id);
      else valgte.add(id);
      state.filterContexts = [...valgte];
      tegnListeFraState();
    });
  });

  document.querySelectorAll('.tick[data-done]').forEach((el) => {
    el.addEventListener('click', (e) => { e.stopPropagation(); fuldfoer(el.dataset.done); });
  });

  // Et klik paa link-ikonet aabner linket - ikke elementet.
  document.querySelectorAll('.item-row [data-stop]').forEach((el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
  });

  // Tidtagningen. Bindes EFTER `data-stop` ovenfor, saa knappen baade
  // standser boblingen og gor sit eget.
  bindTimerKnapper();

  document.querySelectorAll('.item-row').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (paaLink(ev)) return;
      const it = state.items.find((x) => x.id === el.dataset.id);
      if (it) aabnElement(it);
    });
    el.addEventListener('keydown', raekkeTaster);
  });

  // Behold fokus efter en gentegning, sa tastaturafklaringen ikke starter
  // forfra ved hvert element.
  if (sideState.fokusId) {
    const el = document.querySelector(`.item-row[data-id="${CSS.escape(sideState.fokusId)}"]`);
    if (el && !el.closest('[hidden]')) el.focus();
    else {
      const [foerste] = synligeRaekker();
      if (foerste) foerste.focus();
    }
    sideState.fokusId = null;
  }
}

/**
 * Piletasterne gaar IND i listen, uden at man skal klikke foerst.
 *
 * Raekkerne ejer bogstaverne (n/w/s/x), men kun naar de har fokus - og fokus
 * kunne foer kun komme fra et klik, som samtidig aabner opgaven. Der var
 * altsa ingen vej til at markere en raekke uden at aabne den.
 *
 * Kun piletaster maa gore det. Bogstaver hoerer til "begynd bare at skrive",
 * som er appens signatur (DESIGN.md §2) - ville j og k ogsa fange listen,
 * kunne man ikke laengere fange en opgave, der begynder med dem.
 */
document.addEventListener('keydown', (e) => {
  if (!state.user) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  if (document.querySelector('.modal')) return;
  // Er man allerede paa en raekke, klarer raekkens egen handler det. Star
  // fokus derimod pa en foldeknap (den ligger OGSA inde i [data-keynav]),
  // skal piletasterne stadig kunne hoppe ned i listen.
  if (el && el.closest && el.closest('.item-row')) return;

  const raekker = synligeRaekker('[data-keynav] .item-row');
  if (!raekker.length) return;
  e.preventDefault();
  (e.key === 'ArrowDown' ? raekker[0] : raekker[raekker.length - 1]).focus();
});

function naboRaekke(el, retning) {
  const alle = synligeRaekker();
  const i = alle.indexOf(el);
  return alle[i + retning] || alle[retning > 0 ? 0 : alle.length - 1];
}

async function raekkeTaster(e) {
  const el = e.currentTarget;
  const id = el.dataset.id;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  /*
   * Har RAEKKEN taget tasten, maa ingen anden ogsaa faa den.
   *
   * `preventDefault()` alene stopper ikke boblingen op til dokumentets
   * "begynd bare at skrive"-handler. Den har sit eget vaern (den traekker sig,
   * naar fokus staar inde i et [data-keynav]), men fra v27 fjerner en
   * statusaendring raekken MED DET SAMME - altsaa inde i denne handler - saa
   * fokus er faldet tilbage til siden, foer haendelsen naar derop. Vaernet saa
   * ingen liste, og "s" flyttede baade opgaven til Someday OG aabnede
   * paletten med et "s".
   *
   * Derfor stopper vi udbredelsen her: den, der har handlet paa tasten, ejer
   * den. Det er ikke en lappeloesning oven paa vaernet - det er den rigtige
   * ende at goere det i.
   */
  const mit = () => { e.preventDefault(); e.stopPropagation(); };

  if (e.key === 'ArrowDown' || e.key === 'j') { mit(); naboRaekke(el, 1).focus(); return; }
  if (e.key === 'ArrowUp' || e.key === 'k') { mit(); naboRaekke(el, -1).focus(); return; }
  // Ud af listen igen - sa ejer "begynd bare at skrive" bogstaverne pa ny.
  if (e.key === 'Escape') { mit(); el.blur(); return; }
  if (e.key === 'Enter') {
    mit();
    const it = state.items.find((x) => x.id === id);
    if (it) aabnElement(it);
    return;
  }
  /* En raekke uden opgave-id (en kommende forekomst i ugeoverblikket, v110)
     kan man kun gaa forbi og aabne. Mellemrum ville ellers kalde
     `fuldfoer(undefined)`. */
  if (!id) return;

  // Naeste element far fokus, FOER raekken forsvinder ud af listen.
  const naeste = naboRaekke(el, 1);
  const husk = () => { sideState.fokusId = naeste && naeste.dataset.id !== id ? naeste.dataset.id : null; };

  if (e.key === ' ') {
    mit();
    const emne = state.items.find((x) => x.id === id);
    if (emne && emne.kind === 'note') return;   // en note kan ikke udfoeres
    husk();
    await fuldfoer(id);
    return;
  }
  const statusTaster = { n: 'next', w: 'waiting', s: 'someday' };
  if (statusTaster[e.key]) {
    mit();
    husk();
    await saetStatus(id, statusTaster[e.key]);
    return;
  }
  /*
   * Slet er ⌫ (Backspace/Delete) - samme tast i doda, tovo, qlk og sagu
   * (faelles genvejsregel, 10-10-2026). Foer var det `x`, men `x` betyder
   * "markér" i de andre apps. `mit()` stopper ogsaa browserens egen
   * Backspace-adfaerd, saa tasten aldrig kan blive til "tilbage".
   */
  if (e.key === 'Backspace' || e.key === 'Delete') {
    mit();
    husk();
    await slet(id);
    return;
  }

  /*
   * `t` for tid. Raekken bliver LIGGENDE - i modsaetning til n/w/s/⌫ er en
   * tidtagning ikke en afklaring, der flytter opgaven ud af listen, saa der
   * er ingen nabo at huske.
   *
   * `mit()` kaldes KUN, naar der faktisk var noget at goere. Er tovo ikke
   * forbundet, findes knappen ikke, og saa skal tasten opfoere sig som
   * ethvert andet ubrugt bogstav paa en raekke - ikke aede haendelsen. En
   * genvej, der stopper udbredelsen for at gore ingenting, er den slags, der
   * gor en FREMTIDIG lytter umulig at fejlsoege.
   *
   * (Og nej: den falder ikke igennem til »begynd bare at skrive«. Den
   * handler traekker sig, naar fokus staar inde i et [data-keynav], saa
   * INTET bogstav fanger, mens en raekke har fokus - maalt 18-09-2026 med
   * baade `t` og `z`. Det er raekkens praemis, ikke noget `t` indfoerer.)
   */
  if (e.key === 't') {
    const it = state.items.find((x) => x.id === id);
    if (it && tovoKanTage(it)) {
      mit();
      await slaaTimer(id);
    }
    return;
  }

  // Kontekst og projekt skal ogsaa kunne saettes uden mus (handover §7).
  // De aabner en lille vaelger i stedet for at gaette pa et navn.
  // `#` = kontekst (doda's tag), `m` = flyt til projekt - faelles bogstaver
  // med tovo, qlk og sagu (10-10-2026; foer `c` og `p`). `#` kraever Shift
  // paa mange tastaturer; det er fint, for vi afviser kun meta/ctrl/alt,
  // og vi sammenligner paa `e.key`, der allerede er tegnet `#`.
  if (e.key === '#' || e.key === 'm') {
    mit();
    const it = state.items.find((x) => x.id === id);
    if (it) vaelgHurtigt(it, e.key === '#' ? 'context' : 'project');
  }
}

/**
 * Lille vaelger til tastaturafklaringen. Piletaster og Enter - og den
 * lukker sig selv, saa fokus kan gaa tilbage til raekken.
 */
function vaelgHurtigt(it, hvad) {
  const kilde = hvad === 'context' ? state.contexts : state.projects;
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true" style="max-width:420px">
    <h2>${hvad === 'context' ? 'Set a context' : 'Set a project'}</h2>
    <p class="lead" style="margin:6px 0 14px">${esc(it.title)}</p>
    ${kilde.length ? `<select class="input" id="qkSel" size="${Math.min(kilde.length + 1, 8)}">
      <option value="">${hvad === 'context' ? '— remove all contexts —' : '— no project —'}</option>
      ${kilde.map((x) => `<option value="${esc(x.id)}">${hvad === 'context' ? '#' : ''}${esc(x.name)}</option>`).join('')}
    </select>` : `<p class="lead">No ${hvad === 'context' ? 'contexts' : 'projects'} yet — type
      ${hvad === 'context' ? '<code>#name</code>' : '<code>@Name</code>'} when you capture.</p>`}
    <div class="modal-foot"><span style="flex:1"></span>
      <button class="btn" id="qkCancel" data-esc>Cancel</button>
      ${kilde.length ? '<button class="btn primary" id="qkOk">Set</button>' : ''}</div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => { host.remove(); const r = document.querySelector(`.item-row[data-id="${CSS.escape(it.id)}"]`); if (r) r.focus(); };
  host.querySelector('#qkCancel').addEventListener('click', luk);
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });

  const sel = host.querySelector('#qkSel');
  if (!sel) return;
  sel.focus();
  const gem = async () => {
    const v = sel.value;
    try {
      await api('POST', `/api/v1/items/${it.id}`,
        hvad === 'context' ? { contexts: v ? [v] : [] } : { project_id: v || null });
      luk();
      await genindlaes();
      tegnSide();
      toast('Saved');
    } catch (ex) { toast(ex.message); }
  };
  host.querySelector('#qkOk').addEventListener('click', gem);
  bindGemGenvej(host, host.querySelector('#qkOk'));
  sel.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); gem(); } });
  sel.addEventListener('dblclick', gem);
}

/**
 * Uden net laegges handlingen i koen i stedet for at fejle.
 *
 * Det er sikkert, fordi en opgave, man opretter offline, er USYNLIG indtil
 * den er sendt - koen gemmer kun teksten. Man kan derfor aldrig komme til at
 * koee en handling mod et id, serveren ikke kender.
 */
function offlineKoe(ex, post, besked) {
  if (!erNetvaerksfejl(ex)) { toast(ex.message); return; }
  laegIKoe(post);
  // IKKE tegnSide(): den henter fra serveren, og uden net (eller uden en
  // service worker-cache at falde tilbage paa) ville listen blive erstattet
  // af en fejlside. Man ville tikke af og se skaermen forsvinde. Raekken
  // afhaenger kun af elementet og koen, saa den kan gentegnes alene.
  gentegnRaekke(post.item);
  toast(`${besked} — waiting for a connection`);
}

/** Tegner én raekke om ud fra state - uden at spoerge serveren. */
function gentegnRaekke(id) {
  const el = document.querySelector(`.item-row[data-id="${CSS.escape(id)}"]`);
  const it = state.items.find((x) => x.id === id);
  if (!el || !it) return;
  el.outerHTML = elementRaekke(it, Number(el.dataset.i) || 0);
  bindListe();
}

/* --------------------------------------------- afklaring uden ventetid */

/*
 * Et tastetryk skal flytte raekken MED DET SAMME.
 *
 * Foer v27 ventede `n` paa tre rundture i traek, foer noget rykkede sig:
 * POST'en, `/state` og listen. Lokalt er det 24 ms og usynligt - men paa en
 * telefon gennem en tunnel er hver rundtur et par hundrede millisekunder, og
 * saa sidder man og trykker paa en tast, der tilsyneladende ikke virker.
 * Serveren er ikke langsom (den svarer paa under et millisekund); det er
 * ventetiden, der er lagt foran brugeren i stedet for bag ham.
 *
 * Derfor: fjern raekken af state og tegn listen om af state ALENE, send saa.
 * Lykkes det, opfriskes tal og liste stille i baggrunden. Gaar det galt,
 * saettes raekken tilbage, foer den almindelige fejl/offline-haandtering
 * loeber - saa kan `offlineKoe` gentegne raekken, som den plejer.
 */
const VIEW_STATUS = { inbox: 'inbox', next: 'next', waiting: 'waiting', someday: 'someday' };
const VIEW_TITEL = { waiting: 'Waiting For', someday: 'Someday' };

/** Tegner den aktuelle liste ud fra state, uden at spoerge serveren. */
function tegnListeFraState() {
  const host = document.getElementById('pageHost');
  if (!host) return false;
  if (state.view === 'inbox') host.innerHTML = sideInbox();
  else if (state.view === 'next') host.innerHTML = sideNext();
  else if (VIEW_TITEL[state.view]) { tegnStatusliste(state.view, VIEW_TITEL[state.view]); return true; }
  else return false;
  bindListe();          // genskaber ogsaa fokus via sideState.fokusId
  return true;
}

/**
 * Tager raekken ud af listen med det samme. Returnerer en fortryd-funktion,
 * eller null hvis skaermen ikke er én, vi kan tegne af state alene.
 */
function straksVaek(id) {
  if (!VIEW_STATUS[state.view]) return null;
  const i = state.items.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [emne] = state.items.splice(i, 1);
  if (!tegnListeFraState()) { state.items.splice(i, 0, emne); return null; }
  return () => { state.items.splice(i, 0, emne); tegnListeFraState(); };
}

/**
 * Saetter et NYT element ind i listen med det samme, hvis det hoerer hjemme
 * paa den skaerm, man staar paa. Svaret fra /capture indeholder allerede hele
 * elementet, saa der er intet at hente igen - det var kun raekkefoelgen af
 * kald, der gjorde, at man sad og ventede paa sin egen opgave.
 *
 * Sorteringen kan vaere en anelse forkert, indtil den stille opfriskning
 * lander: bedre end at stirre paa en liste, hvor der ingenting skete.
 */
function indsaetStraks(it) {
  if (!it || VIEW_STATUS[state.view] !== it.status) return false;
  // "Skjul indtil" betyder skjult - ogsaa for det, man lige har skrevet.
  if (state.view === 'next' && it.defer_date && it.defer_date > state.today) return false;
  state.items.push(it);
  if (!tegnListeFraState()) { state.items.pop(); return false; }
  // Tallet i sidebaren skal ogsaa flytte sig nu, ikke om et sekund.
  const n = VIEW_STATUS[state.view];
  state.counts[n] = (state.counts[n] || 0) + 1;
  opdaterNav();
  return true;
}

/** Tal og liste hentes bagefter - stille, saa siden ikke blinker. */
function opfriskBagefter() {
  synk(false);
}

async function fuldfoer(id) {
  const it = state.items.find((x) => x.id === id);
  // Koerte uret paa DEN her? Saa skal ikonet hentes forfra bagefter: serveren
  // stopper timeren, naar opgaven afsluttes, men den goer det i baggrunden og
  // kan ikke naa at svare her.
  const uretKoerteHer = it ? tovoKoererPaa(it) : false;
  const fortryd = straksVaek(id);
  try {
    await api('POST', `/api/v1/items/${id}/complete`, {});
    if (!fortryd) await genindlaes();
    /*
     * Der HENTES, i stedet for at saette `state.tovo.timer = null`.
     *
     * Stoppet er »bedste forsoeg« paa serveren - det maa ikke kunne faa en
     * afkrydsning til at fejle, saa det venter ingen paa. Saetter fladen selv
     * timeren til null, paastaar den noget, den ikke ved: er tovo nede,
     * koerer uret videre, og ikonet ville lyve. Vi spoerger i stedet.
     */
    if (uretKoerteHer) hentTovo();
    toast(`Done: ${it ? it.title : 'item'}`, {
      label: 'Undo',
      run: async () => { await api('POST', `/api/v1/items/${id}/uncomplete`, {}); await genindlaes(); },
    });
    if (fortryd) opfriskBagefter();
  } catch (ex) {
    if (fortryd) fortryd();
    offlineKoe(ex, { type: 'complete', item: id, titel: it ? it.title : '' },
      `Done: ${it ? it.title : 'item'}`);
  }
}

async function saetStatus(id, status) {
  const it = state.items.find((x) => x.id === id);
  // Bliver elementet paa skaermen (fx "n" paa noget, der allerede er next),
  // er der intet at fjerne - saa gaar den ad den gamle vej.
  const fortryd = VIEW_STATUS[state.view] === status ? null : straksVaek(id);
  // Samme grund som i fuldfoer(): `done` og `dropped` stopper uret paa
  // serveren, og fladen skal spoerge om resultatet frem for at gaette det.
  const uretKoerteHer = it && (status === 'done' || status === 'dropped')
    ? tovoKoererPaa(it) : false;
  try {
    await api('POST', `/api/v1/items/${id}`, { status });
    if (!fortryd) await genindlaes();
    if (uretKoerteHer) hentTovo();
    toast(`Moved to ${statusNavn(status)}`);
    if (fortryd) opfriskBagefter();
  } catch (ex) {
    if (fortryd) fortryd();
    offlineKoe(ex, { type: 'status', item: id, status, titel: it ? it.title : '' },
      `Moved to ${statusNavn(status)}`);
  }
}

async function slet(id) {
  const it = state.items.find((x) => x.id === id);
  try {
    await api('DELETE', `/api/v1/items/${id}`, {});
    await genindlaes();
    toast('Deleted');
  } catch (ex) {
    offlineKoe(ex, { type: 'delete', item: id, titel: it ? it.title : '' }, 'Deleted');
  }
}

/* --------------------------------------------- genvejssyntaks i titlen */

/**
 * Tolker genvejssyntaks i en titel, man REDIGERER, og skriver resultatet ind
 * i udkastet. Returnerer den nye titel, eller null hvis intet blev fundet.
 *
 * Forskellen fra fangst er, at teksten allerede findes: derfor fjernes KUN
 * det, der faktisk kunne tolkes. "Husk !vigtigt" er en gyldig titel, og
 * parseren spiser ellers `!vigtigt` og noejes med en advarsel - i paletten
 * ser man chippen med det samme, men i en titel man retter, ville det vaere
 * tavst datatab.
 *
 * Navne, der ikke findes endnu, oprettes ikke her. De staar i udkastet som
 * `nytProjekt`/`nyeKontekster` og bliver foerst til noget ved Save - ruden
 * ma ikke aendre noget bag om et Cancel.
 *
 * `kunNavne` tager KUN @projekt og #kontekst og lader al `!`-tekst staa.
 * Gentagelses-ruden bruger det: den har sit eget regelfelt, saa en dato eller
 * en regel i titlen dér hverken kan eller skal lande noget sted - og en
 * parser, der spiste teksten alligevel, ville vaere tavst datatab.
 */
function anvendSyntaks(u, raa, kunNavne) {
  const p = (typeof dodaParse !== 'undefined') ? dodaParse : null;
  if (!p || !raa || !raa.trim()) return null;
  const r = p.tolkFangst(raa);
  let fandt = false;
  let titel = raa;

  const findProjekt = (navn) => state.projects.find((x) => x.name.toLowerCase() === navn.toLowerCase());
  const findKontekst = (navn) => state.contexts.find((x) => x.name.toLowerCase() === navn.toLowerCase());

  if (r.project) {
    const fundet = findProjekt(r.project);
    if (fundet) { u.project_id = fundet.id; u.nytProjekt = null; }
    else { u.project_id = null; u.nytProjekt = r.project; }
    titel = p.fjernMarkoer(titel, '@/', r.project);
    fandt = true;
  }
  for (const navn of r.contexts) {
    const fundet = findKontekst(navn);
    if (fundet) { if (!u.contexts.includes(fundet.id)) u.contexts.push(fundet.id); }
    else if (!u.nyeKontekster.some((n) => n.toLowerCase() === navn.toLowerCase())) u.nyeKontekster.push(navn);
    titel = p.fjernMarkoer(titel, '#', navn);
    fandt = true;
  }

  // Datoerne tages kun, naar ALT kunne tolkes. Er der en advarsel, staar der
  // en `!`-tekst tilbage, parseren ikke forstod - og saa skal titlen blive,
  // som brugeren skrev den.
  if (!kunNavne && !r.warnings.length) {
    if (r.due) { u.due_date = r.due.dato; u.due_time = r.due.tid || null; titel = r.title; fandt = true; }
    if (r.defer) { u.defer_date = r.defer; titel = r.title; fandt = true; }
  }

  if (!fandt) return null;
  return titel.replace(/\s{2,}/g, ' ').trim() || raa.trim();
}

/* ------------------------------------------------------ detaljeruden */

/* ------------------------------------------------------- detaljeruden */

/*
 * Layoutet foelger tingdo: titlen er en overskrift med en afkrydsningsring,
 * beskrivelsen star lige under som "Add details…", og felterne er CHIPS man
 * trykker pa - ikke en formular med etiketter.
 *
 * Pointen er, at intet er paakraevet. En opgave med bare en titel skal se
 * faerdig ud, ikke som en halvudfyldt blanket.
 */
async function aabnElement(listeItem) {
  // Listen baerer KUN et antal vedhaeftninger, aldrig metadataene - det er
  // hele pointen med §4-lektien. Ruden skal derfor hente det fulde element.
  let it = listeItem;
  if (listeItem.attachment_count && !listeItem.attachments) {
    try { it = (await api('GET', `/api/v1/items/${listeItem.id}`)).item; }
    catch { it = Object.assign({ attachments: [] }, listeItem); }
  } else if (!it.attachments) {
    it = Object.assign({ attachments: [] }, listeItem);
  }

  // Alt redigeres i et udkast og gemmes foerst ved Save - sa et fejlklik pa
  // en chip ikke aendrer noget bag om brugeren.
  const u = {
    title: it.title,
    note: it.note,
    status: it.status,
    project_id: it.project_id,
    area_id: it.area_id || null,
    starred: it.starred ? 1 : 0,
    due_date: it.due_date,
    due_time: it.due_time,
    defer_date: it.defer_date,
    contexts: it.contexts.map((c) => c.id),
    // Navne fra genvejssyntaksen, der ikke findes endnu. De oprettes foerst
    // ved Save - ruden ma ikke aendre noget bag om et Cancel.
    nytProjekt: null,
    nyeKontekster: [],
    // Siden sagen egentlig lever paa - fx en Notion-side.
    link_url: it.link_url || null,
    link_title: it.link_title || null,
  };

  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card detail" role="dialog" aria-modal="true" aria-label="Edit item">
    <div class="detail-head">
      ${it.kind === 'task' ? `<button class="tick big${u.status === 'done' ? ' on' : ''}" id="dTick"
        aria-label="Mark done" title="Mark done"></button>` : `<span class="detail-noteicon">${icon('note', 22)}</span>`}
      ${/*
        * To lag om den samme titel.
        *
        * Feltet er KILDEN - der skal man kunne rette `[tekst](adresse)`, og
        * et <textarea> kan ikke indeholde et link. Men saa laeste man ogsaa
        * markdown'en, hver gang man aabnede opgaven: »[Tjek om der ligger
        * ordre i webshoppen](https://...)« fyldte seks linjer, hvor der
        * skulle staa fem ord (Andreas, 11-09-2026).
        *
        * Visningen staar derfor OVENPAA, saa laenge titlen indeholder et
        * link og feltet ikke har fokus. Et klik paa teksten - alt andet end
        * selve linket - bytter tilbage til feltet med markoeren for enden.
        */ ''}
      <textarea class="detail-title" id="dTitle" rows="1" placeholder="Title"
        aria-label="Title" spellcheck="false">${esc(u.title)}</textarea>
      <div class="detail-title vis" id="dTitleVis" hidden></div>
      <button class="detail-close" id="dClose" aria-label="Close">×</button>
    </div>

    <textarea class="detail-note" id="dNote" rows="1"
      placeholder="Add details…" aria-label="Details">${esc(u.note)}</textarea>
    <div class="note-preview" id="dPreview" hidden></div>
    <div class="chiprow" id="dChips"></div>

    <div class="detail-help" id="dHelp" hidden>
      <div class="meta">Getting started</div>
      <h2>What you can set here</h2>
      <p class="lead">Tap a chip to change it. Nothing here is <strong>required</strong>.</p>
      <dl class="helplist">
        <dt><span class="chip flat">no project</span></dt>
        <dd><strong>The outcome this task belongs to.</strong> Anything that takes more than one step is a project.</dd>
        <dt><span class="chip flat">inbox</span></dt>
        <dd><strong>Where this task goes next.</strong> Next Actions when you can do it,
          Waiting For when it is with someone else, Someday when it can wait.</dd>
        <dt><span class="chip flat">no date</span></dt>
        <dd><strong>The day it shows up in Next Actions.</strong> It stays out of your way
          until then, and nothing is ever marked late.</dd>
        <dt><span class="helphash">#</span></dt>
        <dd><strong>Context.</strong> Where or with what you get things done: #home, #computer,
          #calls. Type <code>#name</code> in the title to add one.</dd>
        <dt><span class="helphash">/</span></dt>
        <dd><strong>The same shortcuts work here as when you capture.</strong>
          <code>/project</code> or <code>@project</code> files it, <code>#context</code> adds one,
          <code>!friday</code> sets the date. The marker disappears from the title and turns
          into a chip — and anything doda cannot read is left exactly as you typed it.</dd>
        <dt><span class="meta">Focus</span></dt>
        <dd><strong>Everything else out of the way.</strong> This task on a screen of its own,
          with a timer that keeps running.</dd>
      </dl>
      <button class="btn primary" id="dGotIt">Got it</button>
    </div>

    <div id="dNotion"></div>

    ${vedhaeftningerHtml(it)}

    ${/*
      * Hvor gammel er opgaven?
      *
      * `created_at` har vaeret gemt paa hver eneste opgave fra dag ét - den er
      * NOT NULL i skemaet og har ligget i hvert svar til appen hele tiden.
      * Den blev bare aldrig vist. Derfor faar ogsaa de gamle opgaver deres
      * RIGTIGE dato med det samme; intet skulle efterudfyldes eller gaettes.
      *
      * Alder FOERST, datoen bagefter: spoergsmaalet er »hvor laenge har den
      * ligget?«, og »22 Aug« svarer ikke paa det uden hovedregning.
      *
      * Kun en oplysning, ikke et felt - den kan hverken rettes eller soeges i
      * (Andreas, 13-09-2026).
      */ ''}
    ${it.created_at ? `<div class="detail-alder meta" title="${esc(fuldDato(it.created_at))}">
      Created ${esc(alder(it.created_at))} · ${esc(kortDato(it.created_at))}</div>` : ''}
    ${/*
      * Registreret tid (F10, fase 2). Vaerten staar her og fyldes bagefter -
      * tallet kommer fra tovo, og ruden maa ikke vente paa en fremmed server,
      * foer den kan aabne.
      *
      * Tom, indtil der ER noget at vise: en opgave, der aldrig er taget tid
      * paa, skal ikke have en linje, der siger nul. Se `hentForbrug()`.
      */ ''}
    <div class="detail-alder meta" id="dTid" hidden></div>

    <div class="modal-foot">
      <button class="btn ghost" id="edDelete">Delete</button>
      ${it.kind === 'note' || state.notesEnabled
    ? `<button class="btn ghost" id="edConvert">${it.kind === 'note' ? 'Make it a task'
      // Sig HVOR noten havner. Paletten skriver "* note in Sagu" af samme
      // grund: knappen sletter opgaven her, og det maa ikke overraske.
      : (saguKlar ? 'Make it a note in Sagu' : 'Make it a note')}</button>`
    : ''}
      <span style="flex:1"></span>
      <button class="btn" id="edCancel" data-esc>Cancel</button>
      <button class="btn primary" id="edSave">Save</button>
    </div>
  </div>`;

  document.body.appendChild(host);
  // Esc gaar gennem den faelles genvej i p1_core (`data-esc` paa Cancel).
  const luk = () => host.remove();
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });
  host.querySelector('#dClose').addEventListener('click', luk);
  host.querySelector('#edCancel').addEventListener('click', luk);

  /* --- chips ---------------------------------------------------- */

  /*
   * Datoen paa en chip - MED klokkeslaettet, naar der er et.
   *
   * Chippen viste kun dagen, mens listen udenfor viste »today 20:20«. De to
   * skaerme sagde altsaa noget forskelligt om den samme opgave, og man kunne
   * med rimelighed tro, at tidspunktet var gaaet tabt (Andreas, 02-09-2026,
   * mens vi ledte efter en push, der ikke kom).
   *
   * `tid` gives med, fordi chippen for »skjult indtil« bruger samme funktion
   * og IKKE har et klokkeslaet - den skal stadig vise dagen alene.
   */
  const visDatoKort = (iso, tid) => {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const dag = new Date(y, m - 1, d)
      .toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return tid ? `${dag} ${tid}` : dag;
  };

  const tegnChipsRow = () => {
    const projekt = u.nytProjekt || (u.project_id ? (state.projects.find((p) => p.id === u.project_id) || {}).name : null);
    const kontekster = state.contexts.filter((c) => u.contexts.includes(c.id));
    // Nye navne vises som chips med det samme, saa man kan se hvad Save laver.
    const nye = u.nyeKontekster.map((n) => `<span class="chip">#${esc(n)}</span>`).join('');
    const omraade = u.area_id ? (state.areas.find((a) => a.id === u.area_id) || {}).name : null;
    host.querySelector('#dChips').innerHTML = `
      ${it.kind === 'task' ? `<button class="chip flat${u.starred ? ' set' : ''}" data-edit="star"
        title="${u.starred ? 'Starred — kept at the top' : 'Star it to keep it at the top'}">${
  icon('star', 13)} ${u.starred ? 'starred' : 'star'}</button>` : ''}
      <button class="chip flat" data-edit="project">${esc(projekt || 'no project')}</button>
      <!-- Omraadet staar ved siden af projektet, fordi det er samme slags valg:
           hvor hoerer det her hjemme. Er der et projekt, arver opgaven dets
           omraade, og saa er chippen kun til at OVERSTYRE. -->
      <button class="chip flat${u.area_id ? ' set' : ''}" data-edit="area">${
  esc(omraade || 'no area')}</button>
      <button class="chip flat" data-edit="status">${esc(statusNavn(u.status))}</button>
      <button class="chip flat${u.due_date ? ' set' : ''}" data-edit="due">${
  esc(visDatoKort(u.due_date, u.due_time) || 'no date')}</button>
      ${u.defer_date ? `<button class="chip flat set" data-edit="defer">hidden until ${esc(visDatoKort(u.defer_date))}</button>`
    : '<button class="chip flat" data-edit="defer">no hide-until</button>'}
      ${kontekster.map((c) => `<button class="chip" data-ctx="${esc(c.id)}">#${esc(c.name)}</button>`).join('')}${nye}
      <button class="chip flat" data-edit="contexts">${kontekster.length ? '+' : '# context'}</button>
      ${it.id === state.reviewTaskId
    ? `<a class="chip link" href="?view=review" data-goreview>${icon('review', 13)} Open Review</a>` : ''}
      ${u.link_url
    ? `<a class="chip link" href="${esc(u.link_url)}" target="_blank" rel="noopener noreferrer"
         title="${esc(u.link_url)}">${icon('link', 13)} ${esc(linkNavn(u))}</a>
       <button class="chip flat" data-edit="link">edit link</button>`
    : '<button class="chip flat" data-edit="link">+ link</button>'}
      <span style="flex:1"></span>
      ${/*
        * Tidtagningen staar lige FOER Focus, fordi de to hoerer sammen: den
        * ene tager tid uden at rydde skaermen, den anden rydder skaermen og
        * tager tid. Bagefter er der kun hjaelpeknappen.
        *
        * `u.status` og ikke `it.status`: krydser man opgaven af i udkastet
        * uden at gemme, skal knappen forsvinde med det samme - der er ikke
        * mere at tage tid paa.
        */ ''}${timerKnapHtml(Object.assign({}, it, { status: u.status }), 13, 'chip flat')}
      ${it.kind === 'task' && u.status !== 'done' ? `<button class="chip flat" id="dFocus">${icon('clock', 13)} Focus</button>` : ''}
      <button class="chip flat" id="dHelpBtn" aria-label="What is this?">?</button>`;
    bindChips();
    bindTimerKnapper(host);
  };

  /** Bytter en chip ud med det rigtige felt, og tilbage igen naar man er faerdig. */
  const redigerInline = (knap, felt) => {
    const el = document.createElement(felt.tag);
    el.className = 'chipedit';
    if (felt.tag === 'input') { el.type = 'date'; el.value = felt.value || ''; }
    else el.innerHTML = felt.options;
    knap.replaceWith(el);
    el.focus();
    if (el.showPicker) { try { el.showPicker(); } catch { /* ikke alle browsere */ } }
    const faerdig = () => { felt.onchange(el.value); tegnChipsRow(); };
    el.addEventListener('change', faerdig);
    el.addEventListener('blur', () => setTimeout(tegnChipsRow, 120));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); faerdig(); } });
  };

  function bindChips() {
    host.querySelectorAll('[data-edit]').forEach((knap) => {
      knap.addEventListener('click', () => {
        const hvad = knap.dataset.edit;
        if (hvad === 'star') {
          // En kontakt, ikke et valg fra en liste: der er kun to tilstande.
          u.starred = u.starred ? 0 : 1;
          tegnChipsRow();
        } else if (hvad === 'area') {
          redigerInline(knap, {
            tag: 'select',
            options: `<option value="">— no area —</option>${state.areas.map((a) =>
              `<option value="${esc(a.id)}"${a.id === u.area_id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}`,
            onchange: (v) => { u.area_id = v || null; },
          });
        } else if (hvad === 'project') {
          redigerInline(knap, {
            tag: 'select',
            options: `<option value="">— no project —</option>${state.projects.map((p) =>
              `<option value="${esc(p.id)}"${p.id === u.project_id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}`,
            onchange: (v) => { u.project_id = v || null; u.nytProjekt = null; },
          });
        } else if (hvad === 'status') {
          redigerInline(knap, {
            tag: 'select',
            /* 'queued' staar IKKE her. Den er dodas interne hvileplads for
               noter (og for opgaver, der vaekkes med et genaabnet projekt) og
               har ingen skaerm - en opgave sat dertil forsvandt fra Inbox,
               Next, Waiting, Someday OG logbogen og kunne kun soeges frem.
               Vil man parkere noget, hedder det Someday. Findes den paa et
               element i forvejen, vises den stadig, saa man kan komme VAEK
               fra den. */
            options: ['inbox', 'next', 'waiting', 'someday', 'done', 'dropped']
              .concat(u.status === 'queued' ? ['queued'] : []).map((s) =>
              `<option value="${s}"${s === u.status ? ' selected' : ''}>${esc(statusNavn(s))}</option>`).join(''),
            onchange: (v) => { u.status = v; },
          });
        } else if (hvad === 'due' || hvad === 'defer') {
          redigerInline(knap, {
            tag: 'input',
            value: hvad === 'due' ? u.due_date : u.defer_date,
            onchange: (v) => { if (hvad === 'due') u.due_date = v || null; else u.defer_date = v || null; },
          });
        } else if (hvad === 'link') {
          // Et link skrives, ikke vaelges - derfor en lille dialog og ikke
          // chip-vaelgeren.
          spoergOmLink(u, tegnChipsRow, u.title);
        } else {
          redigerInline(knap, {
            tag: 'select',
            options: `<option value="">— add a context —</option>${state.contexts
              .filter((c) => !u.contexts.includes(c.id))
              .map((c) => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('')}`,
            onchange: (v) => { if (v) u.contexts.push(v); },
          });
        }
      });
    });
    // Klik pa en kontekst-chip fjerner den igen.
    host.querySelectorAll('[data-ctx]').forEach((el) => {
      el.addEventListener('click', () => {
        u.contexts = u.contexts.filter((x) => x !== el.dataset.ctx);
        tegnChipsRow();
      });
    });
    const f = host.querySelector('#dFocus');
    if (f) f.addEventListener('click', () => { luk(); startFokus(it); gaaTil('focus'); });
    host.querySelector('#dHelpBtn').addEventListener('click', () => {
      const h = host.querySelector('#dHelp');
      h.hidden = !h.hidden;
    });
  }
  tegnChipsRow();

  // Registreret tid. UDEN await: ruden er aabnet, og tallet falder ind, naar
  // tovo svarer. Ventede vi, ville en langsom tunnel forsinke selve ruden.
  hentForbrug(it, host.querySelector('#dTid'));

  // Forklaringen vises, indtil den er set én gang - som i tingdo.
  try {
    if (!localStorage.getItem('doda_help_detail')) host.querySelector('#dHelp').hidden = false;
  } catch { /* privat tilstand */ }
  host.querySelector('#dGotIt').addEventListener('click', () => {
    host.querySelector('#dHelp').hidden = true;
    try { localStorage.setItem('doda_help_detail', '1'); } catch { /* ligegyldigt */ }
  });

  /* --- titel, beskrivelse, afkrydsning --------------------------- */

  // Er linket en Notion-side, tjekkes titlen stille i baggrunden - hoejst
  // én gang i doegnet pr. link, det klarer serveren. Fejler det, sker der
  // ingenting: en gammel titel er bedre end en fejlbesked om en titel.
  friskLinkTitel('item', it.id, u, () => tegnChipsRow());
  linkRude(host.querySelector('#dNotion'), u);

  const titelEl = host.querySelector('#dTitle');
  const noteEl = host.querySelector('#dNote');
  const preview = host.querySelector('#dPreview');

  /*
   * Titlen er et flerlinjet felt, saa en lang titel kan LAESES i sin helhed.
   * Som `input` kunne man kun se et vindue af den og skulle rulle sidelaens
   * for at finde ud af, hvad opgaven hed.
   *
   * Men den er stadig ÉN linje logisk set: et linjeskift ville blive gemt i
   * titlen, og parseren laeser alt efter det foerste linjeskift som
   * beskrivelse. Derfor spaerres Enter, og indsat tekst renses.
   */
  const voksTitel = () => {
    titelEl.style.height = 'auto';
    titelEl.style.height = `${titelEl.scrollHeight}px`;
  };

  /* Har titlen et link i sig? Kun da er der noget at vise frem for at redigere. */
  const titelHarLink = () => /\[[^\]\n]{1,120}\]\(https?:\/\//.test(u.title)
    || /(^|\s)https?:\/\//.test(u.title);

  const visEl = host.querySelector('#dTitleVis');
  const opdaterTitelVis = () => {
    const vis = titelHarLink() && document.activeElement !== titelEl;
    if (vis) visEl.innerHTML = linkify(u.title);
    visEl.hidden = !vis;
    titelEl.hidden = vis;
    // scrollHeight er 0, saa laenge feltet er skjult - maal kun naar det staar
    // fremme, ellers klapper titlen sammen til én linje, naar man aabner den.
    if (!vis) voksTitel();
  };

  visEl.addEventListener('click', (e) => {
    // Linket skal kunne foelges. Alt ANDET betyder »jeg vil rette titlen«.
    if (paaLink(e)) return;
    visEl.hidden = true;
    titelEl.hidden = false;
    voksTitel();
    titelEl.focus();
    titelEl.setSelectionRange(titelEl.value.length, titelEl.value.length);
  });

  voksTitel();
  opdaterTitelVis();
  titelEl.addEventListener('input', () => {
    if (titelEl.value.includes('\n')) {
      const pos = titelEl.selectionStart;
      titelEl.value = titelEl.value.replace(/\s*\n+\s*/g, ' ');
      titelEl.setSelectionRange(pos, pos);
    }
    u.title = titelEl.value;
    voksTitel();
  });
  titelEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return;   // cmd+enter gemmer
    e.preventDefault();
    titelEl.blur();      // saa koerer genvejssyntaksen, som den plejer
  });

  // Genvejssyntaksen skal virke HER ogsaa. Hjaelpeteksten i ruden lover
  // allerede "type # in the title to add one", og efter v4 lover paletten
  // baade @ og / for projekter - men titlen blev gemt raat.
  //
  // Tolkningen sker ved blur (og dermed ogsaa naar man klikker Save, som
  // blurrer feltet foerst): sa naar man at se markoeren forsvinde og chippen
  // dukke op, foer noget gemmes.
  titelEl.addEventListener('blur', () => {
    const ny = anvendSyntaks(u, titelEl.value);
    if (ny !== null) {
      titelEl.value = ny;
      u.title = ny;
      voksTitel();
      tegnChipsRow();
    }
    // ALTID, ogsaa naar der ikke var genvejssyntaks at tolke: ellers blev
    // visningen kun byttet ind, naar man tilfaeldigvis havde skrevet et #.
    opdaterTitelVis();
  });

  // Feltet vokser med teksten - en fast hoejde ville enten spilde plads
  // eller klemme en lang note sammen.
  const voks = () => { noteEl.style.height = 'auto'; noteEl.style.height = `${Math.max(noteEl.scrollHeight, 28)}px`; };
  /*
   * Feltet og previewet er TO udgaver af den samme note, saa der maa kun vaere
   * én af dem fremme. Foer skjulte vi kun previewet, naar feltet havde fokus -
   * men feltet blev aldrig skjult, og uden fokus stod noten derfor to gange:
   * raa i tekstfeltet og renderet nedenunder. Med en lang adresse i noten
   * fyldte kilden mere end selve opgaven.
   *
   * Nu: har noten indhold, og redigerer man den ikke, ser man den faerdige
   * udgave. Et klik paa den bringer feltet tilbage - undtagen paa et link,
   * som skal kunne foelges.
   */
  const tegnPreview = () => {
    const v = noteEl.value.trim();
    const vis = !!v && document.activeElement !== noteEl;
    preview.hidden = !vis;
    preview.innerHTML = v ? markdown(v) : '';
    noteEl.hidden = vis;
  };
  noteEl.addEventListener('input', () => { u.note = noteEl.value; voks(); });
  noteEl.addEventListener('focus', tegnPreview);
  noteEl.addEventListener('blur', tegnPreview);
  preview.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    // Feltet skal vaere synligt, foer det kan faa fokus - og scrollHeight er 0,
    // saa laenge det er skjult, saa hoejden maales foerst bagefter.
    noteEl.hidden = false;
    noteEl.focus();
    noteEl.setSelectionRange(noteEl.value.length, noteEl.value.length);
    voks();
  });
  voks();
  tegnPreview();

  /**
   * Har man rettet noget i ruden, som ikke er gemt endnu?
   *
   * Bruges KUN af ringen. Alt andet herinde er stadig et udkast, der venter
   * paa Save - det er ringen, der er blevet en handling, ikke ruden.
   */
  const harRettelser = () => {
    const foer = it.contexts.map((c) => c.id).slice().sort().join(',');
    const nu = u.contexts.slice().sort().join(',');
    return u.title !== it.title
      || u.note !== it.note
      || u.project_id !== it.project_id
      || (u.area_id || null) !== (it.area_id || null)
      || u.starred !== (it.starred ? 1 : 0)
      || u.due_date !== it.due_date
      || u.due_time !== it.due_time
      || u.defer_date !== it.defer_date
      || (u.link_url || null) !== (it.link_url || null)
      || !!u.nytProjekt
      || u.nyeKontekster.length > 0
      || foer !== nu;
  };

  const tick = host.querySelector('#dTick');
  if (tick) {
    /*
     * Ringen afslutter opgaven og lukker ruden. Ingen Save (Andreas,
     * 05-09-2026).
     *
     * Foer var den en chip som de andre: den farvede sig selv og ventede paa
     * Save. Men en afkrydsningsring er ikke en indstilling, man overvejer -
     * det er den ene handling, hele listen handler om, og i listen afslutter
     * den samme ring med det samme. At den ene gang, man har opgaven AABEN,
     * kraevede to tryk mere, var forskellen svaer at forsvare.
     *
     * Det er kun RINGEN, der har faaet den her opfoersel. Chips aendrer
     * stadig kun udkastet - et fejlklik paa en dato maa ikke gemme noget bag
     * om nogen.
     *
     * Rettelser, man har lavet i ruden, gemmes FOERST. Ellers ville teksten,
     * man lige har skrevet, forsvinde i det oejeblik man kvitterer for, at
     * opgaven er klaret - og det er stik imod, hvad man ser paa skaermen.
     * Er intet aendret, springes gemningen over: saa er der ét kald, og
     * ringen foeles som i listen.
     *
     * `/complete` og ikke `status: 'done'`: kun det endepunkt laegger den
     * naeste forekomst af en gentagelse ind. Gentagelser spoerges der med
     * vilje IKKE om her (»denne ene eller hele serien?«) - en rettelse
     * gemmes for denne ene, som er den, der ikke skriver noget om i serien.
     */
    let iGang = false;
    tick.addEventListener('click', async () => {
      if (iGang) return;
      iGang = true;
      const afslut = u.status !== 'done';
      tick.classList.toggle('on', afslut);

      // Som ved Save: klikker man paa ringen uden at forlade titelfeltet
      // foerst, naar blur ikke at koere, og "/doda" ville blive gemt som tekst.
      const nyTitel = anvendSyntaks(u, titelEl.value);
      if (nyTitel !== null) { u.title = nyTitel; titelEl.value = nyTitel; }

      try {
        if (harRettelser()) {
          await opretNyeNavne();
          await gem();
          // Kvitteringen (»Done: …«) laeses af fuldfoer() ud af state, og
          // den kender endnu den GAMLE titel. Uden det her ville en opgave,
          // man lige har omdoebt, blive kvitteret under sit forrige navn.
          const kendt = state.items.find((x) => x.id === it.id);
          if (kendt) kendt.title = u.title;
        }
      } catch (ex) {
        // Kunne rettelserne ikke gemmes, afsluttes der ikke: saa ville man
        // staa med en lukket opgave og en tekst, der aldrig kom nogen steder.
        iGang = false;
        tick.classList.toggle('on', !afslut);
        toast(ex.message);
        return;
      }

      luk();
      if (afslut) {
        await fuldfoer(it.id);
      } else {
        try {
          await api('POST', `/api/v1/items/${it.id}/uncomplete`, {});
          await genindlaes();
          toast(`Reopened: ${u.title}`);
        } catch (ex) { toast(ex.message); }
      }
    });
  }

  /* --- gem, slet, konvertér -------------------------------------- */

  /**
   * Opretter de navne fra genvejssyntaksen, der ikke fandtes i forvejen.
   * Sker FOERST her - et Cancel maa ikke efterlade et tomt projekt.
   * Endepunkterne er idempotente pa navnet, sa to hurtige klik er ufarlige.
   */
  const opretNyeNavne = async () => {
    if (u.nytProjekt) {
      const svar = await api('POST', '/api/v1/projects', { name: u.nytProjekt });
      if (svar.project) { u.project_id = svar.project.id; u.nytProjekt = null; }
    }
    for (const navn of u.nyeKontekster.slice()) {
      const svar = await api('POST', '/api/v1/contexts', { name: navn });
      if (svar.context && !u.contexts.includes(svar.context.id)) u.contexts.push(svar.context.id);
    }
    u.nyeKontekster = [];
  };

  const gem = async (ekstra) => api('POST', `/api/v1/items/${it.id}`, Object.assign({
    title: u.title,
    note: u.note,
    status: u.status,
    project_id: u.project_id,
    area_id: u.area_id,
    starred: u.starred,
    due_date: u.due_date,
    due_time: u.due_time,
    defer_date: u.defer_date,
    contexts: u.contexts,
    link_url: u.link_url,
    link_title: u.link_title,
  }, ekstra || {}));

  bindGemGenvej(host, host.querySelector('#edSave'));
  host.querySelector('#edSave').addEventListener('click', async () => {
    // Klikkes der paa Save uden at forlade titelfeltet foerst, naar blur
    // ikke at koere. Tolk derfor ogsaa her - ellers gemmes "/doda" som tekst.
    const nyTitel = anvendSyntaks(u, titelEl.value);
    if (nyTitel !== null) { u.title = nyTitel; titelEl.value = nyTitel; }

    // Hoerer elementet til en gentagelse, skal brugeren tage stilling:
    // gaelder aendringen kun denne gang, eller alle fremtidige? (handover §5.6)
    let tilSerien = false;
    if (it.recurrence_id) {
      const svar = await spoergOmSerie(it.title);
      if (svar === null) return;
      tilSerien = svar;
    }
    try {
      await opretNyeNavne();
      await gem({ applyToSeries: tilSerien });
      luk();
      await genindlaes();
      tegnSide();
      toast('Saved');
    } catch (ex) { toast(ex.message); }
  });

  host.querySelector('#edDelete').addEventListener('click', async () => { luk(); await slet(it.id); });

  /**
   * Opgaven bliver til en note i Sagu - og forsvinder herfra.
   *
   * Raekkefoelgen er ikke til forhandling: noten oprettes FOERST, og opgaven
   * slettes kun, hvis det lykkedes. Omvendt ville en Sagu, der er nede, koste
   * baade opgaven og teksten paa én gang.
   *
   * Ingen `backUrl`. `*` linker noten tilbage til sin opgave, men her SLETTES
   * opgaven - et link tilbage ville pege paa noget, der ikke findes.
   *
   * Udkastet (`u`), ikke `it`: har man rettet titlen eller teksten uden at
   * gemme, er det dét, man ser paa skaermen, og dét man tror bliver til noten.
   */
  const tilSaguNote = async () => {
    const titel = String(u.title || '').trim() || 'Untitled';
    const filer = (it.attachments || []).length;
    /*
     * Sletningen kan ikke fortrydes, og vedhaeftninger kan ikke foelge med -
     * en Sagu-note er tekst. Det skal staa FOER, ikke opdages bagefter.
     */
    const advarsel = filer
      ? `\n\n${filer} attachment${filer === 1 ? '' : 's'} cannot come along `
        + 'and will be deleted with the task.'
      : '';
    if (!window.confirm(`Create "${titel}" as a note in Sagu and delete the task here?${advarsel}`)) return;

    let d;
    try {
      d = await api('POST', '/api/v1/sagu/note', { title: titel, body: u.note || '' });
    } catch (ex) {
      // Intet er sket endnu - ruden bliver staaende, saa man kan proeve igen.
      toast(ex.message);
      return;
    }
    const aabn = { label: 'Open', run: () => window.open(d.page.url, '_blank', 'noopener') };
    try {
      await api('DELETE', `/api/v1/items/${it.id}`, {});
    } catch (ex) {
      /*
       * Noten ER oprettet. Melder vi bare fejlen, ser det ud som om intet
       * skete - og saa trykker man igen og faar noten to gange.
       */
      luk();
      await genindlaes();
      tegnSide();
      toast(`Note created in Sagu, but the task is still here: ${ex.message}`, aabn);
      return;
    }
    luk();
    await genindlaes();
    tegnSide();
    toast('Note created in Sagu \u00b7 task removed', aabn);
  };

  /*
   * Konvertering ma ALDRIG miste indhold: bade titel og beskrivelse foelger
   * med begge veje (handover §5.5). En note er reference og skal derfor ud af
   * handlingslisterne - den far status "queued", ikke "inbox".
   *
   * Er Sagu koblet paa, hoerer noten DERTIL - samme regel som `*` i paletten
   * (DESIGN §v35). Indtil v58 gjaldt reglen kun vejen ind gennem fangstfeltet,
   * saa denne knap lavede stille en LOKAL doda-note ved siden af Sagu: netop
   * den opsplitning, reglen skulle undgaa. Andreas bad om begge dele
   * 23-08-2026 - samme regel som `*`, og opgaven forsvinder herfra, fordi den
   * ikke laengere ER en opgave.
   */
  const konverter = host.querySelector('#edConvert');
  if (konverter) konverter.addEventListener('click', async () => {
    const tilNote = it.kind !== 'note';
    if (tilNote && saguKlar) { await tilSaguNote(); return; }
    try {
      await gem({ kind: tilNote ? 'note' : 'task', status: tilNote ? 'queued' : (u.status === 'queued' ? 'inbox' : u.status) });
      luk();
      await genindlaes();
      tegnSide();
      toast(tilNote ? 'Converted to a note' : 'Converted to a task');
    } catch (ex) { toast(ex.message); }
  });

  // Efter upload eller sletning gentegnes KUN fillisten - brugerens ugemte
  // rettelser i titel og beskrivelse skal ikke gaa tabt.
  const genhentFiler = async () => {
    const frisk = (await api('GET', `/api/v1/items/${it.id}`)).item;
    it.attachments = frisk.attachments || [];
    host.querySelector('#fileList').innerHTML = it.attachments.map(filKort).join('');
    bindVedhaeftninger(host, it, genhentFiler);
    await genindlaes();
  };
  bindVedhaeftninger(host, it, genhentFiler);

  titelEl.focus();
  titelEl.setSelectionRange(titelEl.value.length, titelEl.value.length);
}

/* ------------------------------------------------------ indstillinger */

function sideSettings() {
  const tema = nuvaerendeTema();
  const valg = [['auto', 'Follow system'], ['light', 'Light'], ['dark', 'Dark']];
  return `<section class="page">
    <div class="page-head"><h1>Settings</h1><p class="lead">${esc(BESKRIVELSER.settings)}</p></div>

    ${/*
      * Faner, fordi siden var vokset til SEKSTEN afsnit i én stribe: man rullede
      * forbi ti ting for at naa den ellevte (RUNE-ERFARINGER §9f, Andreas
      * 02-09-2026).
      *
      * ALT tegnes, ét vises. Fanerne skjuler med `hidden`; de udelader intet fra
      * dokumentet. Grunden er ikke ryddelighed, men BINDINGERNE: bindSettings()
      * binder tredive elementer paa deres id. Tegnede vi kun den aabne fane,
      * fandtes halvdelen ikke, og hver eneste binding skulle laves om til noget,
      * der koerer igen ved hvert faneskift - den slags omskrivning taber en knap
      * undervejs UDEN at noget fejler.
      *
      * Prisen er, at de skjulte afsnit stadig tegnes. Det gjorde de i forvejen.
      */ ''}
    <div class="faner" role="tablist">
      <button class="fanebtn" data-fane="general">General</button>
      <button class="fanebtn" data-fane="account">Account</button>
      <button class="fanebtn" data-fane="links">Connections</button>
      <button class="fanebtn" data-fane="keys">Keys</button>
      <button class="fanebtn" data-fane="data">Data</button>
    </div>

    <div class="fane" data-fane="general">
<div class="card"><h2>Theme</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        ${valg.map(([v, l]) => `<button class="btn ${tema === v ? 'primary' : ''}" data-tema="${v}">${l}</button>`).join('')}
      </div></div>

    <div class="card"><h2>Capture syntax</h2>
      ${syntaksTabel()}
      <p class="gate-note" style="text-align:left">Danish words work too: <code>!i morgen</code>, <code>!om 2 uger</code>, <code>!om 3 timer</code>.</p>
    </div>

    <div class="card"><h2>Notes</h2>
      <p class="lead" style="margin:6px 0 0">Keep your reference material somewhere else —
      Notion, say? Then doda's notes are one place too many. Turning them off hides the
      Notes screen, the <code>*</code> shortcut and <em>Make it a note</em>.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button class="btn ${state.notesEnabled ? 'primary' : ''}" data-notes="on">Notes on</button>
        <button class="btn ${state.notesEnabled ? '' : 'primary'}" data-notes="off">Notes off</button>
      </div>
      <p class="gate-note" style="text-align:left">${state.noteCount
    ? `You have <strong>${state.noteCount} note${state.noteCount === 1 ? '' : 's'}</strong>. They are kept either way — they still show on their project and in search, and a single note can still be turned into a task.`
    : 'Nothing is deleted either way: this only hides the ways in.'}</p>
    </div>

    <div class="card"><h2>Notifications</h2>
      ${/*
        * Teksten sagde »the push itself is empty« indtil v89 - og det var
        * sandt, til v87 lagde teksten med i pushen. Det stod paa skaermen i
        * to udgaver og lovede noget om Andreas' data, der ikke laengere
        * passede. En forklaring, der er blevet forkert, er vaerre end ingen.
        */ ''}
      <p class="lead" style="margin:6px 0 0">A push notification when a task with a
      <strong>time</strong> comes due — also when doda is closed. The text travels
      <strong>inside the push, encrypted</strong> with keys that exist only on your
      device — so the push service still never learns what your tasks are called, and
      your phone can show the reminder without waking doda first.</p>
      <div id="pushBox">Loading…</div>
      <p class="gate-note" style="text-align:left">If you already subscribe with your
      calendar, you do not need this — that reminder works without any permission at all.</p>
      ${/* Tallet paa ikonet bor her, fordi iOS kun viser det, naar
           notifikationer er tilladt - de to hoerer sammen paa telefonen. */ ''}
      <label class="ctxopt" style="margin-top:16px">
        <input type="checkbox" id="appBadge">
        <span>Show the Next Actions count on the app icon</span>
      </label>
      <p class="gate-note" style="text-align:left" id="appBadgeNote"></p>
    </div>

    <div class="card"><h2>About</h2>
      <p class="lead" style="margin-top:6px">doda version ${APP_VERSION}.
      ${state.config.secureContext ? 'Secure connection (https).' : 'Plain http — passkeys and notifications are unavailable here.'}</p>
      ${/*
        * Versionen i panelet er ikke laengere appens.
        *
        * Fra v82 henter serveren sin egen kode fra GitHub ved hver opstart,
        * og runen er kun en startsnor. Panelets tal staar derfor stille,
        * mens appen gaar videre - og saa skal appen selv kunne svare paa,
        * hvad den koerer, og hvorfor.
        */ ''}
      <div id="kodeBoks" style="margin-top:12px">Loading…</div>
      <p class="gate-note" style="text-align:left">doda fetches its own code from
      GitHub when the server starts, so <strong>restarting doda in the panel is the
      update</strong>. To stay on — or go back to — a particular release, put its
      number in the rune setting <code>KODE_VERSION</code>. Empty means the newest
      one.</p></div>
    </div>

    <div class="fane" data-fane="account">
<div class="card"><h2>Passkeys</h2>
      <p class="lead" style="margin:6px 0 0">Sign in with Touch ID, Face ID or a security
      key instead of typing your password.</p>
      <div id="pkList" class="keylist">Loading…</div>
      <p class="gate-note" style="text-align:left"><strong>Your password always keeps
      working.</strong> The panel is reached over plain http on <code>IP:port</code>,
      where passkeys do not exist at all — so doda never lets one replace it.</p>
    </div>

    <div class="card"><h2>Two-step sign-in</h2>
      <p class="lead" style="margin:6px 0 0">A six-digit code from an authenticator app,
      on top of your password. A passkey is stronger where it works — but it needs https,
      and the panel is reached over plain http. This covers that gap.</p>
      <div id="totpBox">Loading…</div>
    </div>

    <div class="card"><h2>Change password</h2>
      <p class="gate-error" id="pwMsg" hidden></p>
      <form id="pwForm" style="margin-top:12px">
        <label class="field"><span>Current password</span>
          <input class="input" id="pwCur" type="password" autocomplete="current-password" required></label>
        <label class="field"><span>New password (at least 8 characters)</span>
          <input class="input" id="pwNew" type="password" autocomplete="new-password" required></label>
        <button class="btn primary" type="submit">Change password</button>
      </form>
      <p class="gate-note" style="text-align:left">Every other session is signed out when the password changes.</p>
    </div>

    <div class="card"><h2>Account</h2>
      <p class="lead" style="margin:6px 0 14px">Signed in as <strong>${esc(visNavn(state.user.username))}</strong>.</p>
      <button class="btn" id="logoutBtn">Sign out</button></div>
    </div>

    <div class="fane" data-fane="links">
<div class="card"><h2>AI — speak or paste</h2>
      <p class="lead" style="margin:6px 0 0">Say what is on your mind, or paste an e-mail or
      your meeting notes, and an AI turns it into tasks with projects, contexts and dates.
      <strong>You see every task before it is created.</strong> The microphone in the
      command bar opens it.</p>
      <div id="aiBox">Loading…</div>
      <p class="gate-note" style="text-align:left">What you say or paste is sent to the AI
      you pick here, together with the <strong>names</strong> of your projects, contexts and
      areas — never your tasks. You pay the AI company directly for what you use. Keys stay
      on this server and are never sent back to this browser.</p>
    </div>

    <div class="card"><h2>Sagu</h2>
      <p class="lead" style="margin:6px 0 0">Sagu is the sister app where the notes live.
      Connect it, and you can search your notes when you link one to a task — or create a
      note in the right notebook without leaving doda. The two are tied together with
      <strong>links</strong>: nothing is synchronised, so neither can quietly overwrite
      the other.</p>
      <div id="saguBox">Loading…</div>
      <p class="gate-note" style="text-align:left">In Sagu: Settings → Access keys →
      create a <strong>link</strong> key. That one can search and create notes — and
      <strong>not delete anything</strong>. The key stays on this server and is never
      sent back to this browser.</p>
    </div>

    <div class="card"><h2>tovo</h2>
      <p class="lead" style="margin:6px 0 0">tovo is the sister app where the hours live.
      Connect it, and every task gets a record button — in the lists and inside the task —
      so you can start the clock without leaving doda. As with Sagu, the two are tied
      together with a <strong>link</strong> and nothing is synchronised: doda asks tovo
      to start a timer, and that is all either of them does to the other.</p>
      <div id="tovoBox">Loading…</div>
      <p class="gate-note" style="text-align:left">In tovo: Settings → Access keys →
      create a <strong>full</strong> key. It needs to be that wide: the bridge both reads
      which timer is running and starts new ones. The key stays on this server and is
      never sent back to this browser.</p>
      <p class="gate-note" style="text-align:left">The first time you take time on a task,
      doda creates the matching task in tovo and remembers it — so picking the same task
      up tomorrow adds to the same total instead of making a second one.
      <strong>Renaming it in doda does not rename it in tovo</strong>: saving a task there
      saves the whole thing, and a title-only write would wipe the estimate and the note
      that only tovo knows about.</p>
    </div>

    <div class="card"><h2>Notion</h2>
      <p class="lead" style="margin:6px 0 0">Connect Notion, and you can search your
      pages from inside doda when you link one to a task — and the chip gets the page's
      real title instead of a row of hex.</p>
      <div id="notionBox">Loading…</div>
      <p class="gate-note" style="text-align:left">Create an <strong>internal
      integration</strong> at notion.so/my-integrations, copy its secret, and paste it
      here. <strong>Notion only lets an integration see pages you share with it</strong> —
      open a page, ⋯ → Connections → add yours. Sharing a parent page covers everything
      under it. The token stays on the server and is never sent back to this browser.</p>
    </div>

    <div class="card"><h2>Calendar subscription</h2>
      <p class="lead" style="margin:6px 0 12px">A feed your calendar app can follow.
      It contains <strong>only real deadlines</strong> — never your whole task list.
      The address is the secret; revoking it stops the old one immediately.</p>
      <div id="calBox">Loading…</div>
    </div>
    </div>

    <div class="fane" data-fane="keys">
<div class="card"><h2>Access keys</h2>
      <p class="lead" style="margin:6px 0 0">For iOS Shortcuts, Siri and anything else
      that talks to doda from outside. One key per device or purpose, so you can revoke
      a single one without touching the rest.</p>
      <div id="keyList" class="keylist">Loading…</div>
      <form id="keyForm" class="keyform">
        <input class="input" id="keyName" placeholder="What is it for? e.g. iPhone Shortcut" maxlength="60" required>
        <select class="input" id="keyScope">
          <option value="capture">Capture only — can add, cannot read</option>
          <option value="read">Read only</option>
          <option value="full">Full access</option>
        </select>
        <button class="btn primary" type="submit">Create key</button>
      </form>
      <p class="gate-note" style="text-align:left">A lost phone should not be able to
      read your whole system — prefer <strong>capture only</strong> unless you need more.</p>
      <!-- Vejledningen ligger i repoet, ikke paa serveren: den skal kunne
           rettes uden en udgivelse, og install-scriptet skal ikke baere den.
           Repoet er offentligt siden v40, saa linket virker for alle. -->
      <p class="gate-note" style="text-align:left">Setting up a Shortcut or Siri?
      <a href="https://github.com/andreasdinesen/doda/blob/main/docs/SHORTCUTS.md"
         target="_blank" rel="noopener noreferrer">The step-by-step guide</a>
      has the exact values to copy — including which <em>request body</em> to pick,
      and what to do when you get <code>invalid_key</code>.</p>
    </div>

    <div class="card"><h2>Connected apps</h2>
      <p class="lead" style="margin:6px 0 0">Apps that asked for access themselves and
      that you approved — claude.ai connects this way. Revoking one stops it immediately;
      it has to ask you again.</p>
      <div id="connList" class="keylist">Loading…</div>
      <p class="gate-note" style="text-align:left">Add doda in Claude as a custom
      connector with the address <code>${esc(location.origin)}/mcp</code>. Claude finds
      the rest by itself and sends you here to approve it.</p>
    </div>
    </div>

    <div class="fane" data-fane="data">
<div class="card"><h2>Logbook</h2>
      <p class="lead" style="margin:6px 0 14px">The Logbook keeps everything you have
      finished. Two ways to start over — one you can undo, one you cannot.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="logReset">Start Logbook over</button>
        <button class="btn" id="logWipe">Delete finished tasks…</button>
      </div>
      <p class="gate-note" style="text-align:left"><strong>Start over</strong> hides what is
      there now from the Logbook and the counter. Nothing is deleted — it all stays in your
      export, and you can bring it back below. <strong>Delete</strong> removes the finished
      tasks for good.</p>
      <div id="logResetBack" hidden style="margin-top:10px">
        <button class="btn ghost" id="logUndo">Show the hidden ones again</button>
      </div>
      ${/* KUN tallet i toplinjen. Logbook og Done-afsnittene bliver staaende -
           det var netop dét, Andreas praeciserede 25-08-2026. */ ''}
      <label class="ctxopt" style="margin-top:16px">
        <input type="checkbox" id="hideDone">
        <span>Hide the “done” count in the top line</span>
      </label>
    </div>

    <div class="card"><h2>Your data</h2>
      <p class="lead" style="margin:6px 0 14px">Everything in one open JSON file.
      Export it, wipe the database, import it back, and you have the same system.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="expData">Export data</button>
        <button class="btn" id="expAll">Export with files</button>
        <button class="btn" id="impBtn">Import…</button>
        <button class="btn" id="tdBtn">Import from Todoist…</button>
        <input type="file" id="impFile" accept="application/json,.json" hidden>
      </div>
      <p class="gate-note" style="text-align:left">Import is matched on id, so the same
      file can be run twice without creating duplicates. Large files are sent in
      portions, so nothing is rejected for being too big.</p>
    </div>
    </div>

  </section>`;
}

/* ------------------------------------------------------ adgangsnoegler */

const SCOPE_TEKST = {
  capture: 'capture only', read: 'read only', full: 'full access',
};

async function tegnNoegler() {
  const host = document.getElementById('keyList');
  if (!host) return;
  try {
    const d = await api('GET', '/api/v1/tokens');
    if (!d.tokens.length) {
      host.innerHTML = '<p class="lead" style="margin:14px 0 0">No keys yet.</p>';
      return;
    }
    host.innerHTML = d.tokens.map((t) => `
      <div class="keyrow">
        <div class="keyrow-main">
          <div class="keyrow-name">${esc(t.name)}</div>
          <div class="meta">doda_${esc(t.prefix)}… · ${esc(SCOPE_TEKST[t.scope] || t.scope)} ·
            ${t.last_used_at ? `last used ${visTid(t.last_used_at)}` : 'never used'}</div>
        </div>
        <button class="btn ghost" data-revoke="${esc(t.id)}">Revoke</button>
      </div>`).join('');
    host.querySelectorAll('[data-revoke]').forEach((el) => {
      el.addEventListener('click', async () => {
        await api('DELETE', `/api/v1/tokens/${el.dataset.revoke}`, {});
        toast('Key revoked — it stopped working immediately');
        tegnNoegler();
      });
    });
  } catch (ex) { host.innerHTML = `<p class="lead">${esc(ex.message)}</p>`; }
}

/* Samme keyrow-moenster som noeglerne. En forbindelse er bare en noegle, jeg
   ikke selv har skrevet ned - og den skal kunne rives over lige sa let. */
async function tegnForbindelser() {
  const host = document.getElementById('connList');
  if (!host) return;
  try {
    const d = await api('GET', '/api/v1/connections');
    if (!d.connections.length) {
      host.innerHTML = '<p class="lead" style="margin:14px 0 0">Nothing connected yet.</p>';
      return;
    }
    host.innerHTML = d.connections.map((c) => {
      const aktiv = c.active > 0 || c.refreshes > 0;
      const brugt = c.last_used_at ? `last used ${visTid(c.last_used_at)}` : 'never used';
      return `
      <div class="keyrow">
        <div class="keyrow-main">
          <div class="keyrow-name">${esc(c.name)}</div>
          <div class="meta">${aktiv ? esc(SCOPE_TEKST[c.scope] || c.scope || 'connected') : 'revoked'} ·
            ${esc(brugt)} · added ${visTid(c.created_at)}</div>
        </div>
        ${aktiv ? `<button class="btn ghost" data-conn="${esc(c.id)}">Revoke</button>` : ''}
      </div>`;
    }).join('');
    host.querySelectorAll('[data-conn]').forEach((el) => {
      el.addEventListener('click', async () => {
        await api('DELETE', `/api/v1/connections/${el.dataset.conn}`, {});
        toast('Connection revoked — it stopped working immediately');
        tegnForbindelser();
      });
    });
  } catch (ex) { host.innerHTML = `<p class="lead">${esc(ex.message)}</p>`; }
}

/**
 * Hvor laenge siden - i den enhed, der er til at forholde sig til.
 *
 * `visTid()` ovenfor skifter til en dato efter et doegn, og det er rigtigt for
 * »tilfoejet« paa en noegle. Men for en OPGAVE er spoergsmaalet alder: »22 Aug«
 * kraever hovedregning, »3 weeks ago« goer ikke.
 */
function alder(unix, nu = Date.now() / 1000) {
  const s = Math.max(0, nu - unix);
  const timer = s / 3600;
  const dage = Math.floor(s / 86400);
  if (timer < 1) return 'just now';
  if (timer < 24) return `${Math.floor(timer)} hour${Math.floor(timer) === 1 ? '' : 's'} ago`;
  if (dage < 2) return 'yesterday';
  if (dage < 14) return `${dage} days ago`;
  if (dage < 60) return `${Math.floor(dage / 7)} weeks ago`;
  if (dage < 365) return `${Math.floor(dage / 30)} months ago`;
  const aar = Math.floor(dage / 365);
  return aar === 1 ? 'a year ago' : `${aar} years ago`;
}

/* Med AARSTAL: for noget, der er maaneder gammelt, er aaret en del af svaret. */
function kortDato(unix) {
  return new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fuldDato(unix) {
  return new Date(unix * 1000).toLocaleString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function visTid(unix) {
  const d = new Date(unix * 1000);
  const timer = (Date.now() / 1000 - unix) / 3600;
  if (timer < 1) return 'just now';
  if (timer < 24) return `${Math.floor(timer)}h ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/* Noeglen vises ÉN gang. Den findes ikke i klartekst nogen steder bagefter -
   heller ikke i databasen (handover §5.10). */
function visNyNoegle(noegle, navn) {
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>Key created: ${esc(navn)}</h2>
    <p class="lead" style="margin:6px 0 16px">Copy it now — this is the only time it is
    ever shown. Only a hash of it is stored, so it cannot be recovered.</p>
    <div class="keyshow" id="keyValue">${esc(noegle)}</div>
    <div class="modal-foot">
      <span style="flex:1"></span>
      <button class="btn" id="keyCopy">Copy</button>
      <button class="btn primary" id="keyDone">Done</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  host.querySelector('#keyDone').addEventListener('click', () => host.remove());
  host.querySelector('#keyCopy').addEventListener('click', async () => {
    try {
      // navigator.clipboard kraever secure context - panelets IP:port er http.
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(noegle);
      else {
        const r = document.createRange();
        r.selectNodeContents(host.querySelector('#keyValue'));
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
        document.execCommand('copy');
      }
      toast('Copied');
    } catch { toast('Could not copy — select the text manually'); }
  });
}

function bindNoegler() {
  const form = document.getElementById('keyForm');
  if (!form) return;
  tegnNoegler();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const d = await api('POST', '/api/v1/tokens', {
        name: document.getElementById('keyName').value,
        scope: document.getElementById('keyScope').value,
      });
      form.reset();
      visNyNoegle(d.key, d.name);
      tegnNoegler();
    } catch (ex) { toast(ex.message); }
  });
}

function bindSettings() {
  document.querySelectorAll('[data-notes]').forEach((el) => {
    el.addEventListener('click', async () => {
      const fra = el.dataset.notes === 'off';
      await api('POST', '/api/v1/settings', { settings: { notes_off: fra ? '1' : '0' } });
      // Staar man PAA notesiden, naar den slaas fra, skal man ikke blive
      // staaende paa noget, menuen ikke laengere har.
      if (fra && state.view === 'notes') state.view = 'next';
      await genindlaes();
      render();
      gaaTil('settings');
      toast(fra ? 'Notes are off' : 'Notes are on');
    });
  });
  bindNoegler();
  bindData();
  bindPush();
  bindKode();
  bindTotp();
  bindSagu();
  bindTovo();
  bindAi();
  bindNotion();
  tegnPasskeys();
  tegnForbindelser();
  document.querySelectorAll('[data-tema]').forEach((el) => {
    // Knappen i sidebaren skal med - ellers peger den paa det tema, man
    // lige har valgt.
    el.addEventListener('click', () => { anvendTema(el.dataset.tema); opdaterTemaKnap(); tegnSide(); });
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('POST', '/api/logout', {});
    state.user = null;
    render();
  });

  document.getElementById('pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('pwMsg');
    msg.hidden = true;
    try {
      await api('POST', '/api/password', {
        current: document.getElementById('pwCur').value,
        next: document.getElementById('pwNew').value,
      });
      toast('Password changed');
      document.getElementById('pwForm').reset();
    } catch (ex) { msg.textContent = ex.message; msg.hidden = false; }
  });
}
