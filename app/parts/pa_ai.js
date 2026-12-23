'use strict';
/* doda - tal eller indsaet tekst, og AI'en foreslaar opgaver (v114).

   Ét vindue med to trin: teksten, og saa forslagene. Hvert forslag er en linje
   i den almindelige syntaks, saa chips, rettelser og oprettelse er de samme som
   i kommandobaren - der er ingen anden vej ind. Intet oprettes, foer brugeren
   har set det. */

const aiState = {
  forbundet: false, tale: false, sprog: 'da',
  // Teksten og en optagelse, der ikke blev skrevet ud, overlever at vinduet
  // lukkes: tre minutters tale maa ikke forsvinde paa et klik ved siden af.
  tekst: '', lyd: null,
};

const AI_MAKS_SEK = 600;
const AI_TASTATUR = 'Tap the text field and use the microphone on your keyboard instead.';

async function tjekAi() {
  try { brugAiSvar(await api('GET', '/api/v1/ai')); } catch { /* knappen bliver vaek */ }
}

function brugAiSvar(d) {
  aiState.forbundet = !!d.connected;
  aiState.tale = !!d.speech;
  aiState.sprog = d.lang || 'da';
  const knap = document.getElementById('omniAi');
  if (knap) knap.hidden = !aiState.forbundet;
}

function bindAiKnap() {
  const knap = document.getElementById('omniAi');
  if (!knap) return;
  knap.hidden = !aiState.forbundet;
  knap.addEventListener('mousedown', (e) => e.preventDefault());
  knap.addEventListener('click', () => {
    // Det, der allerede staar i feltet, er begyndelsen paa det, man vil sige.
    const skrevet = omniEl().value.trim();
    if (skrevet) aiState.tekst = [aiState.tekst, skrevet].filter(Boolean).join('\n');
    luk();
    aabnAi();
  });
}

/* ------------------------------------------------------------ talen */

const BrowserTale = window.SpeechRecognition || window.webkitSpeechRecognition;

/* Serveren foerst: browserens egen genkendelse er ustabil paa iPhone (WebKit
   321436 - den starter, men svarer aldrig). Optagelse kraever https. */
function aiTaleVej() {
  if (aiState.tale && window.MediaRecorder && navigator.mediaDevices) return 'optag';
  return BrowserTale && window.isSecureContext ? 'browser' : null;
}

/** Optager til en Blob. Svarer med { stop() -> Promise<Blob>, fortryd() }. */
async function aiOptag() {
  const stroem = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg']
    .find((t) => MediaRecorder.isTypeSupported(t));
  const slip = () => stroem.getTracks().forEach((t) => t.stop());
  let rec;
  try {
    rec = new MediaRecorder(stroem, Object.assign({ audioBitsPerSecond: 32000 }, type ? { mimeType: type } : {}));
  } catch (ex) { slip(); throw ex; }
  const dele = [];
  rec.addEventListener('dataavailable', (e) => { if (e.data.size) dele.push(e.data); });
  const faerdig = new Promise((ok) => {
    rec.addEventListener('stop', () => { slip(); ok(new Blob(dele, { type: rec.mimeType || type || 'audio/mp4' })); });
  });
  // Hvert sekund, saa en optagelse, systemet afbryder, stadig har noget i sig.
  rec.start(1000);
  return {
    stop() { if (rec.state !== 'inactive') rec.stop(); return faerdig; },
    fortryd() { if (rec.state !== 'inactive') rec.stop(); else slip(); },
  };
}

/** Browserens egen genkendelse. `paaTekst` faar hele teksten hver gang. */
function aiLyt(paaTekst, paaSlut) {
  const r = new BrowserTale();
  const sprog = { da: 'da-DK', en: 'en-US' }[aiState.sprog];
  r.lang = sprog || navigator.language || 'da-DK';
  r.continuous = true;
  r.interimResults = true;
  let slut = false;
  let fejl = '';
  const afslut = () => { if (!slut) { slut = true; paaSlut(fejl); } };
  r.onresult = (e) => {
    const dele = [];
    for (const res of e.results) {
      const t = res[0].transcript.trim();
      // Android gentager det foregaaende i hvert nyt resultat; behold det laengste.
      if (dele.length && t.startsWith(dele[dele.length - 1])) dele[dele.length - 1] = t;
      else if (t) dele.push(t);
    }
    if (!slut) paaTekst(dele.join(' '));
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed') fejl = 'doda was not allowed to use the microphone.';
    else if (e.error !== 'no-speech' && e.error !== 'aborted') fejl = `Speech is not working in this browser. ${AI_TASTATUR}`;
  };
  r.onend = afslut;
  r.start();
  return {
    // Kommer `end` aldrig (WebKit 321436), slutter vi selv.
    stop() { try { r.stop(); } catch { /* allerede stoppet */ } setTimeout(afslut, 1500); },
    fortryd() { slut = true; try { r.abort(); } catch { /* allerede stoppet */ } },
  };
}

async function aiUdskriv(blob) {
  let res;
  try {
    res = await fetch('/api/v1/ai/speech', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': blob.type || 'audio/mp4', 'X-Doda-Upload': '1' },
      body: blob,
    });
  } catch { throw new Error('No connection — the recording is kept, so you can try again.'); }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || `Error ${res.status}`);
  return d.text;
}

/* ------------------------------------------------------------ vinduet */

function aabnAi() {
  if (document.getElementById('aiSheet')) return;
  const host = document.createElement('div');
  host.className = 'modal';
  host.id = 'aiSheet';
  document.body.appendChild(host);

  let optagelse = null;      // det, der lyttes med lige nu
  let ur = null;
  let lukket = false;

  const stopUr = () => { clearInterval(ur); ur = null; };
  const lukAi = () => {
    lukket = true;
    stopUr();
    if (optagelse) optagelse.fortryd();
    host.remove();
  };
  // Et klik ved siden af maa ikke smide en igangvaerende optagelse vaek; det
  // kraever Cancel (eller Esc, som trykker paa den).
  host.addEventListener('click', (e) => { if (e.target === host && !optagelse) lukAi(); });

  /* ---------------------------------------------- trin 1: teksten */

  function trinTekst(besked) {
    const vej = aiTaleVej();
    host.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Speak or paste">
      <h2>What is on your mind?</h2>
      <p class="lead" style="margin:6px 0 14px">${vej ? 'Speak freely, or type or paste a text.' : 'Type or paste a text.'}
        You check the tasks before they are created.</p>
      <textarea class="input ai-tekst" id="aiTekst" rows="7" maxlength="20000"
        placeholder="Call the dentist tomorrow, and remind me to water the plants every Monday…"></textarea>
      <p class="ai-status meta" id="aiStatus" role="status"></p>
      <div class="modal-foot">
        ${vej ? `<button class="btn" id="aiTal" type="button">${icon('mikrofon', 16)}<span>Speak</span></button>` : ''}
        <button class="btn" id="aiIgen" type="button" hidden>Try the recording again</button>
        <span style="flex:1"></span>
        <button class="btn ghost" id="aiLuk" type="button" data-esc>Cancel</button>
        <button class="btn primary" id="aiLav" type="button">Find tasks</button>
      </div>
    </div>`;
    const felt = host.querySelector('#aiTekst');
    const status = host.querySelector('#aiStatus');
    const tal = host.querySelector('#aiTal');
    const igen = host.querySelector('#aiIgen');
    const lav = host.querySelector('#aiLav');
    const sig = (t) => { status.textContent = t || ''; };

    felt.value = aiState.tekst;
    sig(besked);
    igen.hidden = !aiState.lyd;
    lav.disabled = !felt.value.trim();
    felt.addEventListener('input', () => {
      aiState.tekst = felt.value;
      lav.disabled = !felt.value.trim();
    });
    const saetTekst = (t) => {
      felt.value = t;
      aiState.tekst = t;
      lav.disabled = !t.trim();
      felt.scrollTop = felt.scrollHeight;
    };
    const optaget = (til) => {
      for (const k of [tal, igen, lav]) if (k) k.disabled = til;
      felt.readOnly = til;
      if (!til) lav.disabled = !felt.value.trim();
    };
    const talKnap = (lytter) => {
      tal.classList.toggle('lytter', lytter);
      tal.querySelector('span').textContent = lytter ? 'Stop' : 'Speak';
      felt.readOnly = lytter;
      lav.disabled = lytter || !felt.value.trim();
      igen.disabled = lytter;
    };

    async function lavForslag() {
      optaget(true);
      sig('Finding the tasks…');
      try {
        const d = await api('POST', '/api/v1/ai/plan', { text: felt.value });
        if (lukket) return;
        if (d.tasks.length) { trinForslag(d.tasks, d.cut); return; }
        sig('No tasks found in that.');
      } catch (ex) {
        if (lukket) return;
        sig(ex.message);
      }
      optaget(false);
    }

    async function skrivUd() {
      optaget(true);
      sig('Writing down what you said…');
      try {
        const t = await aiUdskriv(aiState.lyd);
        aiState.lyd = null;
        // Vinduet kan vaere lukket imens: teksten gemmes, saa den staar der naeste gang.
        aiState.tekst = [aiState.tekst.trim(), t].filter(Boolean).join('\n');
        if (lukket) return;
        saetTekst(aiState.tekst);
        igen.hidden = true;
        await lavForslag();
      } catch (ex) {
        if (lukket) return;
        optaget(false);
        igen.hidden = false;
        sig(ex.message);
      }
    }

    async function begynd() {
      const start = Date.now();
      let hoert = false;
      if (vej === 'optag') {
        tal.disabled = true;
        try {
          const o = await aiOptag();
          if (lukket) { o.fortryd(); return; }
          optagelse = o;
          // En ny optagelse afloeser en, der ikke kunne skrives ud.
          aiState.lyd = null;
          igen.hidden = true;
        } catch (ex) {
          if (lukket) return;
          tal.disabled = false;
          sig(ex && ex.name === 'NotAllowedError' ? 'doda was not allowed to use the microphone.'
            : `The microphone could not be opened. ${AI_TASTATUR}`);
          return;
        }
        tal.disabled = false;
      } else {
        const foer = felt.value.trim();
        try {
          optagelse = aiLyt((t) => {
            hoert = true;
            saetTekst([foer, t].filter(Boolean).join('\n'));
          }, (fejl) => {
            const selvStoppet = optagelse && optagelse.selvStoppet;
            optagelse = null;
            stopUr();
            talKnap(false);
            sig(fejl || (hoert ? '' : `Nothing was heard. ${AI_TASTATUR}`));
            // Stopper browseren selv efter en pause, er man maaske ikke faerdig.
            if (hoert && selvStoppet && !fejl) lavForslag();
          });
        } catch { sig(`Speech is not working in this browser. ${AI_TASTATUR}`); return; }
      }
      talKnap(true);
      const vis = () => {
        const s = Math.floor((Date.now() - start) / 1000);
        if (vej === 'browser' && !hoert && s >= 8) { sig(`Listening, but nothing heard yet. ${AI_TASTATUR}`); return; }
        sig(`Listening… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
        if (s >= AI_MAKS_SEK) stop();
      };
      vis();
      ur = setInterval(vis, 500);
    }

    async function stop() {
      stopUr();
      const o = optagelse;
      if (!o) return;
      if (vej === 'browser') { o.selvStoppet = true; sig('One moment…'); o.stop(); return; }
      optagelse = null;
      const blob = await o.stop();
      if (lukket) return;
      talKnap(false);
      if (!blob.size) { sig('Nothing was recorded.'); return; }
      aiState.lyd = blob;
      await skrivUd();
    }

    if (tal) tal.addEventListener('click', () => { if (optagelse) stop(); else begynd(); });
    igen.addEventListener('click', skrivUd);
    lav.addEventListener('click', lavForslag);
    host.querySelector('#aiLuk').addEventListener('click', lukAi);
    bindGemGenvej(host, lav);
    // Paa en telefon ville fokus skyde tastaturet op over Speak-knappen.
    if (!smalSkaerm()) felt.focus();
  }

  /* -------------------------------------------- trin 2: forslagene */

  function trinForslag(forslag, afskaaret) {
    host.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Suggested tasks">
      <h2>Do these look right?</h2>
      <p class="lead" style="margin:6px 0 14px">Untick what you do not want. The lines are
        editable, with the same markers as the command bar.${afskaaret
    ? ` <strong>${afskaaret} more did not fit</strong> — split the text to get them.` : ''}</p>
      <div class="ai-liste">${forslag.map((f, i) => `
        <div class="ai-forslag" data-i="${i}">
          <input type="checkbox" checked aria-label="Include this task">
          <div class="ai-krop">
            <input class="input ai-linje" value="${esc(f.line)}" autocomplete="off" aria-label="Task">
            <div class="ai-chips"></div>
            ${f.note ? `<textarea class="input ai-note" rows="${Math.min(5, f.note.split('\n').length + 1)}"
              aria-label="Description">${esc(f.note)}</textarea>` : ''}
            <p class="gate-error ai-fejl" hidden></p>
          </div>
        </div>`).join('')}</div>
      <div class="modal-foot">
        <button class="btn ghost" id="aiTilbage" type="button">Back to the text</button>
        <span style="flex:1"></span>
        <button class="btn ghost" id="aiLuk" type="button" data-esc>Cancel</button>
        <button class="btn primary" id="aiOpret" type="button"></button>
      </div>
    </div>`;
    const opret = host.querySelector('#aiOpret');
    const raekker = () => [...host.querySelectorAll('.ai-forslag')];
    const valgte = () => raekker().filter((r) => r.querySelector('[type=checkbox]').checked
      && r.querySelector('.ai-linje').value.trim());
    const tael = () => {
      const n = valgte().length;
      opret.textContent = `Add ${n} task${n === 1 ? '' : 's'}`;
      opret.disabled = !n;
    };
    const chips = (r) => {
      const t = dodaParse.tolkFangst(r.querySelector('.ai-linje').value);
      const nye = ukendteNavne(t);
      const liste = fangstChips(t);
      if (t.area) liste.push([`: ${t.area}`, 'accent']);
      if (t.status) liste.push([statusNavn(t.status), 'neutral']);
      // Nyt oprettes sammen med opgaven, og det skal ses, FOER man trykker.
      for (const n of [...nye.contexts.map((c) => `#${c}`), ...(nye.project ? [`@${nye.project}`] : []),
        ...(t.area && !state.areas.some((a) => a.name.toLowerCase() === t.area.toLowerCase()) ? [`: ${t.area}`] : [])]) {
        liste.push([`${n} is new`, 'neutral']);
      }
      r.querySelector('.ai-chips').innerHTML = chipHtml(liste);
    };
    for (const r of raekker()) {
      chips(r);
      r.querySelector('.ai-linje').addEventListener('input', () => { chips(r); tael(); });
      r.querySelector('[type=checkbox]').addEventListener('change', (e) => {
        r.classList.toggle('fravalgt', !e.target.checked);
        tael();
      });
    }
    tael();

    host.querySelector('#aiTilbage').addEventListener('click', () => trinTekst());
    host.querySelector('#aiLuk').addEventListener('click', lukAi);
    opret.addEventListener('click', async () => {
      opret.disabled = true;
      host.querySelector('#aiTilbage').disabled = true;
      const skaerm = skaermensUdfyldning();
      const lavet = [];
      let iKoe = 0;
      let fejlede = 0;
      // Én ad gangen: raekkefoelgen skal holde, og to opgaver med det samme nye
      // projekt maa ikke oprette det to gange.
      for (const r of valgte()) {
        const note = r.querySelector('.ai-note');
        const text = r.querySelector('.ai-linje').value.trim() + (note && note.value.trim() ? `\n${note.value.trim()}` : '');
        const krop = { text, createNew: true };
        if (skaerm) krop.from = { status: skaerm.status, project: skaerm.project, context: skaerm.context };
        try {
          lavet.push((await api('POST', '/api/v1/capture', krop)).item);
          r.remove();
        } catch (ex) {
          if (erNetvaerksfejl(ex)) { laegIKoe(text); iKoe += 1; r.remove(); continue; }
          const p = r.querySelector('.ai-fejl');
          p.textContent = ex.message;
          p.hidden = false;
          fejlede += 1;
        }
      }
      if (lavet.length) {
        toast(`${lavet.length} task${lavet.length === 1 ? '' : 's'} added`, {
          label: 'Undo',
          run: async () => {
            try {
              for (const it of lavet) await api('DELETE', `/api/v1/items/${it.id}`, {});
            } catch (ex) { toast(ex.message); }
            await genindlaes();
          },
        });
      }
      if (iKoe) toast(`${iKoe} saved offline — sent when you are back`);
      if (!fejlede) {
        aiState.tekst = '';
        lukAi();
      } else if (!lukket) {
        // De oprettede er vaek fra listen, saa et nyt tryk ikke laver dubletter.
        // Og vejen tilbage til teksten er lukket: den ville foreslaa dem igen.
        host.querySelector('#aiTilbage').hidden = lavet.length + iKoe > 0;
        host.querySelector('#aiTilbage').disabled = false;
        if (lavet.length + iKoe) aiState.tekst = '';
        tael();
      }
      await genindlaes();
    });
    bindGemGenvej(host, opret);
    opret.focus();
  }

  trinTekst();
}

/* ------------------------------------------------------ indstillingerne */

const AI_UDBYDERE = [
  ['anthropic', 'Claude', 'sk-ant-…'],
  ['openai', 'ChatGPT', 'sk-…'],
  ['deepseek', 'DeepSeek', 'sk-…'],
  ['compatible', 'My own server (LM Studio, Ollama)', 'key, if it needs one'],
];

async function bindAi() {
  const boks = document.getElementById('aiBox');
  if (!boks) return;
  const navn = (id) => (AI_UDBYDERE.find((u) => u[0] === id) || ['', id])[1];

  /** Koerer en formular med »Testing…« og viser fejlen under den. */
  const send = (form, fejl, kald) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const knap = form.querySelector('[type=submit]');
    const tekst = knap.textContent;
    fejl.hidden = true;
    knap.disabled = true;
    knap.textContent = 'Testing…';
    try { tegn(await kald()); } catch (ex) {
      fejl.textContent = ex.message;
      fejl.hidden = false;
      knap.disabled = false;
      knap.textContent = tekst;
    }
  });

  const tegnForm = (d) => {
    boks.innerHTML = `<form id="aiForm" class="ai-form">
        <label class="field"><span>AI</span><select class="input" id="aiUdb">${AI_UDBYDERE.map(([id, n]) =>
    `<option value="${id}"${id === d.provider ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label class="field" id="aiUrlFelt"><span>Server address</span>
          <input class="input" id="aiUrl" autocomplete="off" spellcheck="false"
            placeholder="http://my-server:1234/v1" value="${esc(d.url || '')}"></label>
        <label class="field"><span>API key</span>
          <input class="input" id="aiKey" type="password" autocomplete="off"></label>
        <label class="field"><span>Model — leave empty for the standard one</span>
          <input class="input" id="aiModel" autocomplete="off" spellcheck="false"></label>
        <div class="keyrow-btns">
          <button class="btn primary" type="submit">Connect</button>
          ${d.connected ? '<button class="btn ghost" type="button" id="aiFortryd">Cancel</button>' : ''}
        </div>
      </form>
      <p class="gate-error" id="aiErr" hidden></p>`;
    const v = (id) => boks.querySelector(id);
    const skift = () => {
      const u = AI_UDBYDERE.find((x) => x[0] === v('#aiUdb').value);
      const samme = d.connected && u[0] === d.provider;
      v('#aiUrlFelt').hidden = u[0] !== 'compatible';
      v('#aiKey').placeholder = samme ? 'Leave empty to keep the key' : u[2];
      v('#aiModel').placeholder = d.defaults[u[0]] || 'the one that is loaded';
      v('#aiModel').value = samme && d.model !== d.defaults[u[0]] ? d.model : '';
    };
    v('#aiUdb').addEventListener('change', skift);
    skift();
    if (d.connected) v('#aiFortryd').addEventListener('click', () => tegn(d));
    send(v('#aiForm'), v('#aiErr'), () => api('POST', '/api/v1/ai', {
      provider: v('#aiUdb').value, url: v('#aiUrl').value.trim(),
      key: v('#aiKey').value.trim(), model: v('#aiModel').value.trim(),
    }));
  };

  const tegn = (d) => {
    brugAiSvar(d);
    if (!d.connected) { tegnForm(d); return; }
    const egen = d.provider !== 'openai';
    boks.innerHTML = `<div class="keyrow" style="margin-top:12px">
        <div class="keyrow-main">
          <div class="keyrow-name">Connected · ${esc(navn(d.provider))}</div>
          <div class="meta">${esc(d.model)}</div></div>
        <div class="keyrow-btns">
          <button class="btn ghost" id="aiSkift">Change</button>
          <button class="btn ghost" id="aiOff">Disconnect</button></div>
      </div>
      <label class="field" style="margin-top:12px"><span>I speak</span>
        <select class="input" id="aiLang">${[['da', 'Danish'], ['en', 'English'], ['auto', 'A mix — work it out']]
    .map(([id, n]) => `<option value="${id}"${id === d.lang ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      ${egen ? (d.speechKeySet ? `<div class="keyrow">
          <div class="keyrow-main"><div class="keyrow-name">Speech · OpenAI</div>
            <div class="meta">Recordings are written down by OpenAI and not kept by doda</div></div>
          <div class="keyrow-btns"><button class="btn ghost" id="aiTaleOff">Remove</button></div>
        </div>` : `<form id="aiTaleForm" class="ai-taleform">
          <input class="input" id="aiTaleKey" type="password" autocomplete="off" required
            aria-label="OpenAI key for speech" placeholder="OpenAI key for speech (optional)">
          <button class="btn" type="submit">Add</button></form>
        <p class="gate-error" id="aiTaleErr" hidden></p>
        <p class="gate-note" style="text-align:left">${esc(navn(d.provider))} cannot listen to sound, so
        speech is written down first. Without a key here your <strong>browser</strong> does it, which works
        in Chrome and Safari on a computer but is unreliable on an iPhone, and may send the sound to Google
        or Apple. With an OpenAI key it works everywhere.</p>`) : ''}`;
    const v = (id) => boks.querySelector(id);
    v('#aiSkift').addEventListener('click', () => tegnForm(d));
    v('#aiOff').addEventListener('click', async () => {
      if (!window.confirm('Disconnect the AI? The keys are deleted from this server. Your tasks stay as they are.')) return;
      try { tegn(await api('DELETE', '/api/v1/ai', {})); } catch (ex) { toast(ex.message); }
    });
    v('#aiLang').addEventListener('change', async () => {
      try { brugAiSvar(await api('POST', '/api/v1/ai/speech-settings', { lang: v('#aiLang').value })); toast('Saved'); } catch (ex) { toast(ex.message); }
    });
    if (v('#aiTaleOff')) {
      v('#aiTaleOff').addEventListener('click', async () => {
        try { tegn(await api('POST', '/api/v1/ai/speech-settings', { key: '' })); } catch (ex) { toast(ex.message); }
      });
    }
    if (v('#aiTaleForm')) {
      send(v('#aiTaleForm'), v('#aiTaleErr'), () =>
        api('POST', '/api/v1/ai/speech-settings', { key: v('#aiTaleKey').value.trim() }));
    }
  };

  try { tegn(await api('GET', '/api/v1/ai')); } catch { boks.innerHTML = ''; }
}
