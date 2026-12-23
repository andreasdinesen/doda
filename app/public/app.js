/* ---- shared/markdown.js ---- */
/* doda - minimal, sikker markdown.
 *
 * Laa i app/parts/p4_projects.js, indtil Sagu-noterne kom til at fylde her: en
 * note skrevet i en note-app bruger afkrydsningslister, overskrifter midt i
 * teksten og billeder, og alt det stod som RAA markdown-kode (Andreas,
 * 25-08-2026). Med flere blokformer bliver en renderer af FREMMED tekst
 * hurtigt et sted, hvor fejl - ogsaa sikkerhedsfejl - kan gemme sig, og en
 * frontend-fil kan ikke proeves i Node.
 *
 * Derfor her, UMD-pakket som resten af app/shared/: én forstaaelse af
 * formatet, og tests der kan koere den.
 *
 * `esc` og `linkify` INJICERES i stedet for at blive kopieret herind. Samme
 * modulgraense som oauth.js og mcp.js (RUNE-ERFARINGER §9a): to steder, der
 * escaper hver for sig, driver fra hinanden, uden at nogen opdager det.
 *
 * SIKKERHEDEN hviler paa ét princip: escape FOERST, byg derefter kun de tags,
 * vi selv skriver. Der er ingen vej fra brugerens tekst til et tag, vi ikke
 * har lavet - heller ikke gennem et `alt`, en adresse eller en overskrift.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.dodaMarkdown = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const AFKRYDS = /^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/;
  const PUNKT = /^\s*[-*+]\s+(.*)$/;
  const NUMMER = /^\s*\d+[.)]\s+(.*)$/;
  const CITAT = /^\s*>\s?(.*)$/;
  const OVERSKRIFT = /^(#{1,4})\s+(.+)$/;
  const BILLEDE = /!\[([^\]\n]{0,120})\]\(([^)\s]{1,500})\)/g;

  /* Sagus egen filadresse. Kun 32 hex - alt andet er ikke en Sagu-fil, og en
     loesere proeve ville lade en NOTE bestemme, hvad serveren henter. */
  const SAGU_FIL = /^sagu:([a-f0-9]{32})$/i;

  /**
   * @param {string} raa       teksten
   * @param {function} esc     escaper < > & " - skal komme FOER alt andet
   * @param {function} linkify escaper OG laver links (dodas egen)
   * @param {function} [filUrl] `<id>` -> en adresse, doda selv kan hente.
   *                            Udelades den, vises billedet som en maerkat.
   */
  function render(raa, esc, linkify, filUrl) {
    const linjer = String(raa == null ? '' : raa).split('\n');
    const ud = [];
    let i = 0;

    while (i < linjer.length) {
      const l = linjer[i];
      if (!l.trim()) { i++; continue; }

      /*
       * Overskriften staar for sig selv, uanset hvad der FOELGER.
       *
       * Foer skulle den vaere alene i sin blok, og en note skrevet uden tom
       * linje under overskriften - den normale maade at skrive en liste af
       * noegler paa - fik derfor sine `##` vist som tekst.
       */
      const h = l.match(OVERSKRIFT);
      if (h) {
        const n = h[1].length + 2;
        ud.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>');
        i++;
        continue;
      }

      // Afkrydsning FOER punktliste: "- [ ] x" matcher begge, og den mest
      // specifikke skal vinde.
      if (AFKRYDS.test(l)) {
        const punkter = [];
        while (i < linjer.length && AFKRYDS.test(linjer[i])) {
          const m = linjer[i].match(AFKRYDS);
          punkter.push({ krydset: m[1] !== ' ', tekst: m[2] });
          i++;
        }
        ud.push('<ul class="tjekliste">' + punkter.map(function (p) {
          /*
           * DEAKTIVERET, og det er ikke dovenskab. Noten hoerer til i Sagu;
           * doda kigger med. Et felt, man kan klikke paa, uden at det bliver
           * gemt, er vaerre end et, man ikke kan klikke paa - man ville tro,
           * det var afkrydset.
           */
          return '<li class="tjek">'
            + '<input type="checkbox" disabled' + (p.krydset ? ' checked' : '') + '>'
            + '<span' + (p.krydset ? ' class="krydset"' : '') + '>' + inline(p.tekst) + '</span>'
            + '</li>';
        }).join('') + '</ul>');
        continue;
      }

      if (PUNKT.test(l)) {
        const punkter = [];
        while (i < linjer.length && PUNKT.test(linjer[i]) && !AFKRYDS.test(linjer[i])) {
          punkter.push(linjer[i].match(PUNKT)[1]);
          i++;
        }
        ud.push('<ul>' + punkter.map(function (t) { return '<li>' + inline(t) + '</li>'; }).join('') + '</ul>');
        continue;
      }

      if (NUMMER.test(l)) {
        const punkter = [];
        while (i < linjer.length && NUMMER.test(linjer[i])) {
          punkter.push(linjer[i].match(NUMMER)[1]);
          i++;
        }
        ud.push('<ol>' + punkter.map(function (t) { return '<li>' + inline(t) + '</li>'; }).join('') + '</ol>');
        continue;
      }

      if (CITAT.test(l)) {
        const rk = [];
        while (i < linjer.length && CITAT.test(linjer[i])) {
          rk.push(linjer[i].match(CITAT)[1]);
          i++;
        }
        ud.push('<blockquote>' + inline(rk.join('\n')) + '</blockquote>');
        continue;
      }

      const afsnit = [];
      while (i < linjer.length && linjer[i].trim()
        && !OVERSKRIFT.test(linjer[i]) && !PUNKT.test(linjer[i])
        && !NUMMER.test(linjer[i]) && !CITAT.test(linjer[i])) {
        afsnit.push(linjer[i]);
        i++;
      }
      ud.push('<p>' + inline(afsnit.join('\n')) + '</p>');
    }

    return ud.join('');

    /*
     * Billederne skaeres UD af teksten foerst - ikke erstattet af en
     * pladsholder.
     *
     * `linkify` matcher `[navn](adresse)`, og det moenster staar inde i
     * `![navn](adresse)`: uden dette blev et billede til et link med et loest
     * udraabstegn foran. En pladsholder ville skulle vaere et tegn, brugeren
     * ikke kan skrive; at dele strengen har ingen saadan forudsaetning.
     */
    function inline(t) {
      const s = String(t);
      let ud2 = '';
      let sidst = 0;
      BILLEDE.lastIndex = 0;
      let m;
      while ((m = BILLEDE.exec(s)) !== null) {
        ud2 += formater(s.slice(sidst, m.index));
        ud2 += billedTag(m[1], m[2]);
        sidst = m.index + m[0].length;
      }
      return ud2 + formater(s.slice(sidst));
    }

    function formater(t) {
      if (!t) return '';
      let s = linkify(t);
      s = s.replace(/`([^`\n]{1,200})`/g, '<code>$1</code>');
      s = s.replace(/\*\*([^*\n]{1,200})\*\*/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*\n]{1,200})\*/g, '$1<em>$2</em>');
      return s.replace(/\n/g, '<br>');
    }

    /*
     * Et Sagu-billede vises RIGTIGT - gennem dodas egen server, som har
     * noeglen (Andreas bad om det 25-08-2026).
     *
     * Alt andet bliver en maerkat. En adresse ude i verden ville sende
     * brugerens IP til et fremmed websted, blot fordi noten naevnte det.
     * Maerkaten siger, at der ER et billede; noten selv er ét klik vaek.
     *
     * `alt` og adressen kom aldrig gennem escapen - de escapes her.
     */
    function billedTag(raaAlt, raaUrl) {
      const alt = esc(String(raaAlt || '').slice(0, 120));
      const m = String(raaUrl || '').match(SAGU_FIL);
      if (m && typeof filUrl === 'function') {
        const url = filUrl(m[1].toLowerCase());
        if (url) {
          return '<img class="mdbillede" src="' + esc(url) + '" alt="' + alt + '" loading="lazy">';
        }
      }
      return '<span class="mdbillede-maerkat">' + (alt || 'image') + '</span>';
    }
  }

  return { render };
}));

/* ---- shared/parse.js ---- */
/* doda - faelles parser for genvejssyntaks og dansk datosprog.
 *
 * Denne fil koeres BEGGE steder: serveren require'r den, og build_rune.py
 * praeplacerer den i app.js. Det er med vilje - fangst fra webappen, fra en
 * iOS-genvej og fra MCP skal tolke praecis den samme tekst (handover §5.10).
 * Retter du noget her, gaelder det alle veje ind i appen.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.dodaParse = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Parseren er TOSPROGET. Interfacet er engelsk, saa engelsk er det primaere
     sprog - men de danske ord bliver ved med at virke, sa gammel vane og
     aeldre fangster ikke pludselig fejler. Det koster kun opslag i tabellerne.
     Se DESIGN.md §3. */

  const UGEDAGE = {
    monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
    mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6, sun: 7,
    mandag: 1, tirsdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lørdag: 6, lordag: 6, søndag: 7, sondag: 7,
    man: 1, tir: 2, ons: 3, tor: 4, fre: 5, lør: 6, lor: 6, søn: 7, son: 7,
  };

  const MAANEDER = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
    januar: 1, februar: 2, marts: 3, maj: 5, juni: 6, juli: 7, oktober: 10,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8,
    sep: 9, sept: 9, oct: 10, okt: 10, nov: 11, dec: 12,
  };

  const TALORD = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
    nine: 9, ten: 10, eleven: 11, twelve: 12, a: 1, an: 1,
    en: 1, et: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, syv: 7, otte: 8, ni: 9, ti: 10,
    elleve: 11, tolv: 12, anden: 2, andet: 2, tredje: 3, fjerde: 4, femte: 5,
  };

  /* ------------------------------------------------------------ datoer */

  // Datoer regnes i LOKAL tid og gemmes som YYYY-MM-DD. Aldrig som
  // UTC-tidsstempel - ellers driver "hver mandag kl. 8" hen over
  // sommertidsskiftet (DESIGN.md §4).
  function fmtDato(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dag = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dag}`;
  }

  function isoUgedag(d) {
    const n = d.getDay();
    return n === 0 ? 7 : n;
  }

  function plusDage(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function plusMaaneder(d, n) {
    const maal = new Date(d.getFullYear(), d.getMonth() + n, 1);
    // Klem dagen ned, saa 31. januar + 1 maaned bliver 28./29. februar
    // og ikke smutter over i marts.
    const sidste = new Date(maal.getFullYear(), maal.getMonth() + 1, 0).getDate();
    return new Date(maal.getFullYear(), maal.getMonth(), Math.min(d.getDate(), sidste));
  }

  function sidsteIMaaned(d) {
    return new Date(d.getFullYear(), d.getMonth() + 1, 0);
  }

  function tal(ord) {
    if (/^\d+$/.test(ord)) return parseInt(ord, 10);
    return TALORD[ord] || null;
  }

  function findKlokkeslaet(tekst) {
    // "at 8", "at 8pm", "kl 8", "kl. 8.30", eller et bart "14:30".
    let m = tekst.match(/\b(?:at|kl\.?)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)?\b/i);
    if (!m) m = tekst.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/);
    /*
     * Et bart tal med PUNKTUM er en DATO - aldrig et klokkeslaet.
     *
     * `3.10` er dansk for den 3. oktober, og det er den betydning, der
     * gaelder. v48 proevede at lade konteksten afgoere det (»staar der noget
     * andet i frasen, er tallet et klokkeslaet«), saa `!i dag 3.10` blev
     * kl. 03:10. Andreas valgte det fra igen 22-08-2026: én notation skal
     * betyde ét, og et gaet er vaerre end et krav.
     *
     * Skal punktummet vaere et klokkeslaet, skriver man `kl` foran -
     * `kl 3.10` - og dét fanger den foerste regex ovenfor. Kolon er stadig
     * entydigt og virker uden noget foran: `3:10`.
     */
    if (!m) return { tid: null, rest: tekst };
    let t = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const suffiks = (m[3] || '').toLowerCase();
    if (suffiks === 'pm' && t < 12) t += 12;
    if (suffiks === 'am' && t === 12) t = 0;
    if (t > 23 || min > 59) return { tid: null, rest: tekst };
    return {
      tid: `${String(t).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
      rest: (tekst.slice(0, m.index) + ' ' + tekst.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(),
    };
  }

  /**
   * »I dag« som en KALENDERDAG ved lokal midnat - uanset hvordan den kom ind.
   *
   * En dato som tekst (»2026-09-21«) laeses af `new Date()` som UTC-midnat, og
   * i enhver tidszone vest for UTC er det den 20. om aftenen lokalt. Serveren
   * kalder `tolkGentagelse` med netop den form (`iDag()`), saa en »fra
   * fuldfoerelse«-regel afsluttet den 21. fik `monthday: 20`, og naeste
   * forekomst landede den 20-10 - praecis den fejl, Andreas beskrev
   * (14-09-2026). doda tvinger Europe/Copenhagen, saa den ramte ikke i drift,
   * men en panel-variabel ville vaere nok til at vaekke den.
   *
   * ÉN hjaelper, fordi den samme to-linjers konstruktion stod BAADE her og i
   * `tolkGentagelse`. Var kun den ene rettet, havde »!tomorrow« og »!every!
   * month« regnet »i dag« forskelligt.
   */
  function somTidspunkt(nu) {
    if (typeof nu === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nu)) {
      return new Date(Number(nu.slice(0, 4)), Number(nu.slice(5, 7)) - 1, Number(nu.slice(8, 10)));
    }
    return nu ? new Date(nu) : new Date();
  }

  /*
   * To hjaelpere, ikke én. »!om 3 timer« regner i ABSOLUT tid ud fra det
   * praecise tidspunkt (se `timer`-grenen i tolkDato), mens »i dag« er en
   * kalenderdag uden klokkeslaet. Den foerste udgave af rettelsen havde kun
   * `somDag`, og `const base` forsvandt fra tolkDato, mens linjen, der regner
   * timerne, stadig brugte den - fire proever blev roede (samme fejl som v60:
   * en erstatning slugte en erklaering, mens brugen blev staaende).
   */
  function somDag(nu) {
    const base = somTidspunkt(nu);
    return new Date(base.getFullYear(), base.getMonth(), base.getDate());
  }

  /**
   * Tolker en dansk datofrase. Returnerer {dato, tid} eller null.
   * Omfanget er bevidst lille - se DESIGN.md §3. Kan en frase ikke tolkes,
   * skal fangsten stadig lykkes; det er kaldsstedets ansvar.
   */
  function tolkDato(frase, nu) {
    const base = somTidspunkt(nu);   // med klokkeslaet - timer regnes i absolut tid
    const iDag = somDag(nu);

    const k = findKlokkeslaet(String(frase || ''));
    const tid = k.tid;
    let t = k.rest.toLowerCase().trim().replace(/\.$/, '');
    if (!t) return tid ? { dato: fmtDato(iDag), tid } : null;

    const svar = (d) => ({ dato: fmtDato(d), tid });

    if (/^(today|i\s?dag)$/.test(t)) return svar(iDag);
    if (/^(tomorrow|tmr|i\s?morgen)$/.test(t)) return svar(plusDage(iDag, 1));
    if (/^(day\s+after\s+tomorrow|(i\s?)?overmorgen)$/.test(t)) return svar(plusDage(iDag, 2));
    if (/^(yesterday|i\s?går)$/.test(t)) return svar(plusDage(iDag, -1));

    if (/^next\s+week$|^næste\s+uge$/.test(t)) return svar(plusDage(iDag, 7));
    if (/^next\s+month$|^næste\s+måned$/.test(t)) return svar(plusMaaneder(iDag, 1));
    if (/^(end\s+of\s+(the\s+)?month|ultimo|sidste\s+dag\s+i)\s*(måneden|denne\s+måned)?$/.test(t)) {
      return svar(sidsteIMaaned(iDag));
    }
    if (/^(start\s+of\s+next\s+month|primo)\s*(måneden|næste\s+måned)?$/.test(t)) {
      const n = plusMaaneder(iDag, 1);
      return svar(new Date(n.getFullYear(), n.getMonth(), 1));
    }
    if (/^(the\s+)?weekend(en)?$/.test(t)) {
      const diff = (6 - isoUgedag(iDag) + 7) % 7;
      return svar(plusDage(iDag, diff === 0 ? 7 : diff));
    }

    // "in 3 days", "in two weeks", "om 3 dage", "om en måned",
    // "om 3 timer", "in 90 minutes"
    let m = t.match(/^(?:in|om)\s+(\S+)\s+(hour|hours|minute|minutes|time|timer|minut|minutter|day|days|week|weeks|month|months|year|years|dag|dage|uge|uger|måned|måneder|år)$/);
    if (m) {
      const n = tal(m[1]);
      if (n === null) return null;
      /*
       * Timer og minutter er den eneste form, der ogsaa saetter et
       * KLOKKESLAET - "om 3 timer" uden et tidspunkt er ingenting.
       *
       * Og den eneste, der regnes i absolut tid. Alle andre former regner paa
       * (aar, maaned, dag), fordi "om 3 dage" er tre KALENDERDAGE hen over et
       * sommertidsskifte. "Om 3 timer" er tre FAKTISKE timer - dét er hele
       * forskellen, og derfor maa den ikke gaa gennem plusDage().
       *
       * Et klokkeslaet, brugeren selv har skrevet, vinder: "om 2 timer kl 15"
       * er modstridende, og dét, der staar med rene ord, er det sikreste gaet.
       */
      if (/^(hour|time|minute|minut)/.test(m[2])) {
        const minutter = /^(hour|time)/.test(m[2]) ? n * 60 : n;
        const d = new Date(base.getTime() + minutter * 60000);
        return {
          dato: fmtDato(new Date(d.getFullYear(), d.getMonth(), d.getDate())),
          tid: tid || `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
        };
      }
      if (/^(day|dag)/.test(m[2])) return svar(plusDage(iDag, n));
      if (/^(week|uge)/.test(m[2])) return svar(plusDage(iDag, n * 7));
      if (/^(month|måned)/.test(m[2])) return svar(plusMaaneder(iDag, n));
      return svar(plusMaaneder(iDag, n * 12));
    }

    // Ugedag. "monday" = naeste forekomst, i dag hvis i dag er mandag.
    // "next monday" = altid en uge senere end det. Reglen er et valg,
    // ikke en sandhed - den staar dokumenteret i DESIGN.md §3.
    m = t.match(/^(on\s+|this\s+|next\s+|på\s+|næste\s+|nu\s+på\s+)?([a-zæøå]+)$/);
    if (m && UGEDAGE[m[2]]) {
      const maal = UGEDAGE[m[2]];
      let diff = (maal - isoUgedag(iDag) + 7) % 7;
      if (/next|næste/.test(m[1] || '')) diff += 7;
      return svar(plusDage(iDag, diff));
    }

    // 3/9, 3/9-2027, 3/9/2027, 03.09.2027
    m = t.match(/^(\d{1,2})[/.](\d{1,2})(?:[-/.](\d{2,4}))?$/);
    if (m) {
      const dag = parseInt(m[1], 10);
      const maaned = parseInt(m[2], 10);
      if (dag < 1 || dag > 31 || maaned < 1 || maaned > 12) return null;
      let aar = m[3] ? parseInt(m[3], 10) : iDag.getFullYear();
      if (aar < 100) aar += 2000;
      const d = new Date(aar, maaned - 1, dag);
      if (d.getMonth() !== maaned - 1) return null; // fx 31/2
      // Uden aarstal: en dato der allerede er passeret, menes naeste aar.
      if (!m[3] && d < iDag) return svar(new Date(aar + 1, maaned - 1, dag));
      return svar(d);
    }

    // Maanedsnavn i begge ordstillinger: "3 sep" / "3. september" (dansk vane)
    // og "sep 3" / "december 24" (engelsk vane).
    let dag = null;
    let maanedsnavn = null;
    m = t.match(/^(\d{1,2})\.?\s+([a-zæøå]+)\.?(?:,?\s+(\d{4}))?$/);
    if (m) { dag = parseInt(m[1], 10); maanedsnavn = m[2]; }
    else {
      m = t.match(/^([a-zæøå]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\.?(?:,?\s+(\d{4}))?$/);
      if (m) { dag = parseInt(m[2], 10); maanedsnavn = m[1]; }
    }
    if (m && MAANEDER[maanedsnavn]) {
      const maaned = MAANEDER[maanedsnavn];
      const aar = m[3] ? parseInt(m[3], 10) : iDag.getFullYear();
      const d = new Date(aar, maaned - 1, dag);
      if (d.getMonth() !== maaned - 1) return null;
      if (!m[3] && d < iDag) return svar(new Date(aar + 1, maaned - 1, dag));
      return svar(d);
    }

    return null;
  }

  /* ------------------------------------------------------- gentagelser */

  // F1 genkender kun at der ER tale om en gentagelse, sa chippen kan sige det
  // aerligt. Selve grammatikken og motoren bygges i F4.
  function erGentagelse(frase) {
    const t = String(frase || '').trim();
    return /^(every|hvert?)\s*!?\s*\S/i.test(t) || BARE_FORMER.test(t);
  }

  /**
   * Tolker en gentagelsesfrase til en regel.
   *
   * Syntaksen er Todoists (Andreas' valg): et `!` lige efter "every"/"hver"
   * betyder **fra fuldfoerelse** - naeste forekomst opstar foerst, nar den
   * forrige er markeret udfoert. Uden `!` er det en **fast plan**, der
   * forfalder pa sin dato, uanset om den forrige blev lavet.
   *
   * @returns regel-objekt eller null
   */
  // "last workday of the month" er en gentagelse i sig selv - den giver ingen
  // mening som engangsdato, og Todoist tillader den uden "every". Formerne
  // star ÉT sted, sa erGentagelse() og tolkGentagelse() ikke kan komme i utakt.
  const BARE_FORMER = /^(last|first|sidste|første|foerste)\s+(day|dag|workday|weekday|hverdag)\s+(of the|i)\s+(month|måneden|maaneden)$/i;

  function tolkGentagelse(frase, nu) {
    const raa = String(frase || '').trim();
    const m = raa.match(/^(every|hvert?)\s*(!?)\s*(.*)$/i);
    // Uden "every" accepteres kun de bare former - ellers ville "monday"
    // blive laest som en ugentlig gentagelse i stedet for en dato.
    if (!m && !BARE_FORMER.test(raa)) return null;

    const iDag = somDag(nu);
    const mode = m && m[2] === '!' ? 'completion' : 'schedule';

    const k = findKlokkeslaet(m ? m[3] : raa);
    const tid = k.tid;
    let t = k.rest.toLowerCase().trim().replace(/\s+/g, ' ');
    if (!t) return null;

    const regel = {
      mode, freq: null, interval: 1, weekdays: null, monthday: null,
      month: null, day: null, time: tid, text: raa, anchor: fmtDato(iDag),
    };

    // "other"/"anden" = hver anden. Ordenstal skrives ogsaa som "2." og "2nd".
    t = t.replace(/^(other|anden|andet)\s+/, '2 ');

    // "15th of the month" SKAL afgoeres foer intervallet trakkes ud - ellers
    // laeses tallet som "hver 15." noget, og dag-i-maaneden forsvinder.
    const dagIMaaned = t.match(/^(?:the\s+|den\s+)?(\d{1,2})[.]?(?:st|nd|rd|th)?\s+(?:of the month|i måneden|i maaneden)$/);
    if (dagIMaaned) {
      const dag = parseInt(dagIMaaned[1], 10);
      if (dag < 1 || dag > 31) return null;
      return Object.assign(regel, { freq: 'month', monthday: dag });
    }

    const antal = t.match(/^(\d+)[.]?(?:st|nd|rd|th)?\s+(.*)$/);
    if (antal) { regel.interval = Math.min(Math.max(parseInt(antal[1], 10), 1), 999); t = antal[2]; }

    // Maanedens sidste/foerste (hver)dag - staar uden "every" i praksis,
    // men vi tillader begge dele.
    if (/^(last|sidste) (workday|weekday|hverdag) (of the |i )?(month|måneden|maaneden)$/.test(t)) {
      return Object.assign(regel, { freq: 'month', monthday: 'lastworkday' });
    }
    if (/^(first|første|foerste) (workday|weekday|hverdag) (of the |i )?(month|måneden|maaneden)$/.test(t)) {
      return Object.assign(regel, { freq: 'month', monthday: 'firstworkday' });
    }
    if (/^(last|sidste) (day|dag) (of the |i )?(month|måneden|maaneden)$/.test(t)) {
      return Object.assign(regel, { freq: 'month', monthday: 'last' });
    }

    // Ugedagsliste: "monday", "mon, thu", "mandag og torsdag"
    const stykker = t.split(/\s*(?:,|\band\b|\bog\b)\s*/).filter(Boolean);
    if (stykker.length && stykker.every((s) => UGEDAGE[s])) {
      const dage = [...new Set(stykker.map((s) => UGEDAGE[s]))].sort((a, b) => a - b);
      return Object.assign(regel, { freq: 'week', weekdays: dage });
    }
    if (/^(weekday|workday|hverdag)e?r?$/.test(t)) {
      return Object.assign(regel, { freq: 'week', weekdays: [1, 2, 3, 4, 5] });
    }
    if (/^(weekend|weekenden)$/.test(t)) {
      return Object.assign(regel, { freq: 'week', weekdays: [6, 7] });
    }

    // "month on the 3rd", "måned den 3.", "3rd of the month", "den 3. i måneden"
    let md = t.match(/^(?:month|måned|maaned)s?\s*(?:on the|den|d\.)\s*(\d{1,2})[.]?(?:st|nd|rd|th)?$/);
    if (!md) md = t.match(/^(?:the\s+|den\s+)?(\d{1,2})[.]?(?:st|nd|rd|th)?\s+(?:of the month|i måneden|i maaneden)$/);
    if (md) {
      const dag = parseInt(md[1], 10);
      if (dag < 1 || dag > 31) return null;
      return Object.assign(regel, { freq: 'month', monthday: dag });
    }

    // "year on 24/12", "år 24/12", "year on december 24"
    const aarlig = t.match(/^(?:year|år|aar)s?\s*(?:on|den|d\.)?\s*(.+)$/);
    if (aarlig) {
      // Foerst rent dag/maaned. tolkDato ville afvise "29/2" i et ikke-skudaar,
      // men for en AARLIG regel er aarstallet uden betydning.
      const dm = aarlig[1].trim().match(/^(\d{1,2})[/.](\d{1,2})$/);
      if (dm) {
        const dd = parseInt(dm[1], 10);
        const mm = parseInt(dm[2], 10);
        if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
        return Object.assign(regel, { freq: 'year', month: mm, day: dd });
      }
      const d = tolkDato(aarlig[1], iDag);
      if (!d) return null;
      const [, m2, d2] = d.dato.split('-').map(Number);
      return Object.assign(regel, { freq: 'year', month: m2, day: d2 });
    }

    if (/^(day|days|dag|dage)$/.test(t)) return Object.assign(regel, { freq: 'day' });
    if (/^(week|weeks|uge|uger)$/.test(t)) {
      // "hver 2. uge" uden ugedag: samme ugedag som i dag.
      return Object.assign(regel, { freq: 'week', weekdays: [isoUgedag(iDag)] });
    }
    if (/^(month|months|måned|måneder|maaned|maaneder)$/.test(t)) {
      return Object.assign(regel, { freq: 'month', monthday: iDag.getDate() });
    }
    if (/^(year|years|år|aar)$/.test(t)) {
      return Object.assign(regel, { freq: 'year', month: iDag.getMonth() + 1, day: iDag.getDate() });
    }

    return null;
  }

  /* ---------------------------------------------------------- motoren */

  function sidsteHverdag(aar, maaned0) {
    const d = new Date(aar, maaned0 + 1, 0);
    while (isoUgedag(d) > 5) d.setDate(d.getDate() - 1);
    return d;
  }

  function foersteHverdag(aar, maaned0) {
    const d = new Date(aar, maaned0, 1);
    while (isoUgedag(d) > 5) d.setDate(d.getDate() + 1);
    return d;
  }

  /** Mandagen i den uge, datoen ligger i. Bruges som fast maalepunkt. */
  function ugeStart(d) {
    return plusDage(d, -(isoUgedag(d) - 1));
  }

  /**
   * Naeste forekomst STRENGT efter `fra`.
   *
   * Al regning sker pa (ar, maned, dag) i lokal tid - aldrig pa
   * millisekunder. Det er dét, der gor, at "hver mandag kl. 8" ikke driver
   * en time hen over sommertidsskiftet (handover §5.6).
   */
  function naesteForekomst(regel, fra) {
    if (!regel || !regel.freq) return null;
    const [fy, fm, fd] = String(fra).split('-').map(Number);
    const efter = new Date(fy, fm - 1, fd);
    const interval = Math.max(regel.interval || 1, 1);

    if (regel.freq === 'day') return fmtDato(plusDage(efter, interval));

    if (regel.freq === 'week') {
      const dage = (regel.weekdays && regel.weekdays.length) ? regel.weekdays : [isoUgedag(efter)];
      const ankerUge = ugeStart(regel.anchor
        ? new Date(...regel.anchor.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))))
        : efter);
      // Gennemloeb dag for dag. Loftet er interval uger + 7 dage, sa selv
      // "hver 52. uge" finder sit svar uden at kunne loebe loebsk.
      for (let i = 1; i <= interval * 7 + 7; i++) {
        const k = plusDage(efter, i);
        if (!dage.includes(isoUgedag(k))) continue;
        const uger = Math.round((ugeStart(k) - ankerUge) / (7 * 86400000));
        if (((uger % interval) + interval) % interval === 0) return fmtDato(k);
      }
      return null;
    }

    if (regel.freq === 'month') {
      // Start i INDEVAERENDE maaned: "hver maaned den 20." set fra den 13.
      // forfalder den 20. i denne maaned, ikke foerst i den naeste.
      for (let i = 0; i <= interval * 2 + 24; i++) {
        const p = new Date(efter.getFullYear(), efter.getMonth() + i, 1);
        // Kun hver interval'te maaned taeller.
        const maanederFra = (p.getFullYear() - efter.getFullYear()) * 12 + (p.getMonth() - efter.getMonth());
        if (maanederFra % interval !== 0) continue;
        let k;
        if (regel.monthday === 'last') k = new Date(p.getFullYear(), p.getMonth() + 1, 0);
        else if (regel.monthday === 'lastworkday') k = sidsteHverdag(p.getFullYear(), p.getMonth());
        else if (regel.monthday === 'firstworkday') k = foersteHverdag(p.getFullYear(), p.getMonth());
        else {
          const sidste = new Date(p.getFullYear(), p.getMonth() + 1, 0).getDate();
          // Den 31. i en maaned med 30 dage klemmes ned til den sidste -
          // aldrig ud i den naeste maaned.
          k = new Date(p.getFullYear(), p.getMonth(), Math.min(regel.monthday || 1, sidste));
        }
        if (k > efter) return fmtDato(k);
      }
      return null;
    }

    if (regel.freq === 'year') {
      for (let i = 0; i <= interval + 1; i++) {
        const aar = efter.getFullYear() + i;
        if ((aar - efter.getFullYear()) % interval !== 0) continue;
        const sidste = new Date(aar, regel.month, 0).getDate();
        const k = new Date(aar, regel.month - 1, Math.min(regel.day, sidste));
        if (k > efter) return fmtDato(k);
      }
      return null;
    }
    return null;
  }

  /** 1st, 2nd, 3rd, 4th … 11th-13th er undtagelserne. Interfacet er engelsk. */
  function ordenstal(n) {
    const r10 = n % 10;
    const r100 = n % 100;
    if (r10 === 1 && r100 !== 11) return `${n}st`;
    if (r10 === 2 && r100 !== 12) return `${n}nd`;
    if (r10 === 3 && r100 !== 13) return `${n}rd`;
    return `${n}th`;
  }

  /** Menneskelig beskrivelse af en regel - den, brugeren ser i chippen. */
  function beskrivGentagelse(regel) {
    if (!regel || !regel.freq) return '';
    const NAVNE = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const n = regel.interval > 1 ? `every ${regel.interval} ` : 'every ';
    let s;
    if (regel.freq === 'day') s = `${n}${regel.interval > 1 ? 'days' : 'day'}`;
    else if (regel.freq === 'week') {
      const d = (regel.weekdays || []).map((x) => NAVNE[x]);
      const alle = (regel.weekdays || []).join(',');
      if (alle === '1,2,3,4,5') s = 'every weekday';
      else if (alle === '6,7') s = 'every weekend';
      else s = `${n}${regel.interval > 1 ? 'weeks on ' : ''}${d.join(' and ')}`;
    } else if (regel.freq === 'month') {
      if (regel.monthday === 'last') s = `${n}${regel.interval > 1 ? 'months, ' : ''}last day of the month`;
      else if (regel.monthday === 'lastworkday') s = `${n}${regel.interval > 1 ? 'months, ' : ''}last workday of the month`;
      else if (regel.monthday === 'firstworkday') s = `${n}${regel.interval > 1 ? 'months, ' : ''}first workday of the month`;
      else s = `${n}${regel.interval > 1 ? 'months ' : 'month '}on the ${ordenstal(regel.monthday)}`;
    } else {
      s = `${n}${regel.interval > 1 ? 'years ' : 'year '}on ${regel.day}/${regel.month}`;
    }
    if (regel.time) s += ` at ${regel.time}`;
    return s + (regel.mode === 'completion' ? ' · from completion' : ' · fixed schedule');
  }

  /* ------------------------------------------------------------ fangst */

  // BADE @ og / peger pa et projekt. Paletten laerer brugeren "/ projects" i
  // legenden, og saa skal / ogsaa virke midt i en saetning - ellers lover
  // interfacet noget, parseren ikke holder.
  //
  // Det er ufarligt, fordi en markoer SKAL have mellemrum eller start foran
  // sig: "https://dr.dk/nyheder", "3/9" og "and/or" har alle et tegn foer
  // skraastregen og roeres derfor ikke.
  // `:` er omraadet. Den er ufarlig af samme grund som de andre: en markoer
  // SKAL have mellemrum eller start foran sig, saa "12:30", "Moede: husk" og
  // "https://x.dk" har alle et tegn foer kolonet og roeres ikke.
  const MARKOERER = '#@!~/:>';

  /*
   * `>next`, `>waiting`, `>someday`, `>inbox` - stadiet, opgaven skal starte i.
   *
   * Foer kunne kun SKAERMEN bestemme det (fanger man fra Waiting For, lander
   * den dér). Det hjalp ikke den, der fanger fra kommandobaren eller udefra
   * (Andreas, 26-08-2026).
   *
   * `>` er valgt, fordi det peger: »læg den herhen«. Det staar aldrig i almindelig
   * dansk tekst uden mellemrum bagved, og markoerer skal klaebe til deres vaerdi.
   */
  const STADIER = {
    next: 'next', n: 'next',
    waiting: 'waiting', w: 'waiting', venter: 'waiting',
    someday: 'someday', s: 'someday', maaske: 'someday',
    inbox: 'inbox', i: 'inbox',
  };

  /**
   * Tolker en fangst-tekst til felter.
   *
   * @param {string} raa      teksten, fx "+ ring til lægen #telefon !i morgen"
   * @param {object} [opts]   {now: Date|number} til testbarhed
   * @returns {{kind, title, note, contexts, project, due, defer, recurrenceText, warnings}}
   */
  function tolkFangst(raa, opts) {
    opts = opts || {};
    const ud = {
      kind: 'task', title: '', note: '',
      contexts: [], project: null, area: null,
      due: null, defer: null, status: null,
      // `%` - start uret i tovo med det samme. Et flag, ikke et felt.
      startTimer: false,
      recurrenceText: null, warnings: [],
    };

    let tekst = String(raa == null ? '' : raa).replace(/\r\n/g, '\n');

    // Beskrivelse: alt efter foerste linjeskift, ellers efter foerste " // ".
    // Mellemrummene omkring // er vigtige - ellers spises "https://".
    const nl = tekst.indexOf('\n');
    if (nl >= 0) {
      ud.note = tekst.slice(nl + 1).trim();
      tekst = tekst.slice(0, nl);
    } else {
      const sep = tekst.indexOf(' // ');
      if (sep >= 0) {
        ud.note = tekst.slice(sep + 4).trim();
        tekst = tekst.slice(0, sep);
      }
    }

    /*
     * `%` = start uret paa den, saa snart den er oprettet (F10, fase 2).
     *
     * Den staar UDEN FOR markoer-loekken, fordi den ikke har en vaerdi efter
     * sig: den er et flag, ikke et felt. Derfor kraeves der ogsaa mellemrum
     * eller linjeslut EFTER tegnet - saa »100% faerdig« og »5%rabat« er
     * almindelig tekst og ikke en timer, der gaar i gang.
     *
     * Tegnet er tovos. Det er MENINGEN at det er det samme: skriver man `%`
     * i den ene app, skal det betyde det samme i den anden - ellers er der
     * to syntakser at huske for én handling. Koden her er porteret ordret
     * fra tovos `parse.js`; retter du den ene, saa ret den anden.
     *
     * `/` kunne ikke bruges: den er projektmarkoer i forvejen.
     */
    const timerFlag = tekst.match(/(^|\s)%(?=\s|$)/);
    if (timerFlag) {
      ud.startTimer = true;
      tekst = tekst.replace(/(^|\s)%(?=\s|$)/, '$1');
    }

    // Type-praefiks.
    let m = tekst.match(/^\s*([+*])\s*/);
    if (m) {
      ud.kind = m[1] === '*' ? 'note' : 'task';
      tekst = tekst.slice(m[0].length);
    }

    // Find markoerer, der star ved start eller efter mellemrum. Guarden er
    // det, der redder "navn@eksempel.dk" og "https://x.dk/#top" fra at blive
    // laest som projekt og kontekst.
    const fundne = [];
    const re = new RegExp(`(^|\\s)([${MARKOERER}])`, 'g');
    let fund;
    while ((fund = re.exec(tekst)) !== null) {
      fundne.push({ pos: fund.index + fund[1].length, tegn: fund[2] });
      re.lastIndex = fund.index + fund[0].length;
    }

    const spis = [];
    for (let i = 0; i < fundne.length; i++) {
      const her = fundne[i];
      const slut = i + 1 < fundne.length ? fundne[i + 1].pos : tekst.length;
      const raat = tekst.slice(her.pos + 1, slut);

      /*
       * Omraadet kraever mellemrum PAA BEGGE SIDER: `test : Privat`.
       *
       * De andre markoerer klaeber til deres vaerdi (`#hjem`, `@Doda`), men
       * kolon er et almindeligt tegn i skreven tekst - »Moede: husk kaffe«,
       * »forhold 3:1«, »12:30«. Mellemrum foran redder de fleste; kravet om
       * mellemrum BAGVED goer resten, saa et kolon midt i en saetning aldrig
       * kan blive til et omraade, man ikke bad om. Andreas' valg 23-08-2026.
       */
      if (her.tegn === ':') {
        const m2 = raat.match(/^\s+("([^"]*)"|[\p{L}\p{N}_-]+)/u);
        if (!m2) continue;
        const vaerdi2 = (m2[2] !== undefined ? m2[2] : m2[1]).trim();
        if (!vaerdi2) continue;
        ud.area = vaerdi2;
        spis.push([her.pos, her.pos + 1 + m2[0].length]);
        continue;
      }

      if (her.tegn === '>') {
        // Ét ord, klaebende - som # og @. Et ukendt ord er ikke et stadie, og
        // saa bliver `>` staaende som tekst i stedet for at forsvinde tavst.
        const ord = raat.match(/^[\p{L}]+/u);
        if (!ord) continue;
        const stadie = STADIER[ord[0].toLowerCase()];
        if (!stadie) {
          ud.warnings.push(`Did not understand ">${ord[0]}".`);
          continue;
        }
        ud.status = stadie;
        spis.push([her.pos, her.pos + 1 + ord[0].length]);
        continue;
      }

      if (her.tegn === '#' || her.tegn === '@' || her.tegn === '/') {
        // Kontekst og projekt er ÉT ord, og det skal klaebe DIREKTE til
        // markoeren - medmindre projektet er sat i anfoerselstegn:
        // @"Sommerhus i Rørvig".
        //
        // Ingen trim her. "kurset i C # og F" er almindelig tekst, ikke
        // konteksten "og"; og trimmer man foerst og maaler laengden bagefter,
        // rammer fjernelsen ved siden af og spiser tegn ud af titlen.
        let vaerdi;
        let laengde;
        const citat = raat.match(/^"([^"]*)"/);
        if (citat) { vaerdi = citat[1].trim(); laengde = citat[0].length; }
        else {
          const ord = raat.match(/^[\p{L}\p{N}_-]+/u);
          vaerdi = ord ? ord[0] : '';
          laengde = vaerdi.length;
        }
        if (!vaerdi) continue;
        if (her.tegn === '#') { if (!ud.contexts.includes(vaerdi)) ud.contexts.push(vaerdi); }
        else ud.project = vaerdi;      // bade @ og /
        spis.push([her.pos, her.pos + 1 + laengde]);
        continue;
      }

      // ! og ~ tager hele frasen frem til naeste markoer, og der ma gerne
      // sta et mellemrum efter markoeren: bade "!i morgen" og "! i morgen".
      const vaerdi = raat.trim();
      if (!vaerdi) continue;
      if (her.tegn === '!') {
        if (erGentagelse(vaerdi)) {
          ud.recurrenceText = vaerdi;
          ud.warnings.push('gentagelse');
        } else {
          const d = tolkDato(vaerdi, opts.now);
          if (d) ud.due = d;
          else ud.warnings.push(`forstod ikke datoen "${vaerdi}"`);
        }
      } else {
        const d = tolkDato(vaerdi, opts.now);
        if (d) ud.defer = d.dato;
        else ud.warnings.push(`forstod ikke datoen "${vaerdi}"`);
      }
      spis.push([her.pos, slut]);
    }

    // Fjern de spiste stykker bagfra, sa indeksene holder.
    spis.sort((a, b) => b[0] - a[0]);
    for (const [fra, til] of spis) tekst = tekst.slice(0, fra) + tekst.slice(til);

    ud.title = tekst.replace(/\s+/g, ' ').trim();
    return ud;
  }

  /**
   * Fjerner PRAECIS én markoer med en kendt vaerdi fra en tekst.
   *
   * Bruges naar en titel, der ALLEREDE findes, redigeres: dér ma kun det,
   * der faktisk kunne tolkes, forsvinde. tolkFangst spiser fx `!vigtigt` og
   * noejes med en advarsel - fint i paletten, hvor chippen ses med det samme,
   * men tavst datatab i en titel, man retter.
   *
   * @param {string} tegn  Ét eller flere markoer-tegn, fx '#' eller '@/'.
   */
  function fjernMarkoer(tekst, tegn, vaerdi) {
    if (!tekst || !vaerdi) return tekst;
    const undslip = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Vaerdier med mellemrum staar i anfoerselstegn: /"Sommerhus i Rørvig".
    const v = `(?:"${undslip(vaerdi)}"|${undslip(vaerdi)})`;
    // Samme regel som i tolkFangst: en markoer skal have linjestart eller et
    // mellemrum foran sig, ellers er navn@eksempel.dk et projekt.
    const re = new RegExp(`(^|\\s)[${undslip(tegn)}]${v}(?=\\s|$)`, 'i');
    return tekst.replace(re, '$1').replace(/\s{2,}/g, ' ').trim();
  }

  /*
   * Brugernavnet VIST med stort begyndelsesbogstav.
   *
   * Bor her og ikke i frontenden, fordi ogsaa SERVEREN tegner sider, hvor
   * navnet staar - samtykkesiden til en connector. Stod reglen kun ét sted,
   * ville den ene flade sige »Andreas« og den anden »andreas« om samme konto.
   *
   * Selve navnet roeres aldrig: det er det, man logger ind med, og noeglen i
   * databasen. Funktionen maa KUN bruges, hvor der tegnes - aldrig hvor der
   * sendes eller sammenlignes. Kun foerste tegn: »anna-lise« skal ikke blive
   * til noget, ejeren ikke selv har skrevet.
   */
  const visNavn = (n) => String(n == null ? '' : n).replace(/^./, (c) => c.toUpperCase());

  return {
    tolkFangst,
    fjernMarkoer,
    tolkDato,
    tolkGentagelse,
    naesteForekomst,
    beskrivGentagelse,
    erGentagelse,
    fmtDato,
    isoUgedag,
    plusDage,
    plusMaaneder,
    sidsteIMaaned,
    UGEDAGE,
    MAANEDER,
    visNavn,
  };
}));

/* ---- shared/todoist.js ---- */
/* doda - laeser Todoists CSV-eksport.
 *
 * Todoist eksporterer ét projekt pr. fil ("Projektnavn.csv") med kolonnerne
 * TYPE, CONTENT, DESCRIPTION, PRIORITY, INDENT, AUTHOR, RESPONSIBLE, DATE, …
 *
 * VIGTIGST: begreberne er BYTTET OM mellem de to apps.
 *   Todoist  @label   = en maerkat        -> doda  #kontekst
 *   Todoist  #projekt = et projekt        -> doda  @projekt
 * Oversaettes det ikke, ender alle maerkater som projekter og omvendt.
 *
 * Filen er UMD-pakket som resten af app/shared/ - saa kan bade serveren og
 * browseren bruge den, og der findes kun ÉN forstaaelse af formatet.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.dodaTodoist = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** RFC 4180-agtig CSV: felter i anfoerselstegn kan indeholde komma og linjeskift. */
  function parseCsv(tekst) {
    const raekker = [];
    let felt = '';
    let raekke = [];
    let iCitat = false;
    const s = String(tekst || '').replace(/^﻿/, '');   // BOM fra Excel

    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (iCitat) {
        if (c === '"') {
          if (s[i + 1] === '"') { felt += '"'; i++; }        // "" = et rigtigt "
          else iCitat = false;
        } else felt += c;
        continue;
      }
      if (c === '"') { iCitat = true; continue; }
      if (c === ',') { raekke.push(felt); felt = ''; continue; }
      if (c === '\r') continue;
      if (c === '\n') { raekke.push(felt); raekker.push(raekke); raekke = []; felt = ''; continue; }
      felt += c;
    }
    if (felt || raekke.length) { raekke.push(felt); raekker.push(raekke); }
    return raekker.filter((r) => r.some((f) => f !== ''));
  }

  /**
   * Oversaetter én Todoist-CSV til doda-elementer.
   *
   * @param {string} csv      filens indhold
   * @param {string} filnavn  bruges som projektnavn ("Arbejde.csv" -> "Arbejde")
   * @returns {{project, items, skipped, warnings}}
   */
  function laesProjekt(csv, filnavn) {
    const raekker = parseCsv(csv);
    if (!raekker.length) return { project: null, items: [], skipped: 0, warnings: ['The file was empty.'] };

    const head = raekker[0].map((h) => h.trim().toUpperCase());
    const i = (navn) => head.indexOf(navn);
    if (i('TYPE') < 0 || i('CONTENT') < 0) {
      return { project: null, items: [], skipped: 0, warnings: ['This does not look like a Todoist CSV export.'] };
    }

    const projekt = String(filnavn || 'Todoist').replace(/\.csv$/i, '').trim() || 'Todoist';
    const ud = { project: projekt, items: [], skipped: 0, warnings: [] };
    let fladlagt = 0;

    for (const r of raekker.slice(1)) {
      const type = (r[i('TYPE')] || '').trim().toLowerCase();
      let indhold = (r[i('CONTENT')] || '').trim();
      if (!indhold) { ud.skipped++; continue; }

      // Sektionsoverskrifter og tomme skillelinjer er layout, ikke opgaver.
      if (type === 'section' || (!type && !indhold)) { ud.skipped++; continue; }

      const erNote = type === 'note';
      const beskrivelse = i('DESCRIPTION') >= 0 ? (r[i('DESCRIPTION')] || '').trim() : '';
      const dato = i('DATE') >= 0 ? (r[i('DATE')] || '').trim() : '';
      const indent = i('INDENT') >= 0 ? Number(r[i('INDENT')] || 1) : 1;
      if (indent > 1) fladlagt++;

      // Todoists markdown-links [tekst](url) er de samme som dodas - de
      // faar lov at staa. Men maerkaterne skal byttes om.
      const maerkater = [];
      indhold = indhold.replace(/(^|\s)@([\p{L}\p{N}_-]+)/gu, (helt, foer, navn) => {
        maerkater.push(navn);
        return foer;
      }).replace(/\s{2,}/g, ' ').trim();

      // Et "#" i Todoist peger pa et projekt - men projektet kender vi
      // allerede fra filnavnet, sa referencen fjernes hellere end at blive
      // til en forkert kontekst.
      indhold = indhold.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, '$1').replace(/\s{2,}/g, ' ').trim();
      if (!indhold) { ud.skipped++; continue; }

      ud.items.push({
        kind: erNote ? 'note' : 'task',
        title: indhold.slice(0, 500),
        note: beskrivelse.slice(0, 20000),
        contexts: maerkater,
        project: projekt,
        date: dato,
      });
    }

    if (fladlagt) {
      ud.warnings.push(`${fladlagt} subtask${fladlagt === 1 ? '' : 's'} flattened — doda has projects, not subtasks.`);
    }
    return ud;
  }

  /**
   * Bygger den fangst-linje, dodas egen parser forstaar.
   *
   * Dermed gaar Todoist-data gennem PRAECIS samme vej som alt andet: datoer,
   * gentagelser og kontekster tolkes af én parser, ikke to.
   */
  function somFangst(item) {
    const dele = [];
    if (item.kind === 'note') dele.push('*');
    dele.push(item.title);
    for (const c of item.contexts) dele.push(`#${c}`);
    if (item.project) dele.push(`@"${item.project.replace(/"/g, '')}"`);
    // Todoists "every day" og "17 Aug" laeses af dodas datotolkning som den er.
    if (item.date) dele.push(`!${item.date}`);
    let linje = dele.join(' ');
    if (item.note) linje += ` // ${item.note.replace(/\n/g, ' ')}`;
    return linje;
  }

  return { parseCsv, laesProjekt, somFangst };
}));

/* ---- p1_core.js ---- */
'use strict';
/* doda - kerne: opstart, tema, login, app-skal.
   Denne fil samles til public/app.js af build_rune.py. Redigér aldrig app.js.

   NB: interfacet er ENGELSK (Andreas' oenske - aeoea er besvaerligt at taste),
   men koden, kommentarerne og dokumenterne er dansk. */

const APP_VERSION = 114;

/* Mobilgraensen bor to steder: her og i style.css. Holdes de ikke i trit,
   folder menuknappen sidebaren sammen pa en iPad, hvor CSS'en tror den er
   overlay (RUNE-ERFARINGER §4). */
const SMAL_SKAERM = 900;
const smalSkaerm = () => window.matchMedia(`(max-width: ${SMAL_SKAERM}px)`).matches;

const state = {
  user: null,
  config: { appName: 'doda', needsSetup: false, secureContext: false },
  view: 'next',
  contexts: [],
  projects: [],
  areas: [],
  openProject: null,
  logProject: null,
  review: null,
  counts: {},
  today: '',
  // Next Actions kan filtreres paa FLERE kontekster paa én gang (v108):
  // tom = alle. Se `sideNext` i p3_lists.
  filterContexts: [],
  items: [],
  indlaeser: false,
  // Noter kan slaas fra (Settings). Bruger man Notion til reference, er
  // dodas noter ét sted for meget. Standard er TIL - en ny installation skal
  // ikke mangle noget, fordi ingen har taget stilling.
  notesEnabled: true,
  noteCount: 0,
  hideDone: false,
  appBadge: true,
  /*
   * tovo - soesterappen, hvor timerne bor (F10).
   *
   * `timer` er den KOERENDE tidtagning, som tovo kender den: {taskId,
   * startedAt, title, …} eller null. Den hentes i et kald for sig og aldrig
   * som en del af `/api/v1/state`: en rundtur til en fremmed server ved hver
   * optegning er den fejl, Sagu-broen allerede har betalt for.
   *
   * `taskId` er tovos id, ikke dodas. Det er `item.tovo_task_id`, der binder
   * de to sammen - og derfor kan en raekke kun vide, at DEN koerer, hvis
   * opgaven har vaeret startet mindst én gang.
   */
  tovo: { connected: false, timer: null, url: '', projects: [] },
};

/* ------------------------------------------------------------ hjaelpere */

// crypto.randomUUID() findes KUN i secure contexts. Panelet tilgas pa IP:port
// over http, hvor alt der opretter id'er ellers doer stille (RUNE-ERFARINGER §4).
function nyId() {
  if (window.crypto && crypto.randomUUID && window.isSecureContext) return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256 | 0;
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Brugernavnet vises med stort - reglen bor i shared/parse.js, fordi ogsaa
   SERVEREN tegner sider, hvor navnet staar (samtykkesiden til en connector).
   Stod den kun her, ville de to flader sige hvert sit om samme konto. */
const visNavn = (n) => (typeof dodaParse !== 'undefined'
  ? dodaParse.visNavn(n)
  : String(n == null ? '' : n).replace(/^./, (c) => c.toUpperCase()));

/**
 * Gor URL'er og [tekst](url) klikbare.
 *
 * Teksten escapes FOERST, sa alt indhold er ufarligt, og der matches derefter
 * kun pa http(s). Det er med vilje: javascript: og data: ma aldrig kunne slippe
 * igennem fra en import, et API-kald eller en MCP-klient (DESIGN.md §3).
 */
/**
 * Ramte klikket et link inde i en raekke?
 *
 * Siden v92 kan en TITEL indeholde et link (`linkify`). En raekke, der aabner
 * opgaven ved klik, maa derfor spoerge foerst - ellers gaar man to steder hen
 * paa én gang: linket aabner, OG opgaven aabner bagved.
 *
 * Det er en navngivet regel og ikke en `if` hvert sted, saa den kan findes
 * med et grep, naar der kommer en raekke mere. Den er med vilje IKKE en
 * delegeret lytter: den eneste maade at stoppe raekken paa fra `document`
 * ville vaere `stopPropagation()` i fangfasen, og saa ville den ogsaa stoppe
 * link-lytteren, som er den, der overhovedet aabner links i en app paa
 * hjemmeskaermen (§7k).
 */
function paaLink(e) {
  return !!(e && e.target && e.target.closest && e.target.closest('a[href]'));
}

function linkify(tekst) {
  let ud = esc(tekst);
  ud = ud.replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^)\s]{1,500})\)/g,
    (_, navn, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${navn}</a>`);
  ud = ud.replace(/(^|[\s(])(https?:\/\/[^\s<]{1,500})/g, (helt, foer, url) => {
    // Slutpunktum og lukkeparentes hoerer til saetningen, ikke til adressen.
    const hale = url.match(/[.,;:!?)]+$/);
    const ren = hale ? url.slice(0, -hale[0].length) : url;
    const vis = ren.replace(/^https?:\/\//, '').slice(0, 60);
    return `${foer}<a href="${ren}" target="_blank" rel="noopener noreferrer">${vis}</a>${hale ? hale[0] : ''}`;
  });
  return ud;
}

/*
 * Beskrivelsens foerste linjer til listerne - som i Todoist (Andreas,
 * 22-10-2026; to linjer fra 23-10-2026). Markdownens BLOKtegn (overskrift,
 * citat, punkt, afkrydsning) og fremhaevelser skraelles af, men links bevares,
 * saa linkify kan goere dem klikbare. Kodeblokke og billeder springes over: de
 * siger intet paa en linje. Linjerne samles med '\n'; CSS'en klipper ved to
 * linjer, saa en lang foerste linje selv fylder begge.
 * Er der ingen brugbar linje, gives '' - og raekken viser saa flaget i stedet.
 */
function beskrivelsesUddrag(note, titel, antal = 2) {
  const ud = [];
  let iKode = false;
  for (const raa of String(note || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(raa)) { iKode = !iKode; continue; }
    if (iKode) continue;
    const linje = raa
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/, '')
      .replace(/(\*\*|__|~~|`)/g, '')
      .trim();
    if (!linje || /^[-*_]{3,}$/.test(linje)) continue;
    // En note, hvis broedtekst begynder med titlen, skal ikke sige det to gange.
    if (!ud.length && titel && linje === String(titel).trim()) continue;
    ud.push(linje.slice(0, 300));
    if (ud.length >= antal) break;
  }
  return ud.join('\n');
}

async function api(method, path, body) {
  const opts = { method, credentials: 'same-origin' };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
    // Saet headers EFTER en evt. merge - en shallow merge har foer slettet
    // Authorization, fordi hele header-objektet blev erstattet
    // (RUNE-ERFARINGER, Kokkeri v15).
    opts.headers = { 'Content-Type': 'application/json' };
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    // Browserens egen tekst er ubrugelig for et menneske: Safari siger
    // "Load failed", Chrome "Failed to fetch". Femten steder i appen viser
    // ex.message direkte i en toast, saa oversaettelsen hoerer hjemme HER -
    // ét sted - og ikke i hvert kaldssted.
    //
    // Ingen `status`: erNetvaerksfejl() skelner netop paa den, og
    // fangst-koen skal stadig kunne se, at det var nettet og ikke et afslag.
    throw Object.assign(new Error('No connection — this needs the network. Try again when you are back.'),
      { offline: true });
  }
  let data = {};
  try { data = await res.json(); } catch { /* tomt svar er i orden */ }
  // API'et svarer {error: kode, message: laesbar tekst}. Mennesket skal se
  // beskeden; koden er til klienter.
  if (!res.ok) {
    throw Object.assign(new Error(data.message || data.error || `Error ${res.status}`),
      { status: res.status, code: data.error });
  }
  return data;
}

function toast(besked, handling) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(besked)}</span>`;
  if (handling) {
    const knap = document.createElement('button');
    knap.className = 'toast-action';
    knap.textContent = handling.label;
    knap.addEventListener('click', () => { el.remove(); handling.run(); });
    el.appendChild(knap);
  }
  host.appendChild(el);
  setTimeout(() => el.remove(), handling ? 8000 : 3200);
}

/* --------------------------------------------------------------- tema */

function anvendTema(valg) {
  if (valg === 'light' || valg === 'dark') document.documentElement.setAttribute('data-theme', valg);
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('doda_theme', valg); } catch { /* privat tilstand */ }
}

function nuvaerendeTema() {
  try { return localStorage.getItem('doda_theme') || 'auto'; } catch { return 'auto'; }
}

/* Det tema, man rent faktisk SER. "Follow system" er ikke en tredje farve -
   den er lys eller moerk, afhaengigt af maskinen, og knappen i sidebaren skal
   vise vejen til den modsatte af det, oejet ser. */
function visuelTema() {
  const valg = nuvaerendeTema();
  if (valg === 'light' || valg === 'dark') return valg;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/* -------------------------------------------------------------- ikoner */

const ICONS = {
  logo: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>',
  next: '<circle cx="12" cy="12" r="9"/><path d="M9.5 12h6M13 9.5l2.5 2.5-2.5 2.5"/>',
  inbox: '<path d="M4 13h4l1.5 3h5L16 13h4"/><path d="M4.5 13L6.8 5.6A1.5 1.5 0 018.2 4.5h7.6a1.5 1.5 0 011.4 1.1L19.5 13v4.5a2 2 0 01-2 2h-11a2 2 0 01-2-2z"/>',
  waiting: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 1.8"/>',
  someday: '<path d="M4 8.5h16v9.5a2 2 0 01-2 2H6a2 2 0 01-2-2z"/><path d="M4 8.5l1.4-3A1.5 1.5 0 016.8 4.5h10.4a1.5 1.5 0 011.4 1l1.4 3"/><path d="M10 12.5h4"/>',
  projects: '<path d="M6.5 20L12 4l5.5 16"/>',
  contexts: '<path d="M5 9.5h14M5 14.5h14M10.5 4.5L8.5 19.5M15.5 4.5l-2 15"/>',
  repeat: '<path d="M4.5 11a7.5 7.5 0 0112.6-5.4L20 8.5"/><path d="M20 4.5v4h-4"/><path d="M19.5 13a7.5 7.5 0 01-12.6 5.4L4 15.5"/><path d="M4 19.5v-4h4"/>',
  log: '<path d="M5 5.5A1.5 1.5 0 016.5 4H18v16H6.5A1.5 1.5 0 015 18.5z"/><path d="M9 9h6M9 13h4"/>',
  review: '<path d="M4.5 6.5h15v13h-15z"/><path d="M4.5 10h15M9 4.5v3M15 4.5v3"/><path d="M9 14l2 2 3.5-3.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M18 6l-1.4 1.4M7.4 16.6L6 18M18 18l-1.4-1.4M7.4 7.4L6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  calm: '<path d="M3 15c3 0 3-3 6-3s3 3 6 3 3-3 6-3"/><circle cx="12" cy="7" r="2.5"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  note: '<path d="M6 4.5h8.5L19 9v10.5H6z"/><path d="M14 4.5V9h5"/><path d="M9 13h7M9 16h4"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 1.8"/>',
  // Stjernen. Samme stregtykkelse som resten - den skal loefte opgaven i
  // listen, ikke raabe fra den.
  star: '<path d="M12 4.2l2.35 4.76 5.25.77-3.8 3.7.9 5.23L12 16.19l-4.7 2.47.9-5.23-3.8-3.7 5.25-.77z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M17.8 6.2l-1.4 1.4M7.6 16.4l-1.4 1.4M17.8 17.8l-1.4-1.4M7.6 7.6L6.2 6.2"/>',
  moon: '<path d="M20 14.6A8.6 8.6 0 019.4 4 8.6 8.6 0 1020 14.6z"/>',
  pin: '<path d="M9 3.5h6l-1 5 3 3.5H7l3-3.5z"/><path d="M12 12v8.5"/>',
  out: '<path d="M14.5 4.5H18a1.5 1.5 0 011.5 1.5v12a1.5 1.5 0 01-1.5 1.5h-3.5"/><path d="M4.5 12h10M11 8.5l3.5 3.5-3.5 3.5"/>',
  link: '<path d="M10.5 13.5a3.5 3.5 0 005 0l3-3a3.5 3.5 0 00-5-5l-1 1"/><path d="M13.5 10.5a3.5 3.5 0 00-5 0l-3 3a3.5 3.5 0 005 5l1-1"/>',
  guide: '<path d="M4 5.5A1.5 1.5 0 015.5 4H10a2 2 0 012 2v12a2 2 0 00-2-2H4z"/><path d="M20 5.5A1.5 1.5 0 0018.5 4H14a2 2 0 00-2 2v12a2 2 0 012-2h6z"/>',
  /* Vinklen paa en foldeknap. Den PEGER: nedad naar afsnittet er aabent,
     og drejes til hoejre af CSS, naar det er foldet sammen. */
  chevron: '<path d="M6 9.5l6 6 6-6"/>',
  // Egen pil - IKKE repeat-ikonet, som i denne app betyder "gentagelse".
  sync: '<path d="M19.5 12a7.5 7.5 0 01-12.9 5.3"/><path d="M4.5 12a7.5 7.5 0 0112.9-5.3"/><path d="M17.5 3v4h-4"/><path d="M6.5 21v-4h4"/>',
  /* Billedruden. ORDRET de samme tre streger som i Sagu - naar den ene app
     viser en Sagu-note, skal knapperne over billedet ikke se ud, som om man
     var landet et fremmed sted (RUNE-ERFARINGER §9e). */
  copy: '<path d="M9 9h10v10a1.5 1.5 0 01-1.5 1.5H9z"/><path d="M15 9V4.5A1.5 1.5 0 0013.5 3H5.5A1.5 1.5 0 004 4.5v9A1.5 1.5 0 005.5 15H9"/>',
  luk: '<path d="M6 6l12 12M18 6L6 18"/>',
  tjek: '<path d="M20 6.5L9.5 17 4 11.5"/>',
  /*
   * Tidtagningen (F10). To ikoner, fordi knappen har to BETYDNINGER, og et
   * ikon, der skifter mening uden at skifte form, er en gaette-leg:
   *   `optag`  - start uret. Cirkel med en fyldt prik, som en optageknap.
   *   `stands` - stop det. Samme cirkel med en firkant i.
   * Prikken og firkanten fyldes af CSS (`.timerbtn svg [data-fyld]`), saa de
   * arver knappens farve i begge temaer i stedet for at have en egen.
   */
  optag: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.6" data-fyld/>',
  mikrofon: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v2.5"/>',
  stands: '<circle cx="12" cy="12" r="8.5"/><rect x="9" y="9" width="6" height="6" rx="1" data-fyld/>',
};

/**
 * Tallet ved et punkt i navigationen.
 *
 * Ét sted, fordi det bruges tre (sidebaren, den foldede sidebar og bundlinjen
 * paa mobil), og et tal, der kun rettes to af stederne, er vaerre end intet.
 *
 * KUN dér, hvor tallet betyder »her er noget at tage stilling til«: Next,
 * Inbox, Waiting For og Someday. Projekter, kontekster, noter, gentagelser og
 * All Tasks er strukturer og oversigter - deres tal aendrer sig sjaeldent og
 * kraever ingenting, og i en menu, hvor alt har et tal, holder man op med at
 * se dem, der betyder noget (Andreas, 26-08-2026). Antallet staar paa selve
 * siden, hvor det er svar paa et spoergsmaal, man lige har stillet.
 *
 * Logbook og Review har aldrig haft et: Logbook vokser for evigt (og staar
 * allerede i toplinjen), og Review er ikke en liste, man kan taelle.
 */
/*
 * Bundlinjen paa mobil viser KUN tal ved Next og Inbox.
 *
 * Seks smaa ikoner paa en telefonbredde, hver med et tal, blev til en raekke
 * badges uden retning - og de fleste af dem taeller noget, man alligevel gaar
 * ind i sidebaren for at se paa. De to her er dem, der siger »der er noget at
 * tage stilling til« (Andreas, 26-08-2026). Sidebaren viser dem alle.
 */
const BUND_TAL = new Set(['next', 'inbox']);

function navAntal(v) {
  return v.tael ? (state.counts[v.tael] || 0) : 0;
}

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ------------------------------------------------------------- sider */

// Raekkefoelgen her er ogsaa sidebarens. Handover §6.
const VIEWS = [
  { id: 'next', label: 'Next Actions', icon: 'next', group: 1, tael: 'next' },
  { id: 'inbox', label: 'Inbox', icon: 'inbox', group: 1, tael: 'inbox' },
  /*
   * Ugeoverblikket (v110): de naeste syv dage, dag for dag. Til planlaegning,
   * ikke til arbejdet - derfor ingen taeller, og den er en OVERSIGT, ikke en
   * redigeringsflade (krav §10). Se DESIGN.md §7p.
   */
  { id: 'week', label: 'Next 7 Days', icon: 'calendar', group: 1 },
  { id: 'waiting', label: 'Waiting For', icon: 'waiting', group: 2, tael: 'waiting' },
  { id: 'someday', label: 'Someday', icon: 'someday', group: 2, tael: 'someday' },
  { id: 'repeat', label: 'Recurring', icon: 'repeat', group: 2 },
  { id: 'projects', label: 'Projects', icon: 'projects', group: 3 },
  { id: 'contexts', label: 'Contexts', icon: 'contexts', group: 3 },
  // Noter er reference, ikke arbejde - derfor her ved siden af projekter og
  // kontekster, og ikke oppe blandt handlingslisterne.
  { id: 'notes', label: 'Notes', icon: 'note', group: 3 },
  { id: 'log', label: 'Logbook', icon: 'log', group: 4 },
  { id: 'review', label: 'Review', icon: 'review', group: 4 },
  /*
   * Alt, der ikke er afsluttet, i ét billede. De andre lister svarer paa
   * »hvad nu?«; den her svarer paa »hvad har jeg overhovedet?« og er stedet,
   * man leder, naar noget er blevet vaek.
   *
   * Nederst, sammen med Logbook og gennemgangen: den bruges ikke i
   * dagligdagen, og oeverst i menuen trak den opmaerksomhed fra de to lister,
   * man faktisk arbejder i (Andreas, 26-08-2026).
   *
   * Eget ikon og ikke `log`: de to ville staa ved siden af hinanden med samme
   * billede og betyde noget forskelligt.
   *
   * INTET tal i menuen. De andre tal siger »her er noget at tage stilling
   * til«; det her ville bare vaere summen af dem - et stort tal, der aldrig
   * kraever noget, og som trak blikket til det punkt, man netop IKKE skal
   * arbejde i til daglig. Antallet staar paa selve siden, hvor det er svar
   * paa et spoergsmaal, man lige har stillet (Andreas, 26-08-2026).
   */
  { id: 'all', label: 'All Tasks', icon: 'menu', group: 4 },
  // group: 0 = staar IKKE i navigationen. Settings naas fra menuen paa
  // brugerknappen, hvor kontoen i forvejen bor - to indgange til det samme
  // sted er én for meget.
  { id: 'settings', label: 'Settings', icon: 'settings', group: 0 },
  // Guiden naas samme sted som Settings: menuen paa brugerknappen.
  { id: 'guide', label: 'Guide', icon: 'guide', group: 0 },
  // Fokusskaermen naas fra Focus-knappen paa en opgave. Den hoerer ikke i
  // navigationen: uden en opgave i fokus er der ingenting at gaa ind til.
  { id: 'focus', label: 'Focus', icon: 'clock', group: 0 },
];

const viewById = (id) => VIEWS.find((v) => v.id === id) || VIEWS[0];

// Handover §6: "Pa mobil: de fire-fem vigtigste i bunden, resten i en menu."
// Fangst er ikke med her - den naas fra alle skaerme ved bare at skrive,
// og har sin egen knap i baandet.
const BUND = ['next', 'inbox', 'projects', 'repeat', 'review'];

const BESKRIVELSER = {
  all: 'Everything still open — deadlines first, then newest.',
  next: 'What you can actually do right now. Starred first, then today, then the oldest.',
  inbox: 'Unprocessed items waiting for clarification.',
  week: 'The coming week, day by day — what is due, what starts, and what recurs.',
  waiting: 'Delegated — you are waiting on someone else.',
  someday: 'Parked without commitment.',
  repeat: 'Your recurring tasks, and when each one is next due.',
  projects: 'Anything that takes more than one step, grouped by area.',
  contexts: 'Where and how a task can be done.',
  notes: 'Everything you keep for reference. Never work you owe anyone.',
  log: 'What you have finished, in chronological order.',
  review: 'The weekly review, step by step.',
  settings: 'Appearance, account and access.',
  guide: 'How doda works — the whole thing, in the order you meet it.',
};

/*
 * Fangst-syntaksen staar bade i Settings og i guiden. Ét sted, ellers driver
 * de fra hinanden - og en legende, der lover mindre end parseren kan, betyder
 * at funktionen i praksis ikke findes (RUNE-ERFARINGER, doda v9).
 *
 * Raekkerne skal matche app/shared/parse.js: + og * er praefikser, # @ / ! ~
 * er markoerer, og " // " skiller beskrivelsen fra.
 */
function syntaksTabel() {
  return `<table class="syntax">
    <tr><td><code>+ text</code></td><td>task (also the default)</td></tr>
    <tr><td><code>* text</code></td><td>note</td></tr>
    <tr><td><code>#context</code></td><td>add a context</td></tr>
    <tr><td><code>@project</code> · <code>/project</code></td><td>file under a project — <code>/"two words"</code></td></tr>
    <tr><td><code>!date</code></td><td><code>!tomorrow</code>, <code>!friday</code>, <code>!3/9</code>, <code>!in 2 weeks</code></td></tr>
    <tr><td><code>~date</code></td><td>hide until that date</td></tr>
    ${/*
      * `%` staar kun, naar tovo er forbundet. Tabellen er en
      * KRAVSPECIFIKATION (guidens regel 1) - en raekke om et ur, der ikke
      * findes, ville vaere et loefte, koden ikke kan holde. Det var praecis
      * det, »/projekt« gjorde i fire versioner.
      */ ''}
    ${state.tovo.connected
    ? '<tr><td><code>%</code></td><td>start the timer in tovo on it right away</td></tr>' : ''}
    <tr><td><code>text // more</code></td><td>everything after <code>//</code> becomes the description</td></tr>
  </table>`;
}

/* ------------------------------------------------------------ optegning */

/** Fuld optegning. Kun ved login/logout - ellers mister kommandobaren fokus. */
function render() {
  const root = document.getElementById('root');
  if (!state.user) { root.innerHTML = gateHtml(); bindGate(); return; }
  root.innerHTML = shellHtml();
  bindShell();
  tegnGennemgangsbaand();
  tegnSide();
}

/* Hvad navnet betyder - samme forklaring som afsnittet Navnet i README'en, kort og
   paa engelsk, fordi interfacet er engelsk. */
function navnHtml() {
  return `
      <details class="gate-name">
        <summary>Why “doda”?</summary>
        <p><b>doda</b> is <i>to-do</i> said with soft Danish d’s: do-da.</p>
        <ul>
        <li><b>to-do</b>: the app’s job, said so it sounds like a name and not a list.</li>
        <li><b>do … ta-da!</b>: the first syllable is the thing to do, the second is the little sound when you tick it off.</li>
        <li><b>dåd</b>: Danish for a deed (Old Norse <i>dáð</i>). Fitting for an app that runs as a rune on Yggdrasil.</li>
        </ul>
        <p>Its siblings are tovo and Sagu: four letters each, easy to type on a phone, no æ, ø or å.</p>
      </details>`;
}

function gateHtml() {
  const setup = state.config.needsSetup;
  return `
  <div class="gate">
    <div class="card">
      <div class="brand">${icon('logo', 26)} doda</div>
      <p class="lead" style="text-align:center;margin-bottom:22px">
        ${setup ? 'Pick a username and a password, and you are in.' : 'Sign in to continue.'}
      </p>
      <p class="gate-error" id="gateError" hidden></p>
      <form id="gateForm">
        <label class="field"><span>Username</span>
          <input class="input" id="gateUser" autocomplete="username" autocapitalize="none" required></label>
        <label class="field"><span>Password</span>
          <input class="input" id="gatePass" type="password"
            autocomplete="${setup ? 'new-password' : 'current-password'}" required></label>
        <!-- Andet trin. Skjult, indtil serveren siger, at der er ét mere:
             de fleste logins har det ikke, og et tomt felt, man skal springe
             over, er en gaade hver gang. -->
        <label class="field" id="gateCodeField" hidden><span>Code from your app
          <span class="fieldhint">Six digits — or one of your recovery codes.</span></span>
          <input class="input" id="gateCode" inputmode="text" autocomplete="one-time-code"
            autocapitalize="characters" spellcheck="false"></label>
        <button class="btn primary" type="submit" style="width:100%">
          ${setup ? 'Create account' : 'Sign in'}</button>
      </form>
      ${!setup && state.config.passkeys && state.config.hasPasskeys ? `
        <div class="gate-or"><span>or</span></div>
        <button class="btn" id="gatePasskey" style="width:100%">Sign in with a passkey</button>` : ''}
      ${setup ? '<p class="gate-note">doda is a single-user app. Once this account exists, sign-up closes for good.</p>' : ''}
      ${navnHtml()}
    </div>
  </div>`;
}

function bindGate() {
  const form = document.getElementById('gateForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('gateError');
    err.hidden = true;
    try {
      const kodeFelt = document.getElementById('gateCodeField');
      const kode = document.getElementById('gateCode');
      const data = await api('POST', state.config.needsSetup ? '/api/register' : '/api/login', {
        username: document.getElementById('gateUser').value,
        password: document.getElementById('gatePass').value,
        code: kode && !kodeFelt.hidden ? kode.value.trim() : undefined,
      });
      /*
       * Kodeordet passede, men der mangler ét trin.
       *
       * Serveren svarer 200 med `needsCode` - ikke en fejl, for der er intet
       * galt. Feltet foldes ud, og markoeren staar i det: den, der lige har
       * tastet sit kodeord, skal ikke ogsaa lede efter, hvor koden skal hen.
       */
      if (data && data.needsCode) {
        kodeFelt.hidden = false;
        kode.focus();
        return;
      }
      state.user = data.user;
      state.config.needsSetup = false;
      if (fortsaetTilConnector()) return;
      await hentState();
      hentSessionsting();
      render();
      // Kommer man fra kalenderen uden at vaere logget ind, skal elementet
      // aabnes NAAR man er - ikke tabes undervejs.
      aabnFraAdressen();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      // Var det KODEN, der var forkert, skal feltet blive staaende - ellers
      // ser det ud, som om kodeordet var galt, og man taster det om.
      if (ex.code === 'bad_code') {
        const kf = document.getElementById('gateCodeField');
        if (kf) { kf.hidden = false; document.getElementById('gateCode').select(); }
      }
    }
  });
  const pk = document.getElementById('gatePasskey');
  if (pk) {
    pk.addEventListener('click', async () => {
      const err = document.getElementById('gateError');
      err.hidden = true;
      try {
        const d = await loginMedPasskey();
        state.user = d.user;
        if (fortsaetTilConnector()) return;
        await hentState();
        hentSessionsting();
        render();
        aabnFraAdressen();
      } catch (ex) {
        // Brugeren afbroed selv - det er ikke en fejl, der skal vises.
        if (ex.name === 'NotAllowedError') return;
        err.textContent = ex.message || 'The passkey did not work';
        err.hidden = false;
      }
    });
  }

  document.getElementById('gateUser').focus();
}

function navHtml() {
  // Slaaet fra betyder: ingen vej IND. Det, der allerede findes, forsvinder
  // ikke - noterne staar stadig paa deres projekt og kan soeges frem.
  const iNav = VIEWS.filter((v) => v.group > 0 && (v.id !== 'notes' || state.notesEnabled));
  const grupper = [...new Set(iNav.map((v) => v.group))];
  return grupper.map((g) => `<nav class="nav">${iNav.filter((v) => v.group === g).map((v) => {
    const antal = navAntal(v);
    return `<button class="nav-item" data-view="${v.id}" ${v.id === state.view ? 'aria-current="page"' : ''}>
        ${icon(v.icon)}<span>${esc(v.label)}</span>
        ${antal ? `<span class="nav-count">${antal}</span>` : ''}
      </button>`;
  }).join('')}</nav>`).join('');
}

function shellHtml() {
  return `
  <button class="btn navtoggle" id="navToggle" aria-label="Menu">${icon('menu')}</button>
  <div class="backdrop" id="backdrop"></div>
  <div class="app">
    <aside class="sidebar">
      <div class="brand">${icon('logo', 24)} <span style="flex:1">doda</span>
        <button class="pinbtn" id="pinBtn" aria-label="Hide the menu"
          title="Hide the menu">${icon('pin', 16)}</button></div>
      <div id="navHost">${navHtml()}</div>
      <div class="sidebar-foot">
        <button class="nav-item" id="userBtn"
          ${state.view === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}<span>${esc(visNavn(state.user.username))}</span></button>
        <div class="foot-row" id="footRow">${versionHtml()}${temaKnapHtml()}</div>
      </div>
    </aside>
    <main class="main">
      <div class="topbar">
        <!-- Versionslinjen i sidebarens fod har kunnet sige det hele tiden,
             men paa en telefon staar foden BAG hamburgeren, saa man ser den
             aldrig. Beskeden hoerer dér, hvor man er. -->
        <div class="opdater-baand" id="opdaterBaand" hidden>
          ${icon('sync', 15)}
          <span class="baand-tekst"></span>
          <button class="btn" id="opdaterNu">Update</button>
        </div>
        <div class="offline-mark meta" id="offlineMark" hidden></div>
        <div class="toprow">
          <button class="syncbtn meta" id="syncBtn" title="Sync now" aria-label="Sync now">
            ${icon('sync', 14)}<span id="syncLabel">just now</span></button>
          <div class="stats meta" id="statsHost">${statsHtml()}</div>
        </div>
        <div class="omni-card" id="omniCard">
          <div class="omni-field">
            <span class="omni-icon">${icon('search', 22)}</span>
            <span class="omni-mode" id="omniMode" hidden></span>
            <input class="omni-input" id="omni" autocomplete="off" spellcheck="false"
              placeholder="Just type to Capture, Navigate and Find">
            <button class="omni-ai" id="omniAi" type="button" hidden
              aria-label="Speak or paste — AI makes the tasks"
              title="Speak or paste — AI makes the tasks">${icon('mikrofon', 20)}</button>
          </div>
          <div class="omni-panel" id="omniPanel" hidden></div>
          <div class="omni-legend meta" id="omniLegend"></div>
        </div>
        <div class="omni-chips" id="omniChips"></div>
      </div>
      <div id="reviewNudge"></div>
      <div id="pageHost"></div>
    </main>
  </div>
  <nav class="toc" id="tocRail" aria-label="On this page" hidden></nav>
  <div class="capturehint"><span class="key">A</span><span class="meta">type to capture</span></div>
  <nav class="bottomnav" id="bottomNav">
    ${BUND.map((id) => {
    const v = viewById(id);
    const antal = BUND_TAL.has(v.id) ? navAntal(v) : 0;
    return `<button class="bottomnav-item" data-view="${v.id}" ${v.id === state.view ? 'aria-current="page"' : ''}>
        ${icon(v.icon, 21)}<span>${esc(v.label.split(' ')[0])}</span>
        ${antal ? `<span class="bottomnav-count">${antal}</span>` : ''}
      </button>`;
  }).join('')}
    <button class="bottomnav-item" id="bottomCapture" aria-label="Capture">
      ${icon('plus', 21)}<span>Capture</span></button>
  </nav>`;
}

/*
 * Versionen, altid synlig. Det er SAMME tal som runens version: i panelet -
 * build_rune.py stempler APP_VERSION i index.html, sw.js og runen pa én gang.
 *
 * Serveren melder sit eget tal med i /api/public-config. Er de to forskellige,
 * er app.js i browserens cache aeldre end den, serveren udleverer, og sa er
 * det dét, brugeren skal vide - ikke versionsnummeret alene.
 */
/**
 * Baandet »der er kommet en ny version«.
 *
 * Samme kilde som versionslinjen: serverens tal fra `/api/public-config` mod
 * den `APP_VERSION`, der er bagt ind i den app.js, browseren koerer. Er de
 * forskellige, sidder der en gammel fil i cachen.
 */
function visOpdaterBaand() {
  const b = document.getElementById('opdaterBaand');
  if (!b) return;
  const server = state.config && state.config.version;
  const ny = server && server > APP_VERSION;
  b.hidden = !ny;
  if (!ny) return;
  const t = b.querySelector('.baand-tekst');
  if (t) {
    t.innerHTML = `<strong>doda v${esc(String(server))} is ready.</strong> `
      + `You are running v${esc(String(APP_VERSION))}. Updating reloads the app.`;
  }
}

/**
 * Spoerger serveren, om der er kommet noget nyt.
 *
 * Kaldes naar fanen kommer FREM igen - det er dét oejeblik, en telefon vender
 * tilbage til appen efter en opdatering paa serveren. Uden det ville beskeden
 * foerst dukke op ved naeste genindlaesning, og saa er den overfloedig.
 *
 * Fejler kaldet, sker der ingenting: man er formentlig offline, og saa er en
 * ny version det mindste af det.
 */
async function tjekVersion() {
  try {
    const c = await api('GET', '/api/public-config');
    if (!state.config) state.config = {};
    state.config.version = c.version;
    visOpdaterBaand();
  } catch { /* offline - offline-maerket siger det selv */ }
}

function versionHtml() {
  const server = state.config.version;
  /* Kun NYERE taeller. `!==` var forkert den ene vej: er serverens tal
     LAVERE end det, browseren koerer - en rullet udgivelse, eller en
     serverproces, der ikke er genstartet - stod der »v45 available« ved
     siden af v46, og det er vaas (samme fejl fandt Sagu i sin F17). */
  const gammel = server && server > APP_VERSION;
  if (gammel) {
    return `<button class="version-line meta version-old" id="versionBtn"
      title="Your browser is running v${APP_VERSION}, but the server has v${server}. Click to reload.">
      v${APP_VERSION} · v${server} available — reload</button>`;
  }
  return `<div class="version-line meta">v${esc(String(APP_VERSION))}</div>`;
}

/* Ét klik mellem lyst og moerkt, uden at gaa i Settings. Knappen viser det
   tema, man skifter TIL - ikke det, man er i. Alle tre valg (inklusive
   "Follow system") bliver staaende under Settings. */
function temaKnapHtml() {
  const naeste = visuelTema() === 'dark' ? 'light' : 'dark';
  return `<button class="temabtn" id="temaBtn" data-naeste="${naeste}"
    aria-label="Switch to ${naeste} theme" title="Switch to ${naeste} theme">
    ${icon(naeste === 'dark' ? 'moon' : 'sun', 16)}</button>`;
}

/* Temaet kan skiftes to steder (her og i Settings), og knappen skal foelge
   med begge veje - ellers viser den vej til det tema, man allerede er i. */
function opdaterTemaKnap() {
  const gammel = document.getElementById('temaBtn');
  if (!gammel) return;
  gammel.outerHTML = temaKnapHtml();
  bindTemaKnap();
}

function bindTemaKnap() {
  const el = document.getElementById('temaBtn');
  if (!el) return;
  el.addEventListener('click', () => {
    anvendTema(el.dataset.naeste);
    opdaterTemaKnap();
    // Er man PAA indstillingssiden, skal de tre knapper der ogsaa foelge med.
    if (state.view === 'settings') tegnSide();
  });
}

function statsHtml() {
  const c = state.counts;
  const dele = [];
  if (c.inbox) dele.push(`${c.inbox} captured`);
  if (c.next) dele.push(`${c.next} next`);
  dele.push(`${state.projects.length} projects`);
  /* En taeller, der kun kan vokse, er for nogle en paamindelse og for andre
     stoej. Andreas bad om at kunne slaa den fra 25-08-2026 - KUN tallet i
     toplinjen; Logbook og Done-afsnittene bliver staaende. */
  if (c.done && !state.hideDone) dele.push(`${c.done} done`);
  return dele.map((d) => `<span>${esc(d)}</span>`).join('');
}

/* Et roligt baand, ikke en advarsel. Ingen roed farve, ingen tvang - og det
   kan lukkes for i dag med ét klik (handover princip 1). */
function tegnGennemgangsbaand() {
  const host = document.getElementById('reviewNudge');
  if (!host) return;
  let lukket = null;
  try { lukket = localStorage.getItem('doda_review_nudge'); } catch { /* privat */ }
  if (!state.reviewDue || state.view === 'review' || lukket === state.today) { host.innerHTML = ''; return; }

  const dag = new Date(`${state.today}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });
  host.innerHTML = `<div class="nudge review-nudge">${icon('review', 17)}
    <span>It is ${esc(dag)} — the day you set aside for your weekly review.</span>
    <button class="btn ghost" id="nudgeGo">Start</button>
    <button class="btn ghost" id="nudgeNo">Not now</button></div>`;
  host.querySelector('#nudgeGo').addEventListener('click', () => gaaTil('review'));
  host.querySelector('#nudgeNo').addEventListener('click', () => {
    try { localStorage.setItem('doda_review_nudge', state.today); } catch { /* privat */ }
    host.innerHTML = '';
  });
}

function opdaterNav() {
  const host = document.getElementById('navHost');
  if (host) { host.innerHTML = navHtml(); bindNav(); }
  // Settings staar ikke i navigationen laengere - brugerknappen er indgangen,
  // og saa skal den ogsaa vise, naar man er der. Ellers er INTET markeret.
  const bruger = document.getElementById('userBtn');
  if (bruger) {
    if (state.view === 'settings') bruger.setAttribute('aria-current', 'page');
    else bruger.removeAttribute('aria-current');
  }
  // Bundlinjen har sin egen markering af den aktive side og sit eget tal.
  document.querySelectorAll('.bottomnav-item[data-view]').forEach((el) => {
    if (el.dataset.view === state.view) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
    const t = el.querySelector('.bottomnav-count');
    const v = viewById(el.dataset.view);
    const antal = BUND_TAL.has(v.id) ? navAntal(v) : 0;
    if (t && !antal) t.remove();
    else if (t) t.textContent = antal;
    else if (antal) el.insertAdjacentHTML('beforeend', `<span class="bottomnav-count">${antal}</span>`);
  });
  const stats = document.getElementById('statsHost');
  if (stats) stats.innerHTML = statsHtml();
  opdaterIkonTal();
}

/*
 * Tallet paa app-ikonet - Next Actions, som Todoist viser sine (Andreas,
 * 25-09-2026).
 *
 * Det saettes HER, fordi opdaterNav er dér, alle taellere ender: efter
 * hentState, efter en ny opgave, efter en fuldfoert. Mens doda er lukket,
 * bringer pushen tallet med sig (`app_badge`, se push.js) - andre veje har
 * en webapp paa iOS ikke.
 *
 * iOS kraever, at notifikationer er tilladt; ellers afvises kaldet stille.
 * Det samme tal to gange i traek sendes ikke igen.
 */
let sidsteIkonTal = null;
function opdaterIkonTal() {
  if (!('setAppBadge' in navigator) || !state.user) return;
  const n = state.appBadge ? (state.counts.next || 0) : 0;
  if (n === sidsteIkonTal) return;
  sidsteIkonTal = n;
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => { sidsteIkonTal = null; });
}

function bindNav() {
  document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
    el.addEventListener('click', () => gaaTil(el.dataset.view));
  });
}

function bindShell() {
  bindNav();
  document.getElementById('userBtn').addEventListener('click', visBrugerMenu);
  document.getElementById('syncBtn').addEventListener('click', () => synk(true));
  saetNavSkjult(navErSkjult());
  document.getElementById('pinBtn').addEventListener('click', () => {
    const skjul = !document.body.classList.contains('navskjult');
    saetNavSkjult(skjul);
    // Foldes den vaek, mens man staar i den, skal overlayet ogsaa lukke.
    if (skjul) document.body.classList.remove('navopen');
  });
  document.querySelectorAll('.bottomnav-item[data-view]').forEach((el) => {
    el.addEventListener('click', () => gaaTil(el.dataset.view));
  });
  // "Fangst skal kunne naas fra alle skaerme med ét tryk" (handover §6).
  document.getElementById('bottomCapture').addEventListener('click', () => {
    const o = omniEl();
    if (o) { o.scrollIntoView({ block: 'start' }); o.focus(); }
  });
  // Er serverens version nyere end den indlaeste, sidder der en gammel
  // app.js i service workerens cache. Ryd den FOER genindlaesningen -
  // ellers serverer den bare den samme gamle fil igen.
  bindTemaKnap();
  const bNu = document.getElementById('opdaterNu');
  if (bNu) {
    bNu.addEventListener('click', async () => {
      bNu.disabled = true;
      bNu.textContent = 'Updating…';
      // Samme oprydning som versionslinjen: uden den serverer service
      // workeren bare den samme gamle app.js igen.
      try {
        if (navigator.serviceWorker) {
          const alle = await navigator.serviceWorker.getRegistrations();
          for (const r of alle) await r.update();
        }
        if (window.caches) await Promise.all((await caches.keys()).map((n2) => caches.delete(n2)));
      } catch { /* uden cache-api er der ikke noget at rydde */ }
      location.reload();
    });
  }

  const vBtn = document.getElementById('versionBtn');
  if (vBtn) {
    vBtn.addEventListener('click', async () => {
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage('ryd');
        }
        if (window.caches) await Promise.all((await caches.keys()).map((n) => caches.delete(n)));
      } catch { /* uden cache-api er der ikke noget at rydde */ }
      location.reload();
    });
  }
  document.getElementById('navToggle').addEventListener('click', () => document.body.classList.toggle('navopen'));
  document.getElementById('backdrop').addEventListener('click', () => document.body.classList.remove('navopen'));
  bindOmni();
  bindAiKnap();
  registrerRullevagt();
  registrerBilledvagt();
}

/*
 * Rulning: SPOERG efter containeren, gaa aldrig ud fra vinduet.
 *
 * Under mobilgraensen er det BODY, der scroller: `html, body { overflow-x:
 * hidden }` (nettet mod vandret scroll) og `height: 100%` goer tilsammen body
 * til en scroll-boks (DESIGN §6c). Saa er `window.scrollY` altid 0, og
 * `window.scrollTo()` goer ingenting - netop paa telefonen.
 *
 * Det ramte to ting stille: traek-for-at-genindlaese troede, ethvert traek kom
 * fra toppen, og »op til toppen ved sideskift« virkede slet ikke, saa man
 * landede midt i den nye side.
 *
 * Begge saetter/laeser alle tre. Det er billigere end at gaette rigtigt.
 */
const rulletNed = () => Math.max(
  window.scrollY || 0,
  document.body.scrollTop || 0,
  document.documentElement.scrollTop || 0,
);

function tilToppen() {
  window.scrollTo(0, 0);
  document.body.scrollTop = 0;
  document.documentElement.scrollTop = 0;
}

/*
 * Eksterne links, naar doda koerer som app paa hjemmeskaermen.
 *
 * iOS aabner IKKE `target="_blank"` fra en PWA i standalone: linket ser
 * rigtigt ud, man trykker, og der sker INGENTING - hverken i appen eller i
 * Safari. Andreas fandt det 24-08-2026 paa Notes-skaermens Sagu-kort, men det
 * gjaldt ALLE tolv eksterne links i doda; de andre var bare ikke blevet
 * proevet fra telefonen.
 *
 * ÉN delegeret lytter frem for en handler pr. link: siderne tegnes om hele
 * tiden, og et link, der bliver tilfoejet i morgen, skal virke, uden at nogen
 * husker at binde det.
 *
 * `href` og `target` bliver staaende. De giver hoejrekliksmenuen, »aabn i ny
 * fane« og en adresse, man kan se - og i en almindelig browser er det dem,
 * der goer arbejdet. Lytteren roerer kun sagen, hvor browseren giver op.
 */
const iStandalone = () => window.matchMedia('(display-mode: standalone)').matches
  || window.navigator.standalone === true;

document.addEventListener('click', (e) => {
  if (!iStandalone()) return;
  const a = e.target.closest && e.target.closest('a[target="_blank"]');
  if (!a || !a.href) return;
  // Kun http(s). `mailto:` og `tel:` skal gaa deres egen vej - dem klarer
  // systemet selv, ogsaa i standalone.
  if (a.protocol !== 'http:' && a.protocol !== 'https:') return;
  e.preventDefault();
  /*
   * UDEN `noopener` i kaldet: med det returnerer `window.open` ALTID null,
   * ogsaa naar vinduet aabnede. Saa koerte udvejen herunder hver gang, og
   * YouTube aabnede baade i et nyt vindue og inde i doda (16-12-2026).
   * Forbindelsen tilbage til doda klippes i stedet paa linjen efter.
   */
  const vindue = window.open(a.href, '_blank');
  if (vindue) vindue.opener = null;
  /*
   * Sidste udvej. Bliver ogsaa `window.open` afvist, er det bedre at gaa
   * derhen i appen end at lade knappen vaere doed - man kan swipe tilbage.
   */
  if (!vindue) window.location.href = a.href;
});

/**
 * »body.rullet« - er siden rullet ned?
 *
 * Bjaelken klaeber (v57), men en bjaelke, der bare klaeber, tager en femtedel
 * af en telefonskaerm med sig ned gennem hele listen. Naar der er rullet,
 * folder alt andet end selve feltet sig sammen: tallene og legenden laeser man
 * én gang, feltet vil man kunne naa hele tiden. Andreas bad om det
 * 23-08-2026 med Sagu som forbillede - Sagu loeste det samme oenske i F20.
 *
 * Observeren sidder paa VAGTPOSTEN, ikke paa bjaelken selv: en observer paa et
 * element, der ER sticky, udloeser aldrig - det forlader jo aldrig skaermen.
 *
 * Vagten staar FOER bjaelken. Naar bjaelken folder sig sammen, rykker alt
 * EFTER den op - stod vagten under, kunne den komme til syne igen af selve
 * sammenfoldningen og saette klassen i et blink frem og tilbage.
 */
/*
 * To taerskler, ikke én. Uden dem FLIMRER siden.
 *
 * Folder bjaelken sig sammen, bliver dokumentet kortere - den vinder jo plads.
 * Er der mindre tilbage at rulle i end den hoejde, bjaelken lige gav slip paa,
 * tvinger browseren rullepositionen op igen, klassen ryger af, bjaelken vokser,
 * og saa forfra. Andreas saa det som »hele billedet flimrer, som om den gaar i
 * hak« 26-08-2026 - paa en kort side med fire opgaver, hvor der var praecis 0
 * px tilbage at rulle i, mens bjaelken gav 60 px slip.
 *
 * Derfor skal AFSTANDEN mellem de to taerskler vaere stoerre end det, bjaelken
 * krymper (60 px paa desktop, 93 px paa mobil). Saa kan browserens justering
 * ikke naa ned under den nedre, og loekken er brudt.
 *
 * En `IntersectionObserver` paa en vagtpost kan ikke det her: den har ét
 * skifte, ikke to. Og en rulle-lytter er nu forsvarlig, fordi `rulletNed()`
 * ved, hvem der ruller (§6c) - det var netop dét, der gjorde den skroebelig,
 * da vagtposten blev valgt.
 */
const RULLET_TIL = 120;   // folder sammen efter saa mange px
const RULLET_FRA = 8;     // og folder foerst ud igen her
/*
 * Og kun hvis der er RIGELIGT at rulle i.
 *
 * To taerskler alene raekker ikke: paa en kort side kan man aldrig naa de 120
 * px, og saa foldede bjaelken sig aldrig sammen. Maalt paa en side med fire
 * opgaver var der 29 px at rulle i, mens bjaelken gav 60 px slip.
 *
 * 200 px er stoerre end det, bjaelken krymper (60 paa desktop, 93 paa mobil),
 * plus den oevre taerskel. Er der mindre, er der heller ikke plads at vinde -
 * og saa er det rigtige svar at lade bjaelken staa.
 */
const RULLET_PLADS = 200;

function registrerRullevagt() {
  let rullet = false;
  const rulleplads = () => Math.max(
    document.body.scrollHeight, document.documentElement.scrollHeight,
  ) - window.innerHeight;

  const tjek = () => {
    const y = rulletNed();
    if (!rullet && y > RULLET_TIL && rulleplads() > RULLET_PLADS) {
      rullet = true;
      document.body.classList.add('rullet');
    } else if (rullet && y < RULLET_FRA) {
      rullet = false;
      document.body.classList.remove('rullet');
    }
  };
  // Begge: under mobilgraensen er det body, der ruller, ellers vinduet (§6c).
  window.addEventListener('scroll', tjek, { passive: true });
  document.body.addEventListener('scroll', tjek, { passive: true });
  tjek();
}

/*
 * At gaa til en skaerm betyder at se den REN.
 *
 * Nulstillingen laa foer bag `if (skifter)`, og det gjorde et projekt til en
 * blindgyde: staar man inde i ét, er `state.view` allerede 'projects', saa
 * hverken sidebaren eller »← Projects« aendrede noget - `openProject` blev
 * staaende, og siden tegnede sig selv igen. Der skete tilsyneladende
 * ingenting. Samme fejl ramte et kontekstfilter i Next Actions og et
 * projektfilter i logbogen.
 *
 * Reglen nu: gaaTil() rydder ALTID undertilstanden, og `opt` saetter det, der
 * er ment. Et filter er noget, man vaelger - ikke noget, man arver.
 */
function gaaTil(view, opt) {
  const skifter = state.view !== view;
  // Var der noget at rydde, er skaermen aendret, selv om `view` er den samme.
  const havdeFilter = !!(state.openProject || state.filterContexts.length
    || state.filterArea || state.logProject);
  state.view = view;
  state.openProject = null;
  state.filterContexts = [];
  state.filterArea = null;
  state.logProject = null;
  if (opt && opt.context) state.filterContexts = [opt.context];
  if (opt && opt.area !== undefined) state.filterArea = opt.area;
  document.body.classList.remove('navopen');
  opdaterNav();
  tegnGennemgangsbaand();
  tegnSide();
  // Scroll kun til toppen ved reelt sideskift - ellers kastes brugeren op,
  // hver gang en inline-redigering gentegner (RUNE-ERFARINGER §4).
  if (skifter || havdeFilter) tilToppen();
}

/** Henter state og gentegner NAV og SIDE, men aldrig hele skallen. */
async function genindlaes() {
  await hentState();
  opdaterNav();
  tegnGennemgangsbaand();
  await tegnSide();
}

/**
 * Det, der hentes ÉN gang pr. session - ikke ved hver optegning.
 *
 * Begge ting er ja/nej-spoergsmaal til en anden app, og begge styrer, om der
 * overhovedet er en knap: Sagu giver `*` en raekke mere i paletten, tovo
 * giver opgaverne deres optageknap.
 *
 * Helperen findes, fordi der er TRE veje ind i en session - opstart med en
 * gyldig cookie, kodeordslogin og passkey-login - og de to sidste havde ikke
 * kaldet noget af det. Efter et frisk login manglede baade Sagu-raekken og
 * tidtagningen, indtil man genindlaeste siden; og det ser ud som en fejl i
 * forbindelsen, ikke som en manglende linje. Ét sted at kalde fra, saa en
 * fjerde vej ind ikke kan glemme den ene af dem.
 *
 * Ingen `await`: en fremmed server, der ikke svarer, maa ikke kunne holde
 * appen tilbage. Begge tegner selv det, de skal, naar svaret kommer.
 */
function hentSessionsting() {
  if (!state.user) return;
  tjekSagu();
  tjekAi();
  hentTovo();
}

async function hentState() {
  try {
    const d = await api('GET', '/api/v1/state');
    state.contexts = d.contexts;
    state.projects = d.projects;
    state.areas = d.areas || [];
    state.counts = d.counts;
    state.today = d.today;
    state.reviewDue = d.reviewDue;
    state.reviewTaskId = d.reviewTaskId || null;
    if (d.notesEnabled !== undefined) state.notesEnabled = d.notesEnabled;
    if (d.noteCount !== undefined) state.noteCount = d.noteCount;
    if (d.hideDone !== undefined) state.hideDone = d.hideDone;
    if (d.appBadge !== undefined) state.appBadge = d.appBadge;
    opdaterIkonTal();
  } catch (ex) {
    if (ex.status !== 401) toast(ex.message);
  }
}

/* ------------------------------------------------------------- tovo */

/*
 * Broen til tidsregistreringen (F10).
 *
 * Reglerne, det hele hviler paa:
 *
 *  - **Ét kald, ikke ét pr. raekke.** Den koerende timer hentes én gang og
 *    ligger i `state.tovo.timer`. Listerne slaar op i den; de spoerger
 *    aldrig selv.
 *  - **Ikonet viser TILSTAND.** tovo tillader kun ÉN koerende timer
 *    (databasen haandhaever det), saa et tryk paa opgave B stopper uret paa
 *    A. Det skal kunne ses FOER man trykker, ellers er knappen en faelde.
 *  - **Timeren gaar aldrig i offline-koen.** En »start«, der sendes 40
 *    minutter senere, registrerer et forkert starttidspunkt og ser rigtig
 *    ud. Uden net siger vi det i stedet.
 */

/** Koerer der en timer, og er det paa DENNE doda-opgave? */
function tovoKoererPaa(item) {
  const t = state.tovo.timer;
  return !!(t && item && item.tovo_task_id && t.taskId === item.tovo_task_id);
}

/** Skal opgaven overhovedet have en knap? Noter er reference, ikke arbejde. */
function tovoKanTage(item) {
  // `dropped` taeller med som afsluttet. Focus-knappen ved siden af ser kun
  // efter `done` - men en droppet opgave er ogsaa faerdig, og en optageknap
  // paa noget, man har besluttet ikke at lave, er et tilbud om at gore det
  // forkerte.
  return !!(state.tovo.connected && item && item.kind === 'task'
    && item.status !== 'done' && item.status !== 'dropped');
}

/**
 * Knappen, i den tilstand opgaven er i.
 *
 * Tre tilstande, tre forklaringer - `title` er ikke pynt her, den er det
 * eneste sted, den anden opgaves navn kan staa.
 */
function timerKnapHtml(item, stoerrelse = 15, ekstraKlasse = '') {
  if (!tovoKanTage(item)) return '';
  const denne = tovoKoererPaa(item);
  const anden = !denne && state.tovo.timer;
  const klasse = `timerbtn${denne ? ' koerer' : ''}${anden ? ' optaget' : ''}${ekstraKlasse ? ` ${ekstraKlasse}` : ''}`;
  const titel = denne ? 'Stop the timer'
    : anden ? `Start the timer — this stops "${state.tovo.timer.title}"`
      : 'Start the timer';
  // Stoerrelse og ekstra klasse haenger PAA knappen, saa `opdaterTimerIkoner`
  // kan tegne den samme knap igen uden at kende kaldsstedet.
  return `<button class="${klasse}" data-timer="${esc(item.id)}" data-stop
    data-timer-str="${stoerrelse}" data-timer-klasse="${esc(ekstraKlasse)}"
    aria-label="${esc(titel)}" title="${esc(titel)}">${icon(denne ? 'stands' : 'optag', stoerrelse)}${
  denne ? `<span class="timertid" data-timertid>${esc(forloebet())}</span>` : ''}</button>`;
}

/**
 * Opgaven bag et `data-timer`-id.
 *
 * Fokusskaermen er den ene flade, hvor opgaven IKKE staar i `state.items`:
 * den henter kun den aktuelle skaerms elementer, og fokus overlever, at man
 * navigerer vaek (det er hele pointen med den). `fokus` baerer derfor selv
 * det, knappen skal bruge - og en opgave i fokus er pr. definition en aaben
 * opgave, saa der er ikke en status at slaa op.
 */
function timerItemFor(id) {
  const fra = state.items.find((x) => x.id === id);
  if (fra) return fra;
  if (fokus.itemId !== id) return null;
  return { id, kind: 'task', status: 'next', tovo_task_id: fokus.tovoTaskId || null };
}

/**
 * Minutter som »2h 15m«.
 *
 * FORMATERING, ikke udregning. Tallet kommer faerdigt fra tovo, som har
 * afrundet det efter sin egen indstilling; doda skriver det bare paa engelsk.
 * Det er derfor ikke en anden sandhed - der regnes ikke noget her.
 */
function visMinutter(m) {
  const n = Math.max(0, Math.round(Number(m) || 0));
  const t = Math.floor(n / 60);
  const rest = n % 60;
  if (!t) return `${rest}m`;
  return rest ? `${t}h ${rest}m` : `${t}h`;
}

/**
 * Henter den registrerede tid og skriver den ind i en aaben rude.
 *
 * ÉT kald, naar ruden aabnes - aldrig pr. raekke i en liste. Og kun naar
 * opgaven overhovedet har et modstykke i tovo: har den ikke, er der ingen
 * maaling at vise, og »0m« ville se ud som en.
 *
 * Fejler kaldet, sker der ingenting. En rude, der aabner med en roed besked,
 * fordi en anden server ikke svarede, er vaerre end en rude uden et tal.
 */
async function hentForbrug(item, vaert) {
  if (!vaert || !state.tovo.connected || !item.tovo_task_id) return;
  try {
    const d = await api('GET', `/api/v1/tovo/spent?id=${encodeURIComponent(item.id)}`);
    if (d.minutes === null || d.minutes === undefined) return;
    // Ruden kan vaere lukket imens - saa er der ikke noget at skrive i.
    if (!vaert.isConnected) return;
    const koerer = tovoKoererPaa(item);
    vaert.textContent = `${visMinutter(d.minutes)} tracked in tovo${koerer ? ' — running now' : ''}`;
    vaert.hidden = false;
  } catch { /* en tovo, der ikke svarer, maa ikke kunne spolere ruden */ }
}

/** Sekunder siden start, som ur. Samme form som fokusuret, saa de to stemmer. */
function forloebet() {
  const t = state.tovo.timer;
  if (!t) return '';
  return fokusUr(Math.max(0, Math.floor(Date.now() / 1000 - t.startedAt)));
}

/**
 * Start eller stop - ét sted, saa raekken, ruden og fokusskaermen ikke kan
 * komme til at goere hver sit.
 */
/**
 * Stopper uret. UBETINGET - ingen vurdering af, hvad der koerer.
 *
 * Egen funktion, fordi `slaaTimer` er en VIPPE: den afgoer ud fra tilstanden,
 * om der skal startes eller stoppes. Kalder man den et sted, hvor tilstanden
 * er ryddet, gaetter den forkert og STARTER et ur. Det skete i `stopFokus`,
 * som nulstiller `fokus`, foer den beder om at stoppe - og saa kunne »Stop«
 * paa fokuslinjen saette tidtagningen i gang i stedet (fundet ved at laese
 * min egen diff, 18-09-2026).
 *
 * Reglen: er svaret »stop« allerede afgjort af kaldsstedet, saa brug DEN
 * her. En vippe skal kun bruges, hvor man faktisk mener »skift«.
 */
async function stopTimerNu() {
  try {
    await api('POST', '/api/v1/tovo/stop', {});
    state.tovo.timer = null;
    toast('Timer stopped — the task stays open');
  } catch (ex) {
    toast(erNetvaerksfejl(ex)
      ? 'No connection — the timer is still running in tovo.'
      : ex.message);
  }
  opdaterTimerIkoner();
  tegnFokus();
}

async function slaaTimer(itemId) {
  const item = timerItemFor(itemId);
  const stopper = item ? tovoKoererPaa(item) : false;
  try {
    if (stopper) {
      await api('POST', '/api/v1/tovo/stop', {});
      state.tovo.timer = null;
      toast('Timer stopped — the task stays open');
    } else {
      const d = await api('POST', '/api/v1/tovo/start', { id: itemId });
      state.tovo.timer = d.timer;
      // Foerste gang paa en opgave far den sit modstykke i tovo. Uden at
      // skrive id'et tilbage i den liste, vi allerede har tegnet, ville
      // ikonet ikke kunne se, at det er DENNE opgave, der koerer.
      const raekke = state.items.find((x) => x.id === itemId);
      if (raekke && d.taskId) raekke.tovo_task_id = d.taskId;
      if (fokus.itemId === itemId && d.taskId) fokus.tovoTaskId = d.taskId;
      toast(d.stopped ? 'Timer started — the one that was running has been stopped' : 'Timer started');
    }
  } catch (ex) {
    // Netvaerksfejl faar IKKE en plads i koen (se ovenfor) - kun en aerlig
    // besked. Alt andet er tovos egen, og den siger allerede hvorfor.
    toast(erNetvaerksfejl(ex)
      ? 'No connection — a timer has to be started while you are online.'
      : ex.message);
  }
  opdaterTimerIkoner();
  tegnFokus();
}

/**
 * Henter den koerende timer og tegner ikonerne om.
 *
 * Kaldes ved opstart og hver gang fanen kommer frem. tovo har SSE og opdager
 * selv en timer startet fra telefonen; doda har ikke, og en poll ville koste
 * en rundtur i minuttet doegnet rundt for noget, der kun betyder noget, naar
 * man kigger. `visibilitychange` er svaret.
 */
async function hentTovo() {
  const varForbundet = state.tovo.connected;
  try {
    const d = await api('GET', '/api/v1/tovo/timer');
    state.tovo.connected = !!d.connected;
    state.tovo.timer = d.timer || null;
    state.tovo.url = d.url || '';
    state.tovo.projects = d.projects || [];
  } catch {
    /*
     * En tovo, der ikke svarer, giver ingen fejlbesked: kaldet sker ved hver
     * opstart og hvert faneskift, og en roed besked dér ville vaere stoej om
     * noget, brugeren ikke bad om.
     *
     * Og den kendte timer ryddes IKKE. Det var den foerste udgave, og den var
     * forkert: tovo koerer stadig sin tidtagning - det er kun forbindelsen,
     * der er vaek - saa et ikon, der falder tilbage til »ingenting koerer«,
     * lyver. Vaerre: naeste tryk ville saa vaere en START paa en opgave, der
     * allerede loeb, og tovo ville lukke posten og aabne en ny. Én
     * tidtagning blev til to.
     *
     * Det, vi sidst vidste, er stadig det rigtige svar - og uret taeller fra
     * et starttidspunkt, saa tallet bliver ved med at passe.
     */
  }
  tikTimer();
  // En fokus-session, der er genskabt fra localStorage, kender endnu ikke sin
  // tovo-opgave. Nu er svaret her.
  tovoKnytFokus();
  /*
   * Skiftede svaret paa »er tovo forbundet«, er det ikke nok at rette de
   * knapper, der staar - der staar ingen. Siden blev tegnet, FOER svaret kom
   * (kaldet venter vi med vilje ikke paa), og `opdaterTimerIkoner()` kan kun
   * rette noget, der allerede findes. Uden den her gren dukkede ikonerne
   * foerst op ved naeste sideskift.
   */
  if (state.tovo.connected !== varForbundet && state.user && document.getElementById('pageHost')) {
    tegnSide();
    return;
  }
  opdaterTimerIkoner();
}

/**
 * Retter ikonerne i den side, der allerede staar - i stedet for at tegne
 * hele siden om.
 *
 * En fuld optegning ville sende fokus tilbage til toppen og lukke en aaben
 * inline-redigering, hver gang et svar fra tovo landede. Samme greb som
 * tovos egen `opdaterStjerneKnapper()`.
 */
function opdaterTimerIkoner() {
  document.querySelectorAll('[data-timer]').forEach((el) => {
    const id = el.dataset.timer;
    const item = timerItemFor(id);
    if (!item) return;
    const ny = timerKnapHtml(item, Number(el.dataset.timerStr || 15), el.dataset.timerKlasse || '');
    if (!ny) { el.remove(); return; }
    const skabelon = document.createElement('div');
    skabelon.innerHTML = ny;
    const frisk = skabelon.firstElementChild;
    // Kun klasse, tekst og indhold skiftes. Erstattede vi HELE knappen, ville
    // dens hændelseslytter forsvinde med den, og der ville staa et ikon uden
    // en knap bagved (Sagu, 21-08-2026).
    el.className = frisk.className;
    el.title = frisk.title;
    el.setAttribute('aria-label', frisk.getAttribute('aria-label'));
    el.innerHTML = frisk.innerHTML;
  });
}

/*
 * Sekunderne paa en koerende knap.
 *
 * Ét interval for hele appen, ikke ét pr. knap - og det STOPPES, naar der
 * ikke koerer noget. En timer, der tikker videre uden noget at vise, er den
 * slags, man opdager som et fladt batteri.
 */
let timerTik = null;
function tikTimer() {
  clearInterval(timerTik);
  timerTik = null;
  if (!state.tovo.timer) return;
  timerTik = setInterval(() => {
    if (!state.tovo.timer) { clearInterval(timerTik); timerTik = null; return; }
    const tekst = forloebet();
    document.querySelectorAll('[data-timertid]').forEach((el) => { el.textContent = tekst; });
  }, 1000);
}

/** Binder knapperne i den side, der lige er tegnet. */
function bindTimerKnapper(rod) {
  (rod || document).querySelectorAll('[data-timer]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      slaaTimer(el.dataset.timer);
    });
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.user && state.tovo.connected) hentTovo();
});

/* ------------------------------------------------------ sidebaren */

/*
 * Sidebaren kan foldes helt vaek, sa der kun staar en hamburger tilbage
 * (som i tingdo). Skjult ligger den som et overlay over indholdet i stedet
 * for at skubbe det - ellers ville hele siden hoppe, hver gang man kiggede
 * i menuen.
 *
 * Valget huskes. Pa mobil styrer mediegraensen det i forvejen, og der
 * roerer flaget ingenting.
 */
function navErSkjult() {
  try { return localStorage.getItem('doda_nav_skjult') === '1'; } catch { return false; }
}

function saetNavSkjult(skjult) {
  try { localStorage.setItem('doda_nav_skjult', skjult ? '1' : '0'); } catch { /* privat */ }
  document.body.classList.toggle('navskjult', skjult);
  if (!skjult) document.body.classList.remove('navopen');
  // Brugermenuen haenger fast pa brugerknappen. Foldes sidebaren vaek, mens
  // menuen staar aaben, ville den blive svaevende tilbage over ingenting.
  const menu = document.getElementById('userMenu');
  if (menu) menu.remove();
  const knap = document.getElementById('pinBtn');
  if (knap) {
    const tekst = skjult ? 'Keep the menu open' : 'Hide the menu';
    knap.setAttribute('aria-label', tekst);
    knap.title = tekst;
    knap.classList.toggle('off', skjult);
  }
}

/* ----------------------------------------------------- foldegrupper */

/*
 * »Hvilke gruppeoverskrifter er foldet sammen?«
 *
 * Samme slags valg som sidebaren og `faerdigeFoldet()`: en vane ved DENNE
 * skaerm, ikke en indstilling der skal folge med til telefonen. Derfor
 * localStorage, ikke serveren.
 *
 * Vi gemmer de SAMMENFOLDEDE navne - ikke de udfoldede. Sa dukker en ny
 * kontekst (eller et nyt omraade) altid op udfoldet: det, man lige har
 * lavet, skal kunne ses uden at man forst skal finde ud af, hvor det gemte
 * sig. Og forsvinder en kontekst, ligger dens navn bare tilbage uden at
 * skygge for noget.
 */
function foldedeGrupper(noegle) {
  try {
    const raa = JSON.parse(localStorage.getItem(`doda_fold_${noegle}`) || '[]');
    return new Set(Array.isArray(raa) ? raa : []);
  } catch { return new Set(); }
}

function saetGruppeFoldet(noegle, id, foldet) {
  const sat = foldedeGrupper(noegle);
  if (foldet) sat.add(id); else sat.delete(id);
  try { localStorage.setItem(`doda_fold_${noegle}`, JSON.stringify([...sat])); } catch { /* privat */ }
}

/* Loebenummer til `aria-controls`. Knappen og dens liste skal kunne pege pa
   hinanden, og et gruppenavn duer ikke som DOM-id: det kan indeholde hvad
   som helst, og to skaerme kan tegne den samme gruppe. */
let foldNr = 0;

/**
 * Giver en funktion, der tegner foldbare grupper for ÉN skaerm.
 *
 * `noegle` er skaermens navn i localStorage (fx 'next'), og de foldede
 * navne laeses ÉN gang - ikke en gang pr. gruppe.
 *
 * Overskriften ser ud praecis som `h2.group`; CSS'en under
 * `button.group.foldknap` gentager reglerne, sa listerne ikke skifter
 * udseende, bare fordi overskrifterne blev knapper. Tallet bliver staaende,
 * nar gruppen er foldet sammen - det er hele pointen: man vil vide HVOR
 * MEGET der ligger, uden at se det.
 *
 * Raekkerne bliver STAAENDE i dokumentet (bare `hidden`), som Done-afsnittet
 * pa et projekt. Sa er foldningen ojeblikkelig, og nummereringen i `data-i`
 * holder.
 */
function foldGrupper(noegle) {
  const foldede = foldedeGrupper(noegle);
  return (id, navn, antal, indhold, klasse = 'list') => {
    const foldet = foldede.has(id);
    const domId = `grp${++foldNr}`;
    return `<button class="group meta foldknap" data-fold="${esc(noegle)}" data-foldid="${esc(id)}"
      aria-expanded="${foldet ? 'false' : 'true'}" aria-controls="${domId}">
      ${icon('chevron', 13)} ${esc(navn)} <span class="group-count">${antal}</span>
    </button>
    <div class="${klasse}" id="${domId}"${foldet ? ' hidden' : ''}>${indhold}</div>`;
  };
}

/*
 * Klikket haandteres ÉT sted for hele appen.
 *
 * En foldeknap tegnes om, hver gang listen gor det - og `bindListe()` kores
 * ogsa, nar en ENKELT raekke er tegnet om (`gentegnRaekke`). En lytter pr.
 * knap ville derfor hobe sig op og folde gruppen frem og tilbage ved ét klik.
 * Boblefasen er nok her: knappen ligger ikke inde i en raekke, sa den slas
 * ikke med de lyttere, §7k handler om.
 */
document.addEventListener('click', (e) => {
  const knap = e.target.closest && e.target.closest('.foldknap[data-fold]');
  if (!knap) return;
  const skalFoldes = knap.getAttribute('aria-expanded') === 'true';
  knap.setAttribute('aria-expanded', skalFoldes ? 'false' : 'true');
  const krop = document.getElementById(knap.getAttribute('aria-controls'));
  if (krop) krop.hidden = skalFoldes;
  saetGruppeFoldet(knap.dataset.fold, knap.dataset.foldid, skalFoldes);
});

/**
 * Raekkerne, man kan hoppe til med piletasterne.
 *
 * En raekke i en sammenfoldet gruppe er stadig i dokumentet, men den kan
 * ikke ses - og tastaturet ma ikke kunne lande pa noget usynligt. Vi
 * spoerger efter `[hidden]` frem for at male geometri: det er praecis det
 * flag, foldningen saetter.
 */
function synligeRaekker(vaelger = '.item-row') {
  return [...document.querySelectorAll(vaelger)].filter((r) => !r.closest('[hidden]'));
}

/* ------------------------------------------------------- gem-genvejen */

/*
 * ⌘+Enter (Ctrl+Enter) gemmer en aaben rude, saa man ikke skal efter musen
 * for at afslutte en redigering, man har tastet sig igennem.
 *
 * Genvejen bindes paa den ENKELTE rude med DENS knap - ikke globalt paa
 * `.modal .btn.primary`. Et spoergsmaal som »denne gang eller alle
 * fremtidige?« har ogsaa en primaer knap, og den maa et tastetryk ikke kunne
 * svare paa ved et uheld: den ville aendre hele serien. En rude, der ikke
 * gemmer noget, kalder simpelthen ikke det her.
 *
 * `preventDefault` er ikke pynt - uden den lægger beskrivelsesfeltet et
 * linjeskift ind i samme ombæring.
 *
 * Lytteren sidder paa DOKUMENTET og ikke paa ruden (v103). Paa ruden virkede
 * den kun, mens fokus var inde i den - og klikker man paa en chip, der
 * tegner sig om, falder fokus tilbage til <body>. Saa gjorde ⌘+Enter
 * ingenting, netop efter man havde rettet noget (Andreas, 16-10-2026).
 * Knappen haenger stadig paa sin egen rude: kun den OEVERSTE rude svarer, og
 * har den ingen gem-knap (serie-spoergsmaalet), sker der intet - heller ikke
 * i detaljeruden bagved.
 */
const gemKnapper = new WeakMap();

function bindGemGenvej(host, knap) {
  if (host && knap) gemKnapper.set(host, knap);
}

/* Den rude, man ser: den sidst tilfoejede `.modal` ligger oeverst. */
function oeversteRude() {
  const ruder = document.querySelectorAll('.modal');
  return ruder.length ? ruder[ruder.length - 1] : null;
}

/*
 * ⌘+Enter gemmer og Esc annullerer - i ALLE ruder.
 *
 * Esc trykker paa rudens `[data-esc]`-knap (Cancel, Close, Done), saa den
 * lukker ad den vej, et klik ville. Har ruden ingen, er Esc et klik paa
 * baggrunden - de ruder, der IKKE maa lukke ved et uheld (noeglen og
 * noedkoderne, der kun vises én gang), lytter ikke paa baggrunden, og saa
 * goer Esc heller ingenting dér.
 *
 * Boblefasen med vilje: kommentarfelterne i detaljeruden ejer selv deres
 * ⌘+Enter og stopper den, og lysboksen ejer sin Esc i fangfasen. Hvad et
 * felt har handlet paa (`defaultPrevented`), roerer vi ikke.
 */
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  const gem = e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
  const esc = e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey;
  if (!gem && !esc) return;
  if (document.querySelector('.lightbox')) return;
  const rude = oeversteRude();
  if (!rude) return;
  e.preventDefault();
  if (gem) {
    const knap = gemKnapper.get(rude);
    if (knap && knap.isConnected && !knap.disabled) knap.click();
    return;
  }
  const knap = rude.querySelector('[data-esc]');
  if (knap) knap.click();
  else rude.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});

/* --------------------------------------------------- brugermenuen */

/* Log ud skal kunne naas uden at gaa i indstillingerne. Menuen er en lille
   popover over brugerknappen - samme sted, man i forvejen klikker. */
function visBrugerMenu() {
  const gammel = document.getElementById('userMenu');
  if (gammel) { gammel.remove(); return; }
  const anker = document.getElementById('userBtn');
  if (!anker) return;

  const host = document.createElement('div');
  host.className = 'usermenu';
  host.id = 'userMenu';
  host.innerHTML = `
    <div class="usermenu-head">
      <div class="usermenu-name">${esc(visNavn(state.user.username))}</div>
      <div class="meta">Signed in${state.config.secureContext ? '' : ' · plain http'}</div>
    </div>
    <button class="usermenu-item" data-go="guide">${icon('guide', 17)}<span>Guide</span></button>
    <button class="usermenu-item" data-go="settings">${icon('settings', 17)}<span>Settings</span></button>
    <button class="usermenu-item" data-go="shortcuts">${icon('log', 17)}<span>Keyboard shortcuts</span></button>
    <button class="usermenu-item danger" data-go="logout">${icon('out', 17)}<span>Log out</span></button>`;

  const r = anker.getBoundingClientRect();
  host.style.left = `${Math.round(r.left)}px`;
  host.style.bottom = `${Math.round(window.innerHeight - r.top + 8)}px`;
  document.body.appendChild(host);

  const luk = () => host.remove();
  host.querySelectorAll('[data-go]').forEach((el) => {
    el.addEventListener('click', async () => {
      const hvad = el.dataset.go;
      luk();
      if (hvad === 'settings') gaaTil('settings');
      else if (hvad === 'guide') gaaTil('guide');
      else if (hvad === 'shortcuts') visGenveje();
      else {
        await api('POST', '/api/logout', {});
        state.user = null;
        // Koen og fokus hoerer til den bruger, der lige gik.
        try { localStorage.removeItem('doda_focus'); } catch { /* privat */ }
        render();
      }
    });
  });
  // Ét klik udenfor lukker igen. setTimeout, sa klikket der AABNEDE menuen
  // ikke lukker den med det samme.
  setTimeout(() => {
    document.addEventListener('click', function udenfor(e) {
      if (host.isConnected && !host.contains(e.target) && e.target !== anker) {
        luk();
        document.removeEventListener('click', udenfor);
      }
    });
  }, 0);
}

/* --------------------------------------------------- sideoversigten */

/*
 * Notion-agtig oversigt i hoejre side: en stak streger, én pr. afsnit, som
 * folder sig ud med teksten, naar musen er over den.
 *
 * Den bor i <body>, ikke i #pageHost. Alt inde i pageHost bliver skiftet ud
 * ved hver optegning, og sa ville oversigten forsvinde - samme grund som
 * fokusbjaelken ligger fast i body (RUNE-ERFARINGER, F8).
 */
const tocState = { punkter: [], aktiv: -1 };

function byggToc() {
  const rail = document.getElementById('tocRail');
  if (!rail) return;
  const host = document.getElementById('pageHost');
  /*
   * Kun sidens egne afsnit. En modal har ogsaa h2'er, men den ligger i body og
   * bliver derfor ikke fanget her.
   *
   * Og kun dem, der faktisk SES: indstillingerne tegner alle faner og skjuler
   * de andre med `hidden` (§9f). Uden filteret listede oversigten alle seksten
   * afsnit, uanset hvilken fane man stod paa - og klikkede man paa et af dem,
   * skete der ingenting, fordi maalet var skjult (Andreas, 02-09-2026).
   *
   * `closest('[hidden]')` og ikke `offsetParent`: sidst i en optegning kan
   * elementer endnu ikke have en layout-kasse, og saa ville ALT se skjult ud.
   */
  const fundne = host
    ? [...host.querySelectorAll('h2')].filter((h) => !h.closest('[hidden]'))
    : [];

  // Under to afsnit er der ingen oversigt at lave, og pa en telefon ville
  // en fast stribe i hoejre side ligge oven i indholdet.
  if (fundne.length < 2 || smalSkaerm()) {
    rail.hidden = true;
    rail.innerHTML = '';
    tocState.punkter = [];
    return;
  }

  tocState.punkter = fundne.map((el, i) => {
    if (!el.id) el.id = `afsnit-${i}`;
    // Tallet i .group-count hoerer til overskriften, ikke til navnet.
    const taeller = el.querySelector('.group-count');
    const navn = (taeller ? el.textContent.replace(taeller.textContent, '') : el.textContent).trim();
    return { el, navn: navn || `Section ${i + 1}` };
  });
  tocState.aktiv = -1;

  rail.innerHTML = tocState.punkter.map((p, i) => `
    <button class="toc-item" data-toc="${i}" title="${esc(p.navn)}">
      <span class="toc-dash"></span><span class="toc-tekst">${esc(p.navn)}</span>
    </button>`).join('');
  rail.hidden = false;

  rail.querySelectorAll('[data-toc]').forEach((el) => {
    el.addEventListener('click', () => {
      const p = tocState.punkter[Number(el.dataset.toc)];
      if (p) p.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  markerToc();
}

/** Afsnittet, der lige er rullet forbi toppen, er det man er i. */
function markerToc() {
  if (!tocState.punkter.length) return;
  let i = 0;
  for (let n = 0; n < tocState.punkter.length; n++) {
    if (tocState.punkter[n].el.getBoundingClientRect().top <= 140) i = n;
  }
  if (i === tocState.aktiv) return;
  tocState.aktiv = i;
  const rail = document.getElementById('tocRail');
  if (!rail) return;
  rail.querySelectorAll('[data-toc]').forEach((el) => {
    el.classList.toggle('on', Number(el.dataset.toc) === i);
  });
}

// Én rAF pr. rulning: getBoundingClientRect pa hvert afsnit ved hvert
// scroll-tick ville ellers laese layout hundredvis af gange i sekundet.
let tocVenter = false;
const tocRullet = () => {
  if (tocVenter || !tocState.punkter.length) return;
  tocVenter = true;
  requestAnimationFrame(() => { tocVenter = false; markerToc(); });
};
// Begge, som registrerRullevagt(): under mobilgraensen er det body, der ruller
// (§6c), og rulle-haendelser bobler ikke op til window. I dag skjuler byggToc()
// oversigten dér, men den dag den vises pa en telefon, skal den kunne foelge med.
window.addEventListener('scroll', tocRullet, { passive: true });
document.body.addEventListener('scroll', tocRullet, { passive: true });

// Skiftes der mellem telefon og desktop, skal oversigten med.
window.addEventListener('resize', () => { byggToc(); });

/* ------------------------------------------------------------ connector */

/**
 * Adressen at vende tilbage til, naar man er logget ind.
 *
 * Serveren sender ?next=/oauth/authorize?... hertil, naar en connector beder
 * om samtykke og der ingen session er. KUN den ene sti accepteres - alt andet
 * ville vaere en aaben viderestilling, og en connector-godkendelse er
 * praecis det sted, hvor man ikke skal kunne lokkes videre.
 */
function oauthNaeste() {
  try {
    const n = new URLSearchParams(location.search).get('next') || '';
    return n.startsWith('/oauth/authorize?') ? n : null;
  } catch { return null; }
}

/**
 * ?item=<id> aabner ét bestemt element.
 *
 * Kalenderfeedet peger herind, saa man kan springe fra en deadline i sin
 * kalender til opgaven i doda. Adressen ryddes bagefter: en genindlaesning
 * skal ikke aabne ruden igen, og id'et hoerer ikke hjemme i historikken.
 */
async function aabnFraAdressen() {
  let id = null;
  let visning = null;
  try {
    const q = new URLSearchParams(location.search);
    id = q.get('item');
    visning = q.get('view');
  } catch { id = null; }

  /*
   * `?view=review` - dét, en push om den ugentlige gennemgang lander paa.
   *
   * Uden den ville notifikationen aabne forsiden, og saa skulle man klikke
   * »Start« i baandet bagefter. En besked, der beder om en handling, skal
   * lande dér, hvor handlingen sker.
   */
  if (visning === 'review' && state.user) {
    try { history.replaceState(null, '', location.pathname); } catch { /* ligegyldigt */ }
    gaaTil('review');
    return;
  }

  if (!id || !state.user) return;
  try { history.replaceState(null, '', location.pathname); } catch { /* ligegyldigt */ }
  try {
    const d = await api('GET', `/api/v1/items/${encodeURIComponent(id)}`);
    // state.items skal kende elementet: detaljeruden slaar op i den, naar
    // den gemmer og gentegner.
    if (!state.items.some((x) => x.id === d.item.id)) state.items = [d.item, ...state.items];
    aabnElement(d.item);
  } catch (ex) {
    // Slettet, eller et id fra en gammel kalenderpost. Sig det roligt.
    toast(ex.status === 404 ? 'That item is gone — it was deleted.' : ex.message);
  }
}

/** Kaldes efter login. Returnerer true, hvis siden er paa vej et andet sted hen. */
function fortsaetTilConnector() {
  const n = oauthNaeste();
  if (!n) return false;
  location.replace(n);
  return true;
}

/* --------------------------------------------------------------- start */

(async function start() {
  anvendTema(nuvaerendeTema());
  try {
    state.config = await api('GET', '/api/public-config');
    document.title = state.config.appName || 'doda';
    const me = await api('GET', '/api/me');
    state.user = me.user;
    // Var jeg allerede logget ind, da connectoren sendte mig herhen, skal
    // jeg slet ikke se appen - kun samtykkesiden.
    if (state.user && fortsaetTilConnector()) return;
    if (state.user) await hentState();
    hentSessionsting();
  } catch (ex) {
    document.getElementById('root').innerHTML =
      `<div class="gate"><div class="card"><div class="brand">${icon('logo', 26)} doda</div>
       <p class="lead" style="text-align:center">Could not reach the server.<br>${esc(ex.message)}</p></div></div>`;
    return;
  }
  render();
  registrerSW();
  lytPaaForbindelse();
  gendanFokus();
  aabnFraAdressen();
})();

/* ---- p2_omni.js ---- */
'use strict';
/* doda - kommandopaletten. Ét felt der bade soeger, opretter og navigerer.
   Oprettelse star altid oeverst og kan altid nas med Enter: soegning ma
   aldrig komme i vejen for fangst (handover §5.1). */

/* Foerste tegn vaelger en TILSTAND. Pillen inde i feltet og legenden i bunden
   viser hvilken - sa man aldrig er i tvivl om, hvad Enter kommer til at gore. */
/*
 * Er Sagu forbundet? Hentes ÉN gang, naar appen er tegnet.
 *
 * Ikke pr. tastetryk og ikke pr. optegning: svaret aendrer sig kun, naar man
 * selv har vaeret i Settings, og et kald pr. bogstav ville vaere en rundtur
 * for et ja/nej, der stod fast (RUNE-ERFARINGER, doda v27).
 */
let saguKlar = false;

async function tjekSagu() {
  try { saguKlar = !!(await api('GET', '/api/v1/sagu')).connected; } catch { saguKlar = false; }
}

const MODER = {
  // Legenden skal naevne ALT, parseren kan i den tilstand. Naevner den mindre,
  // findes funktionen i praksis ikke - det var praecis derfor "/projekt" var
  // ubrugt indtil v4, selv om paletten lovede det.
  '+': { id: 'task', pil: '+ New Task', ph: 'Task title… try !tomorrow at 9',
    // `: area` staar med mellemrum EFTER kolonet, fordi det er saadan den
    // skrives - legenden er en kravspecifikation (§v9) og skal vise formen.
    // `%` foejes til i `MODE_LEGENDE()`, naar tovo er forbundet - en legende,
    // der lover mere end koden kan, er den fejl, »/projekt« var i fire
    // versioner (RUNE-ERFARINGER, doda v9).
    legend: ['/ project', '# context', '! date', '~ hide until', ': area', '> stage'], enter: 'Create' },
  '*': { id: 'note', pil: '* New Note', ph: 'Note title…', legend: ['/ project', '# context'], enter: 'Create' },
  '/': { id: 'project', pil: '/ Projects', ph: 'Find or create a project…', legend: [], enter: 'Open' },
  '#': { id: 'context', pil: '# Contexts', ph: 'Find or create a context…', legend: [], enter: 'Open' },
  ':': { id: 'area', pil: ': Areas', ph: 'Find or create an area…', legend: [], enter: 'Open' },
};

/* De tre navigations-tilstande er ens pa alt andet end hvad de hedder og
   hvor de gemmer. Ét sted, sa en ny slags ikke skal tilfoejes fem steder. */
const NAVIGATION = {
  '/': { kilde: () => state.projects, hvad: 'project', flertal: 'projects', ikon: 'projects', sti: '/api/v1/projects', felt: 'project' },
  '#': { kilde: () => state.contexts, hvad: 'context', flertal: 'contexts', ikon: 'contexts', sti: '/api/v1/contexts', felt: 'context' },
  ':': { kilde: () => state.areas, hvad: 'area', flertal: 'areas', ikon: 'someday', sti: '/api/v1/areas', felt: 'area' },
};

/* Legenden er en kravspecifikation (doda v9): naevner den "* note", skal den
   tilstand findes. Derfor bygges den efter tilstanden, ikke som en konstant. */
const standardLegend = () => ['+ task']
  .concat(state.notesEnabled ? [saguKlar ? '* note in Sagu' : '* note'] : [])
  .concat(['/ projects', '# contexts', ': areas', '? help']);

const omniState = {
  mode: null,          // et tegn fra MODER, eller null
  tolket: null,
  resultater: [],
  valgt: 0,
  raekker: [],
  bekraeft: null,      // {contexts:[], project} - ukendte navne der skal godkendes
  soegeTimer: null,
  soegeToken: 0,
  // Filer, der er trukket ind, men endnu ikke sendt. De VENTER paa titlen:
  // en fil maa ikke oprette noget bag om brugeren, og et Esc skal kunne
  // fortryde det hele uden at efterlade en opgave, ingen bad om.
  filer: [],
};

function omniEl() { return document.getElementById('omni'); }
function omniKort() { return document.getElementById('omniCard'); }

/* Tolkningen sker LOKALT med den samme parser, serveren bruger. Ingen
   netvaerkskald pr. tastetryk - chipsene skal foelge fingrene. */
function tolkNu(tekst) {
  const p = (typeof dodaParse !== 'undefined') ? dodaParse : null;
  if (!p) return null;
  // I note-tilstand tolkes teksten, som om praefikset stod der.
  return p.tolkFangst(omniState.mode === '*' ? `* ${tekst}` : tekst);
}

/* ------------------------------------------------ forslag mens man skriver */

/*
 * Skriver man `/dod` midt i en linje, skal de projekter, der matcher, kunne
 * ses - ellers er den eneste vej til det rigtige navn at huske det.
 *
 * Det er ikke en soegning: den kigger paa den MARKOER, markoeren staar i.
 * Reglerne foelger parseren (app/shared/parse.js), for ellers ville paletten
 * foreslaa noget, teksten bagefter bliver tolket anderledes:
 *   - markoeren skal staa ved linjestart eller efter et mellemrum
 *     (ellers ville "navn@eksempel.dk" udloese en projektliste)
 *   - navnet er ét ord af bogstaver, tal, _ og -
 *   - der maa ikke vaere naaet et mellemrum efter markoeren
 */
/*
 * Stadierne. En FAST liste - modsat projekter og kontekster, som brugeren
 * selv laver. `name` er dét, der skrives ind, saa man ser, hvad man faar.
 *
 * »Hvis jeg laver en > saa skal den vise en liste med de valgmuligheder der
 * er« (Andreas, 26-08-2026): ellers skal man huske de fire ord, og en markoer,
 * man skal huske udenad, bliver ikke brugt.
 */
const STADIE_FORSLAG = [
  { name: 'next', vis: 'Next Actions', ikon: 'next' },
  { name: 'waiting', vis: 'Waiting For', ikon: 'waiting' },
  { name: 'someday', vis: 'Someday', ikon: 'someday' },
  { name: 'inbox', vis: 'Inbox', ikon: 'inbox' },
];

const MARKOER_KILDE = {
  '/': { hvad: 'project', kilde: () => state.projects, ikon: 'projects' },
  '@': { hvad: 'project', kilde: () => state.projects, ikon: 'projects' },
  '#': { hvad: 'context', kilde: () => state.contexts, ikon: 'contexts' },
  ':': { hvad: 'area', kilde: () => state.areas, ikon: 'someday' },
  /* `fast`: stadierne skal IKKE sorteres alfabetisk. De staar i menuens
     raekkefoelge med de hyppigste oeverst - alfabetisk ville sætte `inbox`
     foerst, som er den, man sjaeldnest skriver, fordi den er standarden. */
  '>': { hvad: 'stage', kilde: () => STADIE_FORSLAG, ikon: 'next', fast: true },
};

/** Hvilken markoer staar markoeren (caret'en) i? Null, hvis ingen. */
function markoerVedCaret() {
  const el = omniEl();
  if (!el) return null;
  // Navigations-tilstandene har deres egen liste; der er intet inline at gaette paa.
  if (omniState.mode && !'+*'.includes(omniState.mode)) return null;
  const pos = el.selectionStart;
  if (pos === null || pos === undefined) return null;
  const foer = el.value.slice(0, pos);
  const m = foer.match(/(^|\s)([/@#>])([\p{L}\p{N}_-]*)$/u);
  if (m) return { tegn: m[2], delvist: m[3], start: pos - m[3].length - 1, slut: pos };
  /* Omraadet skriver man `: Navn` - med mellemrum paa begge sider. Derfor sit
     eget moenster: mellemrummet efter kolonet er en del af markoeren, ikke af
     navnet, og `start` skal pege paa kolonet, saa Tab erstatter det hele. */
  const mo = foer.match(/(^|\s)(:)\s([\p{L}\p{N}_-]*)$/u);
  if (mo) return { tegn: ':', delvist: mo[3], start: pos - mo[3].length - 2, slut: pos };
  return null;
}

/** Rækker til paletten: de navne, der matcher det halvskrevne. */
function forslagsRaekker() {
  const t = markoerVedCaret();
  if (!t) return [];
  const k = MARKOER_KILDE[t.tegn];
  if (!k) return [];
  const q = t.delvist.toLowerCase();
  // Det, der BEGYNDER med det skrevne, foerst. Med ren "indeholder"-sortering
  // foreslog "/hus" projektet Sommerhus foer "Hus og have" - og Tab satte det
  // forkerte navn ind. Naar man fuldfoerer et navn, vejer begyndelsen tungest.
  const fundne = k.kilde().filter((x) => !q || x.name.toLowerCase().includes(q));
  return (k.fast
    // Kun det, der BEGYNDER med det skrevne, flyttes frem; resten beholder
    // sin plads. Ellers ville `>n` liste inbox og waiting alfabetisk.
    ? fundne.slice().sort((a, b) =>
      (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1))
    : fundne.slice().sort((a, b) => {
      const aa = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bb = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return aa - bb || a.name.localeCompare(b.name);
    }))
    .slice(0, 6)
    .map((x) => ({
      type: 'forslag',
      navn: x.name,
      tegn: t.tegn,
      // Stadierne baerer deres eget ikon: de fire ser ens ud som ord, og
      // ikonet er dét, der goer dem til de lister, man kender fra menuen.
      ikon: x.ikon || k.ikon,
      hvad: x.vis ? x.vis.toLowerCase() : k.hvad,
      token: t,
    }));
}

/**
 * Saetter det fulde navn ind i stedet for det halvskrevne.
 *
 * Navne med mellemrum saettes i anfoerselstegn - parseren laeser `@"To ord"`,
 * og uden dem ville kun det foerste ord blive til projektet.
 */
function fuldfoerMarkoer(raekke) {
  const el = omniEl();
  const t = raekke.token;
  const navn = /[\s]/.test(raekke.navn) ? `"${raekke.navn}"` : raekke.navn;
  // Omraadet skrives `: Navn` - mellemrummet efter kolonet er en del af
  // formen, ikke pynt. Uden det ville Tab saette `:Navn`, som parseren med
  // vilje IKKE laeser som et omraade.
  const ind = t.tegn === ':' ? `: ${navn} ` : `${t.tegn}${navn} `;
  el.value = el.value.slice(0, t.start) + ind + el.value.slice(t.slut);
  const nyPos = t.start + ind.length;
  el.focus();
  el.setSelectionRange(nyPos, nyPos);
  omniState.valgt = 0;
  opdaterOmni();
}

function ukendteNavne(tolket) {
  if (!tolket) return { contexts: [], project: null };
  const kendteK = new Set(state.contexts.map((c) => c.name.toLowerCase()));
  const kendteP = new Set(state.projects.map((p) => p.name.toLowerCase()));
  return {
    contexts: tolket.contexts.filter((n) => !kendteK.has(n.toLowerCase())),
    project: tolket.project && !kendteP.has(tolket.project.toLowerCase()) ? tolket.project : null,
  };
}

/* ------------------------------------------------------------ tilstand */

function saetMode(tegn) {
  // Er noter slaaet fra, findes note-tilstanden ikke. Uden det her ville
  // "*" aabne en tilstand, hvis resultat man bagefter ikke kunne finde.
  if (tegn === '*' && !state.notesEnabled) tegn = null;
  omniState.mode = tegn;
  const el = omniEl();
  const pil = document.getElementById('omniMode');
  if (!el || !pil) return;
  const m = tegn ? MODER[tegn] : null;
  pil.hidden = !m;
  pil.textContent = m ? m.pil : '';
  el.placeholder = m ? m.ph : 'Just type to Capture, Navigate and Find';
  omniKort().classList.toggle('moded', !!m);
}

function tegnLegend() {
  const host = document.getElementById('omniLegend');
  if (!host) return;
  const m = omniState.mode ? MODER[omniState.mode] : null;
  /*
   * `%` er den ENESTE post i legenden, der afhaenger af noget: uret bor i
   * tovo, og er den ikke forbundet, findes markoeren ikke. Legenden er en
   * kravspecifikation - staar der noget, skal det virke.
   *
   * Den laegges til HER og ikke i `MODER`, fordi `MODER` er en konstant, der
   * laeses én gang ved indlaesning, mens forbindelsen kan skifte under en
   * session (man kan forbinde tovo og gaa direkte til paletten).
   */
  const dele = m
    ? (m.id === 'task' && state.tovo.connected ? m.legend.concat('% start timer') : m.legend)
    : standardLegend();
  const enter = m ? m.enter : 'Select';
  host.innerHTML = `
    <span class="legend-keys">${dele.map((d) => {
    const mellemrum = d.indexOf(' ');
    return `<span class="legend-item"><kbd>${esc(d.slice(0, mellemrum))}</kbd>${esc(d.slice(mellemrum + 1))}</span>`;
  }).join('<span class="legend-dot">·</span>')}</span>
    <span class="legend-nav"><span class="legend-item">↑ ↓ Navigate</span>
      <span class="legend-item">↵ ${esc(enter)}</span></span>`;
}

/* ------------------------------------------------------------- chips */

function tegnChips() {
  const host = document.getElementById('omniChips');
  if (!host) return;
  const t = omniState.tolket;
  const raa = omniEl() ? omniEl().value.trim() : '';
  // Navigations-tilstandene har ingen tolkning at vise.
  if ((!raa && !omniState.filer.length) || (omniState.mode && !'+*'.includes(omniState.mode))) { host.innerHTML = ''; return; }
  /*
   * En ventende fil har et × (Andreas, 16-10-2026): et indsat skaermbillede,
   * man fortryder, kunne kun fjernes med Esc - og Esc tog titlen med. Krydset
   * fjerner KUN filen; resten af fangsten bliver staaende.
   */
  const filChips = omniState.filer.map((f, i) => `<span class="chip filchip">${esc(`📎 ${f.name}`)}<button
    class="filchip-x" data-fjernfil="${i}" aria-label="Remove ${esc(f.name)}" title="Remove">×</button></span>`).join('');
  if (!t) { host.innerHTML = filChips; return; }

  // Ventende filer staar foerst: de er det mest overraskende i feltet.
  host.innerHTML = filChips + chipHtml(fangstChips(t));
}

const chipHtml = (chips) => chips.map(([tekst, slags]) =>
  `<span class="chip${slags === 'neutral' ? ' neutral' : ''}">${esc(tekst)}</span>`).join('');

/** Tolkningen som chips: [tekst, slags]. Delt med AI-forslagene (pa_ai.js). */
function fangstChips(t) {
  const chips = [];
  /* Udfylder skaermen noget, skal det staa HER, foer man trykker Enter -
     ellers sker det bag om ryggen paa brugeren, og det er praecis den slags
     tavse hjaelpsomhed, en chip-raekke findes for at afsloere.
     Teksten vinder, saa chippen udebliver, naar man selv har skrevet det. */
  const skaerm = skaermensUdfyldning();
  if (skaerm && t.kind !== 'note'
    && !(skaerm.project && t.project) && !(skaerm.context && t.contexts.length)) {
    chips.push([`→ ${skaerm.vis}`, 'neutral']);
  }
  for (const c of t.contexts) chips.push([`#${c}`, 'accent']);
  if (t.project) chips.push([`@${t.project}`, 'accent']);
  if (t.due) chips.push([`⏰ ${visDato(t.due.dato)}${t.due.tid ? ` ${t.due.tid}` : ''}`, 'accent']);
  if (t.defer) chips.push([`hidden until ${visDato(t.defer)}`, 'neutral']);
  if (t.note) chips.push(['+ description', 'neutral']);
  /*
   * `%` skal SES, foer man trykker Enter. Chip-raekken findes netop for at
   * afsloere det, der ellers ville ske bag om ryggen paa brugeren - og en
   * tidtagning, der gaar tavst i gang, er en, man glemmer at stoppe.
   *
   * Er tovo ikke forbundet, siges det HER og ikke bagefter: chippen er
   * stedet, hvor man kan naa at fjerne tegnet igen.
   */
  if (t.startTimer && t.kind !== 'note') {
    chips.push([state.tovo.connected ? '⏺ start timer' : '⏺ no tovo — no timer',
      state.tovo.connected ? 'accent' : 'neutral']);
  }

  // Gentagelsen skal staa SKREVET UD. Forskellen mellem "fast plan" og "fra
  // fuldfoerelse" er ét udrabstegn i teksten - chippen er det eneste sted,
  // valget bliver tydeligt for brugeren (DESIGN.md §3, handover §5.6).
  if (t.recurrenceText) {
    const g = (typeof dodaParse !== 'undefined') ? dodaParse.tolkGentagelse(t.recurrenceText) : null;
    chips.push(g ? [`↻ ${dodaParse.beskrivGentagelse(g)}`, 'accent']
      : [`↻ didn't understand "${t.recurrenceText}"`, 'neutral']);
  }
  for (const w of t.warnings) {
    if (w !== 'gentagelse') chips.push([w.replace('forstod ikke datoen', "didn't understand the date"), 'neutral']);
  }
  return chips;
}

function visDato(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dato = new Date(y, m - 1, d);
  const iDag = new Date(state.today ? `${state.today}T00:00:00` : Date.now());
  const dage = Math.round((dato - new Date(iDag.getFullYear(), iDag.getMonth(), iDag.getDate())) / 86400000);
  if (dage === 0) return 'today';
  if (dage === 1) return 'tomorrow';
  if (dage === -1) return 'yesterday';
  if (dage > 1 && dage < 7) return dato.toLocaleDateString('en-GB', { weekday: 'long' });
  return dato.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/* ------------------------------------------------------------ raekker */

function byggRaekker() {
  const raa = omniEl().value.trim();
  const raekker = [];
  const mode = omniState.mode;

  // Navigation: vis det, man kan springe til - og tilbyd at oprette det,
  // der ikke findes endnu.
  if (NAVIGATION[mode]) {
    const n = NAVIGATION[mode];
    const kilde = n.kilde();
    const traf = kilde.filter((x) => !raa || x.name.toLowerCase().includes(raa.toLowerCase()));
    for (const x of traf.slice(0, 12)) {
      raekker.push({
        type: 'goto', mode, id: x.id, titel: x.name,
        under: mode === '/' ? `${x.open_count || 0} open` : n.hvad,
        ikon: n.ikon,
      });
    }

    // Oprettelsen staar NEDERST her, modsat fangst-tilstanden. I fangst er
    // det nye det normale; her er det at springe hen til noget, man har.
    // Med oprettelsen oeverst ville Enter lave en dublet, hver gang man
    // skrev de foerste bogstaver af et navn, der allerede findes.
    const findes = raa && kilde.some((x) => x.name.toLowerCase() === raa.toLowerCase());
    if (raa && !findes) raekker.push({ type: 'nyt', mode, navn: raa, ikon: n.ikon, hvad: n.hvad });

    if (!raekker.length) {
      raekker.push({ type: 'tom', titel: `No ${n.flertal} yet`,
        under: `Type a name to create your first one` });
    }
    return raekker;
  }

  if (!raa) return raekker;

  if (omniState.bekraeft) {
    const b = omniState.bekraeft;
    // Omraadet skal med her ogsaa - ellers ville et nyt omraade blive oprettet
    // uden at nogen blev spurgt, mens et nyt projekt bliver det.
    const nye = [...b.contexts.map((n) => `#${n}`),
      ...(b.project ? [`@${b.project}`] : []),
      ...(b.area ? [`: ${b.area}`] : [])];
    raekker.push({
      type: 'confirm',
      titel: `Create ${nye.join(' and ')}?`,
      under: 'Press Enter again to create them along with the task.',
    });
  } else {
    const t = omniState.tolket;
    /*
     * Er Sagu forbundet, er `*` en note I SAGU - ikke et valg mellem to steder.
     *
     * Frem til v43 stod Sagu-noten som en raekke MERE, saa foerste plads var
     * uroert og ét Enter fangede det samme som i gaar (handover §5.1). Men
     * naar noterne bor i Sagu, er to raekker to steder at lede efter den
     * samme note bagefter, og valget skal traeffes forfra hver gang. Andreas
     * bad om det 21-08-2026: er der koblet en note-app paa, hoerer noterne
     * DERTIL.
     *
     * De noter, der allerede ligger i doda, bliver liggende og kan stadig
     * naas under Notes - det er kun VEJEN IND, der lukkes (DESIGN §v35).
     */
    const iSagu = mode === '*' && saguKlar && (t && t.title ? t.title : raa).trim();
    if (!iSagu) {
      raekker.push({
        type: 'create',
        titel: t && t.title ? t.title : raa,
        under: mode === '*' ? 'NEW NOTE' : mode === '+' ? 'NEW TASK' : 'QUICK CAPTURE',
      });
    } else {
      raekker.push({
        type: 'sagunote',
        titel: t && t.title ? t.title : raa,
        // Hele linjen, som den blev skrevet. Noten i Sagu skal hedde det
        // tolkede (uden markoerer), men OPGAVEN i doda skal have @projekt,
        // #kontekst og !dato med - de gaar tabt, hvis kun titlen sendes.
        linje: raa,
        under: 'NEW NOTE IN SAGU · linked both ways',
      });
    }
  }

  // Forslagene staar UNDER oprettelsen. Ét Enter skal stadig fange - det er
  // appens aeldste regel (handover §5.1) - saa listen maa aldrig skubbe
  // oprettelsen ned fra foerste plads. Tab tager det oeverste forslag.
  for (const f of forslagsRaekker()) raekker.push(f);

  for (const item of omniState.resultater) raekker.push({ type: 'item', item });
  return raekker;
}

function tegnPanel() {
  const panel = document.getElementById('omniPanel');
  if (!panel) return;
  omniState.raekker = byggRaekker();
  if (!omniState.raekker.length) { panel.hidden = true; panel.innerHTML = ''; return; }
  if (omniState.valgt >= omniState.raekker.length) omniState.valgt = 0;

  panel.innerHTML = omniState.raekker.map((r, i) => {
    const valgt = i === omniState.valgt ? ' aria-selected="true"' : '';
    if (r.type === 'item') {
      const it = r.item;
      const faerdig = it.status === 'done' || it.status === 'dropped';
      return `<button class="omni-row${faerdig ? ' dim' : ''}"${valgt} data-i="${i}">
        ${icon(it.kind === 'note' ? 'note' : 'next')}
        ${/* IKKE linkify her. Soegeraekken er en <button>, og et <a> inde i en
       knap er ugyldig HTML - og forkert: raekken findes for at AABNE opgaven,
       ikke for at forlade den. Titlen staar raa, praecis som man skrev den. */ ''}
        <span class="omni-row-main"><span class="omni-row-title">${esc(it.title)}</span>
        <span class="omni-row-sub">${esc(statusNavn(it.status))}${it.contexts.length ? ` · ${it.contexts.map((c) => `#${c.name}`).join(' ')}` : ''}</span></span>
      </button>`;
    }
    if (r.type === 'tom') {
      return `<div class="omni-row empty-row"><span class="omni-row-main">
        <span class="omni-row-title">${esc(r.titel)}</span>
        <span class="omni-row-sub">${esc(r.under)}</span></span></div>`;
    }
    if (r.type === 'goto') {
      return `<button class="omni-row"${valgt} data-i="${i}">
        ${icon(r.ikon)}<span class="omni-row-main">
        <span class="omni-row-title">${esc(r.titel)}</span>
        <span class="omni-row-sub">${esc(r.under)}</span></span></button>`;
    }
    if (r.type === 'forslag') {
      return `<button class="omni-row"${valgt} data-i="${i}">
        ${icon(r.ikon)}<span class="omni-row-main">
        <span class="omni-row-title">${esc(r.tegn)}${esc(r.navn)}</span>
        <span class="omni-row-sub">${esc(r.hvad)} · tab to insert</span></span></button>`;
    }
    if (r.type === 'nyt') {
      return `<button class="omni-row"${valgt} data-i="${i}">
        ${icon('plus')}<span class="omni-row-main">
        <span class="omni-row-title">${esc(r.navn)}</span>
        <span class="omni-row-sub">NEW ${esc(r.hvad.toUpperCase())}</span></span></button>`;
    }
    // Quick Capture: den store, fremhaevede raekke.
    return `<button class="omni-row big${r.type === 'confirm' ? ' confirm' : ''}"${valgt} data-i="${i}">
      <span class="omni-plus">${icon(r.type === 'confirm' ? 'next' : 'plus', 20)}</span>
      <span class="omni-row-main"><span class="omni-row-title">${esc(r.titel)}</span>
      ${r.type === 'confirm' ? `<span class="omni-row-sub">${esc(r.under)}</span>` : ''}</span>
      ${r.type === 'confirm' ? '' : `<span class="omni-badge">${esc(r.under)}</span>`}
    </button>`;
  }).join('');
  panel.hidden = false;

  panel.querySelectorAll('button.omni-row').forEach((el) => {
    el.addEventListener('mouseenter', () => { omniState.valgt = Number(el.dataset.i); markerValgt(); });
    el.addEventListener('mousedown', (e) => e.preventDefault());   // behold fokus i feltet
    el.addEventListener('click', () => { omniState.valgt = Number(el.dataset.i); aktiver(); });
  });
}

function markerValgt() {
  document.querySelectorAll('#omniPanel .omni-row').forEach((el, i) => {
    if (i === omniState.valgt) el.setAttribute('aria-selected', 'true');
    else el.removeAttribute('aria-selected');
  });
}

const STATUS_NAVNE = {
  inbox: 'Inbox', next: 'Next', queued: 'Queued', waiting: 'Waiting for',
  someday: 'Someday', done: 'Done', dropped: 'Dropped',
};
const statusNavn = (s) => STATUS_NAVNE[s] || s;

/* ------------------------------------------------------------ soegning */

function planlaegSoegning() {
  clearTimeout(omniState.soegeTimer);
  /*
   * Soeg paa den TOLKEDE titel, ikke paa den raa linje.
   *
   * Skrev man "test /dod", blev hele strengen sendt afsted - og de
   * resultater, der stod der, mens man skrev "test", forsvandt i samme
   * oejeblik man begyndte paa projektet. Markoererne hoerer til tolkningen,
   * ikke til det, man leder efter; brugeren har stadig kun skrevet "test".
   */
  const t = omniState.tolket;
  const q = ((t && t.title) || omniEl().value).trim();
  // Navigation soeger lokalt; kun fritekst og opgave-tilstand spoerger serveren.
  if (q.length < 2 || (omniState.mode && omniState.mode !== '+')) {
    omniState.resultater = [];
    tegnPanel();
    return;
  }
  omniState.soegeTimer = setTimeout(async () => {
    const token = ++omniState.soegeToken;
    try {
      const d = await api('GET', `/api/v1/search?q=${encodeURIComponent(q)}`);
      // Et aeldre svar ma aldrig overskrive et nyere - ellers blinker
      // resultaterne tilbage til noget, brugeren er holdt op med at skrive.
      if (token !== omniState.soegeToken) return;
      omniState.resultater = d.items;
      tegnPanel();
    } catch { /* soegning ma aldrig staa i vejen for fangst */ }
  }, 140);
}

/* ------------------------------------------------------------ handling */

async function aktiver() {
  const raekke = omniState.raekker[omniState.valgt];
  if (!raekke) return;

  if (raekke.type === 'item') { aabnElement(raekke.item); luk(); return; }
  if (raekke.type === 'tom') return;
  if (raekke.type === 'goto') { luk(); gaaTilNavigation(raekke.mode, raekke.id); return; }
  if (raekke.type === 'nyt') { await opretNavigation(raekke); return; }
  if (raekke.type === 'forslag') { fuldfoerMarkoer(raekke); return; }
  if (raekke.type === 'sagunote') { await opretSaguNote(raekke.titel, raekke.linje); return; }
  await fangstNu(raekke.type === 'confirm');
}

/**
 * Opretter en note i SAGU - og en opgave i doda, der peger paa den.
 *
 * »Link begge veje« er ikke pynt: uden opgaven er noten en oe, og uden noten
 * er opgaven en titel.
 *
 * RAEKKEFOELGEN ER VENDT (v45). Foer blev noten oprettet foerst, saa der
 * ingenting var oprettet, hvis Sagu fejlede. Men opgavens id findes ikke paa
 * det tidspunkt - og saa kunne linket tilbage kun pege paa doda som SAADAN
 * (`location.origin`). Noten sagde »From doda: [titel](https://doda.dk)«, og
 * det foerte til forsiden, ikke til opgaven. Halvdelen af »begge veje« var
 * altsaa aldrig rigtig der.
 *
 * Nu: opgaven foerst, saa noten med `?item=<id>` (DESIGN §v23), saa linket
 * den anden vej.
 *
 * Fejler Sagu nu, staar der en opgave uden link tilbage - og den BEHOLDES med
 * vilje. Siden v44 er `*` den eneste vej til en note, saa »intet oprettet«
 * ville betyde, at teksten var tabt. En opgave uden link lover ingenting; den
 * er bare en opgave. Det er den rigtige vej at fejle nu.
 */
async function opretSaguNote(raaTitel, raaLinje) {
  const titel = String(raaTitel || '').trim();
  if (!titel) return;
  /*
   * Opgaven foerst: dens id skal ind i notens link tilbage.
   *
   * Og den faar HELE linjen, ikke bare titlen. Foer v46 blev kun den tolkede
   * titel sendt, saa `* Blodprover @Doda #helbred !i morgen` gav en opgave
   * uden projekt, uden kontekst og uden dato - markoererne var pillet fra i
   * tolkningen og kom aldrig med videre. Noten i Sagu skal hedde det rene
   * (den har hverken projekter eller datoer), men opgaven skal have det hele.
   */
  const linje = String(raaLinje || '').trim() || titel;
  let it = null;
  try {
    it = (await api('POST', '/api/v1/capture', { text: linje, createNew: true })).item;
  } catch (ex) { toast(ex.message); return; }
  try {
    const d = await api('POST', '/api/v1/sagu/note', {
      title: titel,
      backUrl: it ? `${location.origin}/?item=${encodeURIComponent(it.id)}` : location.origin,
      backTitle: titel,
    });
    // Opgaven i doda peger paa noten. `link_url` er generisk - det er dét,
    // der goer, at Sagu kan bruge det samme felt som Notion.
    if (it) {
      await api('POST', `/api/v1/items/${it.id}`, {
        link_url: d.page.url,
        link_title: d.page.title,
      });
    }
    luk();
    await genindlaes();
    toast('Note created in Sagu', {
      label: 'Open',
      run: () => window.open(d.page.url, '_blank', 'noopener'),
    });
  } catch (ex) {
    /*
     * En fejlet forbindelse er ikke en fejlet fangst: feltet staar uroert, saa
     * man kan trykke igen.
     *
     * Foer v44 stod der ogsaa »eller vaelg den almindelige note ovenover« -
     * men den raekke findes ikke laengere, naar Sagu er forbundet. Uden en vej
     * ud ville en note vaere UMULIG at gemme, mens Sagu er nede, og teksten
     * ville staa i feltet uden noget sted at gaa hen. Derfor tilbydes doda som
     * det, den nu er: en noedudgang, ikke et valg, man skal traeffe hver gang.
     */
    /*
     * Opgaven er allerede oprettet og BLIVER staaende - teksten er reddet,
     * selv om Sagu ikke svarede. Beskeden skal sige begge dele, ellers ved
     * man ikke, om man skal skrive den igen.
     */
    luk();
    await genindlaes();
    toast(`${ex.message} — the task is in your inbox.`, it ? {
      label: 'Open',
      run: () => { window.location.href = `/?item=${encodeURIComponent(it.id)}`; },
    } : undefined);
  }
}

function gaaTilNavigation(mode, id) {
  if (mode === '/') gaaTilProjekt(id);
  else if (mode === '#') gaaTil('next', { context: id });
  else gaaTil('projects', { area: id });
}

/**
 * Opretter et projekt, en kontekst eller et omraade fra paletten - og gaar
 * derhen bagefter. Serveren er idempotent pa navnet, sa to hurtige Enter
 * ikke kan lave en dublet.
 */
async function opretNavigation(raekke) {
  const n = NAVIGATION[raekke.mode];
  if (!n) return;
  try {
    const svar = await api('POST', n.sti, { name: raekke.navn });
    const ny = svar[n.felt];
    luk();
    await genindlaes();
    if (ny && ny.id) gaaTilNavigation(raekke.mode, ny.id);
    toast(`${n.hvad.charAt(0).toUpperCase()}${n.hvad.slice(1)} “${raekke.navn}” created`);
  } catch (ex) {
    toast(ex.message);
  }
}

/*
 * Skaermen, man staar paa, udfylder det, teksten tier om (DESIGN.md §3).
 * Serveren har det sidste ord - den tjekker, at id'erne findes, og at
 * statussen er én, en skaerm overhovedet maa implicere.
 */
function skaermensUdfyldning() {
  if (state.view === 'waiting') return { status: 'waiting', vis: 'Waiting For' };
  if (state.view === 'someday') return { status: 'someday', vis: 'Someday' };
  if (state.view === 'projects' && state.openProject) {
    const p = state.projects.find((x) => x.id === state.openProject);
    return p ? { project: p.id, vis: `@${p.name}` } : null;
  }
  // Kun ved PRAECIS én valgt kontekst: med to er der ingen af dem, en ny
  // opgave oplagt hoerer til.
  if (state.view === 'next' && state.filterContexts.length === 1) {
    const k = state.contexts.find((x) => x.id === state.filterContexts[0]);
    return k ? { context: k.id, vis: `#${k.name}` } : null;
  }
  return null;
}

async function fangstNu(bekraeftet) {
  let tekst = omniEl().value.trim();
  if (!tekst) return;
  // Tilstanden oversaettes til det praefiks, parseren og serveren forstar.
  if (omniState.mode === '*') tekst = `* ${tekst}`;

  // Kendes alle navne i forvejen, er der intet at bekraefte - saa skal ét
  // Enter vaere nok. Det er hele pointen med "fangst pa ét trin".
  const ukendte = ukendteNavne(omniState.tolket);
  const skalSpoerge = !bekraeftet && (ukendte.contexts.length > 0 || ukendte.project);

  try {
    const skaerm = skaermensUdfyldning();
    const krop = { text: tekst, createNew: !skalSpoerge };
    if (skaerm) krop.from = { status: skaerm.status, project: skaerm.project, context: skaerm.context };
    const svar = await api('POST', '/api/v1/capture', krop);
    if (svar.needsConfirm) {
      omniState.bekraeft = svar.needsConfirm;
      omniState.valgt = 0;
      tegnPanel();
      return;
    }
    const it = svar.item;
    const venter = omniState.filer.slice();
    luk();
    /* Filerne sendes FOERST nu: elementet skal findes, foer det kan have en
       vedhaeftning. Fejler en af dem, er opgaven stadig oprettet - og det er
       den rigtige rangorden: teksten er det vigtige, filen er tilbehoeret. */
    if (venter.length) {
      let sendt = 0;
      for (const f of venter) {
        try { await uploadFil(it.id, f); sendt++; } catch (ex) { toast(ex.message); }
      }
      if (sendt) toast(`${sendt} file${sendt === 1 ? '' : 's'} attached`);
    }
    // Staar man paa den skaerm, opgaven lander paa, skal den vaere der NU.
    // Ellers hentes state og liste som foer (p3_lists' indsaetStraks).
    if (indsaetStraks(it)) opfriskBagefter();
    else await genindlaes();

    /*
     * `%` startede et ur. To ting skal foelge med, og begge blev glemt i
     * foerste udgave (fundet i browseren 18-09-2026 - serveren gjorde det
     * rigtige, fladen kastede svaret vaek):
     *
     *  - tilstanden, saa ikonet paa den nye raekke er taendt med det samme,
     *  - og BESKEDEN, saa man kan se, at uret gik i gang. En fangst, der
     *    tavst starter en tidtagning, er en tidtagning, man glemmer at stoppe.
     *
     * Serverens `message` baerer allerede begge dele af historien (»timer
     * started«, »the one that was running has been stopped«, eller hvorfor
     * det ikke lykkedes), saa den vises ordret frem for at gaette den igen.
     */
    if (svar.timer) { state.tovo.timer = svar.timer; tikTimer(); opdaterTimerIkoner(); }
    /*
     * Flaget laeses af SERVERENS svar, ikke af `omniState.tolket`.
     *
     * `luk()` er kaldt et par linjer oppe, og den nulstiller omniState - saa
     * den lokale tolkning er vaek her. Foerste udgave laeste den alligevel og
     * fik altid `null`: beskeden om, at uret var startet, blev aldrig vist,
     * mens uret faktisk koerte. Serverens `parsed` er desuden den rigtige
     * kilde: det er DEN tolkning, der blev handlet paa.
     */
    const startede = svar.parsed && svar.parsed.startTimer;
    toast(startede ? svar.message
      : (it.kind === 'note' ? 'Note saved' : `Added to ${statusNavn(it.status)}`), {
      label: 'Undo',
      run: async () => { await api('DELETE', `/api/v1/items/${it.id}`, {}); await genindlaes(); },
    });
  } catch (ex) {
    // Netvaerksbrud: gem lokalt og send, naar der er forbindelse igen.
    // Et rigtigt afslag fra serveren skal derimod vises som det er.
    if (erNetvaerksfejl(ex)) {
      laegIKoe(tekst);
      luk();
      toast('Saved offline — it will be sent when you are back');
      return;
    }
    toast(ex.message);
  }
}

function luk() {
  const el = omniEl();
  if (el) { el.value = ''; el.blur(); }
  saetMode(null);
  omniState.tolket = null;
  omniState.resultater = [];
  omniState.bekraeft = null;
  omniState.valgt = 0;
  omniState.filer = [];
  tegnChips();
  tegnPanel();
  tegnLegend();
}

function opdaterOmni() {
  const el = omniEl();

  // Foerste tegn kan vaelge en tilstand - men KUN naar feltet ellers er tomt.
  // Ellers ville "#hjem" midt i en saetning skifte tilstand, og den inline
  // genvejssyntaks ville holde op med at virke.
  /*
   * `?` alene i feltet aabner guiden (Andreas, 16-10-2026). Udenfor feltet
   * aabner `?` genvejsoversigten, men fra soegningen kunne man ikke naa
   * hjaelpen. Guiden og ikke oversigten, fordi den forklarer mere end
   * tasterne - og har dem alle under »All the keys«. Kun naar `?` er HELE
   * feltet og der ikke venter en fil: midt i en tekst er det bare et tegn.
   * Samme regel i Sagu.
   */
  if (!omniState.mode && el.value === '?' && !omniState.filer.length) {
    luk();
    gaaTil('guide');
    return;
  }

  if (!omniState.mode && el.value.length === 1 && MODER[el.value]) {
    saetMode(el.value);
    el.value = '';
  }

  omniState.tolket = tolkNu(el.value);
  omniState.bekraeft = null;   // en aendring i teksten gor bekraeftelsen ugyldig
  tegnChips();
  tegnLegend();
  tegnPanel();
  planlaegSoegning();
}

/*
 * En fil trukket ind paa kommandobaren er STARTEN paa en opgave.
 *
 * Den opretter ikke noget af sig selv: filen laegger sig som en chip og
 * venter paa, at man skriver en titel og trykker Enter - praecis som en
 * dato eller en kontekst gor. Er feltet tomt, foreslaas filnavnet som titel,
 * saa ét Enter er nok. Esc fortryder det hele uden at efterlade noget.
 */
/**
 * Ligner filnavnet noget, et MENNESKE har givet det?
 *
 * »faktura-2026.pdf« er et godt forslag til en titel. »352CCE7E-8578-4F56-BDBB
 * -CDC14373DA19_1_105_c« er det aldrig - og dét er, hvad en iPhone kalder et
 * foto. Foer blev det indsat alligevel, markeret, saa det forsvandt ved
 * foerste tastetryk; men klikkede man i feltet for at skrive, forsvandt
 * markeringen, og saa stod id'et blandet ind i titlen (Andreas, 02-09-2026:
 * »352CCE7E-… test med hest« og »hej hej hej 352CCE7E-…«).
 *
 * En markering, ét klik kan opphaeve, er ikke et vaern. Det rigtige er ikke at
 * foreslaa et navn, ingen ville skrive.
 */
function menneskeligtFilnavn(navn) {
  const rent = String(navn || '').replace(/\.[^.]+$/, '').trim();
  if (rent.length < 3) return false;
  // UUID og lignende: lange stykker hex adskilt af bindestreger.
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(rent)) return false;
  // Kameraernes egne: IMG_1234, DSC00123, PXL_20260902_..., Screenshot 2026-...
  if (/^(img|dsc|dscn|pxl|photo|image|screen ?shot|sk(æ|ae)rmbillede)[\s_-]*\d/i.test(rent)) return false;
  // Overvejende tal og skilletegn: et id, ikke en titel.
  const bogstaver = (rent.match(/\p{L}/gu) || []).length;
  if (bogstaver < 3 || bogstaver / rent.length < 0.4) return false;
  return true;
}

function bindOmniFiler() {
  const kort = omniKort();
  const el = omniEl();
  if (!kort || !el) return;

  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };

  /* Krydset paa en ventende fil. Delegeret, fordi chippene tegnes om ved
     hvert tastetryk. Fokus gaar tilbage til feltet, saa man kan skrive videre. */
  const chipHost = document.getElementById('omniChips');
  if (chipHost) {
    chipHost.addEventListener('mousedown', (e) => {
      if (e.target.closest('[data-fjernfil]')) e.preventDefault();   // feltet beholder fokus
    });
    chipHost.addEventListener('click', (e) => {
      const x = e.target.closest('[data-fjernfil]');
      if (!x) return;
      e.preventDefault();
      omniState.filer.splice(Number(x.dataset.fjernfil), 1);
      opdaterOmni();
    });
  }
  ['dragenter', 'dragover'].forEach((n) => kort.addEventListener(n, (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    stop(e);
    kort.classList.add('draaber');
  }));
  ['dragleave', 'dragend'].forEach((n) => kort.addEventListener(n, () => kort.classList.remove('draaber')));

  /*
   * Fælles for traek-og-slip og indsaet: filerne laegger sig som chips, og
   * `forslag` bliver titlen, hvis feltet er tomt - markeret, saa det
   * forsvinder ved foerste tastetryk.
   */
  const tilfoej = (filer, forslag) => {
    omniState.filer = omniState.filer.concat(filer);
    const tomt = !el.value.trim();
    if (tomt && forslag) el.value = forslag;
    el.focus();
    if (tomt && forslag) el.select();
    opdaterOmni();
  };

  kort.addEventListener('drop', (e) => {
    const filer = e.dataTransfer && e.dataTransfer.files ? [...e.dataTransfer.files] : [];
    if (!filer.length) return;
    stop(e);
    kort.classList.remove('draaber');
    /*
     * Filnavnet foreslaas KUN, naar det ligner noget, nogen har skrevet.
     *
     * Det maa aldrig overskrive en titel, brugeren allerede har - og det
     * markeres, saa det forsvinder ved foerste tastetryk. Men markeringen er
     * ikke et vaern i sig selv: ét klik i feltet opphaever den, og saa stod
     * et kamera-id blandet ind i titlen. Derfor foerst proeven ovenfor.
     */
    tilfoej(filer, menneskeligtFilnavn(filer[0].name) ? filer[0].name.replace(/\.[^.]+$/, '') : null);
  });

  /*
   * ⌘V / Ctrl+V med et skaermbillede (Andreas, 16-10-2026).
   *
   * Et <input> kan ikke rumme et billede, saa browseren smed det bare vaek -
   * intet skete. Nu bliver det en ventende fil som ved traek-og-slip.
   *
   * Udklipsholderens billede hedder altid »image.png«; det omdoebes efter
   * tidspunktet, saa vedhaeftningen kan kendes fra de andre bagefter. Er
   * feltet tomt, foreslaas »Screenshot 16 Oct 14:05« som titel: et navn,
   * man godt kunne have skrevet, og ét Enter er saa nok.
   *
   * Ligger der OGSAA tekst paa udklipsholderen (kopieret fra en webside),
   * indsaettes teksten som altid - billedet kommer bare med.
   */
  el.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const filer = [...(cd.files || [])];
    if (!filer.length) return;
    const nu = new Date();
    const to = (n) => String(n).padStart(2, '0');
    const stempel = `${nu.getFullYear()}-${to(nu.getMonth() + 1)}-${to(nu.getDate())} ${to(nu.getHours())}.${to(nu.getMinutes())}`;
    const omdoebt = filer.map((f, i) => (/^image\.\w+$/i.test(f.name) && f.type.startsWith('image/')
      ? new File([f], `Screenshot ${stempel}${filer.length > 1 ? ` (${i + 1})` : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type })
      : f));
    const harTekst = !!cd.getData('text/plain');
    if (!harTekst) e.preventDefault();
    const titel = omdoebt[0].type.startsWith('image/')
      ? `Screenshot ${nu.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${to(nu.getHours())}:${to(nu.getMinutes())}`
      : (menneskeligtFilnavn(omdoebt[0].name) ? omdoebt[0].name.replace(/\.[^.]+$/, '') : null);
    tilfoej(omdoebt, harTekst ? null : titel);
  });
}

function bindOmni() {
  const el = omniEl();
  if (!el) return;
  bindOmniFiler();
  saetMode(null);
  tegnLegend();

  el.addEventListener('input', opdaterOmni);
  el.addEventListener('focus', tegnPanel);
  // Flytter man markoeren ind i et halvskrevet navn uden at aendre teksten,
  // skal forslagene ogsaa komme frem. keyup daekker piletaster; click daekker mus.
  el.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') tegnPanel(); });
  el.addEventListener('click', tegnPanel);
  el.addEventListener('blur', () => {
    // Lille forsinkelse, sa et klik pa en raekke nar at blive registreret.
    setTimeout(() => {
      if (document.activeElement === el) return;
      const p = document.getElementById('omniPanel');
      if (p) p.hidden = true;
    }, 150);
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); luk(); return; }
    // Backspace i et tomt felt forlader tilstanden i stedet for ingenting.
    if (e.key === 'Backspace' && !el.value && omniState.mode) {
      e.preventDefault();
      saetMode(null);
      opdaterOmni();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!omniState.raekker.length) return;
      e.preventDefault();
      const n = omniState.raekker.length;
      omniState.valgt = (omniState.valgt + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      markerValgt();
      return;
    }
    // Tab fuldfoerer et halvskrevet navn. Er oprettelsen valgt (det normale),
    // tages det oeverste forslag - ellers det, man har rullet ned til.
    if (e.key === 'Tab') {
      const valgt = omniState.raekker[omniState.valgt];
      const f = valgt && valgt.type === 'forslag'
        ? valgt : omniState.raekker.find((r) => r.type === 'forslag');
      if (!f) return;                     // intet at fuldfoere: lad Tab vaere Tab
      e.preventDefault();
      fuldfoerMarkoer(f);
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); aktiver(); }
  });
}

/* Signaturen: begynd bare at skrive, sa aabner paletten.
   Undtagelserne er vigtigere end reglen - uden dem stjaeler den tastetryk
   fra ethvert felt i appen. */
document.addEventListener('keydown', (e) => {
  if (!state.user) return;

  /*
   * Cmd/Ctrl+K aabner paletten OVERALT - ogsaa midt i et felt og midt i en
   * liste. Det er den faelles soegetast i doda, tovo, qlk og sagu
   * (10-10-2026); forbilledet er tovos (p2_omni.js). Den staar FOER
   * undtagelserne nedenfor, for en modifikator-genvej stjaeler ikke et
   * bogstav fra et felt - den kan bruges, netop mens man skriver.
   *
   * Een undtagelse: staar en dialog aaben (detaljeruden, en vaelger), ligger
   * paletten BAG dens baggrund. Fokus dernede ville vaere usynligt, og
   * dialogen at lukke ville kunne smide en uafsluttet redigering vaek. Saa
   * der sluger vi blot tasten (browserens egen Cmd+K - Firefox' soegefelt -
   * skal ikke komme i stedet) og lader Esc lukke dialogen foerst.
   */
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
    const omni = omniEl();
    if (!omni) return;
    e.preventDefault();
    if (document.querySelector('.modal')) return;
    omni.focus();
    omni.select();
    tegnPanel();
    return;
  }

  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  if (document.querySelector('.modal')) return;
  // Star fokus i en liste med tastaturafklaring, ejer LISTEN bogstaverne
  // (n = next, w = waiting, ⌫ = delete). preventDefault i raekkens egen
  // handler stopper ikke boblingen hertil - det skal dette tjek.
  //
  // Se ogsaa paa haendelsens MAAL og ikke kun paa det, der har fokus NU:
  // en raekke, der flytter sig selv ud af listen (v27), er allerede vaek, naar
  // haendelsen naar herop, og saa er activeElement faldet tilbage til body.
  // Maalet ved stadig, hvor det kom fra - ogsaa efter det er taget ud af
  // dokumentet. (Raekken stopper i forvejen udbredelsen; det her er
  // spaerren for alt det, nogen bygger i morgen.)
  const fra = e.target;
  if (el && el.closest && el.closest('[data-keynav]')) return;
  if (fra && fra.closest && fra.closest('[data-keynav]')) return;

  const omni = omniEl();
  if (!omni) return;
  if (e.key.length !== 1) return;
  e.preventDefault();
  omni.focus();
  omni.value += e.key;
  opdaterOmni();
});

/* ---- p3_lists.js ---- */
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

/* ---- p4_projects.js ---- */
'use strict';
/* doda - projekter, omrader, kontekster og markdown-noter. */

/* ---------------------------------------------------------- markdown */

/*
 * Selve rendereren bor i app/shared/markdown.js, saa den kan proeves i Node -
 * den tegner FREMMED tekst (Sagu-noter) og er dermed et sted, hvor en fejl
 * baade kan blive grim og farlig.
 *
 * `esc` og `linkify` gives med i stedet for at blive kopieret derind: to
 * steder, der escaper hver for sig, driver fra hinanden.
 *
 * `filUrl` oversaetter `sagu:<id>` til dodas egen proxy, som henter billedet
 * med noeglen. Uden den ville en note staa med huller, hvor billederne er.
 */
function markdown(raa) {
  return dodaMarkdown.render(raa, esc, linkify,
    (id) => `/api/v1/sagu/file?id=${encodeURIComponent(id)}`);
}

/* ------------------------------------------------------- projektliste */

async function sideProjects() {
  const aktive = state.projects.filter((p) => p.status === 'active' && !p.parent_id);
  const parkerede = state.projects.filter((p) => p.status === 'someday');
  const afsluttede = state.projects.filter((p) => p.status === 'done' || p.status === 'dropped');

  if (!state.projects.length) {
    return `<section class="page">
      ${projectHead()}
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">No projects yet</p>
        <p>Anything that takes more than one step is a project.
        Type <code>@Name</code> when you capture, and it appears here.</p></div>
    </section>`;
  }

  // Grupperet efter omrade. Projekter uden omrade forsvinder ikke - de star
  // under "No area" nederst.
  const grupper = new Map();
  for (const p of aktive) {
    const omr = p.area_id ? (state.areas.find((a) => a.id === p.area_id) || {}).name : null;
    const noegle = omr || 'No area';
    if (!grupper.has(noegle)) grupper.set(noegle, []);
    grupper.get(noegle).push(p);
  }
  const sorteret = [...grupper.entries()].sort((a, b) => {
    if (a[0] === 'No area') return 1;
    if (b[0] === 'No area') return -1;
    return a[0].localeCompare(b[0]);
  });

  /* Hvert omrade kan foldes sammen, som konteksterne i Next Actions
     (Andreas, 16-09-2026). Nogler med praefiks: et omrade ma gerne hedde
     »Someday«, uden at det folder statusafsnittet nedenfor. */
  const gruppe = foldGrupper('projects');

  /* Tallet staar HER og ikke i menuen: det er svar paa et spoergsmaal, man
     lige har stillet ved at klikke ind (Andreas, 26-08-2026). */
  return `<section class="page">
    ${projectHead()}
    <p class="meta" style="margin-bottom:12px">${aktive.length} active${
  parkerede.length ? ` · ${parkerede.length} someday` : ''}${
  afsluttede.length ? ` · ${afsluttede.length} finished` : ''}</p>
    ${sorteret.map(([navn, liste]) => gruppe(`area:${navn}`, navn, liste.length,
    liste.map(projektRaekke).join(''))).join('')}
    ${parkerede.length ? gruppe('status:someday', 'Someday', parkerede.length,
    parkerede.map(projektRaekke).join('')) : ''}
    ${afsluttede.length ? gruppe('status:finished', 'Finished', afsluttede.length,
    afsluttede.map(projektRaekke).join(''), 'list dim') : ''}
  </section>`;
}

function projectHead() {
  return `<div class="page-head">
    <h1>Projects</h1><p class="lead">${esc(BESKRIVELSER.projects)}</p>
    <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
      <button class="btn" id="newProject">${icon('plus', 15)} New project</button>
      <button class="btn ghost" id="manageAreas">Manage areas</button>
    </div></div>`;
}

function projektRaekke(p) {
  const underprojekter = state.projects.filter((x) => x.parent_id === p.id);
  const meta = [];
  if (p.open_count) meta.push(`${p.open_count} open`);
  if (underprojekter.length) meta.push(`${underprojekter.length} subproject${underprojekter.length === 1 ? '' : 's'}`);

  // Den klassiske GTD-fejl gores synlig - men roligt. Ingen roed farve,
  // ingen udrabstegn, ingen skaeldud (handover §5.4 + princip 1).
  const manglerNaeste = p.status === 'active' && !p.next_count && p.open_count > 0;

  return `<div class="item-row" tabindex="0" data-project="${esc(p.id)}">
    <span class="proj-dot"></span>
    <div class="item-main">
      <div class="item-title">${esc(p.name)}</div>
      ${meta.length ? `<div class="item-meta meta">${meta.join(' · ')}</div>` : ''}
    </div>
    ${manglerNaeste ? '<span class="flag-nonext">no next action</span>' : ''}
  </div>`;
}

/*
 * »Er Done-afsnittet foldet sammen?«
 *
 * Gemmes som de andre UI-valg (temaet, sidebaren): i localStorage, ikke paa
 * serveren. Det er en vane ved DENNE skaerm, ikke en indstilling, der skal
 * foelge med til telefonen - dér ser man tit efter noget andet.
 *
 * Standard er UDFOLDET. Det, der er lavet, er projektets historie, og den
 * skal kunne ses uden at lede i Logbook (Andreas, 25-08-2026).
 */
function faerdigeFoldet() {
  try { return localStorage.getItem('doda_faerdige_foldet') === '1'; } catch { return false; }
}

function saetFaerdigeFoldet(foldet) {
  try { localStorage.setItem('doda_faerdige_foldet', foldet ? '1' : '0'); } catch { /* privat */ }
}

/*
 * »Er Sagu-ruden foldet sammen?«
 *
 * Samme sted og samme slags valg som `faerdigeFoldet` - en vane ved skaermen,
 * ikke en indstilling. Standard er UDFOLDET: noten er dét, man kom for
 * (Andreas, 25-08-2026).
 */
function saguFoldet() {
  try { return localStorage.getItem('doda_sagu_foldet') === '1'; } catch { return false; }
}

function saetSaguFoldet(foldet) {
  try { localStorage.setItem('doda_sagu_foldet', foldet ? '1' : '0'); } catch { /* privat */ }
}

/* ------------------------------------------------------ projektvisning */

async function sideProjekt(id) {
  const host = document.getElementById('pageHost');
  let d;
  try { d = await api('GET', `/api/v1/projects/${id}`); }
  catch (ex) { host.innerHTML = `<section class="page"><div class="empty"><p>${esc(ex.message)}</p></div></section>`; return; }

  state.items = d.tasks;
  const p = d.project;
  const omr = p.area_id ? (state.areas.find((a) => a.id === p.area_id) || {}).name : null;
  const manglerNaeste = p.status === 'active' && !p.next_count && p.open_count > 0;
  /*
   * Sagu-noterne, der hoerer til projektet.
   *
   * To slags: den note, PROJEKTET selv er linket til, og de noter, der
   * haenger paa projektets opgaver. Den foerste staar ogsaa som chip oeverst,
   * men chippen siger kun »Doda« med et link-ikon - den siger ikke, at det er
   * en note, og den staar ikke sammen med de andre. Her er de samlet, og
   * projektets egen kommer foerst, fordi den hoerer til HELE projektet.
   */
  const saguNoter = [
    ...(saguModul_erSaguUrl(p.link_url)
      ? [{ title: p.name, link_title: p.link_title, link_url: p.link_url, paaProjektet: true }]
      : []),
    ...(d.tasks || []).filter((t) => saguModul_erSaguUrl(t.link_url)),
  ];

  friskLinkTitel('project', p.id, p, () => {
    const chip = host.querySelector('.page-head .chip.link');
    if (chip) chip.innerHTML = `${icon('link', 13)} ${esc(linkNavn(p))}`;
  });

  host.innerHTML = `<section class="page">
    <button class="btn ghost" id="backToProjects" style="margin-bottom:14px">← Projects</button>
    <div class="page-head">
      <h1>${esc(p.name)}</h1>
      <p class="lead">${omr ? esc(omr) : 'No area'}${p.status !== 'active' ? ` · ${esc(p.status)}` : ''}</p>
      ${p.outcome ? `<div class="outcome">${markdown(p.outcome)}</div>`
    : '<p class="lead" style="margin-top:10px;opacity:.7">No description of what “done” looks like yet.</p>'}
      ${p.link_url ? `<div class="chiprow" style="margin-top:14px">
        <a class="chip link" href="${esc(p.link_url)}" target="_blank" rel="noopener noreferrer"
           title="${esc(p.link_url)}">${icon('link', 13)} ${esc(linkNavn(p))}</a></div>` : ''}
      <div id="pNotion"></div>
      <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
        <button class="btn" id="editProject">Edit project</button>
        ${p.status === 'active' ? '<button class="btn ghost" data-pstatus="someday">Park as someday</button>' : ''}
        ${p.status !== 'active' ? '<button class="btn ghost" data-pstatus="active">Reactivate</button>' : ''}
        ${p.status !== 'done' ? '<button class="btn ghost" data-pstatus="done">Mark finished</button>' : ''}
      </div>
    </div>

    ${manglerNaeste ? `<div class="nudge">${icon('next', 17)}
      <span>This project has open work but no next action.
      Pick the one thing that moves it forward and press <strong>n</strong> on it.</span></div>` : ''}

    ${d.children.length ? `
      <h2 class="group meta">Subprojects <span class="group-count">${d.children.length}</span></h2>
      <div class="list">${d.children.map(projektRaekke).join('')}</div>` : ''}

    ${/*
      * Afsluttede opgaver for sig (v65).
      *
      * Raekkefoelgen er `seq`, som brugeren selv har trukket paa plads - ikke
      * status. En opgave, der blev lavet foerst og fuldfoert i sidste uge, laa
      * derfor OEVERST i listen over det, der stadig skal goeres (Andreas,
      * 25-08-2026, med et skaermbillede af netop dét).
      *
      * De bliver som standard, men i deres eget afsnit: det er projektets
      * historie, og den skal kunne ses uden at lede i Logbook. Folder man dem
      * vaek, huskes valget - for ALLE projekter, ikke ét ad gangen: det er en
      * vane (»jeg vil se historik« / »jeg vil se arbejde«), ikke en egenskab
      * ved det enkelte projekt.
      */ ''}
    ${(() => {
    const aabne = d.tasks.filter((t) => t.status !== 'done' && t.status !== 'dropped');
    const lukkede = d.tasks.filter((t) => t.status === 'done' || t.status === 'dropped');
    const foldet = faerdigeFoldet();
    return `
    <h2 class="group meta">Tasks <span class="group-count">${aabne.length}</span></h2>
    ${aabne.length ? `<div class="list" data-keynav data-sortable>
        ${aabne.map((it, i) => projektOpgave(it, i, aabne.length)).join('')}</div>`
    : '<p class="lead" style="padding:8px 14px">Nothing open here.</p>'}

    ${lukkede.length ? `
      <button class="group meta foldknap" id="foldFaerdige"
        aria-expanded="${foldet ? 'false' : 'true'}">
        ${icon('chevron', 13)} Done <span class="group-count">${lukkede.length}</span>
      </button>
      <div class="list" id="faerdigeListe"${foldet ? ' hidden' : ''}>
        ${lukkede.map((it, i) => projektOpgave(it, i, lukkede.length)).join('')}</div>` : ''}`;
  })()}

    ${/*
      * Overskriften skal ikke love en tom kasse.
      *
      * Er Sagu forbundet, laver `*` noten DÉR (§v44), og den haenger paa den
      * opgave, den oprettede - ikke paa projektet. Saa staar der »No notes.
      * Capture one with * text @Navn«, mens netop dét ikke laengere lagde
      * noget her. Er der ingen gamle doda-noter, er hele afsnittet vaek, og i
      * stedet siger opgavelisten sandheden: noterne hænger paa opgaverne.
      */ ''}
    ${d.notes.length ? `
      <h2 class="group meta">Notes <span class="group-count">${d.notes.length}</span></h2>
      <div class="notes">${d.notes.map(noteKort).join('')}</div>`
    : (state.notesEnabled && !saguKlar ? `
      <h2 class="group meta">Notes <span class="group-count">0</span></h2>
      <p class="lead" style="padding:8px 14px">No notes. Capture one with
        <code>* text @${esc(p.name)}</code>.</p>` : '')}

    ${/*
      * Noterne i Sagu, der hoerer til projektet.
      *
      * En Sagu-note haenger paa den OPGAVE, den blev oprettet sammen med -
      * ikke paa projektet. Noterne var derfor kun at finde ved at aabne
      * opgaverne én for én og se efter et link. Her staar de samlet.
      *
      * Det er ikke en gentagelse af opgavelisten ovenfor: raekken foerer til
      * NOTEN i Sagu, mens opgaven ovenfor foerer til opgaven. Derfor staar
      * notens eget navn foerst - det er tit et andet end opgavens.
      */ ''}
    ${saguNoter.length ? `
      <h2 class="group meta">Notes in Sagu <span class="group-count">${saguNoter.length}</span></h2>
      <div class="notes">${saguNoter.map((t) => `
        <a class="notecard sagukort" href="${esc(t.link_url)}" target="_blank" rel="noopener noreferrer">
          <div class="notecard-title">${icon('note', 14)} ${esc(t.link_title || t.title)}</div>
          ${t.paaProjektet ? '<div class="meta">on this project</div>'
    : ((t.link_title && t.link_title !== t.title)
      ? `<div class="meta">on “${esc(t.title)}”</div>` : '')}
        </a>`).join('')}</div>` : ''}
  </section>`;

  bindProjektvisning(p, d);
}

function projektOpgave(it, i, ialt) {
  const faerdig = it.status === 'done' || it.status === 'dropped';
  const meta = [statusNavn(it.status)];
  if (it.due_date) meta.push(visDato(it.due_date));
  if (it.contexts.length) meta.push(it.contexts.map((c) => `#${esc(c.name)}`).join(' '));
  const uddrag = beskrivelsesUddrag(it.note, it.title);

  return `<div class="item-row${faerdig ? ' dim' : ''}" tabindex="0" data-id="${esc(it.id)}" data-i="${i}">
    <button class="tick${it.status === 'done' ? ' on' : ''}" data-done="${esc(it.id)}" aria-label="Mark done"></button>
    <div class="item-main">
      <div class="item-title">${linkify(it.title)}</div>
      ${uddrag ? `<div class="item-desc">${linkify(uddrag)}</div>` : ''}
      <div class="item-meta meta">${meta.join(' · ')}</div>
    </div>
    ${it.note && !uddrag ? `<span class="item-flag">${icon('note', 15)}</span>` : ''}
    <span class="movers">
      <button class="mover" data-move="up" data-id="${esc(it.id)}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
      <button class="mover" data-move="down" data-id="${esc(it.id)}" ${i === ialt - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
    </span>
  </div>`;
}

function noteKort(it) {
  return `<div class="notecard" data-id="${esc(it.id)}" tabindex="0">
    <div class="notecard-title">${linkify(it.title)}</div>
    ${it.note ? `<div class="notecard-body">${markdown(it.note)}</div>` : ''}
  </div>`;
}

function bindProjektvisning(p, d) {
  /*
   * Samme rude som paa en opgave - ét sted, saa de to ikke kan drive fra
   * hinanden. Projektet HAR haft et link siden v17; det manglede bare vejen
   * til at se siden uden at forlade doda.
   *
   * Her stod `notionRude` direkte, og saa var de netop drevet fra hinanden:
   * en opgave gik gennem `linkRude`, der vaelger ud fra ADRESSEN, mens et
   * projekt altid fik Notion-ruden. Var projektet linket til en Sagu-note,
   * kunne man hverken se den eller kommentere den - modsat den samme note
   * paa en opgave. Kommentaren ovenfor lovede det, koden ikke gjorde.
   */
  linkRude(document.getElementById('pNotion'), p);
  document.getElementById('backToProjects').addEventListener('click', () => gaaTil('projects'));

  /*
   * Folden aabner og lukker HER - uden at tegne siden om.
   *
   * En gentegning ville koste et kald til serveren og sende fokus tilbage til
   * toppen, og folden er kun en visning af noget, der allerede er hentet.
   */
  const foldKnap = document.getElementById('foldFaerdige');
  if (foldKnap) {
    foldKnap.addEventListener('click', () => {
      const liste = document.getElementById('faerdigeListe');
      const foldet = !liste.hidden;
      liste.hidden = foldet;
      foldKnap.setAttribute('aria-expanded', foldet ? 'false' : 'true');
      saetFaerdigeFoldet(foldet);
    });
  }
  document.getElementById('editProject').addEventListener('click', () => redigerProjekt(p));

  document.querySelectorAll('[data-pstatus]').forEach((el) => {
    el.addEventListener('click', async () => {
      await api('POST', `/api/v1/projects/${p.id}`, { status: el.dataset.pstatus });
      await hentState();
      opdaterNav();
      sideProjekt(p.id);
      toast(el.dataset.pstatus === 'someday' ? 'Parked as someday' : `Project marked ${el.dataset.pstatus}`);
    });
  });

  document.querySelectorAll('.tick[data-done]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      await api('POST', `/api/v1/items/${el.dataset.done}/complete`, {});
      await hentState();
      opdaterNav();
      sideProjekt(p.id);
    });
  });

  // Manuel raekkefoelge med knapper, ikke traek-og-slip: HTML5 drag & drop
  // virker ikke pa touch (RUNE-ERFARINGER §4), og det her er den ene vej,
  // der virker bade med mus, tastatur og tommelfinger.
  document.querySelectorAll('.mover[data-move]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ids = d.tasks.map((t) => t.id);
      const i = ids.indexOf(el.dataset.id);
      const j = el.dataset.move === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      await api('POST', '/api/v1/reorder', { kind: 'items', ids });
      sideProjekt(p.id);
    });
  });

  document.querySelectorAll('.item-row[data-id]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (paaLink(ev) || ev.target.closest('.mover, .tick')) return;
      const it = [...d.tasks].find((x) => x.id === el.dataset.id);
      if (it) aabnElement(it);
    });
    el.addEventListener('keydown', raekkeTaster);
  });

  document.querySelectorAll('.item-row[data-project]').forEach((el) => {
    el.addEventListener('click', (ev) => { if (!paaLink(ev)) gaaTilProjekt(el.dataset.project); });
  });

  document.querySelectorAll('.notecard').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (paaLink(ev)) return;
      const it = d.notes.find((x) => x.id === el.dataset.id);
      if (it) aabnElement(it);
    });
  });
}

function gaaTilProjekt(id) {
  state.view = 'projects';
  state.openProject = id;
  opdaterNav();
  tegnSide();
  tilToppen();
}

/* --------------------------------------------------- projekt-redigering */

function redigerProjekt(p) {
  const nyt = !p;
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>${nyt ? 'New project' : 'Edit project'}</h2>
    <label class="field"><span>Name</span>
      <input class="input" id="pName" value="${esc(nyt ? '' : p.name)}"></label>
    <label class="field"><span>What does “done” look like?</span>
      <textarea class="input" id="pOutcome" rows="3"
        placeholder="Optional, but it is the difference between a project and a wish.">${esc(nyt ? '' : p.outcome)}</textarea></label>
    <div class="row2">
      <label class="field"><span>Area</span>
        <select class="input" id="pArea"><option value="">— none —</option>
          ${state.areas.map((a) => `<option value="${esc(a.id)}"${!nyt && a.id === p.area_id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}
        </select></label>
      <label class="field"><span>Part of</span>
        <select class="input" id="pParent"><option value="">— top level —</option>
          ${state.projects.filter((x) => nyt || x.id !== p.id).map((x) =>
    `<option value="${esc(x.id)}"${!nyt && x.id === p.parent_id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}
        </select></label>
    </div>
    <div class="field"><span>Link</span>
      <div class="chiprow" id="pLinkRow" style="margin-top:2px"></div></div>
    ${/*
      * Projektkoblingen til tovo (F10). Den staar HER og ikke paa
      * indstillingssiden: valget hoerer til projektet, og en fane med en
      * liste over samtlige projekter ville vaere et andet sted at
      * vedligeholde det samme.
      *
      * Feltet vises kun, naar tovo er forbundet OG har projekter. Et tomt
      * felt, der altid staar der, er et spoergsmaal uden et svar.
      */ ''}
    ${state.tovo.connected && state.tovo.projects.length ? `
    <label class="field"><span>Time goes on the tovo project</span>
      <select class="input" id="pTovo"><option value="">— none —</option>
        ${state.tovo.projects.map((t) => `<option value="${esc(t.id)}"${
  !nyt && t.id === p.tovo_project_id ? ' selected' : ''}>${esc(t.name)}${
  t.customer ? ` · ${esc(t.customer)}` : ''}</option>`).join('')}
      </select></label>
    ${/*
      * Forklaringen staar som `gate-note` under feltet - IKKE som en
      * `.hint` inde i etiketten. `.hint` er optaget: den er `position:
      * fixed` og tegner »type to capture«-maerket nede i hoejre hjoerne, saa
      * teksten ville lande der i stedet for i ruden.
      */ ''}
    <p class="gate-note" style="text-align:left;margin-top:-8px">Without this, the hours
    land in tovo's <em>no project</em> — and the weekly report cannot be used for anything.</p>` : ''}
    <div class="modal-foot">
      ${nyt ? '' : '<button class="btn ghost" id="pDelete">Delete</button>'}
      <span style="flex:1"></span>
      <button class="btn" id="pCancel" data-esc>Cancel</button>
      <button class="btn primary" id="pSave">Save</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });
  host.querySelector('#pCancel').addEventListener('click', luk);

  // Samme udkast-princip som detaljeruden: linket lever i `u`, indtil der
  // trykkes Save. Cancel maa ikke efterlade noget.
  const u = { link_url: nyt ? null : (p.link_url || null), link_title: nyt ? null : (p.link_title || null) };
  const tegnLink = () => {
    host.querySelector('#pLinkRow').innerHTML = u.link_url
      ? `<a class="chip link" href="${esc(u.link_url)}" target="_blank" rel="noopener noreferrer"
           title="${esc(u.link_url)}">${icon('link', 13)} ${esc(linkNavn(u))}</a>
         <button class="chip flat" id="pLinkEdit" type="button">edit link</button>`
      : '<button class="chip flat" id="pLinkEdit" type="button">+ link</button>';
    host.querySelector('#pLinkEdit').addEventListener('click', () => spoergOmLink(u, tegnLink, host.querySelector('#pName').value));
  };
  tegnLink();

  bindGemGenvej(host, host.querySelector('#pSave'));
  host.querySelector('#pSave').addEventListener('click', async () => {
    const felter = {
      name: host.querySelector('#pName').value,
      outcome: host.querySelector('#pOutcome').value,
      area_id: host.querySelector('#pArea').value || null,
      parent_id: host.querySelector('#pParent').value || null,
      link_url: u.link_url,
      link_title: u.link_title,
    };
    try {
      let id = nyt ? null : p.id;
      if (nyt) {
        const r = await api('POST', '/api/v1/projects', { name: felter.name });
        id = r.project.id;
      }
      await api('POST', `/api/v1/projects/${id}`, felter);
      /*
       * tovo-koblingen gemmes for sig, EFTER projektet.
       *
       * Den er ikke et felt paa projektet i dodas forstand - den er en
       * kobling til en anden app, og den har sin egen rute, som proever, at
       * projektet faktisk findes i tovo. Fejler den, er projektet stadig
       * gemt: man har rettet et navn og skal ikke miste det, fordi en
       * fremmed server var nede.
       */
      const tv = host.querySelector('#pTovo');
      if (tv && tv.value !== (nyt ? '' : (p.tovo_project_id || ''))) {
        try {
          await api('POST', '/api/v1/tovo/project', { projectId: id, tovoProjectId: tv.value });
        } catch (ex) { toast(`The project was saved, but the tovo link was not: ${ex.message}`); }
      }
      luk();
      await hentState();
      opdaterNav();
      state.openProject = id;
      tegnSide();
      toast(nyt ? 'Project created' : 'Saved');
    } catch (ex) { toast(ex.message); }
  });

  if (!nyt) {
    host.querySelector('#pDelete').addEventListener('click', async () => {
      await api('DELETE', `/api/v1/projects/${p.id}`, {});
      luk();
      await hentState();
      opdaterNav();
      state.openProject = null;
      gaaTil('projects');
      toast('Project deleted — its tasks were kept');
    });
  }
  host.querySelector('#pName').focus();
}

/* ------------------------------------------------------------ omrader */

function administrerOmraader() {
  const host = document.createElement('div');
  host.className = 'modal';
  const tegn = () => `
    <div class="modal-card" role="dialog" aria-modal="true">
      <h2>Areas</h2>
      <p class="lead" style="margin:6px 0 16px">Ongoing responsibilities that never
      get finished: Work, Home, Money, Health. Projects live inside them.</p>
      <div class="keylist">${state.areas.length ? state.areas.map((a) => `
        <div class="keyrow">
          <input class="input" data-area="${esc(a.id)}" value="${esc(a.name)}" style="flex:1">
          <button class="btn ghost" data-delarea="${esc(a.id)}">Delete</button>
        </div>`).join('') : '<p class="lead">No areas yet.</p>'}</div>
      <form id="areaForm" class="keyform" style="grid-template-columns:1fr auto">
        <input class="input" id="areaName" placeholder="New area" maxlength="80" required>
        <button class="btn primary" type="submit">Add</button>
      </form>
      <div class="modal-foot"><span style="flex:1"></span>
        <button class="btn" id="aClose" data-esc>Done</button></div>
    </div>`;

  const bind = () => {
    host.innerHTML = tegn();
    host.querySelector('#aClose').addEventListener('click', async () => {
      host.remove();
      await genindlaes();
    });
    host.querySelector('#areaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('POST', '/api/v1/areas', { name: host.querySelector('#areaName').value });
      await hentState();
      bind();
    });
    host.querySelectorAll('[data-area]').forEach((el) => {
      el.addEventListener('change', async () => {
        await api('POST', `/api/v1/areas/${el.dataset.area}`, { name: el.value });
        await hentState();
        toast('Area renamed');
      });
    });
    host.querySelectorAll('[data-delarea]').forEach((el) => {
      el.addEventListener('click', async () => {
        await api('DELETE', `/api/v1/areas/${el.dataset.delarea}`, {});
        await hentState();
        bind();
        toast('Area deleted — its projects were kept');
      });
    });
  };

  document.body.appendChild(host);
  bind();
  host.addEventListener('click', async (e) => {
    if (e.target === host) { host.remove(); await genindlaes(); }
  });
}

/* --------------------------------------------------------- kontekster */

function sideContexts() {
  return `<section class="page">
    <div class="page-head"><h1>Contexts</h1><p class="lead">${esc(BESKRIVELSER.contexts)}</p></div>
    ${state.contexts.length ? `<p class="meta" style="margin-bottom:12px">${
  state.contexts.length} context${state.contexts.length === 1 ? '' : 's'}</p>` : ''}
    ${state.contexts.length ? `<div class="card"><div class="keylist">
      ${state.contexts.map((c) => `
        <div class="keyrow">
          <input class="input" data-ctxname="${esc(c.id)}" value="${esc(c.name)}" style="flex:1">
          <button class="btn ghost" data-ctxopen="${esc(c.id)}">Show tasks</button>
          <button class="btn ghost" data-ctxdel="${esc(c.id)}">Delete</button>
        </div>`).join('')}
    </div></div>` : `<div class="empty">${icon('calm', 34)}
      <p class="empty-title">No contexts yet</p>
      <p>Type <code>#computer</code> or <code>#errands</code> when you capture,
      and they show up here.</p></div>`}
    <p class="hintline meta">Deleting a context keeps the tasks — they just lose the label.</p>
  </section>`;
}

function bindContexts() {
  document.querySelectorAll('[data-ctxname]').forEach((el) => {
    el.addEventListener('change', async () => {
      try {
        await api('POST', `/api/v1/contexts/${el.dataset.ctxname}`, { name: el.value });
        await genindlaes();
        toast('Context renamed');
      } catch (ex) { toast(ex.message); await genindlaes(); }
    });
  });
  document.querySelectorAll('[data-ctxopen]').forEach((el) => {
    el.addEventListener('click', () => gaaTil('next', { context: el.dataset.ctxopen }));
  });
  document.querySelectorAll('[data-ctxdel]').forEach((el) => {
    el.addEventListener('click', async () => {
      await api('DELETE', `/api/v1/contexts/${el.dataset.ctxdel}`, {});
      await genindlaes();
      toast('Context deleted — the tasks were kept');
    });
  });
}

/* ------------------------------------------------------- link til en side */

/**
 * Navnet paa et link. Er der ingen titel, bruges vaerten - en raa
 * Notion-adresse er 40 tegn hex og siger ingenting.
 */
function linkNavn(o) {
  if (o.link_title) return o.link_title;
  try {
    const v = new URL(o.link_url).hostname.replace(/^www\./, '');
    return v === 'notion.so' || v.endsWith('.notion.site') ? 'Notion' : v;
  } catch { return 'link'; }
}

/** Lille dialog: adressen og et valgfrit navn. Gemmes foerst med Save. */
function spoergOmLink(o, naar, foreslaaetNavn) {
  /* To ting i én dialog: linke til en side, der findes - eller lave en ny.
     Tilstanden skifter kun, hvad et klik paa et soegeresultat betyder, saa
     der er ingen ny liste og ingen ny tilstand at holde styr paa. */
  let nyTilstand = false;
  /* Saettes af soegeblokken nedenfor. Uden den kan skiftet mellem »link« og
     »opret« ikke gentegne listen - og for Sagu er de to tilstande to HELT
     forskellige lister: noter, man soeger i, mod notesboeger, man vaelger. */
  let gentegnListe = null;
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true" style="max-width:520px">
    <h2>Link to a page</h2>
    <p class="lead" style="margin:6px 0 16px">Paste the address of the page where this
      really lives — a Notion page, a document, an issue. It becomes a chip you can click.</p>
    <div class="field" id="lkSearchBox" hidden>
      <span id="lkKildeNavn">Search</span>
      <div class="pills" id="lkKilde" style="margin:2px 0 8px" hidden></div>
      <div class="pills" id="lkMode" style="margin:2px 0 8px">
        <button class="pill on" data-lkmode="link">Link to a page</button>
        <button class="pill" data-lkmode="new">Create a page inside</button>
      </div>
      <input class="input" id="lkQ" placeholder="Type part of a page name…"
        autocomplete="off" spellcheck="false">
      <div id="lkHits" class="notionhits"></div>
    </div>

    <label class="field"><span>Address</span>
      <input class="input" id="lkUrl" placeholder="https://www.notion.so/…"
        value="${esc(o.link_url || '')}" autocomplete="off" spellcheck="false"></label>
    <label class="field"><span>Name (optional)</span>
      <input class="input" id="lkName" placeholder="What to call it"
        value="${esc(o.link_title || '')}" maxlength="200"></label>
    <p class="gate-error" id="lkErr" hidden></p>
    <div class="modal-foot">
      ${o.link_url ? '<button class="btn ghost" id="lkDel">Remove link</button>' : ''}
      <span style="flex:1"></span>
      <button class="btn" id="lkCancel" data-esc>Cancel</button>
      <button class="btn primary" id="lkOk">Set</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.querySelector('#lkCancel').addEventListener('click', luk);
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });
  const slet = host.querySelector('#lkDel');
  if (slet) slet.addEventListener('click', () => { o.link_url = null; o.link_title = null; luk(); naar(); });

  const felt = host.querySelector('#lkUrl');
  host.querySelectorAll('[data-lkmode]').forEach((el) => {
    el.addEventListener('click', () => {
      nyTilstand = el.dataset.lkmode === 'new';
      host.querySelectorAll('[data-lkmode]').forEach((x) => x.classList.toggle('on', x === el));
      const navn = host.querySelector('#lkName');
      if (nyTilstand && !navn.value && foreslaaetNavn) navn.value = foreslaaetNavn.slice(0, 200);
      // Sig hvad et klik nu goer. Uden det ser listen ens ud i begge tilstande.
      const h = host.querySelector('#lkHits');
      if (h) h.classList.toggle('opretter', nyTilstand);
      // Listen SKAL tegnes forfra. Foer blev den staaende, som den var, og i
      // Sagu betoed det, at notesboegerne aldrig kom frem: man klikkede
      // »Create a page inside« og fik den gamle soegeliste at se.
      if (gentegnListe) gentegnListe();
    });
  });

  /* Er Notion forbundet, kan man soege efter siden i stedet for at skifte
     vindue og kopiere en adresse. Er den ikke, er feltet der bare ikke -
     resten af dialogen virker uaendret. */
  (async () => {
    /*
     * To mulige kilder, ét felt.
     *
     * Notion bliver staaende, indtil migreringen til Sagu er koert faerdig -
     * og saa laenge begge er forbundet, skal man kunne vaelge. Er kun den ene
     * forbundet, er der intet at vaelge imellem, og saa staar der ikke en
     * halv kontrol og fylder.
     */
    let kilder = [];
    try { if ((await api('GET', '/api/v1/sagu')).connected) kilder.push('sagu'); } catch { /* ikke sat op */ }
    try { if ((await api('GET', '/api/v1/notion')).connected) kilder.push('notion'); } catch { /* ikke sat op */ }
    if (!kilder.length) { felt.focus(); felt.select(); return; }
    let kilde = kilder[0];

    const boks = host.querySelector('#lkSearchBox');
    const q = host.querySelector('#lkQ');
    const traf = host.querySelector('#lkHits');
    boks.hidden = false;
    q.focus();

    const NAVN = { sagu: 'Sagu', notion: 'Notion' };
    const saetKilde = (ny) => {
      kilde = ny;
      host.querySelector('#lkKildeNavn').textContent = `Search ${NAVN[kilde]}`;
      host.querySelectorAll('[data-kilde]').forEach((x) => x.classList.toggle('on', x.dataset.kilde === kilde));
      q.placeholder = kilde === 'sagu' ? 'Type part of a note title…' : 'Type part of a page name…';
    };
    if (kilder.length > 1) {
      const raekke = host.querySelector('#lkKilde');
      raekke.hidden = false;
      raekke.innerHTML = kilder.map((k) => `<button class="pill" data-kilde="${k}">${NAVN[k]}</button>`).join('');
      raekke.querySelectorAll('[data-kilde]').forEach((el) => el.addEventListener('click', () => {
        saetKilde(el.dataset.kilde);
        clearTimeout(timer);
        soeg(q.value.trim(), ++token);
      }));
    }
    saetKilde(kilde);

    let timer = null;
    let token = 0;
    let saguBoeger = [];
    try { saguBoeger = (await api('GET', '/api/v1/sagu')).notebooks || []; } catch { saguBoeger = []; }

    /**
     * Opretter noten i Sagu og saetter adressen i feltet.
     *
     * Knappen siger hvad den GOER, mens den goer det: en note i en fremmed app
     * kan ikke tages tilbage herfra (RUNE-ERFARINGER, doda v35).
     */
    const opretSaguNote = async (el) => {
      const navn = (host.querySelector('#lkName').value.trim()
        || foreslaaetNavn || 'Untitled').slice(0, 200);
      el.disabled = true;
      const gammelTekst = el.innerHTML;
      el.textContent = `Creating “${navn}” in ${el.dataset.title}…`;
      try {
        const d = await api('POST', '/api/v1/sagu/note', {
          title: navn,
          notebookId: el.dataset.bog || undefined,
          // Link BEGGE veje: noten faar en adresse tilbage til det, den kom fra.
          backUrl: location.origin,
          backTitle: navn,
        });
        felt.value = d.page.url;
        host.querySelector('#lkName').value = d.page.title;
        toast('Note created in Sagu');
        host.querySelector('#lkOk').focus();
      } catch (ex) {
        // En fejlet forbindelse er ikke en fejlet gemning: knappen kommer
        // tilbage, og beskeden siger hvad der skete.
        toast(ex.message);
        el.disabled = false;
        el.innerHTML = gammelTekst;
      }
    };

    /* En TOM soegning returnerer alt, integrationen kan se, sorteret efter
       sidst aendret. Det er ikke bare bekvemt - det er svaret paa "hvorfor
       kan doda ikke finde min side?": staar listen tom, er der ikke delt
       noget med DENNE integration. Uden den maa man gaette. */
    // Ventetiden er kun for tastede soegninger: hvert tastetryk er ellers et
    // kald HELE vejen til Notion. Den foerste visning skal vaere oejeblikkelig.
    const soeg = (v, mit) => {
      /*
       * Sagu OPRETTER i en notesbog, ikke inde i en anden note.
       *
       * Notions »lav en side inde i denne« findes ikke i Sagu: dér vaelger man
       * en notesbog. Listen bliver derfor notesboegerne i den tilstand - og
       * det er praecis planens accept: en note oprettet fra doda skal staa i
       * den RIGTIGE notesbog.
       */
      if (kilde === 'sagu' && nyTilstand) {
        // Feltet soeger ikke i denne tilstand, saa det skal vaere vaek - et
        // felt, der ikke goer noget, er en loegn om hvad man kan.
        q.hidden = true;
        const boeger = saguBoeger.length ? saguBoeger : [{ id: '', name: 'No notebook' }];
        traf.innerHTML = `<p class="lead" style="margin:0 0 8px">Pick the notebook
          “${esc((host.querySelector('#lkName').value.trim() || foreslaaetNavn
    || 'the note').slice(0, 60))}” should go in.</p>`
          + boeger.map((b) => `<button class="notionhit" data-bog="${esc(b.id)}"
            data-title="${esc(b.name)}">${icon('note', 13)} ${esc(b.name)}</button>`).join('');
        traf.querySelectorAll('[data-bog]').forEach((el) => el.addEventListener('click',
          () => opretSaguNote(el)));
        return;
      }
      q.hidden = false;
      timer = setTimeout(async () => {
        traf.innerHTML = `<p class="lead" style="margin:8px 0 0">${v ? 'Searching…' : 'Looking at what doda can see…'}</p>`;
        try {
          const d = await api('GET', `/api/v1/${kilde}/search?q=${encodeURIComponent(v)}`);
          // Et svar, brugeren er holdt op med at vente paa, maa ikke
          // overskrive et nyere (RUNE-ERFARINGER, paletten).
          if (mit !== token) return;
          traf.innerHTML = d.pages.length
            ? d.pages.map((s) => `<button class="notionhit" data-url="${esc(s.url)}"
                 data-title="${esc(s.title)}">${s.icon ? `${esc(s.icon)} ` : ''}${esc(s.title)}${
  s.kind ? `<span class="meta"> · ${esc(s.kind)}</span>` : ''}</button>`).join('')
            : (kilde === 'sagu'
              ? `<p class="lead" style="margin:8px 0 0">${v ? 'No note matches that.'
                : 'Type to search your notes in Sagu.'}</p>`
              : `<p class="lead" style="margin:8px 0 0">${v
                ? 'Nothing matches that.'
                : '<strong>doda cannot see any Notion pages.</strong>'} Notion only shows pages
               <strong>shared with this integration</strong> — open the page in Notion,
               ⋯ → Connections, and add the one you pasted the token from. Sharing a
               parent page covers everything under it.</p>`);
          traf.querySelectorAll('[data-url]').forEach((el) => {
            el.addEventListener('click', async () => {
              if (!nyTilstand) {
                felt.value = el.dataset.url;
                host.querySelector('#lkName').value = el.dataset.title;
                host.querySelector('#lkOk').focus();
                return;
              }
              // Opret en side UNDER den, der blev klikket paa.
              const navn = (host.querySelector('#lkName').value.trim()
                || foreslaaetNavn || 'Untitled').slice(0, 200);
              el.disabled = true;
              const gammelTekst = el.innerHTML;
              el.textContent = `Creating “${navn}” inside…`;
              try {
                const d = await api('POST', '/api/v1/notion/page',
                  { parent: el.dataset.url, title: navn });
                felt.value = d.page.url;
                host.querySelector('#lkName').value = d.page.title;
                toast('Page created in Notion');
                host.querySelector('#lkOk').focus();
              } catch (ex) {
                toast(ex.message);
                el.disabled = false;
                el.innerHTML = gammelTekst;
              }
            });
          });
        } catch (ex) {
          if (mit !== token) return;
          traf.innerHTML = `<p class="lead" style="margin:8px 0 0">${esc(ex.message)}</p>`;
        }
      }, v ? 300 : 0);
    };

    q.addEventListener('input', () => {
      clearTimeout(timer);
      soeg(q.value.trim(), ++token);
    });
    // Krogen ud til tilstandsknapperne, der ligger uden for denne blok.
    gentegnListe = () => { clearTimeout(timer); soeg(q.value.trim(), ++token); };
    // Vis med det samme, hvad der er adgang til - foer der er skrevet noget.
    soeg('', ++token);
  })();

  bindGemGenvej(host, host.querySelector('#lkOk'));
  host.querySelector('#lkOk').addEventListener('click', () => {
    const v = felt.value.trim();
    if (!v) { o.link_url = null; o.link_title = null; luk(); naar(); return; }
    // Samme regel som serveren: kun http(s). Sig det HER, saa man ikke
    // trykker Save og undrer sig over, at linket forsvandt.
    let ok = false;
    try { const u = new URL(v); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch { ok = false; }
    if (!ok) {
      const fejl = host.querySelector('#lkErr');
      fejl.textContent = 'That is not a web address. It has to start with http:// or https://';
      fejl.hidden = false;
      return;
    }
    o.link_url = v;
    o.link_title = host.querySelector('#lkName').value.trim() || null;
    luk();
    naar();
  });
}

/**
 * Henter det linkede dokuments friske titel og opdaterer visningen, hvis den
 * er aendret. Fejler det, sker der ingenting - en gammel titel er bedre end
 * en fejlbesked om en titel.
 *
 * Baade Notion og Sagu, og adressen afgoer selv hvem: `link_url` blev med
 * vilje aldrig doebt `notion_url`. Navnet paa funktionen foelger med, for et
 * navn, der siger Notion om noget, der ogsaa svarer for Sagu, er en
 * paastand, ingen kan efterproeve.
 */
async function friskLinkTitel(kind, id, o, naar) {
  try {
    const d = await api('POST', '/api/v1/link/refresh', { kind, id });
    if (!d.title || d.title === o.link_title) return;
    o.link_title = d.title;
    naar();
  } catch { /* titler er ikke noget at afbryde brugeren over */ }
}

/**
 * Kommentarerne paa siden - og en vej til at skrive en.
 *
 * Den ligger sammen med indholdet, fordi det er dér, man laeser sig frem til,
 * at der er noget at sige. Kommentaren gaar ud i verden og kan ikke tages
 * tilbage fra doda, saa knappen siger "Comment", ikke "Save", og feltet
 * ryddes foerst, naar Notion har kvitteret.
 */
async function notionKommentarer(host, o) {
  if (!host) return;
  host.innerHTML = '<p class="meta" style="margin-top:18px">Comments</p><p class="lead">Loading…</p>';
  let liste = [];
  try {
    const d = await api('GET', `/api/v1/notion/comments?url=${encodeURIComponent(o.link_url)}`);
    liste = d.comments || [];
  } catch (ex) {
    // En manglende tilladelse er ikke en fejl, brugeren skal jages af - men
    // den skal staa der, for ellers ser feltet ud til at vaere i stykker.
    host.innerHTML = `<p class="meta" style="margin-top:18px">Comments</p>
      <p class="lead">${esc(ex.message)}</p>`;
    return;
  }
  tegnNotionKommentarer(host, o, liste);
}

function tegnNotionKommentarer(host, o, liste) {
  host.innerHTML = `
    <p class="meta" style="margin-top:18px">Comments${liste.length ? ` · ${liste.length}` : ''}</p>
    ${liste.length ? `<div class="notionkom">${liste.map((k) => `
      <div class="notionkom-item">
        <div class="meta">${esc(k.author || 'Someone')}${k.created ? ` · ${esc(visTid(Math.floor(new Date(k.created).getTime() / 1000)))}` : ''}</div>
        <div>${linkify(k.text)}</div>
      </div>`).join('')}</div>` : '<p class="lead">No comments yet.</p>'}
    <div class="field" style="margin-top:12px">
      <textarea class="input" id="ntKomTekst" rows="2"
        placeholder="Write a comment — it goes straight into Notion"></textarea>
    </div>
    <button class="btn" id="ntKomSend">Comment</button>`;

  const felt = host.querySelector('#ntKomTekst');
  const knap = host.querySelector('#ntKomSend');
  const send = async () => {
    const t = felt.value.trim();
    if (!t) return;
    knap.disabled = true;
    knap.textContent = 'Sending…';
    try {
      const d = await api('POST', '/api/v1/notion/comment', { url: o.link_url, text: t });
      // Svaret ER kommentaren - den skal ikke hentes igen for at kunne ses.
      felt.value = '';
      tegnNotionKommentarer(host, o, liste.concat([d.comment]));
      toast('Sent to Notion');
    } catch (ex) {
      knap.disabled = false;
      knap.textContent = 'Comment';
      toast(ex.message);
    }
  };
  knap.addEventListener('click', send);
  /* Samme genvej som alle andre steder i appen (v31) - men den skal STOPPE
     her. Detaljeruden binder cmd+enter paa hele ruden til Save, saa uden
     stopPropagation ville tastetrykket baade sende kommentaren og gemme
     opgaven, og ruden lukkede foer svaret naaede hjem. Den, der har handlet
     paa tasten, ejer den (v29). */
  felt.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    e.stopPropagation();
    send();
  });
}

/**
 * Viser en Notion-sides indhold inde i doda.
 *
 * Hentes foerst naar man beder om det: en side kan vaere lang, og Notion er
 * kilden - doda laver ikke en kopi, der kan blive forkert. Indholdet gaar
 * gennem dodas EGEN markdown-renderer, som escaper foerst; der bygges aldrig
 * HTML af fremmed indhold.
 */
/*
 * Om ruden er foldet sammen, huskes paa TVAERS af elementer - ikke pr. side.
 * "Jeg vil ikke have den foldet ud automatisk" er en vane, ikke en holdning
 * til én bestemt opgave; pr. element ville det ogsaa vokse i det uendelige i
 * localStorage og vaere umuligt at gennemskue. Standard er foldet UD: har man
 * haengt en side paa, er den det, man kom for.
 */
function notionFoldet() {
  try { return localStorage.getItem('doda_notion_fold') === '1'; } catch { return false; }
}

function saetNotionFoldet(fold) {
  try { localStorage.setItem('doda_notion_fold', fold ? '1' : '0'); } catch { /* privat tilstand */ }
}

/**
 * Ruden under en opgave: den linkede sides indhold.
 *
 * Adressen afgoer, hvem der skal spoerges - ikke en tilstand nogen skal
 * huske. `link_url` blev med vilje aldrig doebt `notion_url`, og det er
 * praecis dét, der goer, at Sagu kan glide ind ved siden af.
 */
function linkRude(host, o, foldSammen) {
  if (!host) return;
  if (saguModul_erSaguUrl(o.link_url)) { saguRude(host, o); return; }
  notionRude(host, o, foldSammen);
}

/** `#note-<32 hex>` er den adresse, Sagu selv aabner paa. */
function saguModul_erSaguUrl(url) {
  return /#note-[0-9a-f]{32}$/i.test(String(url || ''));
}

/**
 * Sagu-noten: kommentarerne, og en vej derhen.
 *
 * Kun LAESNING. Skal man svare, hoerer det hjemme i Sagu, hvor samtalen
 * staar - en opgaveapp, der kigger med, skal ikke ogsaa vaere et sted at
 * skrive. Og noten selv hentes IKKE: den kan vaere lang, Sagu er kilden, og
 * doda skal ikke lave en kopi, der kan blive forkert.
 */
/**
 * Feltet, der skriver en kommentar til Sagu.
 *
 * Muligt siden Sagu v8. Knappen hedder »Comment« og ikke »Save«: den sender
 * noget ud i verden, som ikke kan tages tilbage herfra (samme valg som
 * Notion-kommentarerne, doda v34). Feltet ryddes FOERST, naar Sagu har
 * kvitteret - ellers ville teksten vaere vaek, hvis kaldet fejlede.
 */
function bindSaguKommentar(host, o) {
  const felt = host.querySelector('#sgKom');
  const knap = host.querySelector('#sgKomOk');
  const svar = host.querySelector('#sgKomSvar');
  if (!felt || !knap) return;

  const send = async () => {
    const tekst = felt.value.trim();
    if (!tekst) return;
    knap.disabled = true;
    knap.textContent = 'Sending…';
    try {
      const d = await api('POST', '/api/v1/sagu/comment', { url: o.link_url, text: tekst });
      felt.value = '';
      /*
       * Sagus egen linje vises ORDRET. Er moderationskoeen slaaet til, er
       * kommentaren ikke synlig endnu - og det er kun Sagu, der ved det. En
       * paenere formulering herfra ville skjule netop dét.
       */
      svar.textContent = d.message || 'Comment added.';
      tegnSaguKommentarer(host, o, d.comments || []);
    } catch (ex) {
      // Teksten staar der stadig - en fejlet forbindelse maa ikke koste det,
      // man lige har skrevet.
      svar.textContent = ex.message;
    } finally {
      knap.disabled = false;
      knap.textContent = 'Comment';
    }
  };

  knap.addEventListener('click', send);
  // Feltet ligger i detaljeruden, som binder Cmd+Enter til Save. Uden at
  // stoppe tasten ville ét tryk baade sende kommentaren OG lukke ruden
  // (RUNE-ERFARINGER, doda v29/v31/v34).
  felt.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    e.stopPropagation();
    send();
  });
}

/** Tegner kommentarlisten forfra - efter en ny er kommet til. */
function tegnSaguKommentarer(host, o, liste) {
  const vaert = host.querySelector('.notionkom');
  const html = liste.map((k) => `
    <div class="notionkom-item">
      <div class="meta">${esc(k.author)}${k.guest ? ' · guest' : ''}${
  k.via ? ` · from ${esc(k.via)}` : ''}${
  k.at ? ` · ${esc(visTid(k.at))}` : ''}</div>
      <div>${markdown(k.body)}</div>
    </div>`).join('');
  if (vaert) { vaert.innerHTML = html; return; }
  // Var der ingen kommentarer foer, findes ruden ikke - saa laves den her,
  // hvor "No comments on that note yet." staar.
  const tom = [...host.querySelectorAll('p.lead')].find((el) => /No comments/.test(el.textContent));
  if (tom && html) tom.outerHTML = `<div class="notionkom">${html}</div>`;
}

async function saguRude(host, o) {
  host.innerHTML = `<p class="meta" style="margin-top:18px">In Sagu</p>
    <p class="lead">Loading…</p>`;
  try {
    const d = await api('GET', `/api/v1/sagu/comments?url=${encodeURIComponent(o.link_url)}`);
    const liste = d.comments || [];
    /*
     * Selve noten staar oeverst.
     *
     * Foer viste ruden kun kommentarerne, saa man kunne se, at nogen havde
     * sagt noget om en note, man ikke kunne laese - og maatte skifte app for
     * at finde ud af, hvad sagen var. Det er samme rude som Notions
     * (DESIGN.md §v19); Sagu-halvdelen manglede den bare.
     */
    const tekst = (d.note && d.note.body) ? String(d.note.body).trim() : '';
    /*
     * Hele ruden kan foldes sammen (Andreas, 25-08-2026).
     *
     * En note fra Sagu kan vaere lang - en liste af noegler, en moedereferat -
     * og saa skubber den projektets opgaver ned under skaermkanten. Naar den
     * er foldet, staar overskriften tilbage med sin kommentartaeller, saa man
     * kan SE, at der er en note, uden at laese den.
     *
     * Kommentarerne og skrivefeltet foelger med ind: de hoerer til noten, og
     * det ville vaere maerkeligt at kunne skrive en kommentar til noget, der
     * er foldet vaek.
     */
    const foldet = saguFoldet();
    host.innerHTML = `<button class="group meta foldknap" id="sgFold"
        style="margin-top:18px" aria-expanded="${foldet ? 'false' : 'true'}">
        ${icon('chevron', 13)} In Sagu${
  liste.length ? ` · ${liste.length} comment${liste.length === 1 ? '' : 's'}` : ''}</button>
      <div id="sgKrop"${foldet ? ' hidden' : ''}>
      ${tekst ? `<div class="note-preview saguindhold">${markdown(tekst)}</div>`
    : '<p class="lead">That note is empty.</p>'}
      ${liste.length ? `<div class="notionkom">${liste.map((k) => `
        <div class="notionkom-item">
          <div class="meta">${esc(k.author)}${k.guest ? ' · guest' : ''}${
  k.via ? ` · from ${esc(k.via)}` : ''}${
  k.at ? ` · ${esc(visTid(k.at))}` : ''}</div>
          <div>${markdown(k.body)}</div>
        </div>`).join('')}</div>` : '<p class="lead">No comments on that note yet.</p>'}
      <div class="komskriv">
        <textarea class="input" id="sgKom" rows="2" placeholder="Write a comment…"></textarea>
        <button class="btn" id="sgKomOk">Comment</button>
      </div>
      <p class="gate-note" id="sgKomSvar" style="text-align:left">The comment goes straight
        into the note in Sagu — it cannot be taken back from here.</p>
      </div>`;
    bindSaguKommentar(host, o);
    /*
     * Folden aabner og lukker uden at tegne ruden om - en gentegning ville
     * hente noten og kommentarerne fra Sagu igen for noget, der allerede
     * staar paa skaermen.
     */
    const foldKnap = host.querySelector('#sgFold');
    foldKnap.addEventListener('click', () => {
      const krop = host.querySelector('#sgKrop');
      const nu = !krop.hidden;
      krop.hidden = nu;
      foldKnap.setAttribute('aria-expanded', nu ? 'false' : 'true');
      saetSaguFoldet(nu);
    });
  } catch (ex) {
    // En fejlet forbindelse er ikke en fejlet opgave: ruden siger hvad der
    // skete, og resten af opgaven staar uroert.
    host.innerHTML = `<p class="meta" style="margin-top:18px">In Sagu</p>
      <p class="lead">${esc(ex.message)}</p>`;
  }
}

function notionRude(host, o, foldSammen) {
  if (!host) return;
  const erNotion = /(^|\.)notion\.(so|site)\//.test(String(o.link_url || ''))
    || /notion\.com\//.test(String(o.link_url || ''));
  if (!o.link_url || !erNotion) { host.innerHTML = ''; return; }

  host.innerHTML = `<button class="btn ghost" id="ntShow" style="margin-top:10px">
    ${icon('note', 15)} Show the Notion page</button>`;

  const vis = async () => {
    host.innerHTML = '<p class="lead" style="margin-top:12px">Loading the page…</p>';
    try {
      const d = await api('GET', `/api/v1/notion/page?url=${encodeURIComponent(o.link_url)}`);
      host.innerHTML = `
        <div class="notionpage">
          <div class="meta" style="margin-bottom:8px">From Notion${d.cached ? ' · cached' : ''}</div>
          ${d.markdown ? markdown(d.markdown) : '<p class="lead">That page is empty.</p>'}
        </div>
        <div id="ntKom"></div>
        <p class="gate-note" style="text-align:left">Read-only. Images stay in Notion —
        doda only shows content from its own server, so they appear as links.</p>
        <button class="btn ghost" id="ntHide">Hide</button>`;
      // "Hide" folder sammen - og saa staar knappen der igen, som foer.
      host.querySelector('#ntHide').addEventListener('click', () => {
        saetNotionFoldet(true);
        notionRude(host, o, true);
      });
      notionKommentarer(host.querySelector('#ntKom'), o);
    } catch (ex) {
      host.innerHTML = `<p class="lead" style="margin-top:12px">${esc(ex.message)}</p>
        <button class="btn ghost" id="ntAgain" style="margin-top:8px">Try again</button>`;
      host.querySelector('#ntAgain').addEventListener('click', () => notionRude(host, o, true));
    }
  };

  host.querySelector('#ntShow').addEventListener('click', () => { saetNotionFoldet(false); vis(); });
  // Kaldes den uden et udtrykkeligt valg, gaelder det, brugeren gjorde sidst.
  if (foldSammen === undefined ? !notionFoldet() : !foldSammen) vis();
}

/* ---- p5_repeat.js ---- */
'use strict';
/* doda - skaermen "Recurring".
   Det er HER man opdager, at en vane ikke virker: naeste forfald ved siden af
   antallet af gange, den er sprunget over (handover §5.6). */

async function sideRepeat() {
  const host = document.getElementById('pageHost');
  let d;
  try { d = await api('GET', '/api/v1/recurrences'); }
  catch (ex) {
    host.innerHTML = `<section class="page"><div class="empty"><p>${esc(ex.message)}</p></div></section>`;
    return;
  }

  const aktive = d.recurrences.filter((r) => !r.paused);
  const pauserede = d.recurrences.filter((r) => r.paused);

  if (!d.recurrences.length) {
    host.innerHTML = `<section class="page">
      ${repeatHead()}
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">Nothing recurs yet</p>
        <p>Add <code>!every monday</code> when you capture — or
        <code>!every! 3 days</code> to count from the day you finish.</p></div>
    </section>`;
    return;
  }

  host.innerHTML = `<section class="page">
    ${repeatHead()}
    <p class="meta" style="margin-bottom:12px">${aktive.length} active${
  pauserede.length ? ` · ${pauserede.length} paused` : ''}</p>
    ${aktive.length ? `<div class="list">${aktive.map(gentagelsesRaekke).join('')}</div>` : ''}
    ${pauserede.length ? `
      <h2 class="group meta">Paused <span class="group-count">${pauserede.length}</span></h2>
      <div class="list dim">${pauserede.map(gentagelsesRaekke).join('')}</div>` : ''}
  </section>`;
  bindRepeat(d.recurrences);
}

function repeatHead() {
  return `<div class="page-head">
    <h1>Recurring</h1>
    <p class="lead">${esc(BESKRIVELSER.repeat)}</p>
    <div class="card" style="margin-top:18px;padding:14px 18px">
      <table class="syntax">
        <tr><td><code>!every monday</code></td><td><strong>Fixed schedule</strong> — comes
          around on its date, whether or not you did the last one</td></tr>
        <tr><td><code>!every! monday</code></td><td><strong>From completion</strong> — the next
          one only appears once you finish this one. Can never pile up.</td></tr>
      </table>
    </div></div>`;
}

function gentagelsesRaekke(r) {
  const forfald = [];
  forfald.push(r.paused ? 'paused' : `next ${visDato(r.next_due)}`);
  if (r.next_time) forfald.push(r.next_time);
  const projekt = r.project_id ? (state.projects.find((p) => p.id === r.project_id) || {}).name : null;
  if (projekt) forfald.push(esc(projekt));

  return `<div class="item-row repeat-row" data-rec="${esc(r.id)}" tabindex="0">
    <span class="rep-icon ${r.mode === 'completion' ? 'completion' : 'schedule'}">${icon('repeat', 16)}</span>
    <div class="item-main">
      <div class="item-title">${linkify(r.title)}</div>
      <div class="item-meta meta">${esc(r.description)}</div>
      <div class="item-meta meta">${forfald.join(' · ')}</div>
    </div>
    ${r.skips ? `<span class="skipcount" title="Times this has been skipped">${r.skips} skipped</span>` : ''}
  </div>`;
}

function bindRepeat(alle) {
  document.querySelectorAll('.repeat-row').forEach((el) => {
    el.addEventListener('click', (ev) => {
      if (paaLink(ev)) return;
      const r = alle.find((x) => x.id === el.dataset.rec);
      if (r) aabnGentagelse(r);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const r = alle.find((x) => x.id === el.dataset.rec);
      if (r) aabnGentagelse(r);
    });
  });
}

/* -------------------------------------------------------- detaljerude */

function aabnGentagelse(r) {
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>${linkify(r.title)}</h2>
    <p class="lead" style="margin:6px 0 18px">${esc(r.description)}</p>

    <label class="field"><span>Title (applies to every future one)</span>
      <input class="input" id="rTitle" value="${esc(r.title)}">
      <p class="hintline meta" style="margin:6px 0 0">Type <code>#context</code> or
        <code>@project</code> here and it moves into the fields below. The rule has its
        own field — it is never read out of the title.</p></label>

    ${/* Beskrivelsen. Den foelger med til HVER forekomst, saa den hoerer
         sammen med titlen - ikke nede ved reglen, som kun handler om naar. */ ''}
    <label class="field"><span>Details (applies to every future one)</span>
      <textarea class="input" id="rNote" rows="3"
        placeholder="Anything the task should carry with it…">${esc(r.note || '')}</textarea></label>

    <label class="field"><span>Recurrence rule</span>
      <input class="input" id="rRule" value="${esc(r.rule.text)}"
        placeholder="every monday · every! 3 days · last workday of the month"></label>

    <label class="field"><span>Project</span>
      <select class="input" id="rProject"><option value="">— none —</option>
        ${state.projects.map((p) => `<option value="${esc(p.id)}"${p.id === r.project_id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select></label>

    <div class="field"><span>Contexts (every future one)</span>
      <div class="chiprow" id="rChips" style="margin-top:6px"></div></div>

    <div class="card" style="margin:4px 0 6px;padding:14px 18px">
      <div class="meta">Next due</div>
      <div style="font-weight:600;margin-top:2px">
        ${r.paused ? 'Paused' : esc(visDato(r.next_due)) + (r.next_time ? ` at ${esc(r.next_time)}` : '')}</div>
      ${r.skips ? `<div class="meta" style="margin-top:8px">Skipped ${r.skips} time${r.skips === 1 ? '' : 's'}${r.skips > 2 ? ' — is this one actually working for you?' : ''}</div>` : ''}
      ${r.last_completed_at ? `<div class="meta" style="margin-top:4px">Last done ${esc(visTid(r.last_completed_at))}</div>` : ''}
    </div>

    <div class="modal-foot" style="flex-wrap:wrap">
      <button class="btn ghost" id="rDelete">Stop recurring</button>
      <button class="btn ghost" id="rWipe">Delete…</button>
      <button class="btn ghost" id="rSkip"${r.paused ? ' disabled' : ''}>Skip this one</button>
      <button class="btn ghost" id="rPause">${r.paused ? 'Resume' : 'Pause'}</button>
      <span style="flex:1"></span>
      <button class="btn" id="rCancel" data-esc>Cancel</button>
      <button class="btn primary" id="rSave">Save</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });
  host.querySelector('#rCancel').addEventListener('click', luk);

  const efter = async (besked) => { luk(); await genindlaes(); if (besked) toast(besked); };

  /* Kontekster paa skabelonen. Samme chip-moenster som detaljeruden: klik pa
     en chip fjerner den, plus-chippen tilfoejer. Serveren kunne modtage dem
     hele tiden - de manglede bare en vej ind. */
  const valgte = r.contexts.slice();
  // Navne fra titlen, der ikke findes endnu. De oprettes FOERST ved Save -
  // ruden maa ikke aendre noget bag om et Cancel (samme regel som detaljeruden).
  const nyeKontekster = [];
  let nytProjekt = null;

  const tegnKontekster = () => {
    const kendte = state.contexts.filter((c) => valgte.includes(c.id));
    host.querySelector('#rChips').innerHTML = `
      ${kendte.map((c) => `<button class="chip" data-fjern="${esc(c.id)}" title="Remove">#${esc(c.name)}</button>`).join('')}
      ${nyeKontekster.map((n) => `<button class="chip" data-fjernny="${esc(n)}" title="Remove">#${esc(n)} — new</button>`).join('')}
      <button class="chip flat" id="rAddCtx">${kendte.length || nyeKontekster.length ? '+' : '# context'}</button>`;
    host.querySelectorAll('[data-fjern]').forEach((el) => el.addEventListener('click', () => {
      const i = valgte.indexOf(el.dataset.fjern);
      if (i >= 0) valgte.splice(i, 1);
      tegnKontekster();
    }));
    host.querySelectorAll('[data-fjernny]').forEach((el) => el.addEventListener('click', () => {
      const i = nyeKontekster.indexOf(el.dataset.fjernny);
      if (i >= 0) nyeKontekster.splice(i, 1);
      tegnKontekster();
    }));
    host.querySelector('#rAddCtx').addEventListener('click', () => {
      const rest = state.contexts.filter((c) => !valgte.includes(c.id));
      if (!rest.length) { toast('No more contexts — type #name when you capture'); return; }
      const sel = document.createElement('select');
      sel.className = 'chipedit';
      sel.innerHTML = `<option value="">— add a context —</option>${rest.map((c) =>
        `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('')}`;
      host.querySelector('#rAddCtx').replaceWith(sel);
      sel.focus();
      sel.addEventListener('change', () => { if (sel.value) valgte.push(sel.value); tegnKontekster(); });
      sel.addEventListener('blur', () => setTimeout(tegnKontekster, 120));
    });
  };
  tegnKontekster();

  /* Et projekt, der ikke findes endnu, skal kunne SES i vaelgeren. Ellers
     forsvinder @navn ud af titlen uden at lande et sted, brugeren kan se -
     og saa lyver ruden om, hvad den lige har gjort. */
  const projektEl = host.querySelector('#rProject');
  const saetProjekt = (id) => {
    projektEl.querySelectorAll('[data-nyt]').forEach((o) => o.remove());
    if (nytProjekt) {
      const o = document.createElement('option');
      o.value = '';
      o.dataset.nyt = '1';
      o.textContent = `${nytProjekt} — new`;
      projektEl.appendChild(o);
      o.selected = true;
      return;
    }
    projektEl.value = id || '';
  };
  projektEl.addEventListener('change', () => {
    // Vaelger man selv i listen, gaelder valget - ikke det navn, titlen naevnte.
    const valgt = projektEl.value;
    nytProjekt = null;
    saetProjekt(valgt);
  });

  /* Genvejssyntaks i titlen: #kontekst og @projekt flyttes ned i rudens egne
     felter, praecis som i detaljeruden. Reglen roeres IKKE - den har sit eget
     felt lige nedenunder, og to veje til den samme regel var netop det, ruden
     er skruet sammen for at undgaa (DESIGN.md §3).

     Tolkningen sker ved blur - saa naar man at se markoeren forsvinde og
     chippen dukke op, foer noget gemmes. */
  const titelEl = host.querySelector('#rTitle');
  const tolkTitel = () => {
    const u = {
      project_id: projektEl.value || null,
      nytProjekt,
      contexts: valgte,
      nyeKontekster,
      due_date: null,
      due_time: null,
      defer_date: null,
    };
    const ny = anvendSyntaks(u, titelEl.value, true);
    if (ny === null) return;
    titelEl.value = ny;
    nytProjekt = u.nytProjekt;
    saetProjekt(u.project_id);
    tegnKontekster();
  };
  titelEl.addEventListener('blur', tolkTitel);

  bindGemGenvej(host, host.querySelector('#rSave'));
  host.querySelector('#rSave').addEventListener('click', async () => {
    // Klikkes der paa Save uden at forlade titelfeltet foerst, naar blur ikke
    // at koere. Tolk derfor ogsaa her - ellers gemmes "@Hus" som tekst.
    tolkTitel();
    try {
      let projektId = projektEl.value || null;
      if (nytProjekt) {
        const svar = await api('POST', '/api/v1/projects', { name: nytProjekt });
        if (svar.project) { projektId = svar.project.id; nytProjekt = null; }
      }
      for (const navn of nyeKontekster.slice()) {
        const svar = await api('POST', '/api/v1/contexts', { name: navn });
        if (svar.context && !valgte.includes(svar.context.id)) valgte.push(svar.context.id);
      }
      nyeKontekster.length = 0;

      await api('POST', `/api/v1/recurrences/${r.id}`, {
        title: titelEl.value,
        note: host.querySelector('#rNote').value,
        rule_text: host.querySelector('#rRule').value,
        project_id: projektId,
        contexts: valgte,
      });
      await efter('Saved — applies to every future one');
    } catch (ex) { toast(ex.message); }
  });

  host.querySelector('#rSkip').addEventListener('click', async () => {
    await api('POST', `/api/v1/recurrences/${r.id}/skip`, {});
    await efter('Skipped — it is noted for your weekly review');
  });

  host.querySelector('#rPause').addEventListener('click', async () => {
    await api('POST', `/api/v1/recurrences/${r.id}`, { paused: !r.paused });
    await efter(r.paused ? 'Resumed' : 'Paused — the rule is kept');
  });

  host.querySelector('#rDelete').addEventListener('click', async () => {
    await api('DELETE', `/api/v1/recurrences/${r.id}`, {});
    await efter('Stopped recurring — the open one is now a normal task');
  });

  /*
   * Helt vaek: baade vanen og den opgave, der ligger og venter.
   *
   * Bekraeftelse, fordi den ikke kan fortrydes - og fordi knappen staar lige
   * ved siden af »Stop recurring«, som netop BEHOLDER opgaven. To knapper, der
   * begge fjerner noget, skal sige praecis hvad de tager.
   */
  host.querySelector('#rWipe').addEventListener('click', async () => {
    const aaben = r.open_item_id
      ? '\n\nDen åbne opgave slettes med.'
      : '';
    if (!window.confirm(`Slet »${r.title}« helt?${aaben}\n\nDet kan ikke fortrydes.`)) return;
    try {
      await api('DELETE', `/api/v1/recurrences/${r.id}`, { alsoOpen: true });
      await efter('Deleted');
    } catch (ex) { toast(ex.message); }
  });

  host.querySelector('#rTitle').focus();
}

/* ------------------------------------------- denne gang vs. alle fremtidige */

/**
 * Spoerger, om en aendring gaelder denne ene forekomst eller hele serien.
 * Bruges naar en opgave, der hoerer til en gentagelse, redigeres.
 */
function spoergOmSerie(titel) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.className = 'modal';
    host.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" style="max-width:440px">
      <h2>This one, or all future ones?</h2>
      <p class="lead" style="margin:6px 0 20px">“${esc(titel)}” is recurring.
      Should the change stick to every future one, or only to this occurrence?</p>
      <div class="modal-foot">
        <span style="flex:1"></span>
        <button class="btn" id="sOne">Only this one</button>
        <button class="btn primary" id="sAll">All future ones</button>
      </div>
    </div>`;
    document.body.appendChild(host);
    const svar = (v) => { host.remove(); resolve(v); };
    host.querySelector('#sOne').addEventListener('click', () => svar(false));
    host.querySelector('#sAll').addEventListener('click', () => svar(true));
    host.addEventListener('click', (e) => { if (e.target === host) svar(null); });
  });
}

/* ---- p6_offline.js ---- */
'use strict';
/* doda - service worker, offline-tilstand og fangst-koe.
 *
 * Fangst skal virke offline (handover §5.1). Koen ligger i appen, ikke i
 * service workeren: en SW, der gemte POST'er, ville sende dem i tilfaeldig
 * raekkefolge og uden at kunne fortaelle brugeren, hvad der skete. */

const OUTBOX_NOEGLE = 'doda_outbox';

/* ------------------------------------------------------- service worker */

async function registrerSW() {
  // Service workers kraever secure context. Panelet tilgas pa IP:port over
  // http - dér skal appen bare virke uden, ikke fejle (RUNE-ERFARINGER §4).
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  if (state.config.dev) {
    // Under udvikling ville en SW servere gammel kode i det uendelige.
    const alle = await navigator.serviceWorker.getRegistrations();
    for (const r of alle) await r.unregister();
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });

    /*
     * En PWA paa hjemmeskaermen bliver maaske ALDRIG genindlaest: den lukkes
     * ikke, den skjules. Uden et kald til update() opdager den derfor aldrig,
     * at der ligger en ny sw.js - og saa serverer den gamle cache videre i
     * det uendelige. Andreas' telefon stod paa v33, mens serveren var paa
     * v38, og fejl, der var rettet for laengst, blev ved med at vise sig.
     *
     * Registreringen ovenfor tjekker kun ved sideindlaesning. Her tjekker vi
     * ogsaa, hver gang appen kommer frem igen - samme oejeblik som den henter
     * data (DESIGN.md §v26). Det er ét kald, og det er gratis, naar der
     * ingen ny version er.
     */
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => { /* offline er fint */ });
    });

    /*
     * Naar en ny SW har taget over, koerer den GAMLE app.js stadig i siden -
     * skipWaiting() skifter arbejderen ud, ikke koden foran brugeren. Derfor
     * genindlaeser vi, men KUN hvis der var en controller i forvejen: ved
     * allerfoerste registrering fyrer controllerchange ogsaa (clients.claim),
     * og der ville en genindlaesning vaere stoej ved hver ny installation.
     */
    const havdeStyring = !!navigator.serviceWorker.controller;
    let genindlaeser = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!havdeStyring || genindlaeser) return;
      genindlaeser = true;
      window.location.reload();
    });
  } catch {
    /* Uden SW mister vi kun offline-laesning - appen virker uaendret. */
  }
}

/* ----------------------------------------------------------- fangst-koe */

function laesOutbox() {
  try { return JSON.parse(localStorage.getItem(OUTBOX_NOEGLE) || '[]'); } catch { return []; }
}

function skrivOutbox(koe) {
  try { localStorage.setItem(OUTBOX_NOEGLE, JSON.stringify(koe.slice(0, 500))); } catch { /* fuldt lager */ }
  afventendeCache = null;
}

/**
 * Laegger en handling i koen.
 *
 * En STRENG er en fangst - saadan sa koen ud foer v11, og der kan ligge
 * saadanne poster paa telefonen lige nu. De skal stadig sendes, saa formen
 * er bagudkompatibel og maa aldrig blive det modsatte.
 */
function laegIKoe(post) {
  const koe = laesOutbox();
  koe.push(Object.assign({ id: nyId(), ts: Date.now() },
    typeof post === 'string' ? { type: 'capture', text: post } : post));
  skrivOutbox(koe);
  opdaterOfflineMaerke();
}

/**
 * Hvilke elementer venter der en handling paa?
 *
 * Bruges til at vise raekken som afventende, saa et tik ikke ser ud til at
 * blive glemt, mens man er offline. Cachet, fordi elementRaekke() spoerger
 * én gang pr. raekke, og localStorage er ikke gratis.
 */
let afventendeCache = null;

function afventende() {
  if (!afventendeCache) {
    afventendeCache = new Map();
    for (const p of laesOutbox()) if (p.item) afventendeCache.set(p.item, p);
  }
  return afventendeCache;
}

/** Ét sted der ved, hvordan hver slags post sendes. */
function sendPost(post) {
  if (post.type === 'complete') return api('POST', `/api/v1/items/${post.item}/complete`, {});
  if (post.type === 'status') return api('POST', `/api/v1/items/${post.item}`, { status: post.status });
  if (post.type === 'delete') return api('DELETE', `/api/v1/items/${post.item}`, {});
  // Uden type er det en fangst fra en tidligere udgave.
  return api('POST', '/api/v1/capture', { text: post.text, createNew: true });
}

function beskrivPost(post) {
  if (post.type === 'complete') return `completing “${(post.titel || '').slice(0, 30)}”`;
  if (post.type === 'status') return `moving “${(post.titel || '').slice(0, 30)}”`;
  if (post.type === 'delete') return `deleting “${(post.titel || '').slice(0, 30)}”`;
  return `“${String(post.text || '').slice(0, 30)}…”`;
}

/** En fejl UDEN status er et netvaerksbrud; med status er det et rigtigt svar. */
function erNetvaerksfejl(ex) {
  return !ex || !ex.status;
}

/**
 * Sender koen. Kaldes ved opstart, naar nettet kommer tilbage, og efter en
 * vellykket fangst.
 *
 * Én ad gangen og i raekkefoelge: to fangster, der blev skrevet i en bestemt
 * orden, skal lande i samme orden. Fejler en pa netvaerket, stopper vi og
 * proever igen senere - resten bliver staaende.
 */
let sender = false;

async function tomOutbox() {
  if (sender || !navigator.onLine) return;
  let koe = laesOutbox();
  if (!koe.length) return;
  sender = true;
  let sendt = 0;
  try {
    while (koe.length) {
      const post = koe[0];
      try {
        await sendPost(post);
        sendt++;
      } catch (ex) {
        if (erNetvaerksfejl(ex)) break;
        // Et rigtigt afslag (fx en opgave, der er slettet i mellemtiden) ma
        // ikke blokere koen for evigt.
        toast(`Could not finish ${beskrivPost(post)}: ${ex.message}`);
      }
      koe = laesOutbox().slice(1);
      skrivOutbox(koe);
    }
  } finally {
    sender = false;
  }
  opdaterOfflineMaerke();
  if (sendt) {
    toast(`Sent ${sendt} change${sendt === 1 ? '' : 's'} made offline`);
    await genindlaes();
  }
}

/* --------------------------------------------------------- offline-mærke */

function opdaterOfflineMaerke() {
  const host = document.getElementById('offlineMark');
  if (!host) return;
  const koe = laesOutbox().length;
  const offline = !navigator.onLine;
  host.hidden = !offline && !koe;
  if (host.hidden) return;
  host.innerHTML = offline
    ? `${icon('calm', 14)}<span>Offline${koe ? ` · ${koe} waiting to send` : ' · showing what was last loaded'}</span>`
    : `${icon('calm', 14)}<span>${koe} waiting to send</span>`;
}

/* ------------------------------------------------------------- synk */

/*
 * Paa hjemmeskaermen bliver appen ALDRIG genindlaest. Den ligger i baggrunden,
 * og naar man vender tilbage, staar der praecis det, der stod, da man gik -
 * ogsaa selv om man har fanget noget fra Siri eller rettet noget paa en anden
 * enhed imens. Foer v26 var den eneste vej til friske data at skifte skaerm,
 * fordi hvert sideskift henter sin egen liste. Det er ikke en indstilling,
 * brugeren skal kende: en app, der viser gamle tal, er en app, man holder op
 * med at stole paa.
 *
 * To ting loeser det, og de skal begge to vaere der:
 *   - AUTOMATISK, naar appen kommer frem igen (visibilitychange), naar den
 *     genskabes fra bfcache (pageshow), og naar forbindelsen vender tilbage.
 *   - EN SYNLIG KNAP, der ogsaa siger HVORNAAR der sidst blev hentet. Uden
 *     det svar kan man ikke vide, om der ikke er sket noget, eller om appen
 *     bare ikke har spurgt.
 */
const synkState = { sidst: Date.now(), koerer: false };

/** Hvor gammelt er det, man ser paa? Kort og uden falsk praecision. */
function synkAlder() {
  const sek = Math.round((Date.now() - synkState.sidst) / 1000);
  if (sek < 45) return 'just now';
  const min = Math.round(sek / 60);
  if (min < 60) return `${min} min ago`;
  const timer = Math.round(min / 60);
  return timer < 24 ? `${timer} h ago` : 'a while ago';
}

function tegnSynkMaerke() {
  const el = document.getElementById('syncLabel');
  if (!el) return;
  el.textContent = synkState.koerer ? 'syncing…' : synkAlder();
  const knap = document.getElementById('syncBtn');
  if (knap) knap.classList.toggle('koerer', synkState.koerer);
}

/**
 * Henter state og den aktuelle side igen.
 *
 * `manuel` = brugeren trykkede selv. Kun da kvitteres der; en automatisk synk
 * skal vaere lydloes, ellers popper der en toast op, hver gang telefonen
 * laases op.
 */
async function synk(manuel) {
  if (synkState.koerer) return;
  if (!navigator.onLine) {
    opdaterOfflineMaerke();
    if (manuel) toast('No connection — showing what was last loaded.');
    return;
  }
  synkState.koerer = true;
  tegnSynkMaerke();
  stilleGentegning = true;
  try {
    await genindlaes();
    synkState.sidst = Date.now();
  } finally {
    stilleGentegning = false;
    synkState.koerer = false;
    tegnSynkMaerke();
  }
  if (manuel) toast('Up to date');
}

function lytPaaForbindelse() {
  window.addEventListener('online', () => {
    opdaterOfflineMaerke();
    // Koeen foerst: det, man selv har lavet, skal ind, foer man henter ned.
    tomOutbox().then(() => synk(false));
  });
  window.addEventListener('offline', opdaterOfflineMaerke);

  /* Appen kommer frem igen. Vaerdien af et par sekunders spaerre er, at et
     tilladelses-ark eller en delefunktion, der blinker forbi, ikke udloeser
     en hentning - ikke at spare kald. */
  const naarSynlig = () => {
    if (document.visibilityState !== 'visible') return;
    // Er der kommet en ny udgave, mens appen laa i baggrunden? Det er netop
    // dét oejeblik, en telefon vender tilbage efter en opdatering.
    if (state.user) tjekVersion();
    if (Date.now() - synkState.sidst < 3000) { tegnSynkMaerke(); return; }
    synk(false);
  };
  document.addEventListener('visibilitychange', naarSynlig);
  window.addEventListener('pageshow', naarSynlig);
  window.addEventListener('focus', naarSynlig);

  // Etiketten skal ikke lyve, mens appen ligger aaben: "just now" er forkert
  // ti minutter senere. Ét minut er rigeligt praecist til "min ago".
  setInterval(tegnSynkMaerke, 30000);

  opdaterOfflineMaerke();
  tegnSynkMaerke();
  tomOutbox();
  traekForNyt();
  visOpdaterBaand();
}

/*
 * Traek ned for at hente nyt - paa telefonen.
 *
 * Appen henter selv, naar den kommer frem igen (§v26), men staar den aaben,
 * mens noget aendrer sig et andet sted - en mail fra MsGraphBud, en note fra
 * en anden enhed - er der ingen maade at bede om det paa. Paa skrivebordet er
 * der synk-maerket oeverst at trykke paa; paa telefonen er det for lille og
 * for langt oppe.
 *
 * Ingen `preventDefault`: lytterne er passive, og vi rykker aldrig i selve
 * rulningen. Vi reagerer kun, naar siden ALLEREDE er i top og fingeren gaar
 * nedad - saa er der ikke noget at rulle, og browserens egen bounce er den
 * eneste bevaegelse, vi laegger os oven paa.
 */
function traekForNyt() {
  // En mus har ingen »traek ned fra toppen«. Kun touch.
  if (!('ontouchstart' in window)) return;

  const TAERSKEL = 72;      // hvor langt der skal traekkes
  const MAKS = 110;         // hvor langt maerket foelger med
  let startY = 0;
  let aktiv = false;
  let afstand = 0;
  let el = null;

  const maerke = () => {
    if (!el) {
      el = document.createElement('div');
      el.className = 'traekny';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  };

  const vis = (d, tekst) => {
    const m = maerke();
    m.textContent = tekst;
    m.style.transform = `translate(-50%, ${Math.min(d, MAKS)}px)`;
    m.classList.add('paa');
  };

  const skjul = () => {
    if (!el) return;
    el.classList.remove('paa');
    el.style.transform = 'translate(-50%, 0)';
  };

  /* En aaben rude eller menu ejer skaermen. Traekker man dér, er det
     indholdet i ruden, man vil rulle - ikke appen, man vil genindlaese. */
  const optaget = () => document.body.classList.contains('navopen')
    || !!(document.getElementById('modalHost') || {}).firstChild;

  /*
   * »Kun fra toppen« holdt aldrig paa en telefon: det er BODY, der scroller
   * dér, saa `window.scrollY` er altid 0, og et traek nedad midt i en lang
   * liste saa ud som et traek fra toppen - og genindlaeste appen.
   * `rulletNed()` spoerger alle tre (p1_core).
   */

  window.addEventListener('touchstart', (e) => {
    aktiv = !optaget() && rulletNed() <= 0 && e.touches.length === 1;
    startY = aktiv ? e.touches[0].clientY : 0;
    afstand = 0;
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!aktiv) return;
    // Ruller siden alligevel, er det ikke et traek - saa slip det.
    if (rulletNed() > 0) { aktiv = false; skjul(); return; }
    afstand = e.touches[0].clientY - startY;
    if (afstand <= 0) { skjul(); return; }
    vis(afstand, afstand >= TAERSKEL ? 'Release to refresh' : 'Pull to refresh');
  }, { passive: true });

  window.addEventListener('touchend', () => {
    if (!aktiv) return;
    aktiv = false;
    if (afstand < TAERSKEL) { skjul(); return; }
    // Maerket bliver staaende, mens der hentes - ellers ser det ud, som om
    // traekket ikke gjorde noget.
    vis(TAERSKEL, 'Refreshing…');
    Promise.resolve(synk(true)).finally(skjul);
  }, { passive: true });

  window.addEventListener('touchcancel', () => { aktiv = false; skjul(); }, { passive: true });
}

/* ------------------------------------------------------------ passkeys */

const kanPasskeys = () => !!(window.PublicKeyCredential && window.isSecureContext);

const fraB64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')
  .padEnd(Math.ceil(String(s).length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const tilB64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Opretter en passkey pa denne enhed. */
async function opretPasskey(navn) {
  const o = await api('POST', '/api/webauthn/register/options', {});
  const pk = o.publicKey;
  pk.challenge = fraB64u(pk.challenge);
  pk.user.id = fraB64u(pk.user.id);
  pk.excludeCredentials = (pk.excludeCredentials || []).map((c) => ({ type: 'public-key', id: fraB64u(c.id) }));
  const cred = await navigator.credentials.create({ publicKey: pk });
  return api('POST', '/api/webauthn/register/verify', {
    challengeId: o.challengeId,
    name: navn,
    attestationObject: tilB64u(cred.response.attestationObject),
    clientDataJSON: tilB64u(cred.response.clientDataJSON),
  });
}

/** Logger ind uden brugernavn - noeglen ved selv, hvem den hoerer til. */
async function loginMedPasskey() {
  const o = await api('POST', '/api/webauthn/login/options', {});
  const pk = o.publicKey;
  pk.challenge = fraB64u(pk.challenge);
  pk.allowCredentials = [];
  const cred = await navigator.credentials.get({ publicKey: pk });
  return api('POST', '/api/webauthn/login/verify', {
    challengeId: o.challengeId,
    id: tilB64u(cred.rawId),
    authenticatorData: tilB64u(cred.response.authenticatorData),
    clientDataJSON: tilB64u(cred.response.clientDataJSON),
    signature: tilB64u(cred.response.signature),
  });
}

async function tegnPasskeys() {
  const host = document.getElementById('pkList');
  if (!host) return;
  try {
    const d = await api('GET', '/api/v1/passkeys');
    const blokeret = d.blocked || (!kanPasskeys() && 'This browser cannot use passkeys.');
    host.innerHTML = `
      ${d.credentials.length ? d.credentials.map((c) => `
        <div class="keyrow">
          <div class="keyrow-main">
            <div class="keyrow-name">${esc(c.name)}</div>
            <div class="meta">${esc(c.alg)} · added ${esc(visTid(c.created_at))} ·
              ${c.last_used_at ? `last used ${esc(visTid(c.last_used_at))}` : 'never used'}</div>
          </div>
          <button class="btn ghost" data-pkdel="${esc(c.id)}">Remove</button>
        </div>`).join('') : '<p class="lead" style="margin:14px 0 0">No passkeys yet.</p>'}
      ${blokeret ? `<p class="gate-note" style="text-align:left">${esc(blokeret)}</p>`
    : '<button class="btn" id="pkAdd" style="margin-top:14px">Add a passkey</button>'}`;

    const tilfoej = host.querySelector('#pkAdd');
    if (tilfoej) {
      tilfoej.addEventListener('click', async () => {
        try {
          await opretPasskey(`${navigator.platform || 'This device'}`.slice(0, 60));
          await tegnPasskeys();
          toast('Passkey added');
        } catch (ex) {
          if (ex.name !== 'NotAllowedError') toast(ex.message || 'Could not add the passkey');
        }
      });
    }
    host.querySelectorAll('[data-pkdel]').forEach((el) => {
      el.addEventListener('click', async () => {
        await api('DELETE', `/api/v1/passkeys/${encodeURIComponent(el.dataset.pkdel)}`, {});
        await tegnPasskeys();
        toast('Passkey removed — it stopped working immediately');
      });
    });
  } catch (ex) { host.innerHTML = `<p class="lead">${esc(ex.message)}</p>`; }
}


/* ------------------------------------------------------------- push */

/*
 * Web Push. Kalenderfeedet er stadig den primaere vej (DESIGN.md) - den
 * virker uden tilladelser og uden noegler. Det her er til den, der ikke
 * abonnerer med sin kalender.
 *
 * Tre ting skal vaere sande, og appen skal sige HVILKEN der mangler:
 * https, en service worker, og paa iOS at appen ligger paa hjemmeskaermen.
 * En knap, der bare ikke virker, er det vaerste svar.
 */
function pushMuligt() {
  if (!window.isSecureContext) return 'Push needs https. Over plain http the browser has no notifications at all.';
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    // iOS har kun PushManager i en app, der ER lagt paa hjemmeskaermen.
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    return ios
      ? 'On iPhone this works only when doda is added to your home screen: Share → Add to Home Screen, then open it from there.'
      : 'This browser has no push support.';
  }
  if (Notification.permission === 'denied') {
    return 'Notifications are blocked for this site in your browser settings.';
  }
  return null;
}

async function slaaPushTil() {
  const reg = await navigator.serviceWorker.ready;
  // requestPermission SKAL komme fra et klik - derfor ligger den her og
  // ikke i en opstartsrutine.
  const svar = await Notification.requestPermission();
  if (svar !== 'granted') throw new Error('Notifications were not allowed.');

  const d = await api('GET', '/api/v1/push');
  const abon = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: b64uTilBytes(d.publicKey),
  });
  const j = abon.toJSON();
  return api('POST', '/api/v1/push', {
    endpoint: j.endpoint,
    p256dh: j.keys && j.keys.p256dh,
    auth: j.keys && j.keys.auth,
  });
}

async function slaaPushFra() {
  const reg = await navigator.serviceWorker.ready;
  const abon = await reg.pushManager.getSubscription();
  if (abon) {
    await api('DELETE', '/api/v1/push', { endpoint: abon.endpoint });
    await abon.unsubscribe();
    return;
  }
  /*
   * Ingen lokal tilmelding - saa er der intet paa DENNE enhed at melde fra.
   *
   * Foer sendte den et tomt DELETE, og serveren laeste det som »slet dem
   * alle«: en knap, der lovede én enhed, afmeldte MacBooken med. Den
   * tilstand er ikke saerlig sjaelden - den opstaar, hver gang browseren har
   * ryddet webstedet, eller iOS har smidt abonnementet vaek.
   *
   * Serveren afviser nu ogsaa den form, men fejlen skal ikke sendes: det er
   * ikke en fejl at slaa noget fra, der allerede er slaaet fra. Skal en
   * gammel registrering vaek, staar den paa listen med en Fjern-knap.
   */
}

/** applicationServerKey vil have raa bytes, ikke base64url. */
function b64uTilBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/* ------------------------------------------------------ hvor koden kom fra */

/**
 * Kortet i indstillingerne: hvilken udgave koerer serveren, efter hvilken
 * regel - og er der kommet en nyere?
 *
 * Kontrollen sidder paa en KNAP med vilje. Svaret kan alligevel foerst tages
 * i brug ved naeste genstart, og en app uden udgaaende trafik skal ikke
 * begynde at ringe til GitHub i baggrunden, fordi nogen har indstillinger
 * aabne.
 */
async function bindKode() {
  const boks = document.getElementById('kodeBoks');
  if (!boks) return;

  let d;
  try {
    d = await api('GET', '/api/v1/kode');
  } catch (ex) {
    boks.innerHTML = `<p class="meta" style="margin:0">Could not read the code
      version: ${esc(ex.message)}</p>`;
    return;
  }

  const hentet = d.hentet
    ? new Date(d.hentet).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  const tegn = (besked, slags) => {
    boks.innerHTML = `
      <p class="meta" style="margin:0">
        Running <strong>v${esc(String(d.version))}</strong> ${d.laast
    ? `— <strong>pinned</strong> to v${esc(d.oensket)}.`
    : '— following the newest release.'}
        ${hentet ? `Fetched from GitHub ${esc(hentet)}.` : 'Installed with the rune.'}
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px">
        <button class="btn" id="kodeTjek">Check for a new version</button>
      </div>
      ${besked ? `<p class="${slags === 'fejl' ? 'meta' : 'lead'}" style="margin:10px 0 0">${besked}</p>` : ''}`;
    document.getElementById('kodeTjek').addEventListener('click', async (e) => {
      const knap = e.currentTarget;
      knap.disabled = true;
      knap.textContent = 'Checking…';
      try {
        const svar = await api('POST', '/api/v1/kode/tjek', {});
        if (svar.nyeste > svar.version) {
          tegn(d.laast
            ? `<strong>v${esc(String(svar.nyeste))} is out</strong>, but doda is pinned to
               v${esc(d.oensket)}. Clear <code>KODE_VERSION</code> in the panel, then
               restart doda.`
            : `<strong>v${esc(String(svar.nyeste))} is out.</strong> Restart doda in the
               panel and it will be running it.`);
        } else {
          tegn(`This is the newest release (v${esc(String(svar.nyeste))}).`);
        }
      } catch (ex) {
        tegn(`Could not reach GitHub: ${esc(ex.message)}`, 'fejl');
      }
    });
  };

  tegn('');
}

/**
 * »Er service workeren blevet vaekket af en push?«
 *
 * To kilder, og de svarer paa hver sit:
 *
 *  - **Lokalt** (cachen `doda-pushlog`, skrevet af sw.js). Den gaelder DENNE
 *    enhed og kraever ikke net. Det er den, der betyder noget: staar der
 *    optegnelser, men kom der ingen notifikation, er det VISNINGEN. Staar
 *    der ingen, naaede pushen aldrig ind i workeren.
 *  - **Fra serveren** (`receipts`). Den daekker alle enheder og kan derfor
 *    laeses fra MacBooken, naar man staar med en telefon, der intet viser.
 */
async function tegnVaekninger(boks, d) {
  const el = boks.querySelector('#pushVaek');
  if (!el) return;

  let lokale = [];
  try {
    const c = await caches.open('doda-pushlog');
    const svar = await c.match('./log');
    if (svar) lokale = await svar.json();
  } catch { /* ingen cache-adgang - saa staar der bare det, serveren ved */ }

  const fjerne = d.receipts || [];
  const tid = (ms) => new Date(ms).toLocaleString('en-GB',
    { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  /*
   * »Aldrig vaekket« er IKKE laengere et alarmsignal.
   *
   * Da linjen blev skrevet, var det svaret, vi manglede: kom pushen
   * overhovedet ind i doda? Nu ved vi det - paa iOS vaekkes service workeren
   * ALDRIG, og notifikationen kommer alligevel frem, fordi systemet viser
   * nyttelasten selv. Den gamle tekst (»the push is not reaching doda at
   * all«) ville derfor staa og paastaa en fejl paa en telefon, hvor alt
   * virker.
   *
   * Linjen bliver staaende, men kun som en OPLYSNING, og kun naar der
   * faktisk er noget at fortaelle.
   */
  if (!lokale.length && !fjerne.length) {
    // Baade tom OG hidden: en .meta-klasse kan have en display-regel, og saa
    // ville hidden alene efterlade en tom stribe luft.
    el.innerHTML = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;

  el.innerHTML = `${lokale.length
    ? `doda has been woken by a push <strong>${lokale.length}</strong> time${
      lokale.length === 1 ? '' : 's'} on this device — last ${esc(tid(lokale[0].t))}.`
    : ''}
    ${fjerne.length
    ? ` Any device: last ${esc(new Date(fjerne[0].t * 1000).toLocaleString('en-GB',
      { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}.`
    : ''}
    <span class="meta">On iPhone this normally stays empty: the system shows the
    notification itself, without waking doda.</span>`;
}

/* ---- p7_files.js ---- */
'use strict';
/* doda - vedhaeftninger: billeder og filer pa opgaver og noter.
 *
 * Filerne hentes ALDRIG med i listerne - elementet baerer kun et antal, og
 * billederne ligger bag deres egne URL'er med "immutable". Det er den dyre
 * lektie fra RUNE-ERFARINGER §4: et login-svar pa 247,9 MB, fordi billeder la
 * inde i de poster, listen hentede. */

const MAX_FIL = 25 * 1024 * 1024;
// Over denne kant skaleres billeder ned FOER upload. Node kan ikke skalere
// uden pakker, sa det skal ske i browseren.
const MAX_KANT = 2200;

function filStr(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const erBillede = (mime) => /^image\/(png|jpeg|gif|webp|avif)$/.test(mime);

/**
 * Skalerer store billeder ned i browseren.
 *
 * PNG bevares som PNG: en JPEG-fallback goer transparens SORT
 * (RUNE-ERFARINGER §4). Og PNG kan ikke kvalitets-komprimeres - skal den
 * mindre, skal den nedskaleres.
 */
async function forberedFil(fil) {
  if (!/^image\/(png|jpeg|webp)$/.test(fil.type)) return { blob: fil, w: null, h: null };

  /*
   * `createImageBitmap` og ikke `new Image()` med en blob:-adresse (v103):
   * CSP'en tillader kun `img-src 'self' data:`, saa blob:-billedet blev
   * afvist, `catch` sendte filen uskaleret, og nedskaleringen havde aldrig
   * koert. En bitmap kraever ingen adresse - og CSP'en forbliver stram.
   */
  let img = null;
  try {
    const bmp = await createImageBitmap(fil);
    img = { naturalWidth: bmp.width, naturalHeight: bmp.height, kilde: bmp };
  } catch {
    return { blob: fil, w: null, h: null };   // ulaeseligt billede sendes som det er
  }
  try {
    const stoerst = Math.max(img.naturalWidth, img.naturalHeight);
    if (stoerst <= MAX_KANT && fil.size <= MAX_FIL) {
      return { blob: fil, w: img.naturalWidth, h: img.naturalHeight };
    }
    const f = MAX_KANT / stoerst;
    const w = Math.round(img.naturalWidth * f);
    const h = Math.round(img.naturalHeight * f);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(img.kilde, 0, 0, w, h);
    const type = fil.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((ok) => c.toBlob(ok, type, type === 'image/jpeg' ? 0.86 : undefined));
    return { blob: blob || fil, w, h };
  } catch {
    return { blob: fil, w: null, h: null };   // ulaeseligt billede sendes som det er
  } finally {
    if (img.kilde.close) img.kilde.close();
  }
}

async function uploadFil(itemId, fil) {
  const { blob, w, h } = await forberedFil(fil);
  if (blob.size > MAX_FIL) {
    throw new Error(`“${fil.name}” is ${filStr(blob.size)} — the limit is ${filStr(MAX_FIL)}.`);
  }
  const q = new URLSearchParams({ name: fil.name });
  if (w) { q.set('w', w); q.set('h', h); }
  const res = await fetch(`/api/v1/items/${itemId}/files?${q}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': blob.type || 'application/octet-stream',
      // CSRF-barriere: en fremmed formular kan ikke saette en egen header.
      'X-Doda-Upload': '1',
    },
    body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Upload failed (${res.status})`);
  return data.attachment;
}

/* ------------------------------------------------------------ visning */

function vedhaeftningerHtml(item) {
  const a = item.attachments || [];
  return `
  <div class="field"><span>Attachments</span>
    <div class="filedrop" id="fileDrop">
      <input type="file" id="fileInput" multiple hidden>
      <div class="files" id="fileList">${a.map(filKort).join('')}</div>
      <button type="button" class="btn ghost filebtn" id="filePick">
        ${icon('plus', 15)} Add images or files</button>
      <p class="filehint meta">Drag files here · up to ${filStr(MAX_FIL)} each ·
        large photos are scaled down before upload</p>
    </div>
  </div>`;
}

function filKort(a) {
  if (erBillede(a.mime)) {
    return `<a class="filecard image" href="/api/v1/files/${esc(a.id)}" target="_blank"
      rel="noopener noreferrer" title="${esc(a.name)}">
      <img src="/api/v1/files/${esc(a.id)}" alt="${esc(a.name)}" loading="lazy">
      <button type="button" class="filedel" data-del="${esc(a.id)}" aria-label="Remove">×</button>
    </a>`;
  }
  return `<div class="filecard doc">
    <a href="/api/v1/files/${esc(a.id)}" target="_blank" rel="noopener noreferrer" download>
      ${icon('note', 20)}
      <span class="filename">${esc(a.name)}</span>
      <span class="meta">${esc(filStr(a.size))}</span>
    </a>
    <button type="button" class="filedel" data-del="${esc(a.id)}" aria-label="Remove">×</button>
  </div>`;
}

/**
 * Kobler upload, traek-og-slip og sletning pa detaljeruden.
 * @param {HTMLElement} host   modalen
 * @param {object} item        elementet
 * @param {function} genhent   henter elementet og gentegner listen
 */
function bindVedhaeftninger(host, item, genhent) {
  const felt = host.querySelector('#fileInput');
  const drop = host.querySelector('#fileDrop');
  if (!felt) return;

  const send = async (filer) => {
    if (!filer || !filer.length) return;
    drop.classList.add('busy');
    let fejlet = 0;
    for (const f of [...filer].slice(0, 20)) {
      try { await uploadFil(item.id, f); } catch (ex) { fejlet++; toast(ex.message); }
    }
    drop.classList.remove('busy');
    await genhent();
    if (filer.length > fejlet) toast(`Attached ${filer.length - fejlet} file${filer.length - fejlet === 1 ? '' : 's'}`);
  };

  host.querySelector('#filePick').addEventListener('click', () => felt.click());
  felt.addEventListener('change', () => { send(felt.files); felt.value = ''; });

  // Traek-og-slip er et TILLAEG, ikke den eneste vej: pa touch findes det
  // ikke (RUNE-ERFARINGER §4), og der er knappen den rigtige indgang.
  ['dragenter', 'dragover'].forEach((n) => drop.addEventListener(n, (e) => {
    e.preventDefault();
    drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach((n) => drop.addEventListener(n, (e) => {
    e.preventDefault();
    if (n === 'dragleave' && drop.contains(e.relatedTarget)) return;
    drop.classList.remove('over');
  }));
  drop.addEventListener('drop', (e) => send(e.dataTransfer && e.dataTransfer.files));

  // ⌘V med et billede hvor som helst i ruden vedhaefter det (v103), som i
  // kommandobaren. Tekst paa udklipsholderen gaar foer: saa er det et felt,
  // man indsaetter i, og billedet er bare med paa slaeb.
  host.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    const filer = cd ? [...(cd.files || [])] : [];
    if (!filer.length || cd.getData('text/plain')) return;
    e.preventDefault();
    send(filer);
  });

  host.querySelectorAll('.filedel[data-del]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await api('DELETE', `/api/v1/files/${el.dataset.del}`, {});
        await genhent();
        toast('Removed');
      } catch (ex) { toast(ex.message); }
    });
  });
}

/* --------------------------------------------------------------- billedrude
 *
 * Klik paa et billede aabner det stort, med »Copy image« over.
 *
 * Bygget som Sagus (RUNE-ERFARINGER §9e), fordi det ER Sagus billeder, man
 * ofte klikker paa: en note vist inde i doda skal ikke opfoere sig anderledes,
 * end den gjorde ovre i Sagu. Samme knapper, samme ikoner, samme veje ud.
 *
 * ── Billedet selv, ikke en adresse ────────────────────────────────────────
 *
 * Det nemme ville vaere at laegge `/api/v1/files/<id>` paa udklipsholderen.
 * Men en adresse kan ikke saettes ind i et dokument, en mail eller en besked
 * - og den kraever oven i koebet, at modtageren er logget ind. Det, man vil,
 * er at have billedet.
 *
 * ── PNG, uanset hvad filen er ─────────────────────────────────────────────
 *
 * Browserne tager kun `image/png` i udklipsholderen. En JPEG tegnes derfor om
 * paa et laerred foerst. Kilden er samme oprindelse (dodas egen filrute eller
 * Sagu-broen `/api/v1/sagu/file`), saa laerredet bliver ikke plettet, og
 * `toBlob` virker.
 *
 * ── Loeftet skal laves FOER await ─────────────────────────────────────────
 *
 * Safari kraever, at `ClipboardItem` oprettes i selve klik-haendelsen. Venter
 * man paa hentningen foerst, er brugerhandlingen udloebet, og skrivningen
 * afvises - uden at noget ser i stykker ud. Derfor faar `ClipboardItem` et
 * LOEFTE, ikke en faerdig blob.
 *
 * ── Og en aerlig vej ud ───────────────────────────────────────────────────
 *
 * `navigator.clipboard.write` findes ikke over ren http, og panelet naas paa
 * `IP:port`. Dér siger knappen det og peger paa »Open«, hvor telefonens og
 * computerens egen »kopiér billede« virker som altid.
 */

async function tilPngBlob(src) {
  const svar = await fetch(src, { credentials: 'same-origin' });
  if (!svar.ok) throw new Error('Could not read the image.');
  const blob = await svar.blob();
  if (blob.type === 'image/png') return blob;

  const bitmap = await createImageBitmap(blob);
  const laerred = document.createElement('canvas');
  laerred.width = bitmap.width;
  laerred.height = bitmap.height;
  laerred.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((ok, nej) => {
    laerred.toBlob((b) => (b ? ok(b) : nej(new Error('Could not convert the image.'))), 'image/png');
  });
}

async function kopierBillede(src, knap) {
  if (!navigator.clipboard || !window.ClipboardItem) {
    toast('This browser cannot copy images here — use Open, then copy it from there.');
    return;
  }
  const foer = knap.innerHTML;
  knap.disabled = true;
  try {
    // Loeftet laves NU, inde i klikket - se forklaringen ovenfor.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': tilPngBlob(src) })]);
    knap.innerHTML = `${icon('tjek', 16)}<span>Copied</span>`;
    toast('Image copied — paste it wherever you need it.');
  } catch {
    /* Nogle browsere afviser et loefte og vil have en faerdig blob. Proev ÉN
       gang mere med den hentede blob, foer vi giver op - forskellen er
       usynlig for den, der bare vil have sit billede. */
    try {
      const blob = await tilPngBlob(src);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      knap.innerHTML = `${icon('tjek', 16)}<span>Copied</span>`;
      toast('Image copied — paste it wherever you need it.');
    } catch {
      toast('Could not copy it here — use Open, then copy it from there.');
      knap.innerHTML = foer;
    }
  }
  knap.disabled = false;
  setTimeout(() => { if (document.getElementById('lightbox')) knap.innerHTML = foer; }, 2500);
}

function visLightbox(src, alt) {
  const gammel = document.getElementById('lightbox');
  if (gammel) gammel.remove();

  const boks = document.createElement('div');
  boks.className = 'lightbox';
  boks.id = 'lightbox';
  boks.innerHTML = `
    <div class="lightbox-vaerktoej">
      <button class="lightbox-knap" id="lbKopi">${icon('copy', 16)}<span>Copy image</span></button>
      <a class="lightbox-knap" id="lbAaben" href="${esc(src)}" target="_blank"
         rel="noopener noreferrer">${icon('out', 16)}<span>Open</span></a>
      <button class="lightbox-luk" aria-label="Close">${icon('luk', 20)}</button>
    </div>
    <img src="${esc(src)}" alt="${esc(alt || '')}">
    ${/* IKKE `meta`: den klasse er dodas versal-etiket (11 px, uppercase,
         spatieret). En billedtekst er en SAETNING - saaledes blev »Skitse fra
         Sagu-noten« til »SKITSE FRA SAGU-NOTEN«, maalt i browseren. */ ''}
    ${alt ? `<div class="lightbox-tekst">${esc(alt)}</div>` : ''}`;
  document.body.appendChild(boks);

  const luk = () => {
    boks.remove();
    document.removeEventListener('keydown', paaTast);
  };
  const paaTast = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); luk(); } };
  // I fangfasen: detaljeruden lytter ogsaa paa Escape, og uden det her ville
  // ét tryk lukke BEGGE - saa var opgaven vaek under billedet.
  document.addEventListener('keydown', paaTast, true);

  boks.querySelector('.lightbox-luk').addEventListener('click', luk);
  const kopiKnap = boks.querySelector('#lbKopi');
  kopiKnap.addEventListener('click', (e) => { e.stopPropagation(); kopierBillede(src, kopiKnap); });
  // Et klik paa »Open« maa ikke ogsaa lukke ruden bagved.
  boks.querySelector('#lbAaben').addEventListener('click', (e) => e.stopPropagation());
  // Klik paa baggrunden lukker; klik paa selve billedet goer ikke.
  boks.addEventListener('click', (e) => { if (e.target === boks) luk(); });

  // Swipe. pointer-events virker ens paa mus, pen og finger - HTML5 drag
  // findes ikke paa touch (RUNE-ERFARINGER §4).
  let start = null;
  boks.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; });
  boks.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.hypot(dx, dy) > 80) luk();
  });
}

/**
 * Ét sted, der lytter - ikke en binding pr. tegning.
 *
 * Billeder dukker op syv steder i doda: Sagu-noter paa en opgave og paa et
 * projekt, notekort, et projekts udfald, forhaandsvisningen i detaljeruden,
 * en hentet Notion-side og vedhaeftninger. En binding pr. sted er praecis den
 * fejl, der er gaaet igen hele vejen gennem det her projekt - reglen kommer
 * ind ét sted og bliver glemt det ottende (v58, v60, v81, v84, v89).
 *
 * Delegering paa `document` gaelder ogsaa det, der bliver tegnet i morgen.
 */
let billedvagtSat = false;

function registrerBilledvagt() {
  /*
   * ÉN gang, ikke én pr. optegning.
   *
   * Kaldet sidder i `bindShell()`, som koerer ved hvert login og logout - og
   * `document` glemmer ikke en lytter, fordi #root bliver skrevet om. Uden
   * flaget ville hvert login laegge en lytter mere oven i, og hvert klik paa
   * et billede ville koere haandteringen to, tre, fire gange. Det ville
   * ingen se: `visLightbox()` fjerner den forrige rude, saa der staar stadig
   * kun én paa skaermen.
   */
  if (billedvagtSat) return;
  billedvagtSat = true;

  /*
   * FANGFASEN, ikke boblefasen.
   *
   * doda har i forvejen en delegeret lytter paa `document`, som i en
   * hjemmeskaerms-app aabner ethvert `a[target="_blank"]` med `window.open`
   * (iOS aabner dem ikke selv - se p1_core). Den er registreret, naar app.js
   * bliver laest, altsaa FOER den her, som saettes fra `bindShell()`.
   *
   * I boblefasen kom vi derfor for sent: vinduet med billedet var allerede
   * aabnet, og billedruden laa bag det. Andreas saa det som »den aabnede bare
   * billedet« (10-09-2026) - to gange, fordi han proevede igen.
   *
   * En lytter i fangfasen paa `document` koerer foer alt andet i stien, og
   * `stopPropagation()` her betyder, at haendelsen aldrig naar hverken
   * link-lytteren eller filkortets egne handlere.
   *
   * Det var IKKE til at se i min egen proeve: den koerte paa login-siden, som
   * ikke er standalone, saa link-lytteren sad over og trak sig tilbage med det
   * samme. En delegeret lytter skal proeves SAMMEN med de andre delegerede
   * lyttere - alene beviser den kun, at den kan koere alene.
   */
  document.addEventListener('click', (e) => {
    const img = e.target.closest && e.target.closest('img.mdbillede, .filecard.image img');
    if (!img) return;
    // Vedhaeftningens billede ligger i et <a target="_blank">. Uden det her
    // aabner klikket en fane BAG billedruden.
    e.preventDefault();
    e.stopPropagation();
    visLightbox(img.getAttribute('src'), img.getAttribute('alt'));
  }, true);
}

/* ---- p8_review.js ---- */
'use strict';
/* doda - Waiting For, Someday, Logbook, den ugentlige gennemgang og
   fokustilstand med timer. */

/* ------------------------------------------------- Waiting For / Someday */

async function sideStatusliste(status, titel) {
  const d = await api('GET', `/api/v1/items?status=${status}`);
  state.items = d.items;
  tegnStatusliste(status, titel);
}

/* Tegner listen af state ALENE - saa den kan tegnes om uden at spoerge
   serveren, naar en raekke flyttes eller en ny fanges (p3_lists §straksVaek). */
/**
 * Alt, der ikke er afsluttet.
 *
 * De andre lister svarer paa »hvad nu?«. Den her svarer paa »hvad har jeg
 * overhovedet?« og er stedet, man leder, naar noget er blevet vaek - derfor er
 * INTET filtreret fra: heller ikke det udskudte, som Next Actions gemmer til
 * sin dato (Andreas, 26-08-2026).
 *
 * Serveren sorterer (`sort=due`): frister i kalenderorden foerst, resten nyest
 * oeverst. Det skal ske i SQL, fordi `LIMIT` ellers klipper foer sorteringen.
 */
async function sideAlle() {
  const host = document.getElementById('pageHost');
  const d = await api('GET',
    '/api/v1/items?status=inbox,next,queued,waiting,someday&kind=task&sort=due&limit=500');
  state.items = d.items;

  if (!d.items.length) {
    host.innerHTML = `<section class="page">
      <div class="page-head"><h1>All Tasks</h1><p class="lead">${esc(BESKRIVELSER.all)}</p></div>
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">Nothing open</p>
        <p>Everything you capture shows up here until it is done.</p></div>
    </section>`;
    return;
  }

  /*
   * To grupper, fordi de laeses forskelligt: det med en frist er en
   * kalender, resten er en bunke. Staar de i ét, ser den foerste uden dato ud
   * som om den hoerer til dagen ovenover.
   */
  const medDato = d.items.filter((i) => i.due_date);
  const uden = d.items.filter((i) => !i.due_date);
  let n = 0;

  host.innerHTML = `<section class="page">
    <div class="page-head"><h1>All Tasks</h1><p class="lead">${esc(BESKRIVELSER.all)}</p></div>
    <p class="meta" style="margin-bottom:12px">${d.items.length} open</p>
    <div data-keynav>
      ${medDato.length ? `<h2 class="group meta">Dated <span class="group-count">${medDato.length}</span></h2>
        <div class="list">${medDato.map((it) => elementRaekke(it, n++)).join('')}</div>` : ''}
      ${uden.length ? `<h2 class="group meta">No date <span class="group-count">${uden.length}</span></h2>
        <div class="list">${uden.map((it) => elementRaekke(it, n++)).join('')}</div>` : ''}
    </div>
    <p class="hintline meta">↑↓ select · enter open · space done · esc leave</p>
  </section>`;
  bindListe();
}

/**
 * De naeste syv dage, dag for dag (v110, DESIGN.md §7p).
 *
 * »Til planlaegning og overblik giver det tit mening at kunne se, hvilke
 * opgaver man har for den kommende fremtid« (Andreas, 12-11-2026).
 *
 * Tre slags indhold pr. dag:
 *  - opgaver med FRIST den dag,
 *  - opgaver, der STARTER den dag (`defer_date`) og derfor dukker op i Next,
 *  - kommende forekomster af faste gentagelser, regnet frem i klienten med
 *    den samme `naesteForekomst`, serveren bruger. De findes ikke som
 *    opgaver endnu, saa de vises daempet og aabner gentagelsen, ikke en opgave.
 *
 * Gentagelser »fra fuldfoerelse« (`!every!`) regnes IKKE frem: deres naeste
 * dato afhaenger af, hvornaar man bliver faerdig, og en gaet dato ville lyve.
 *
 * Alle syv dage vises, ogsaa de tomme - det er en kalender, og en tom dag er
 * en oplysning, man planlaegger efter. Det forfaldne staar for sig selv
 * oeverst under det rolige »Earlier« (krav §3: appen maa aldrig raabe).
 */
async function sideUge() {
  const host = document.getElementById('pageHost');
  const P = dodaParse;
  const idag = state.today || P.fmtDato(new Date());
  const [y, m, d0] = idag.split('-').map(Number);
  const dage = Array.from({ length: 7 }, (_, i) => P.fmtDato(new Date(y, m - 1, d0 + i)));
  const til = dage[6];

  const [d, g] = await Promise.all([
    api('GET', `/api/v1/items?status=inbox,next,queued,waiting,someday&kind=task&sort=due&limit=500`
      + `&from=${idag}&until=${til}`),
    api('GET', '/api/v1/recurrences').catch(() => ({ recurrences: [] })),
  ]);
  state.items = d.items;

  // Hver opgave paa ÉN dag: fristen, hvis den ligger i vinduet (eller foer),
  // ellers startdagen.
  const tidligere = [];
  const pr = new Map(dage.map((x) => [x, []]));
  for (const it of d.items) {
    if (it.due_date && it.due_date < idag) { tidligere.push(it); continue; }
    if (it.due_date && it.due_date <= til) { pr.get(it.due_date).push({ it }); continue; }
    if (it.defer_date && pr.has(it.defer_date)) pr.get(it.defer_date).push({ it, starter: true });
  }

  // Kommende forekomster. Den aabne forekomst er allerede en opgave i listen
  // (med `recurrence_id`), saa en dato, der findes som opgave, springes over.
  const harOpgave = new Set(d.items.filter((i) => i.recurrence_id).map((i) => `${i.recurrence_id}|${i.due_date}`));
  for (const r of g.recurrences) {
    if (r.paused || !r.next_due) continue;
    let dato = r.next_due;
    let n = 0;
    while (dato && dato <= til && n++ < 40) {
      if (dato >= idag && pr.has(dato) && !harOpgave.has(`${r.id}|${dato}`)) pr.get(dato).push({ r, dato });
      if (r.mode === 'completion') break;
      dato = P.naesteForekomst(r.rule, dato);
    }
  }

  // Inden for dagen: klokkeslaet foerst, saa resten; gentagelserne sidst.
  const tid = (x) => (x.it ? (x.it.due_time || '99') : (x.r.next_time || '99'));
  for (const liste of pr.values()) liste.sort((a, b) => (!!a.r - !!b.r) || tid(a).localeCompare(tid(b)));

  let n = 0;
  const raekke = (x) => {
    if (x.it) {
      const html = elementRaekke(x.it, n++);
      return x.starter
        ? html.replace('<div class="item-title">', '<div class="item-title"><span class="uge-maerke meta">Starts</span> ')
        : html;
    }
    const projekt = x.r.project_id ? (state.projects.find((p) => p.id === x.r.project_id) || {}).name : null;
    const meta = [esc(x.r.description), x.r.next_time ? esc(x.r.next_time) : '', projekt ? esc(projekt) : '']
      .filter(Boolean).join(' · ');
    return `<div class="item-row uge-gentag" tabindex="0" data-rec="${esc(x.r.id)}" data-i="${n++}"
      title="Upcoming — becomes a task when the time comes">
      <span class="rep-icon ${x.r.mode === 'completion' ? 'completion' : 'schedule'}">${icon('repeat', 16)}</span>
      <div class="item-main">
        <div class="item-title">${linkify(x.r.title)}</div>
        <div class="item-meta meta">${meta}</div>
      </div>
    </div>`;
  };
  const dagNavn = (iso, i) => {
    const dato = new Date(`${iso}T12:00:00`);
    const kort = dato.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return i === 0 ? `Today · ${kort}` : i === 1 ? `Tomorrow · ${kort}`
      : `${dato.toLocaleDateString('en-GB', { weekday: 'long' })} · ${dato.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  };

  const ialt = [...pr.values()].reduce((s, l) => s + l.length, 0);
  host.innerHTML = `<section class="page">
    <div class="page-head"><h1>Next 7 Days</h1><p class="lead">${esc(BESKRIVELSER.week)}</p></div>
    <p class="meta" style="margin-bottom:12px">${ialt} in the next seven days${
  tidligere.length ? ` · ${tidligere.length} from earlier` : ''}</p>
    <div data-keynav>
      ${tidligere.length ? `<h2 class="group meta">Earlier <span class="group-count">${tidligere.length}</span></h2>
        <div class="list">${tidligere.map((it) => raekke({ it })).join('')}</div>` : ''}
      ${dage.map((iso, i) => {
    const liste = pr.get(iso);
    return `<h2 class="group meta${i === 0 ? ' uge-idag' : ''}">${esc(dagNavn(iso, i))}${
      liste.length ? ` <span class="group-count">${liste.length}</span>` : ''}</h2>
        ${liste.length ? `<div class="list">${liste.map(raekke).join('')}</div>`
    : '<p class="uge-tom">Nothing planned.</p>'}`;
  }).join('')}
    </div>
    <p class="hintline meta">↑↓ select · enter open · space done · esc leave</p>
  </section>`;
  bindListe();

  // De kommende forekomster aabner gentagelsen - der er ingen opgave endnu.
  document.querySelectorAll('.uge-gentag[data-rec]').forEach((el) => {
    const aabn = () => {
      const r = g.recurrences.find((x) => x.id === el.dataset.rec);
      if (r) aabnGentagelse(r);
    };
    el.addEventListener('click', (ev) => { if (!paaLink(ev)) aabn(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') aabn(); });
  });
}

function tegnStatusliste(status, titel) {
  const host = document.getElementById('pageHost');
  const d = { items: state.items };

  if (!d.items.length) {
    host.innerHTML = `<section class="page">
      <div class="page-head"><h1>${esc(titel)}</h1><p class="lead">${esc(BESKRIVELSER[state.view])}</p></div>
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">${status === 'waiting' ? 'Nobody owes you anything' : 'Nothing parked'}</p>
        <p>${status === 'waiting'
    ? 'Press <strong>w</strong> on a task to move it here when you have handed it off.'
    : 'Press <strong>s</strong> on a task to park it without any commitment.'}</p></div>
    </section>`;
    return;
  }

  host.innerHTML = `<section class="page">
    <div class="page-head"><h1>${esc(titel)}</h1><p class="lead">${esc(BESKRIVELSER[state.view])}</p></div>
    <div class="list" data-keynav>${d.items.map((it, i) => {
    const raekke = elementRaekke(it, i);
    if (status !== 'waiting') return raekke;
    // "Venter pa" giver kun mening, hvis man kan se HVEM (handover §4).
    return raekke.replace('</div>\n  </div>', `</div>
      <input class="waitwho" data-who="${esc(it.id)}" value="${esc(it.waiting_for || '')}"
        placeholder="Who?" aria-label="Waiting on whom">
  </div>`);
  }).join('')}</div>
    <p class="hintline meta">↑↓ select · enter open · n back to next · space done · esc leave</p>
  </section>`;
  bindListe();

  document.querySelectorAll('.waitwho[data-who]').forEach((el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('change', async () => {
      await api('POST', `/api/v1/items/${el.dataset.who}`, { waiting_for: el.value });
      toast('Saved');
    });
  });
}

/* --------------------------------------------------------------- logbog */

async function sideLog() {
  const host = document.getElementById('pageHost');
  const q = state.logProject ? `?project=${encodeURIComponent(state.logProject)}` : '';
  const d = await api('GET', `/api/v1/logbook${q}`);

  const filtre = state.projects.map((p) =>
    `<button class="pill${state.logProject === p.id ? ' on' : ''}" data-logp="${esc(p.id)}">${esc(p.name)}</button>`).join('');

  if (!d.items.length) {
    host.innerHTML = `<section class="page">
      <div class="page-head"><h1>Logbook</h1><p class="lead">${esc(BESKRIVELSER.log)}</p></div>
      ${state.projects.length ? `<div class="pills"><button class="pill${state.logProject ? '' : ' on'}" data-logp="">All</button>${filtre}</div>` : ''}
      <div class="empty">${icon('calm', 34)}
        <p class="empty-title">Nothing finished yet</p><p>It shows up here as you go.</p></div>
    </section>`;
    bindLog();
    return;
  }

  // Grupperet pr. dag. Ingen tal, ingen grafer, ingen score - se §10.
  const dage = new Map();
  for (const it of d.items) {
    const dag = new Date(it.completed_at * 1000).toLocaleDateString('en-GB',
      { weekday: 'long', day: 'numeric', month: 'long' });
    if (!dage.has(dag)) dage.set(dag, []);
    dage.get(dag).push(it);
  }

  host.innerHTML = `<section class="page">
    <div class="page-head"><h1>Logbook</h1><p class="lead">${esc(BESKRIVELSER.log)}</p></div>
    ${state.projects.length ? `<div class="pills"><button class="pill${state.logProject ? '' : ' on'}" data-logp="">All</button>${filtre}</div>` : ''}
    ${[...dage.entries()].map(([dag, liste]) => `
      <h2 class="group meta">${esc(dag)}</h2>
      <div class="list">${liste.map(logRaekke).join('')}</div>`).join('')}
  </section>`;
  bindLog();
}

function logRaekke(it) {
  const projekt = it.project_id ? (state.projects.find((p) => p.id === it.project_id) || {}).name : null;
  const meta = [];
  if (projekt) meta.push(esc(projekt));
  if (it.status === 'dropped') meta.push('dropped');
  if (it.contexts.length) meta.push(it.contexts.map((c) => `#${esc(c.name)}`).join(' '));
  return `<div class="item-row log-row${it.status === 'dropped' ? ' dim' : ''}">
    <span class="logtick">${it.status === 'dropped' ? '·' : '✓'}</span>
    <div class="item-main">
      <div class="item-title">${linkify(it.title)}</div>
      ${meta.length ? `<div class="item-meta meta">${meta.join(' · ')}</div>` : ''}
    </div>
  </div>`;
}

function bindLog() {
  document.querySelectorAll('[data-logp]').forEach((el) => {
    el.addEventListener('click', () => { state.logProject = el.dataset.logp || null; tegnSide(); });
  });
}

/* ------------------------------------------------- ugentlig gennemgang */

const TRIN = [
  { id: 'inbox', t: 'Empty the inbox', n: 'Clarify everything that is still unprocessed.' },
  { id: 'projects', t: 'Review active projects', n: 'Does every project have a next action?' },
  { id: 'waiting', t: 'Review Waiting For', n: 'Is there anything you should chase?' },
  { id: 'someday', t: 'Review Someday', n: 'Has anything become relevant?' },
  { id: 'skipped', t: 'Review skipped repeats', n: 'A habit that keeps getting skipped is telling you something.' },
  { id: 'week', t: 'Look at the week', n: 'What you got done.' },
  { id: 'focus', t: 'Pick this week\u2019s projects', n: 'The few you actually intend to move. The rest keep running without you.' },
];

/*
 * Tre maader at gaa igennem paa - efter tingdo.
 *
 * Forskellen er UDELUKKENDE hvilke trin man moeder, og i hvilken orden.
 * Ét sted at aendre, og ingen "hvis speed"-forgreninger nede i trinnene.
 */
const MAADER = {
  speed: {
    navn: 'Speed Review',
    om: 'Inbox and next actions. Nothing else.',
    trin: ['inbox', 'projects'],
  },
  simple: {
    navn: 'Simple Review',
    om: 'Every list, one by one. Confirm a whole list at once when nothing has changed.',
    trin: ['inbox', 'projects', 'waiting', 'someday', 'skipped', 'week'],
  },
  focused: {
    navn: 'Focused Review',
    om: 'Pick the projects you will focus on this week, then walk through every list.',
    trin: ['focus', 'inbox', 'projects', 'waiting', 'someday', 'skipped', 'week'],
  },
};

const trinListe = (mode) => (MAADER[mode] || MAADER.simple).trin.map((id) => TRIN.find((x) => x.id === id));

/*
 * Linket paa gennemgangens opgave (v105). Det er et rigtigt <a href>, saa et
 * langt tryk eller ⌘-klik stadig virker - men et almindeligt klik bliver i
 * appen. Lyttes i CAPTURE: raekkens link-ikon har `data-stop`, der standser
 * boblingen, foer den naar dokumentet. Staar det i detaljeruden, lukkes den.
 */
document.addEventListener('click', (e) => {
  const a = e.target && e.target.closest && e.target.closest('[data-goreview]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  e.stopPropagation();
  const rude = a.closest('.modal');
  if (rude) rude.remove();
  gaaTil('review');
}, true);

async function sideReview() {
  const host = document.getElementById('pageHost');
  const d = await api('GET', '/api/v1/review');
  state.review = d;

  if (!d.step) {
    const dage = ['Never', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const u = d.week || { captured: 0, completed: 0, processed: 0 };
    host.innerHTML = `<section class="page">
      <div class="page-head"><h1>Review</h1><p class="lead">${esc(BESKRIVELSER.review)}</p></div>

      <blockquote class="reviewintro">
        <strong>The weekly review is how you stay on top of everything.</strong>
        You clear the inbox, check in on your projects, revisit Someday, and confirm
        nothing is slipping through the cracks. It usually takes 15 to 30 minutes.
      </blockquote>

      <div class="page-head" style="margin:32px 0 18px">
        <h1>Hi ${esc(visNavn(state.user.username))}.</h1>
        <p class="lead">A quick look at your week before you start.</p>
      </div>

      <!-- Fakta til samtalen, ikke en score: ingen streaks, ingen grafer,
           ingen sammenligning med sidste uge (DESIGN.md §7). -->
      <div class="weekstats">
        <div><span>Captured</span><b>${u.captured}</b></div>
        <div><span>Completed</span><b>${u.completed}</b></div>
        <div><span>Captured and clarified</span><b>${u.processed}</b></div>
      </div>

      <p class="lead" style="margin:30px 0 12px">How would you like to review?</p>
      <div class="modelist">
        ${Object.entries(MAADER).map(([id, m]) => `
          <button class="modecard" data-mode="${id}">
            <strong>${esc(m.navn)}</strong>
            <span class="lead">${esc(m.om)}</span>
            <span class="meta">${(MAADER[id].trin.length)} step${MAADER[id].trin.length === 1 ? '' : 's'}</span>
          </button>`).join('')}
      </div>
      <div class="card" style="margin-top:18px">
        <p class="gate-note" style="text-align:left;margin:0">You can stop halfway and pick
        up from the same step later — even on another device.
        ${d.lastDone ? `Last completed ${esc(visTid(d.lastDone))}.` : ''}</p>
      </div>
      <div class="card">
        <h2>Reminder</h2>
        <p class="lead" style="margin:6px 0 12px">A quiet nudge on the day you choose.
        Pick any of the three below.</p>
        <select class="input" id="revDay" style="max-width:240px">
          ${dage.map((n, i) => `<option value="${i}"${i === d.weekday ? ' selected' : ''}>${n}</option>`).join('')}
        </select>
        ${d.weekday ? `
          <!-- Kun naar der ER en dag: en paamindelse uden en dag at minde om
               er en kontakt, der ikke kan goere noget. -->
          <label class="field" style="margin-top:16px">
            <span>Show a banner
              <span class="fieldhint">At the top of doda when you open it on the day.</span></span>
            <span><button class="btn ${d.banner ? 'primary' : ''}" id="revBanner">
              ${d.banner ? 'Banner on' : 'Banner off'}</button></span></label>
          <label class="field" style="margin-top:16px">
            <span>Add a task to Next Actions
              <span class="fieldhint">A <strong>Weekly review</strong> task appears in Next from
              the time below, linking straight here. Finishing the review marks it done.</span></span>
            <span><button class="btn ${d.task ? 'primary' : ''}" id="revTask">
              ${d.task ? 'Task on' : 'Task off'}</button></span></label>
          <label class="field" style="margin-top:16px">
            <span>Also push me a notification
              <span class="fieldhint">The banner needs you to open doda — and the review is
              the one thing you forget to open anything for. Off unless you turn it on.</span></span>
            <span style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <button class="btn ${d.push ? 'primary' : ''}" id="revPush">
                ${d.push ? 'Notification on' : 'Notification off'}</button>
            </span></label>
          <label class="field" style="margin-top:16px">
            <span>Time
              <span class="fieldhint">When the notification is sent and the task appears.</span></span>
            <span>
              <select class="input" id="revTime" style="max-width:140px"${d.push || d.task ? '' : ' disabled'}>
                ${['08:00', '09:00', '10:00', '12:00', '17:00', '19:00', '20:00']
    .map((t) => `<option value="${t}"${t === d.time ? ' selected' : ''}>${t}</option>`).join('')}
              </select>
            </span></label>
          <p class="gate-note" style="text-align:left">Needs notifications turned on for
          this device under <strong>Settings → Notifications</strong>.</p>` : ''}
      </div>
    </section>`;
    document.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', async () => {
        await api('POST', '/api/v1/review', { action: 'start', mode: el.dataset.mode });
        tegnSide();
      });
    });
    document.getElementById('revDay').addEventListener('change', async (e) => {
      await api('POST', '/api/v1/settings', { settings: { review_weekday: e.target.value } });
      toast(e.target.value === '0' ? 'Reminder off' : 'Reminder set');
      // Dagen aabner og lukker for resten af kortet - tegn det forfra.
      tegnSide();
    });
    const revPush = document.getElementById('revPush');
    if (revPush) {
      revPush.addEventListener('click', async () => {
        const til = !d.push;
        await api('POST', '/api/v1/settings', { settings: { review_push: til ? '1' : '0' } });
        toast(til ? 'You will be notified on the day' : 'Notification off');
        tegnSide();
      });
    }
    const revBanner = document.getElementById('revBanner');
    if (revBanner) {
      revBanner.addEventListener('click', async () => {
        await api('POST', '/api/v1/settings', { settings: { review_banner_off: d.banner ? '1' : '' } });
        toast(d.banner ? 'Banner off' : 'Banner on');
        // Baandet tegnes fra state - hent den, saa det passer med det samme.
        await hentState();
        tegnSide();
      });
    }
    const revTask = document.getElementById('revTask');
    if (revTask) {
      revTask.addEventListener('click', async () => {
        const til = !d.task;
        await api('POST', '/api/v1/settings', { settings: { review_task: til ? '1' : '0' } });
        toast(til ? 'A task will appear in Next on the day' : 'Task off');
        tegnSide();
      });
    }
    const revTime = document.getElementById('revTime');
    if (revTime) {
      revTime.addEventListener('change', async (e) => {
        await api('POST', '/api/v1/settings', { settings: { review_time: e.target.value } });
        toast('Saved');
      });
    }
    return;
  }

  // Trinnene kommer fra den valgte maade - ikke fra den faste liste.
  const trin = trinListe(d.mode);
  const i = Math.min(d.step, trin.length) - 1;
  const nu = trin[i];
  host.innerHTML = `<section class="page">
    <div class="page-head">
      <div class="meta">${esc((MAADER[d.mode] || MAADER.simple).navn)} ·
        Step ${d.step} of ${trin.length}</div>
      <h1>${esc(nu.t)}</h1>
      <p class="lead">${esc(nu.n)}</p>
      <div class="progress"><span style="width:${(d.step / trin.length) * 100}%"></span></div>
    </div>
    <div class="card">${reviewTrin(nu.id, d)}</div>
    <div class="reviewnav">
      <button class="btn ghost" id="revQuit">Continue later</button>
      <span style="flex:1"></span>
      ${d.step > 1 ? '<button class="btn" id="revBack">Back</button>' : ''}
      <button class="btn primary" id="revNext">${d.step === trin.length ? 'Finish' : 'Next step'}</button>
    </div>
  </section>`;

  const gaa = async (t) => { await api('POST', '/api/v1/review', { step: t }); tegnSide(); };

  // Ugens projekter gemmes med det samme, ikke ved "Next" - saa er et
  // "Continue later" midt i trinnet ikke spildt.
  document.querySelectorAll('[data-focus]').forEach((el) => {
    el.addEventListener('change', async () => {
      const valgt = [...document.querySelectorAll('[data-focus]')]
        .filter((x) => x.checked).map((x) => x.dataset.focus);
      d.focus = valgt;
      await api('POST', '/api/v1/review', { action: 'focus', focus: valgt });
    });
  });
  document.getElementById('revQuit').addEventListener('click', async () => {
    // "Fortsaet senere" beholder trinnet - kun "Finish" nulstiller det.
    gaaTil('next');
    toast('Paused — pick it up from the same step whenever');
  });
  if (d.step > 1) document.getElementById('revBack').addEventListener('click', () => gaa(d.step - 1));
  document.getElementById('revNext').addEventListener('click', async () => {
    if (d.step < trin.length) { gaa(d.step + 1); return; }
    await api('POST', '/api/v1/review', { action: 'finish' });
    await genindlaes();
    gaaTil('next');
    toast('Review done. Everything is where you left it.');
  });

  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => gaaTil(el.dataset.goto));
  });
}

/** Indholdet af ét trin. Slaar op paa trinnets ID, ikke paa dets nummer -
    ellers ville en ny maade flytte alle grenene. */
function reviewTrin(id, d) {
  const tom = (t) => `<p class="lead">${t}</p>`;
  const liste = (items, hvad) => (items.length
    ? `<div class="list">${items.slice(0, 40).map((x) => `<div class="item-row">
        <span class="proj-dot"></span><div class="item-main">
        <div class="item-title">${linkify(x.title)}</div>
        ${x.waiting_for ? `<div class="item-meta meta">waiting on ${esc(x.waiting_for)}</div>` : ''}</div></div>`).join('')}</div>`
    : tom(hvad));

  if (id === 'inbox') {
    return d.inbox.length
      ? `<p class="lead" style="margin-bottom:12px">${d.inbox.length} item${d.inbox.length === 1 ? '' : 's'} left.</p>
         ${liste(d.inbox, '')}
         <button class="btn" data-goto="inbox" style="margin-top:14px">Go to the inbox</button>`
      : tom('Inbox is empty. Nothing to clarify.');
  }
  if (id === 'projects') {
    return d.stalled.length
      ? `<p class="lead" style="margin-bottom:12px">${d.stalled.length} project${d.stalled.length === 1 ? ' has' : 's have'} open work but no next action:</p>
         <div class="list">${d.stalled.map((p) => `<div class="item-row">
           <span class="proj-dot"></span><div class="item-main"><div class="item-title">${esc(p.name)}</div>
           <div class="item-meta meta">${p.open_count} open</div></div></div>`).join('')}</div>
         <button class="btn" data-goto="projects" style="margin-top:14px">Go to projects</button>`
      : tom(`All ${d.projects.length} active projects have a next action. That is the whole point.`);
  }
  if (id === 'waiting') return liste(d.waiting, 'You are not waiting on anyone.');
  if (id === 'someday') return liste(d.someday, 'Nothing parked.');
  if (id === 'skipped') {
    return d.skipped.length
      ? `<div class="list">${d.skipped.map((r) => `<div class="item-row">
          <span class="rep-icon ${r.mode === 'completion' ? 'completion' : 'schedule'}">${icon('repeat', 16)}</span>
          <div class="item-main"><div class="item-title">${linkify(r.title)}</div>
          <div class="item-meta meta">${esc(r.description)}</div></div>
          <span class="skipcount">${r.skips} skipped</span></div>`).join('')}</div>
         <button class="btn" data-goto="repeat" style="margin-top:14px">Go to recurring</button>`
      : tom('Nothing has been skipped. Your habits are holding.');
  }
  if (id === 'focus') {
    // Ugens projekter. Valget gemmes med det samme - trykker man "Continue
    // later" midt i en gennemgang, skal det ikke vaere spildt.
    const valgt = new Set(d.focus || []);
    return d.projects.length
      ? `<p class="lead" style="margin-bottom:12px">Tick the few you actually intend to
           move this week. The rest keep running without you.</p>
         <div class="list">${d.projects.map((p) => `
           <label class="item-row focusrow">
             <input type="checkbox" data-focus="${esc(p.id)}"${valgt.has(p.id) ? ' checked' : ''}>
             <div class="item-main"><div class="item-title">${esc(p.name)}</div>
             <div class="item-meta meta">${p.open_count} open${p.next_count ? '' : ' · no next action'}</div></div>
           </label>`).join('')}</div>`
      : tom('No active projects yet.');
  }
  return d.done.length
    ? `<p class="lead" style="margin-bottom:12px">${d.done.length} thing${d.done.length === 1 ? '' : 's'} finished this week.</p>
       ${liste(d.done, '')}`
    : tom('A quiet week. That is allowed too.');
}

/* ------------------------------------------------------- fokustilstand */

/* Timeren skal blive ved med at taelle, selv om man skifter skaerm
   (handover §5.3). Derfor gemmes STARTTIDSPUNKTET, ikke en tael-vaerdi -
   sa er den rigtig, uanset hvad der er sket imellemtiden. */
const fokus = { itemId: null, start: 0, timer: null, tovoTaskId: null };

/*
 * Hvor uret taeller fra (F10).
 *
 * Er tovo forbundet, og koerer tidtagningen paa DENNE opgave, er tovos
 * starttidspunkt sandheden. Ellers er det det lokale, som foer.
 *
 * Det er hele forskellen paa de to udgaver af fokusskaermen: uden tovo er
 * uret en taelling i denne fane, som forsvinder med den. Med tovo er det en
 * tidspost paa en server, og saa skal skaermen vise DEN - ikke sit eget tal
 * ved siden af. To ure paa den samme opgave, der viser hver sit, er vaerre
 * end ét ur.
 */
function fokusStartMs() {
  const t = state.tovo.timer;
  if (t && fokus.tovoTaskId && t.taskId === fokus.tovoTaskId) return t.startedAt * 1000;
  return fokus.start;
}

function startFokus(it) {
  fokus.itemId = it.id;
  fokus.start = Date.now();
  // Titlen skal HOLDES her. state.items indeholder kun den aktuelle skaerms
  // elementer, saa saa snart man navigerer vaek, kan den ikke slaas op.
  fokus.titel = it.title;
  fokus.note = it.note || '';
  fokus.tovoTaskId = it.tovo_task_id || null;
  try {
    localStorage.setItem('doda_focus', JSON.stringify({
      id: it.id, start: fokus.start, title: it.title, note: fokus.note,
    }));
  } catch { /* privat tilstand */ }
  // Er tovo forbundet, og koerer der ikke allerede tid paa opgaven, startes
  // den. `slaaTimer` tegner selv skaermen om, naar svaret er kommet.
  if (tovoKanTage(it) && !tovoKoererPaa(it)) slaaTimer(it.id);
  else tegnFokus();
}

/**
 * Forlader fokus.
 *
 * `medUret` styrer, om tovos tidtagning stoppes med. Den er `true` fra baade
 * Stop og Done - men IKKE fra »Keep it running«, som kun forlader skaermen.
 *
 * Stop og Done er med vilje to ting: man kan vaere noedt til at holde op
 * uden at blive faerdig, og saa skal opgaven blive staaende aaben, saa man
 * kan tage fat paa den igen i morgen (Andreas, 18-09-2026). Tiden lander som
 * to poster paa den samme tovo-opgave, og tovo laegger dem sammen.
 */
function stopFokus(medUret = true) {
  const paaSkaerm = state.view === 'focus';
  const id = fokus.itemId;
  /*
   * tovo-id'et laeses FOER `fokus` ryddes - ellers er der intet at
   * sammenligne med, naar vi skal afgoere, om uret hoerer til DEN her opgave.
   *
   * Reserven er listen: er `fokus.tovoTaskId` ikke sat endnu (fokus lige
   * genskabt fra localStorage, eller startet for et oejeblik siden), kan
   * opgaven selv kende sin tovo-opgave.
   */
  const it = id ? state.items.find((x) => x.id === id) : null;
  const tovoId = fokus.tovoTaskId || (it && it.tovo_task_id) || null;

  fokus.itemId = null;
  fokus.tovoTaskId = null;
  clearInterval(fokus.timer);
  fokus.timer = null;
  try { localStorage.removeItem('doda_focus'); } catch { /* ligegyldigt */ }
  const el = document.getElementById('focusBar');
  if (el) el.remove();
  /*
   * Uret stoppes FOER vi navigerer, saa ikonerne tegnes ind i den side, der
   * staar. Og der bruges `stopTimerNu()` - IKKE `slaaTimer()`: den sidste er
   * en vippe, og her er svaret allerede afgjort. Med vippen ville et Stop,
   * trykket fra en skaerm hvor opgaven ikke staar i listen, have STARTET
   * uret i stedet.
   *
   * Kun naar tovos ur faktisk koerer paa netop den her opgave. Koerer det paa
   * en anden, skal den blive ved.
   */
  if (medUret && tovoId && state.tovo.timer && state.tovo.timer.taskId === tovoId) {
    stopTimerNu();
  }
  // Bliver man staaende, ser man paa en skaerm uden en opgave.
  if (paaSkaerm) gaaTil('next');
}

function gendanFokus() {
  try {
    const g = JSON.parse(localStorage.getItem('doda_focus') || 'null');
    if (!g) return;
    fokus.itemId = g.id;
    fokus.start = g.start;
    fokus.titel = g.title;
    fokus.note = g.note || '';
    /*
     * Koblingen til tovo genfindes IKKE fra localStorage - den hentes af
     * `hentTovo()`, som er i gang samtidig. Ligger der en koerende timer,
     * finder `tovoKnytFokus()` den, naar svaret kommer. At gemme tovo-id'et
     * i browseren ville vaere en tredje kopi af koblingen, der kunne blive
     * uenig med de to andre.
     */
    fokus.tovoTaskId = null;
    tegnFokus();
  } catch { /* ligegyldigt */ }
}

/**
 * Binder en genskabt fokus-session til den timer, tovo faktisk har koert.
 *
 * Kaldes af `hentTovo()`, naar svaret er kommet. Uden den ville uret efter
 * et genindlaes taelle fra det tidspunkt, localStorage husker - og det er
 * det rigtige tal kun, saa laenge browseren har vaeret aaben hele tiden.
 * Lukkede man fanen og kom tilbage dagen efter, stod der et doegn.
 */
function tovoKnytFokus() {
  if (!fokus.itemId || !state.tovo.timer) return;
  const it = state.items.find((x) => x.id === fokus.itemId);
  const tovoId = it ? it.tovo_task_id : null;
  if (tovoId && tovoId === state.tovo.timer.taskId) {
    fokus.tovoTaskId = tovoId;
    tegnFokus();
  }
}

/** Sekunder som ur. Bruges baade af linjen og af skaermen, saa de ikke driver. */
function fokusUr(sek) {
  const m = String(Math.floor(sek / 60) % 60).padStart(2, '0');
  const s = String(sek % 60).padStart(2, '0');
  const t = Math.floor(sek / 3600);
  return `${t ? `${t}:` : ''}${m}:${s}`;
}

const fokusTitel = () => fokus.titel
  || (state.items.find((x) => x.id === fokus.itemId) || {}).title || 'Focus';

/**
 * Fokusskaermen: opgaven alene, som hjaelpeteksten i detaljeruden lover
 * ("This task on a screen of its own, with a timer that keeps running").
 *
 * Indtil v38 fandtes den ikke. Knappen lukkede bare ruden og satte en linje i
 * bunden - man landede i listen, altsaa netop det, fokus skulle fjerne. Teksten
 * var skrevet, funktionen var ikke bygget faerdig.
 */
function sideFokus() {
  if (!fokus.itemId) return '<div class="wrap"><p class="empty">Nothing in focus.</p></div>';
  const sek = Math.floor((Date.now() - fokusStartMs()) / 1000);
  const iTovo = !!(fokus.tovoTaskId && state.tovo.timer
    && state.tovo.timer.taskId === fokus.tovoTaskId);
  return `<div class="wrap focuspage">
    <div class="focusclock" id="focusBig">${esc(fokusUr(sek))}</div>
    <h1 class="focusname">${esc(fokusTitel())}</h1>
    ${fokus.note ? `<div class="note-preview focusnote">${markdown(fokus.note)}</div>` : ''}
    <div class="focusbtns">
      <button class="btn primary" id="fpDone">Done</button>
      <button class="btn" id="fpStop">Stop</button>
      <button class="btn ghost" id="fpBack">Keep it running</button>
    </div>
    ${/*
      * Sig hvad de tre knapper GOER ved tiden, naar den bliver registreret et
      * andet sted. Uden linjen kan man ikke vide, om »Stop« ogsaa lukker
      * opgaven - og det er praecis det spoergsmaal, man staar med, naar man
      * er noedt til at holde op uden at vaere faerdig.
      */ ''}
    ${iTovo ? `<p class="gate-note focushint">The time is being recorded in tovo.
      <strong>Stop</strong> ends the entry and leaves the task open, so you can pick it up
      again later. <strong>Done</strong> stops it and closes the task.</p>` : ''}
  </div>`;
}

function bindFokus() {
  const stop = document.getElementById('fpStop');
  if (stop) stop.addEventListener('click', () => stopFokus(true));
  const back = document.getElementById('fpBack');
  // Timeren loeber videre - man forlader kun skaermen, ikke fokus.
  if (back) back.addEventListener('click', () => gaaTil('next'));
  const done = document.getElementById('fpDone');
  if (done) {
    done.addEventListener('click', async () => {
      const id = fokus.itemId;
      stopFokus(true);
      await fuldfoer(id);
    });
  }
}

function tegnFokus() {
  if (!fokus.itemId) return;
  // Paa selve skaermen er linjen en dublet af det, man allerede kigger paa.
  const paaSkaerm = state.view === 'focus';
  let el = document.getElementById('focusBar');
  if (paaSkaerm && el) { el.remove(); el = null; }
  if (!paaSkaerm && !el) {
    el = document.createElement('div');
    el.className = 'focusbar';
    el.id = 'focusBar';
    document.body.appendChild(el);
  }
  const tegn = () => {
    const sek = Math.floor((Date.now() - fokusStartMs()) / 1000);
    const stor = document.getElementById('focusBig');
    if (stor) stor.textContent = fokusUr(sek);
    const b = document.getElementById('focusBar');
    if (!b) return;
    b.innerHTML = `<span class="focustime">${esc(fokusUr(sek))}</span>
      <span class="focustitle">${esc(fokusTitel())}</span>
      <button class="btn ghost" id="focusDone">Done</button>
      <button class="btn ghost" id="focusStop">Stop</button>`;
    // Titlen foerer tilbage til skaermen - ellers er der ingen vej tilbage,
    // naar man foerst har navigeret vaek.
    b.querySelector('.focustitle').addEventListener('click', () => gaaTil('focus'));
    b.querySelector('#focusStop').addEventListener('click', () => stopFokus(true));
    b.querySelector('#focusDone').addEventListener('click', async () => {
      const id = fokus.itemId;
      stopFokus(true);
      await fuldfoer(id);
    });
  };
  tegn();
  clearInterval(fokus.timer);
  // Ét sekund er rigeligt: timeren regner fra starttidspunktet, sa den kan
  // ikke drive, selv om fanen har vaeret i baggrunden.
  fokus.timer = setInterval(tegn, 1000);
}

/* ------------------------------------------- kalender, eksport, import */

async function bindData() {
  const boks = document.getElementById('calBox');
  if (!boks) return;

  const tegnKalender = (token) => {
    if (!token) {
      boks.innerHTML = '<button class="btn" id="calMake">Create subscription address</button>';
      boks.querySelector('#calMake').addEventListener('click', async () => {
        const d = await api('POST', '/api/v1/calendar', {});
        tegnKalender(d.token);
        toast('Address created');
      });
      return;
    }
    const url = `${location.origin}/ical/${token}.ics`;
    boks.innerHTML = `<div class="keyshow" id="calUrl">${esc(url)}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button class="btn" id="calCopy">Copy address</button>
        <button class="btn ghost" id="calNew">Replace</button>
        <button class="btn ghost" id="calOff">Turn off</button>
      </div>
      <label class="field" style="margin-top:16px"><span>Remind me</span>
        <select class="input" id="calAlarm" style="max-width:280px">
          ${[['-1', 'No reminder'], ['0', 'At the time'], ['5', '5 minutes before'],
    ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before']]
    .map(([v, n]) => `<option value="${v}"${v === String(state.icalAlarm) ? ' selected' : ''}>${n}</option>`).join('')}
        </select></label>
      <p class="gate-note" style="text-align:left">Only tasks with a <strong>time</strong>
      get a reminder — a whole-day task would ring at midnight. This is how doda
      notifies you: your own calendar does it, so it works with the app closed and
      without asking permission for anything.</p>
      <p class="gate-note" style="text-align:left">In Apple Calendar:
      File → New Calendar Subscription, and paste this. On iPhone the subscription
      must have <strong>Remove Alarms</strong> switched off.</p>`;
    boks.querySelector('#calAlarm').addEventListener('change', async (e) => {
      state.icalAlarm = e.target.value;
      await api('POST', '/api/v1/settings', { settings: { ical_alarm: e.target.value } });
      // Kalender-apps henter feedet igen af sig selv - typisk hvert kvarter.
      toast(e.target.value === '-1' ? 'Reminders off'
        : 'Saved — your calendar picks it up at its next refresh');
    });
    boks.querySelector('#calCopy').addEventListener('click', () => kopiér(url));
    boks.querySelector('#calNew').addEventListener('click', async () => {
      const d = await api('POST', '/api/v1/calendar', {});
      tegnKalender(d.token);
      toast('New address — the old one stopped working');
    });
    boks.querySelector('#calOff').addEventListener('click', async () => {
      await api('POST', '/api/v1/calendar', { action: 'revoke' });
      tegnKalender(null);
      toast('Subscription turned off');
    });
  };
  try {
    const s = await api('GET', '/api/v1/settings');
    state.icalAlarm = (s.settings && s.settings.ical_alarm) || '15';
  } catch { state.icalAlarm = '15'; }
  try { tegnKalender((await api('GET', '/api/v1/calendar')).token); }
  catch (ex) { boks.innerHTML = `<p class="lead">${esc(ex.message)}</p>`; }

  const hent = (medFiler) => {
    // Browseren henter selv filen; en <a download> med samme oprindelse
    // faar Content-Disposition fra serveren.
    const a = document.createElement('a');
    a.href = `/api/v1/export${medFiler ? '?files=1' : ''}`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  /* ---- fanerne i indstillingerne ------------------------------------ */

  /*
   * Valget bor i localStorage, ikke i `state`: det afhaenger af, hvad man
   * sidst var i gang med paa DENNE maskine, ikke af kontoen - samme
   * begrundelse som temaet og den skjulte sidemenu (RUNE-ERFARINGER §9f).
   */
  const faner = [...document.querySelectorAll('.fane')].map((el) => el.dataset.fane);
  const visFane = (id) => {
    /* Findes den gemte fane ikke, falder vi tilbage til den foerste. Ellers
       aabner man indstillingerne og ser en TOM side - fx hvis en fane engang
       forsvinder, eller navnet aendrer sig. */
    const valgt = faner.includes(id) ? id : faner[0];
    document.querySelectorAll('.fane').forEach((el) => { el.hidden = el.dataset.fane !== valgt; });
    document.querySelectorAll('.fanebtn').forEach((el) => {
      const paa = el.dataset.fane === valgt;
      el.classList.toggle('on', paa);
      el.setAttribute('aria-selected', paa ? 'true' : 'false');
    });
    try { localStorage.setItem('doda_settings_fane', valgt); } catch { /* privat */ }
    // En fane, man skifter til, skal begynde ved sin foerste overskrift - ikke
    // midt i, fordi den forrige var laengere.
    tilToppen();
    /* Sideoversigten viser kun den aabne fanes afsnit - saa den skal tegnes om
       ved hvert skift, ellers staar den forrige fanes punkter tilbage. */
    byggToc();
  };

  let gemt = null;
  try { gemt = localStorage.getItem('doda_settings_fane'); } catch { /* privat */ }
  visFane(gemt || faner[0]);
  document.querySelectorAll('.fanebtn').forEach((el) => {
    el.addEventListener('click', () => visFane(el.dataset.fane));
  });

  /* ---- Logbook: start forfra, eller slet ---------------------------- */

  const resetBack = document.getElementById('logResetBack');
  // Fandtes der en graense, kan den fjernes igen - saa er »start forfra« ikke
  // en enkeltbillet.
  const visFortryd = (s2) => { resetBack.hidden = !(s2 && s2.logbook_reset); };
  try { visFortryd((await api('GET', '/api/v1/settings')).settings); } catch { /* ligegyldigt */ }

  document.getElementById('logReset').addEventListener('click', async () => {
    try {
      const d = await api('POST', '/api/v1/logbook/reset', {});
      await hentState();
      opdaterNav();
      resetBack.hidden = false;
      toast(d.hidden
        ? `Logbook starts from now — ${d.hidden} hidden, none deleted`
        : 'Logbook starts from now');
    } catch (ex) { toast(ex.message); }
  });

  document.getElementById('logUndo').addEventListener('click', async () => {
    try {
      await api('POST', '/api/v1/logbook/reset', { clear: true });
      await hentState();
      opdaterNav();
      resetBack.hidden = true;
      toast('The Logbook shows everything again');
    } catch (ex) { toast(ex.message); }
  });

  document.getElementById('logWipe').addEventListener('click', async () => {
    /*
     * To spoergsmaal, ikke ét.
     *
     * Det foerste siger HVOR MANGE og at det ikke kan fortrydes; det andet er
     * en sidste haand paa roret, fordi handlingen ikke kan tages tilbage - og
     * fordi knappen staar lige ved siden af en, der KAN fortrydes.
     */
    let antal = 0;
    try { antal = (await api('GET', '/api/v1/logbook?limit=1000')).items.length; }
    catch { /* vi spoerger alligevel */ }
    if (!window.confirm(`Delete ${antal || 'all'} finished task${antal === 1 ? '' : 's'} for good?`
      + '\n\nThey disappear from the Logbook, from your projects and from future exports.'
      + '\nThis cannot be undone.')) return;
    if (!window.confirm('Last chance — really delete them?')) return;
    try {
      const d = await api('DELETE', '/api/v1/logbook', {});
      await hentState();
      opdaterNav();
      resetBack.hidden = true;
      tegnSide();
      toast(`${d.deleted} finished task${d.deleted === 1 ? '' : 's'} deleted`);
    } catch (ex) { toast(ex.message); }
  });

  const skjulDone = document.getElementById('hideDone');
  skjulDone.checked = !!state.hideDone;
  skjulDone.addEventListener('change', async () => {
    try {
      await api('POST', '/api/v1/settings',
        { settings: { hide_done: skjulDone.checked ? '1' : '0' } });
      state.hideDone = skjulDone.checked;
      // Toplinjen tegnes af state - den skal tegnes om, ikke bare gemme valget.
      opdaterNav();
    } catch (ex) {
      toast(ex.message);
      // Kontakten skal vise sandheden, ogsaa naar gemningen fejlede.
      skjulDone.checked = !!state.hideDone;
    }
  });

  bindIkonTal();

  document.getElementById('expData').addEventListener('click', () => hent(false));
  document.getElementById('expAll').addEventListener('click', () => hent(true));

  document.getElementById('tdBtn').addEventListener('click', todoistImport);

  const felt = document.getElementById('impFile');
  document.getElementById('impBtn').addEventListener('click', () => felt.click());
  felt.addEventListener('change', async () => {
    const f = felt.files[0];
    felt.value = '';
    if (!f) return;
    try {
      const doc = JSON.parse(await f.text());
      if (!doc || doc.doda !== 1) { toast('That is not a doda export file.'); return; }
      toast('Importing…');
      const tal = await importerIPortioner(doc);
      await genindlaes();
      tegnSide();
      toast(`Imported ${Object.entries(tal).map(([k, v]) => `${v} ${k}`).join(', ')}`);
    } catch (ex) { toast(`Import failed: ${ex.message}`); }
  });
}

/**
 * Sender importen i portioner.
 *
 * En fuld backup overstiger let serverens body-graense. Kokkeris 260 MB-backup
 * blev afvist af serverens egen 25 MB-graense og var i praksis ubrugelig, uden
 * at nogen opdagede det (RUNE-ERFARINGER §4). Derfor: smaa portioner, og
 * strukturen (omraader, projekter, kontekster) FOERST, sa fremmednoeglerne
 * findes, naar elementerne kommer.
 */
async function importerIPortioner(doc) {
  const total = {};
  const laeg = (t) => { for (const [k, v] of Object.entries(t)) total[k] = (total[k] || 0) + v; };

  laeg((await api('POST', '/api/v1/import', {
    areas: doc.areas, contexts: doc.contexts, projects: doc.projects,
    recurrences: doc.recurrences, settings: doc.settings,
  })).imported);

  for (let i = 0; i < (doc.items || []).length; i += 100) {
    laeg((await api('POST', '/api/v1/import', { items: doc.items.slice(i, i + 100) })).imported);
  }
  laeg((await api('POST', '/api/v1/import', { item_contexts: doc.item_contexts })).imported);

  // Filerne kan vaere store - én ad gangen, sa en enkelt aldrig sprænger loftet.
  for (const a of doc.attachments || []) {
    laeg((await api('POST', '/api/v1/import', { attachments: [a] })).imported);
  }
  return total;
}

function kopiér(tekst) {
  try {
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(tekst);
    else {
      const t = document.createElement('textarea');
      t.value = tekst;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    toast('Copied');
  } catch { toast('Could not copy — select the text manually'); }
}

/* ------------------------------------------------------ Todoist-import */

/**
 * Todoist eksporterer ét projekt pr. CSV-fil. Man kan traekke dem alle ind
 * pa én gang.
 *
 * Data gaar gennem dodas EGEN fangst-parser, sa datoer, gentagelser og
 * kontekster tolkes af én motor - ikke to, der kan komme i utakt.
 */
async function todoistImport() {
  const felt = document.createElement('input');
  felt.type = 'file';
  felt.accept = '.csv,text/csv';
  felt.multiple = true;
  felt.addEventListener('change', async () => {
    const filer = [...felt.files];
    if (!filer.length) return;

    const laest = [];
    for (const f of filer) {
      laest.push(Object.assign(dodaTodoist.laesProjekt(await f.text(), f.name), { filnavn: f.name }));
    }
    visTodoistForhaandsvisning(laest);
  });
  felt.click();
}

function visTodoistForhaandsvisning(laest) {
  const ialt = laest.reduce((n, f) => n + f.items.length, 0);
  const advarsler = laest.flatMap((f) => f.warnings.map((w) => `${f.filnavn}: ${w}`));
  const brugbare = laest.filter((f) => f.items.length);

  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>Import from Todoist</h2>
    ${ialt ? `<p class="lead" style="margin:6px 0 16px">${ialt} item${ialt === 1 ? '' : 's'}
      from ${brugbare.length} project${brugbare.length === 1 ? '' : 's'}. Nothing is saved until you confirm.</p>`
    : '<p class="lead" style="margin:6px 0 16px">Nothing to import from those files.</p>'}

    ${brugbare.map((f) => {
    const kontekster = [...new Set(f.items.flatMap((i) => i.contexts))];
    return `<div class="card" style="margin-bottom:8px;padding:14px 18px">
        <div style="font-weight:650">${esc(f.project)}</div>
        <div class="meta" style="text-transform:none;letter-spacing:0;margin-top:4px">
          ${f.items.filter((i) => i.kind === 'task').length} tasks ·
          ${f.items.filter((i) => i.kind === 'note').length} notes
          ${kontekster.length ? ` · contexts: ${kontekster.map((c) => `#${esc(c)}`).join(' ')}` : ''}
          ${f.skipped ? ` · ${f.skipped} skipped` : ''}
        </div>
        <div class="meta" style="text-transform:none;letter-spacing:0;margin-top:8px;opacity:.75">
          ${f.items.slice(0, 3).map((i) => esc(i.title)).join(' · ')}${f.items.length > 3 ? ' …' : ''}
        </div>
      </div>`;
  }).join('')}

    ${advarsler.length ? `<div class="nudge" style="margin-top:8px">${icon('next', 17)}
      <span>${advarsler.map(esc).join('<br>')}</span></div>` : ''}

    <p class="gate-note" style="text-align:left">Todoist's <strong>@labels</strong> become
    doda <strong>#contexts</strong> — the two apps use the symbols the other way round.
    Priorities are dropped on purpose: doda has no priority levels.</p>

    <div class="modal-foot">
      <span style="flex:1"></span>
      <button class="btn" id="tdCancel" data-esc>Cancel</button>
      <button class="btn primary" id="tdGo"${ialt ? '' : ' disabled'}>Import ${ialt || ''}</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.querySelector('#tdCancel').addEventListener('click', luk);
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });

  bindGemGenvej(host, host.querySelector('#tdGo'));
  host.querySelector('#tdGo').addEventListener('click', async () => {
    const knap = host.querySelector('#tdGo');
    knap.disabled = true;
    let n = 0;
    let fejl = 0;
    for (const f of brugbare) {
      for (const it of f.items) {
        try {
          // Samme endepunkt som al anden fangst - ingen saerlig importvej
          // ind i dataene.
          await api('POST', '/api/v1/capture', { text: dodaTodoist.somFangst(it), createNew: true });
          n++;
        } catch { fejl++; }
      }
      knap.textContent = `Imported ${n}…`;
    }
    luk();
    await genindlaes();
    tegnSide();
    toast(fejl ? `Imported ${n}, ${fejl} failed` : `Imported ${n} items from Todoist`);
  });
}

/* -------------------------------------------------- genvejsoversigten */

/*
 * Modifikatortasten, som den hedder paa DENNE maskine: ⌘ paa Mac/iPhone/iPad,
 * Ctrl ellers. Samme regel som Sagus modTast() - viser oversigten »⌘« paa en
 * pc, leder man efter en tast, der ikke er der. Koden lytter i forvejen paa
 * begge (metaKey || ctrlKey); det er kun mærkaten, der skal passe.
 */
function modTast() {
  const nav = window.navigator || {};
  const kilde = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || '');
  return /mac|iphone|ipad|ipod/i.test(kilde) ? '\u2318' : 'Ctrl+';
}

/* Handover §7: "Vis en oversigt over genvejene med ?". Den skal kunne naas
   overalt - ogsaa fra en liste, hvor bogstaverne ellers er optaget.

   Grupperne og bogstaverne foelger den faelles regel for doda, tovo, qlk og
   sagu (10-10-2026): Anywhere · In the palette · In a list, og paa en raekke
   ⌫ = slet, # = kontekst/tag, m = flyt, t = timer. doda beholder n/w/s, fordi
   de er GTD's egne statusser (s er derfor Someday her, ikke stjerne). */
const GENVEJE = [
  ['Anywhere', [
    [`${modTast()}K`, 'Search — focus the palette from anywhere, even mid-sentence'],
    ['any key', 'Start capturing — the palette opens with what you typed'],
    ['↑ ↓', 'Step into the list below, without opening anything'],
    ['?', 'This list'],
    ['esc', 'Cancel — close the open dialog without saving'],
    [modTast() === '\u2318' ? '⌘ enter' : 'Ctrl+enter', 'Save — the primary button of any open dialog that saves something'],
  ]],
  ['In the palette (search field)', [
    ['+', 'New task'], ['*', 'New note'],
    ['/', 'Jump to a project'], ['#', 'Jump to a context'], [':', 'Jump to an area'],
    ['↑ ↓', 'Move between results'], ['enter', 'Create or open'],
    ['backspace', 'Leave the mode when the field is empty'],
    ['?', 'Alone in the field: open the guide'],
  ]],
  ['In a list', [
    ['↑ ↓', 'Move between items (or j / k)'],
    ['esc', 'Leave the list — letters go back to capturing'],
    ['enter', 'Open the item'],
    ['space', 'Mark it done'],
    ['n', 'Next Actions'], ['w', 'Waiting For'], ['s', 'Someday'],
    ['#', 'Set a context'], ['m', 'Move to a project'],
    ['t', 'Start/stop the tovo timer (only when tovo is connected)'],
    ['⌫', 'Delete'],
  ]],
];

function visGenveje() {
  if (document.getElementById('shortcutSheet')) return;
  const host = document.createElement('div');
  host.className = 'modal';
  host.id = 'shortcutSheet';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
    <h2>Keyboard shortcuts</h2>
    <p class="lead" style="margin:6px 0 18px">Clarifying the inbox never needs the mouse.</p>
    ${GENVEJE.map(([gruppe, liste]) => `
      <div class="meta" style="margin:16px 0 8px">${esc(gruppe)}</div>
      <table class="shortcuts">${liste.map(([tast, hvad]) =>
    `<tr><td><kbd>${esc(tast)}</kbd></td><td>${esc(hvad)}</td></tr>`).join('')}</table>`).join('')}
    <div class="modal-foot"><span style="flex:1"></span>
      <button class="btn primary" id="scClose" data-esc>Close</button></div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.querySelector('#scClose').addEventListener('click', luk);
  host.addEventListener('click', (e) => { if (e.target === host) luk(); });
  host.querySelector('#scClose').focus();
}

// ? skal virke OVERALT - ogsaa i en liste, hvor bogstaverne er optaget af
// afklaringen. Derfor fanges den her, foer listens egne taster.
document.addEventListener('keydown', (e) => {
  if (!state.user || e.key !== '?') return;
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  e.preventDefault();
  e.stopPropagation();
  visGenveje();
}, true);

/* ------------------------------------------------------------- noter */

/**
 * Alle noter, grupperet efter projekt.
 *
 * Noter er reference og dukker aldrig op i handlingslisterne (DESIGN.md §3).
 * Uden denne skaerm kunne en note UDEN projekt kun findes ved at soege efter
 * den - den stod bogstaveligt talt ingen steder i menuen.
 *
 * Den hedder "Notes" og ikke GTD's "Reference", fordi appen allerede kalder
 * dem noter overalt: `*` opretter en note, detaljeruden siger "Make it a
 * note", ikonet er en note. To ord for det samme er ét for meget.
 */
async function sideNoter() {
  const host = document.getElementById('pageHost');
  const d = await api('GET', '/api/v1/items?kind=note');
  state.items = d.items;

  /*
   * Sagu-noterne, doda bruger (v60).
   *
   * Er Sagu koblet paa, laves nye noter DÉR - saa stod denne skaerm tom og
   * sagde »No notes yet«, mens noterne fandtes, bare et andet sted (Andreas,
   * 24-08-2026). Det er ikke ALLE noter i Sagu, der hoerer til her: kun dem,
   * der er linket fra en opgave eller et projekt i doda. Sagus egen forside
   * er altid ét klik vaek og er bedre til resten.
   *
   * Fejler kaldet, tegnes skaermen som foer. En liste, der er en bekvemmelighed,
   * maa ikke kunne vaelte den side, den staar paa.
   */
  const hoved = `<div class="page-head"><h1>Notes</h1>
    <p class="lead">${esc(BESKRIVELSER.notes)}</p></div>`;

  let sagu = { url: '', items: [], projects: [] };
  if (saguKlar) {
    try { sagu = await api('GET', '/api/v1/sagu/linked'); } catch { /* skaermen staar uden */ }
  }
  const saguNoter = [
    ...sagu.projects.map((p) => ({ id: p.id, url: p.link_url, navn: p.link_title || p.name, paa: p.name, slags: 'project' })),
    ...sagu.items.map((i) => ({ id: i.id, url: i.link_url, navn: i.link_title || i.title, paa: i.title, slags: 'item' })),
  ];

  /*
   * Vejen fra en note tilbage til dét, den hoerer til.
   *
   * Bindes efter HVER af de tre udgange - skaermen tegnes tre steder (tom,
   * kun Sagu, begge), og en binding, der kun staar det ene sted, giver knapper
   * der ser rigtige ud og ikke goer noget. Det var praecis dén fejl, der
   * ramte »Recent« og »Favourites« i Sagu.
   */
  const bindSaguLinks = () => {
    host.querySelectorAll('[data-sagu-item]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = el.dataset.saguItem;
        // Listen her er noter; opgaven skal hentes frisk for at kunne aabnes.
        try { aabnElement((await api('GET', `/api/v1/items/${id}`)).item); }
        catch (ex) { toast(ex.message); }
      });
    });
    host.querySelectorAll('[data-sagu-project]').forEach((el) => {
      el.addEventListener('click', () => gaaTilProjekt(el.dataset.saguProject));
    });
  };

  const saguHtml = () => {
    if (!saguKlar) return '';
    const vaert = (() => { try { return new URL(sagu.url).host; } catch { return 'Sagu'; } })();
    return `
    <div class="grouphead">
      <h2 class="group meta" style="margin:0">In Sagu ${saguNoter.length
    ? `<span class="group-count">${saguNoter.length}</span>` : ''}</h2>
      ${sagu.url ? `<a class="chip link" href="${esc(sagu.url)}" target="_blank" rel="noopener noreferrer"
        title="${esc(sagu.url)}">${icon('link', 13)} ${esc(vaert)}</a>` : ''}
    </div>
    ${/*
      * TO veje ud af kortet, ikke én (Andreas, 25-08-2026).
      *
      * Titlen foerer til NOTEN i Sagu; linjen under foerer til den opgave
      * eller det projekt HER, som noten hoerer til. Foer var hele kortet ét
      * link til Sagu, og saa var der ingen vej tilbage til dét, noten handler
      * om - man skulle lede den op i en anden liste.
      *
      * Derfor en `div` med to elementer i stedet for ét `a` om det hele: et
      * anker inden i et anker er ugyldigt, og en usynlig knap oven paa et link
      * er en faelde for baade tastatur og skaermlaeser.
      */ ''}
    ${saguNoter.length ? `<div class="notes">${saguNoter.map((n) => `
      <div class="notecard sagukort">
        <a class="notecard-title sagulink" href="${esc(n.url)}"
           target="_blank" rel="noopener noreferrer">${icon('note', 14)} ${esc(n.navn)}</a>
        <button class="notelink meta" data-sagu-${n.slags}="${esc(n.id)}">
          ${icon('link', 12)} ${n.slags === 'project' ? 'project' : 'task'}: ${esc(n.paa)}</button>
      </div>`).join('')}</div>`
    /*
     * Er Sagu koblet paa, men listen tom, skal afsnittet SIGE det - ikke bare
     * vaere en overskrift over ingenting.
     *
     * »Nothing here right now« og ikke »no notes yet«: listen viser kun det
     * levende (v62), saa der KAN ligge noter i Sagu paa opgaver, der er
     * fuldfoert. At sige »endnu ingen« ville vaere loegn for den, der lige har
     * afsluttet det hele.
     */
    : `<p class="lead" style="margin:6px 0 0;opacity:.75">Nothing here right now — this shows
        notes on tasks and projects that are still open. A note made with <code>*</code> or
        <strong>Make it a note in Sagu</strong> shows up here.</p>`}`;
  };

  if (!d.items.length && !saguNoter.length) {
    host.innerHTML = `<section class="page">${hoved}
      ${saguHtml()}
      <div class="empty">${icon('note', 34)}
        <p class="empty-title">No notes yet</p>
        ${saguKlar
    /* Begge veje ind peger paa Sagu, naar den er koblet paa. Stod der
       stadig "brug * eller Make it a note", ville man foelge en anvisning,
       der efterlader denne skaerm lige saa tom - noten laegger sig i Sagu. */
    ? `<p>New notes go to <strong>Sagu</strong> — both <strong>*</strong> and
        <strong>Make it a note in Sagu</strong> put them there. This screen shows the
        notes that were already here.</p>`
    : `<p>Start a capture with <strong>*</strong> — <code>* wifi password 1234</code> —
        or open a task and press <strong>Make it a note</strong>.</p>`}</div>
    </section>`;
    bindSaguLinks();
    return;
  }

  // Er der kun Sagu-noter, er der ikke noget at gruppere - men afsnittet
  // ovenfor skal stadig tegnes.
  if (!d.items.length) {
    host.innerHTML = `<section class="page">${hoved}${saguHtml()}</section>`;
    bindSaguLinks();
    return;
  }

  // Samme gruppering som Next Actions, bare efter projekt. "No project" er
  // sidst: en note uden projekt er ikke en fejl, bare uplaceret.
  const grupper = new Map();
  for (const it of d.items) {
    const p = it.project_id ? (state.projects.find((x) => x.id === it.project_id) || {}).name : null;
    const noegle = p || 'No project';
    if (!grupper.has(noegle)) grupper.set(noegle, []);
    grupper.get(noegle).push(it);
  }
  const sorteret = [...grupper.entries()].sort((a, b) => {
    if (a[0] === 'No project') return 1;
    if (b[0] === 'No project') return -1;
    return a[0].localeCompare(b[0]);
  });

  let n = 0;
  host.innerHTML = `<section class="page">${hoved}
    ${saguHtml()}
    ${/* De doda-egne noter staar under Sagus: er Sagu koblet paa, er det dér,
          de nye ligger, og disse er dem, der var her i forvejen. */ ''}
    <h2 class="group meta" style="margin-top:${saguKlar ? '26px' : '0'}">${saguKlar ? 'In doda' : 'Notes'}
      <span class="group-count">${d.items.length}</span></h2>
    <div data-keynav>
      ${sorteret.map(([navn, liste]) => `
        <h2 class="group meta">${esc(navn)} <span class="group-count">${liste.length}</span></h2>
        <div class="list">${liste.map((it) => elementRaekke(it, n++)).join('')}</div>`).join('')}
    </div>
    <p class="hintline meta">↑↓ select · enter open · esc leave</p>
  </section>`;
  bindSaguLinks();
  bindListe();
}


/* Push-kortet i Settings. Siger hvad der mangler, frem for at vise en knap,
   der ikke kan virke. */
/** Denne enheds eget push-endpoint, eller null hvis den ikke er tilmeldt. */
async function mitAbonnement() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const ab = await reg.pushManager.getSubscription();
    return ab ? ab.endpoint : null;
  } catch { return null; }
}

/**
 * Samme hash, som serveren bruger som `id` (sha256 i hex).
 *
 * Regnes HER, saa listen kan markere »denne enhed« uden at endepunktet
 * nogensinde sendes til serveren for at blive genkendt - det er hemmeligheden
 * bag abonnementet, og den bor allerede der.
 */
async function minAbonnementsId() {
  const ep = await mitAbonnement();
  if (!ep || !window.crypto || !crypto.subtle) return null;
  try {
    const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ep));
    return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

/*
 * Kontakten for tallet paa app-ikonet. Noten siger, HVAD der mangler - en
 * kontakt, der er slaaet til uden at virke, er det vaerste svar (§ Web Push).
 */
function bindIkonTal() {
  const boks = document.getElementById('appBadge');
  const note = document.getElementById('appBadgeNote');
  if (!boks) return;
  const forklar = () => {
    let t = 'On iPhone the number follows doda to the home screen: it updates whenever you open '
      + 'doda, and while doda is closed it comes along with each reminder.';
    if (!('setAppBadge' in navigator)) {
      t = 'This browser cannot put a number on the icon. On iPhone, add doda to the home screen first.';
    } else if (window.Notification && Notification.permission !== 'granted') {
      t = 'iOS only shows the number when doda may send notifications — turn them on for this device above.';
    }
    note.textContent = boks.checked ? t : '';
  };
  boks.checked = !!state.appBadge;
  forklar();
  boks.addEventListener('change', async () => {
    try {
      await api('POST', '/api/v1/settings',
        { settings: { app_badge_off: boks.checked ? '0' : '1' } });
      state.appBadge = boks.checked;
      opdaterIkonTal();
    } catch (ex) {
      toast(ex.message);
      boks.checked = !!state.appBadge;
    }
    forklar();
  });
}

async function bindPush() {
  const boks = document.getElementById('pushBox');
  if (!boks) return;

  const spaerre = pushMuligt();
  if (spaerre) {
    boks.innerHTML = `<p class="lead" style="margin:12px 0 0">${esc(spaerre)}</p>`;
    return;
  }

  /* Hashen for denne enheds eget abonnement, saa listen kan markere den. Den
     regnes ud paa serveren og kommer med i listen; her matcher vi paa den. */
  let mitEndpoint = null;
  try { mitEndpoint = await minAbonnementsId(); } catch { /* markeringen udelades */ }

  const tegn = (d, tilmeldt) => {
    boks.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
        <button class="btn ${tilmeldt ? '' : 'primary'}" id="pushBtn">
          ${tilmeldt ? 'Turn off on this device' : 'Turn on for this device'}</button>
        ${/* Uden en proeve er push et sort hul: fejler den, sker der ingenting,
             og der er intet at se paa (Andreas, 02-09-2026). */ ''}
        ${/*
          * Proeven kraever, at DENNE enhed er tilmeldt.
          *
          * Var den ikke, sendte knappen til ALLE gemte abonnementer, og saa
          * svarede den »kom igennem« - om andre enheder. Det er det stik
          * modsatte af det spoergsmaal, man staar med (»faar telefonen her
          * besked?«), og det var praecis den forveksling, v78 blev lavet for
          * at faa ryddet af vejen. En knap, der svarer paa et andet
          * spoergsmaal end det stillede, er vaerre end ingen knap.
          */ ''}
        ${d.devices ? `<button class="btn" id="pushTest"${tilmeldt ? '' : ' disabled'}
          title="${tilmeldt ? 'Send one to this device' : 'Turn this device on first'}"
          >Send a test</button>` : ''}
        ${/*
          * »Send a test (empty)« stod her i v88 og har svaret paa sit
          * spoergsmaal: den tomme push kom ALDRIG frem paa iPhone, mens den
          * med nyttelast gjorde (Andreas, 07-09-2026). iOS vaekker ikke
          * dodas service worker - det var derfor syv rettelser slog fejl.
          *
          * Knappen er vaek igen, fordi den fra nu af ville fejle HVER gang
          * paa den enhed, den betyder mest for - og en knap, hvis fiasko er
          * forventet, laeses som en fejl i appen hver gang man ser den.
          * Maaleredskabet findes stadig: POST /api/v1/push/test {mode:"tom"}.
          */ ''}
        ${/*
          * En prøve UDEN om push-tjenesten.
          *
          * »Send a test« sagde »kom igennem« fire gange, og der kom stadig
          * intet frem (Andreas, 02-09-2026). Så er spørgsmålet, om iOS
          * overhovedet VISER en notifikation fra doda - og det kan man kun
          * afgøre ved at vise en, der ikke har været omkring Apple.
          *
          * Virker den her, men ikke pushen, er det leveringen. Virker den
          * heller ikke, er det tilladelsen eller Fokus - og så er der intet
          * i doda at rette.
          */ ''}
        <button class="btn" id="pushLokal">Vis en her</button>
      </div>
      ${/*
        * »3 devices connected« ved siden af »Turn on for this device« saa ud,
        * som om alt var i orden - men de tre var ANDRE registreringer, og
        * telefonen, man stod med, var ikke iblandt dem. Proeven sagde »kom
        * igennem« tre gange, og der kom stadig ingen notifikation (Andreas,
        * 02-09-2026).
        *
        * Tallet alene kan ikke svare paa det spoergsmaal, man faktisk har:
        * »faar DENNE telefon besked?«. Derfor staar svaret foerst, med tallet
        * som en tilfoejelse.
        */ ''}
      <p class="meta" style="margin:10px 0 0">${tilmeldt
    ? `This device is on${d.devices > 1 ? ` · ${d.devices} devices in all` : ''}`
    : (d.devices
      ? `<strong>This device is off.</strong> ${d.devices} other device${
        d.devices === 1 ? '' : 's'} will be reminded — this one will not.`
      : 'No device is subscribed yet.')}</p>
      ${/*
        * Listen, ikke bare tallet. Gamle tilmeldinger hober sig op - hvert
        * »slå til« giver en ny, og de gamle bliver liggende. Apple svarer 201
        * på dem alligevel, så de gør prøven ulæselig uden nogensinde at fejle
        * (Andreas, 02-09-2026).
        *
        * »Sidst set« er dét, der skiller en levende fra en efterladt: en, der
        * aldrig har kvitteret, er formentlig fra en app, der er væk.
        */ ''}
      ${(d.subscriptions || []).length ? `<div class="keylist" style="margin-top:14px">
        ${d.subscriptions.map((a) => {
    const mit = mitEndpoint && a.id === mitEndpoint;
    const set = a.lastOk ? `sidst set ${esc(visTid(a.lastOk))}` : 'aldrig set i live';
    /* Uden noegler kan nyttelasten ikke krypteres, og saa sendes den tomme
       push - som paa iOS ALDRIG naar frem. En saadan raekke er doed paa en
       iPhone, og det kan man ikke se paa andet end det her. */
    const udenNoegler = a.keys === false;
    return `<div class="keyrow">
          <div style="flex:1;min-width:0">
            <div>${esc(a.service)}${mit ? ' <strong>· denne enhed</strong>' : ''}</div>
            <div class="meta">tilmeldt ${esc(visTid(a.createdAt))} · ${set}${
  a.fails ? ` · ${a.fails} fejl i træk` : ''}${
  udenNoegler ? ' · <strong>uden nøgler — kan ikke nå en iPhone</strong>' : ''}</div>
          </div>
          <button class="btn ghost" data-pushdel="${esc(a.id)}">Fjern</button>
        </div>`;
  }).join('')}
      </div>` : ''}
      ${/*
        * Blev service workeren overhovedet vaekket?
        *
        * Seks forklaringer paa den manglende push er proevet af, og hver gang
        * manglede netop dét svar. Apples 201 betyder »modtaget«, og »Vis en
        * her« beviser kun, at iOS kan VISE - leddet imellem har aldrig kunnet
        * ses. Nu skriver workeren det ned selv, hver gang den vaekkes.
        *
        * Er der optegnelser, men ingen notifikation: det er visningen. Er der
        * ingen, naaede pushen aldrig ind - og saa nytter det ikke at vise
        * noget hurtigere.
        */ ''}
      <div id="pushVaek" class="meta" style="margin-top:14px">…</div>
      <div id="pushSvar"></div>
      <label class="field" style="margin-top:14px"><span>Send it</span>
        <select class="input" id="pushLead" style="max-width:260px">
          ${[['0', 'At the time'], ['5', '5 minutes before'], ['15', '15 minutes before'],
    ['30', '30 minutes before'], ['60', '1 hour before']]
    .map(([v, n]) => `<option value="${v}"${Number(v) === d.lead ? ' selected' : ''}>${n}</option>`).join('')}
        </select></label>`;

    tegnVaekninger(boks, d);

    boks.querySelector('#pushBtn').addEventListener('click', async () => {
      const knap = boks.querySelector('#pushBtn');
      knap.disabled = true;
      try {
        if (tilmeldt) { await slaaPushFra(); toast('Notifications off for this device'); }
        else {
          await slaaPushTil();
          toast('Notifications on — this device will be reminded');
          // Foerst NU maa iOS saette tallet paa ikonet - send det igen.
          sidsteIkonTal = null;
          opdaterIkonTal();
        }
        await bindPush();
      } catch (ex) { toast(ex.message); knap.disabled = false; }
    });
    boks.querySelector('#pushLead').addEventListener('change', async (e) => {
      await api('POST', '/api/v1/push', { lead: e.target.value });
      toast('Saved');
    });

    /*
     * Proeven svarer PR. ENHED og med push-tjenestens egen fejlkode.
     *
     * »Der kom ingen notifikation« kan vaere fem ting: enheden er ikke
     * tilmeldt, serveren kan ikke naa ud, noeglen er afvist, abonnementet er
     * doedt, eller opgaven havde intet klokkeslaet. Svaret her skiller de fire
     * foerste fra hinanden - den femte staar i teksten under.
     */
    boks.querySelector('#pushLokal').addEventListener('click', async () => {
      const svar = boks.querySelector('#pushSvar');
      try {
        const lov = Notification.permission;
        if (lov !== 'granted') {
          svar.innerHTML = `<p class="gate-note" style="text-align:left"><strong>iOS har ikke givet
            doda lov til at vise notifikationer</strong> (tilstand: ${esc(lov)}). Slå til for denne
            enhed ovenfor — og hjælper det ikke, så tjek Indstillinger → Notifikationer → doda på
            telefonen.</p>`;
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('doda', {
          body: 'Kom denne frem? Så virker visningen — og fejlen ligger i leveringen.',
          tag: 'doda-lokal', icon: './icon-192.png', badge: './icon-192.png',
        });
        /*
         * Venter der en NY service worker, hoerer abonnementet til den gamle -
         * og saa kan en push blive leveret til en worker, der er paa vej ud.
         * Det er en tilstand, man ellers ikke kan se, og den forklarer »Apple
         * kvitterer, men intet kommer frem«.
         */
        const venter = !!reg.waiting;
        const aktiv = reg.active ? reg.active.state : 'ingen';
        svar.innerHTML = `${venter
    ? `<p class="gate-note" style="text-align:left"><strong>Der venter en ny udgave af doda</strong>
        på at appen lukkes helt. Indtil da hører din notifikations-tilmelding til den gamle.
        <strong>Luk doda helt</strong> (swipe den væk i app-skifteren), åbn den igen, og slå
        notifikationer fra og til på denne enhed.</p>`
    : ''}<p class="gate-note" style="text-align:left">Sendt uden om Apple. Service worker: ${
  esc(aktiv)}${venter ? ', og en ny venter' : ''}.
          <strong>Kom den frem?</strong> Så viser iOS gerne doda, og fejlen ligger i leveringen.
          <strong>Kom den ikke?</strong> Så er det telefonen, der holder den tilbage — se efter et
          måne-ikon (Fokus) og under Indstillinger → Notifikationer → doda. Notifikationer fra en
          web-app lander i Beskedcenter, ikke nødvendigvis på låseskærmen.</p>`;
      } catch (ex) {
        svar.innerHTML = `<p class="meta" style="margin-top:12px">${esc(ex.message)}</p>`;
      }
    });

    boks.querySelectorAll('[data-pushdel]').forEach((el) => {
      el.addEventListener('click', async () => {
        try {
          await api('DELETE', '/api/v1/push', { id: el.dataset.pushdel });
          await bindPush();
          toast('Tilmeldingen er fjernet');
        } catch (ex) { toast(ex.message); }
      });
    });

    const test = boks.querySelector('#pushTest');
    if (test) {
      test.addEventListener('click', async () => {
        const svar = boks.querySelector('#pushSvar');
        test.disabled = true;
        svar.innerHTML = '<p class="meta" style="margin-top:12px">Sender…</p>';
        try {
          /* KUN denne enhed, naar den er tilmeldt. Det er dén, man sidder med
             og kan se skaermen paa - de andre kan man ikke bedoemme. */
          const mit = await mitAbonnement();
          const d2 = await api('POST', '/api/v1/push/test', mit ? { only: mit } : {});
          const raekker = (d2.devices || []).map((e2) => {
            // apns-id er Apples kvittering for netop denne push. »Kom
            // igennem« uden et nummer er et udsagn, man ikke kan slaa op.
            if (e2.ok) {
              return `<li>${esc(e2.service)} — <strong>kom igennem</strong>${
                e2.apnsId ? ` <span class="meta">· apns-id ${esc(e2.apnsId)}</span>` : ''}</li>`;
            }
            if (e2.gone) {
              return `<li>${esc(e2.service)} — abonnementet findes ikke længere og er ryddet.
                Slå til igen på den enhed.</li>`;
            }
            return `<li>${esc(e2.service)} — <strong>afvist${e2.status ? ` (${e2.status})` : ''}</strong>${
  e2.message ? `: ${esc(e2.message)}` : ''}. Fejl i træk: ${e2.fails}.</li>`;
          }).join('');
          const advarsel = d2.subMissing
            ? `<p class="gate-note" style="text-align:left"><strong>Serveren kender ikke sin egen
                adresse</strong> (<code>push_host</code>), så VAPID-nøglens afsender bliver
                <code>https://localhost</code> — den afviser Apple. Slå notifikationer fra og til
                igen på denne enhed; adressen gemmes ved tilmeldingen.</p>`
            : '';
          svar.innerHTML = raekker
            ? `<ul class="meta" style="margin:12px 0 0;padding-left:20px">${raekker}</ul>${advarsel}
               <p class="gate-note" style="text-align:left">Kom den igennem, men dukkede intet op
               på telefonen: så er det iOS, der ikke viser den — tjek at doda er åbnet fra
               <strong>hjemmeskærmen</strong>, og at Notifikationer er slået til for den under
               Indstillinger.</p>`
            : `<p class="meta" style="margin-top:12px">${esc(d2.hint || 'Ingen enheder tilmeldt.')}</p>`;
        } catch (ex) {
          svar.innerHTML = `<p class="meta" style="margin-top:12px">${esc(ex.message)}</p>`;
        }
        test.disabled = false;
        /* Listen viser »sidst set«, og proeven har lige opdateret den. Uden
           det her stod der »aldrig set i live« ved siden af »kom igennem«. */
        const nu = boks.querySelector('#pushSvar').innerHTML;
        await bindPush();
        const igen = boks.querySelector('#pushSvar');
        if (igen) igen.innerHTML = nu;
      });
    }
  };

  try {
    const d = await api('GET', '/api/v1/push');
    const reg = await navigator.serviceWorker.ready;
    tegn(d, !!(await reg.pushManager.getSubscription()));
  } catch (ex) {
    boks.innerHTML = `<p class="lead" style="margin:12px 0 0">${esc(ex.message)}</p>`;
  }
}

/**
 * Totrinsbekraeftelse i Settings.
 *
 * Tre tilstande: slaaet fra, midt i en opsaetning, og slaaet til. Den midterste
 * er den vigtige - hemmeligheden er lavet, men den er IKKE i brug, foer en kode
 * er set. Ellers kunne man laase sig selv ude ved at lukke fanen.
 */
async function bindTotp() {
  const boks = document.getElementById('totpBox');
  if (!boks) return;

  const tegn = (d) => {
    if (d.enabled) {
      boks.innerHTML = `
        <div class="keyrow" style="margin-top:12px">
          <div class="keyrow-main">
            <div class="keyrow-name">On</div>
            <div class="meta">${d.recoveryLeft} recovery code${d.recoveryLeft === 1 ? '' : 's'} left</div>
          </div>
          <button class="btn ghost" id="ttOff">Turn off</button>
        </div>
        ${d.recoveryLeft <= 2 ? `<p class="gate-note" style="text-align:left"><strong>Few
          recovery codes left.</strong> Turn two-step off and on again to get a new set —
          a lost phone with no codes left locks you out of your own server.</p>` : ''}`;
      boks.querySelector('#ttOff').addEventListener('click', async () => {
        // Kodeordet kraeves - en aaben skaerm maa ikke kunne fjerne laaget.
        const kode = window.prompt('Enter your password to turn two-step off:');
        if (kode === null) return;
        try {
          tegn(await api('POST', '/api/v1/totp/disable', { password: kode }));
          toast('Two-step is off');
        } catch (ex) { toast(ex.message); }
      });
      return;
    }

    boks.innerHTML = `
      <div style="margin-top:12px">
        <button class="btn primary" id="ttOn">Set it up</button>
      </div>`;
    boks.querySelector('#ttOn').addEventListener('click', async () => {
      try { visTotpOpsaetning(await api('POST', '/api/v1/totp/setup', {})); }
      catch (ex) { toast(ex.message); }
    });
  };

  try { tegn(await api('GET', '/api/v1/totp')); }
  catch (ex) { boks.innerHTML = `<p class="lead" style="margin:12px 0 0">${esc(ex.message)}</p>`; }
}

/**
 * Opsaetningen i en rude - og bagefter noedudgangene i en anden.
 *
 * Ruden ligger UDEN for siden, saa en optegning ikke kan tegne den vaek. Det
 * er samme fejl, Sagu ramte med sin noegle: den blinkede og var vaek for altid
 * (Sagu §26). Hemmeligheden vises kun her, kun én gang.
 */
function visTotpOpsaetning(d) {
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>Set up two-step</h2>
    <p class="lead" style="margin:6px 0 16px">Scan this with your authenticator app —
    1Password, Google Authenticator, Aegis, whichever you use. Then type the six digits
    it shows, so we know it works before it is switched on.</p>
    ${d.qr ? `<div class="qrboks">${d.qr}</div>` : ''}
    <details style="margin-top:10px">
      <summary class="meta" style="cursor:pointer">Can't scan? Type the key instead</summary>
      <div class="keyshow" id="ttSecret" style="margin-top:8px">${esc(d.secret)}</div>
    </details>
    <label class="field" style="margin-top:14px"><span>The six digits</span>
      <input class="input" id="ttCode" inputmode="numeric" autocomplete="one-time-code"
        maxlength="6" placeholder="000000"></label>
    <p class="gate-error" id="ttErr" hidden></p>
    <div class="modal-foot">
      <span style="flex:1"></span>
      <button class="btn" id="ttCancel" data-esc>Cancel</button>
      <button class="btn primary" id="ttVerify">Turn it on</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  const luk = () => host.remove();
  host.querySelector('#ttCancel').addEventListener('click', luk);
  host.querySelector('#ttCode').focus();

  bindGemGenvej(host, host.querySelector('#ttVerify'));
  host.querySelector('#ttVerify').addEventListener('click', async () => {
    const fejl = host.querySelector('#ttErr');
    fejl.hidden = true;
    try {
      const svar = await api('POST', '/api/v1/totp/enable',
        { code: host.querySelector('#ttCode').value });
      luk();
      visGenoprettelseskoder(svar.recovery);
      bindTotp();
    } catch (ex) { fejl.textContent = ex.message; fejl.hidden = false; }
  });
}

/**
 * Noedudgangene - vist ÉN gang, i en rude man skal lukke selv.
 *
 * Den lukker IKKE paa et klik ved siden af, selv om alle andre ruder i appen
 * goer: de kan aabnes igen, det kan denne ikke. Reglen boejes netop dér, hvor
 * den ellers ville goere skade.
 */
function visGenoprettelseskoder(koder) {
  const host = document.createElement('div');
  host.className = 'modal';
  host.innerHTML = `
  <div class="modal-card" role="dialog" aria-modal="true">
    <h2>Two-step is on — save these</h2>
    <p class="lead" style="margin:6px 0 16px">Each one works <strong>once</strong>, in place
    of a code from your app. This is the only time they are shown; only a hash is stored.
    Print them or put them somewhere that is not your phone — if your phone is gone and
    these are too, nobody can let you back in.</p>
    <div class="keyshow" id="ttCodes" style="line-height:1.9">${koder.map(esc).join('<br>')}</div>
    <div class="modal-foot">
      <span style="flex:1"></span>
      <button class="btn" id="ttCopy">Copy</button>
      <button class="btn primary" id="ttDone">I have saved them</button>
    </div>
  </div>`;
  document.body.appendChild(host);
  host.querySelector('#ttDone').addEventListener('click', () => host.remove());
  host.querySelector('#ttCopy').addEventListener('click', async () => {
    try {
      // Samme forbehold som adgangsnoeglen: clipboard kraever secure context,
      // og panelet naas over http paa IP:port.
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(koder.join('\n'));
      else {
        const r = document.createRange();
        r.selectNodeContents(host.querySelector('#ttCodes'));
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        document.execCommand('copy');
      }
      toast('Copied');
    } catch { toast('Could not copy — select them by hand.'); }
  });
}

/* Notion-kortet i Settings. Tokenet sendes op, aldrig ned. */
/**
 * Sagu-forbindelsen i Settings.
 *
 * Samme moenster som Notion: adressen og noeglen gaar IND, og kun `connected`
 * kommer ud. Serveren proever noeglen, FOER den gemmer den, og ruller tilbage
 * ved fejl - ellers ligger en forkert noegle og ligner en virkende
 * forbindelse (RUNE-ERFARINGER, doda v16).
 */
async function bindSagu() {
  const boks = document.getElementById('saguBox');
  if (!boks) return;

  const tegn = (d) => {
    boks.innerHTML = d.connected
      ? `<div class="keyrow" style="margin-top:12px">
           <div class="keyrow-main">
             <div class="keyrow-name">Connected · ${esc(d.url)}</div>
             <div class="meta">${(d.notebooks || []).length} notebook${
  (d.notebooks || []).length === 1 ? '' : 's'} doda can file a note in</div>
           </div>
           <div class="keyrow-btns">
             <button class="btn ghost" id="sgNy">Refresh</button>
             <button class="btn ghost" id="sgOff">Disconnect</button>
           </div>
         </div>
         <label class="field" style="margin-top:12px"><span>Quick notes go in</span>
           <select class="input" id="sgBog">
             <option value="">No notebook</option>
             ${(d.notebooks || []).map((b) => `<option value="${esc(b.id)}"${
  b.id === d.notebook ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}
           </select></label>
         <p class="gate-note" style="text-align:left">A note made from the palette
         (<code>*</code>) cannot ask where it should live — one keystroke has no room for a
         question. This is where those land. Linking a note to a task still lets you pick.</p>`
      : `<form id="sgForm" class="keyform" style="margin-top:12px">
           <input class="input" id="sgUrl" placeholder="https://sagu.example.com"
             autocomplete="off" spellcheck="false" required>
           <input class="input" id="sgKey" type="password" autocomplete="off"
             placeholder="sagu_… (a link key)" required>
           <button class="btn primary" type="submit">Connect</button>
         </form>
         <p class="gate-error" id="sgErr" hidden></p>`;

    const ny = boks.querySelector('#sgNy');
    if (ny) {
      ny.addEventListener('click', async () => {
        const foer = (d.notebooks || []).length;
        ny.disabled = true;
        ny.textContent = 'Refreshing…';
        try {
          const frisk = await api('POST', '/api/v1/sagu/refresh', {});
          const efter = (frisk.notebooks || []).length;
          tegn(frisk);
          // Sig hvad der SKETE. "Refreshed" alene lader brugeren gaette, om
          // knappen overhovedet gjorde noget (RUNE-ERFARINGER, MsGraphBud v8).
          const d2 = efter - foer;
          toast(d2 > 0 ? `${d2} new notebook${d2 === 1 ? '' : 's'} — ${efter} in total`
            : d2 < 0 ? `${-d2} notebook${d2 === -1 ? '' : 's'} gone — ${efter} left`
              : `No change — still ${efter} notebook${efter === 1 ? '' : 's'}`);
        } catch (ex) {
          // Listen staar uroert: en fejl her maa ikke tage notesboegerne fra
          // brugeren, fordi Sagu var nede et oejeblik.
          ny.disabled = false;
          ny.textContent = 'Refresh';
          toast(ex.message);
        }
      });
    }
    const fra = boks.querySelector('#sgOff');
    if (fra) {
      fra.addEventListener('click', async () => {
        // Sig hvad der SKER med det, der allerede findes - ellers toer man
        // ikke trykke (RUNE-ERFARINGER, doda v35).
        if (!window.confirm('Disconnect Sagu? The links on your tasks stay exactly where '
          + 'they are — they just stop showing the note.')) return;
        try { tegn(await api('DELETE', '/api/v1/sagu', {})); } catch (ex) { toast(ex.message); }
      });
    }
    const bog = boks.querySelector('#sgBog');
    if (bog) {
      bog.addEventListener('change', async () => {
        try {
          await api('POST', '/api/v1/sagu/notebook', { notebookId: bog.value });
          toast(bog.value ? `Quick notes go in ${bog.options[bog.selectedIndex].text}`
            : 'Quick notes will not be filed in a notebook.');
        } catch (ex) { toast(ex.message); }
      });
    }
    const form = boks.querySelector('#sgForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fejl = boks.querySelector('#sgErr');
        fejl.hidden = true;
        const knap = form.querySelector('button');
        knap.disabled = true;
        knap.textContent = 'Testing…';
        try {
          tegn(await api('POST', '/api/v1/sagu', {
            url: boks.querySelector('#sgUrl').value.trim(),
            key: boks.querySelector('#sgKey').value.trim(),
          }));
        } catch (ex) {
          fejl.textContent = ex.message;
          fejl.hidden = false;
          knap.disabled = false;
          knap.textContent = 'Connect';
        }
      });
    }
  };

  try { tegn(await api('GET', '/api/v1/sagu')); } catch { boks.innerHTML = ''; }
}

/**
 * tovo-kortet (F10). Samme moenster som Sagu: adressen og noeglen gaar IND,
 * og kun `connected` kommer ud.
 *
 * Den ene forskel er, at der ikke er noget at VAELGE her. Sagu skal vide,
 * hvilken notesbog en hurtig note lander i; tovo-koblingen staar paa hvert
 * projekt for sig og hoerer derfor hjemme paa projektet - ikke paa en
 * indstillingsside, hvor man skulle vedligeholde en liste over alting.
 */
async function bindTovo() {
  const boks = document.getElementById('tovoBox');
  if (!boks) return;

  const tegn = (d) => {
    const antal = (d.projects || []).length;
    boks.innerHTML = d.connected
      ? `<div class="keyrow" style="margin-top:12px">
           <div class="keyrow-main">
             <div class="keyrow-name">Connected · ${esc(d.url)}</div>
             <div class="meta">${antal} project${antal === 1 ? '' : 's'} a doda project can point at</div>
           </div>
           <div class="keyrow-btns">
             <button class="btn ghost" id="tvNy">Refresh</button>
             <button class="btn ghost" id="tvOff">Disconnect</button>
           </div>
         </div>
         <p class="gate-note" style="text-align:left">Pick which tovo project a doda
         project belongs to on the project itself. Without that, the hours land in tovo's
         <em>no project</em> — and the weekly report, which is the whole reason tovo
         exists, cannot be used for anything.</p>`
      : `<form id="tvForm" class="keyform" style="margin-top:12px">
           <input class="input" id="tvUrl" placeholder="https://tovo.example.com"
             autocomplete="off" spellcheck="false" required>
           <input class="input" id="tvKey" type="password" autocomplete="off"
             placeholder="a full access key" required>
           <button class="btn primary" type="submit">Connect</button>
         </form>
         <p class="gate-error" id="tvErr" hidden></p>`;

    const ny = boks.querySelector('#tvNy');
    if (ny) {
      ny.addEventListener('click', async () => {
        const foer = antal;
        ny.disabled = true;
        ny.textContent = 'Refreshing…';
        try {
          const frisk = await api('POST', '/api/v1/tovo/refresh', {});
          const efter = (frisk.projects || []).length;
          tegn(frisk);
          // Sig hvad der SKETE. "Refreshed" alene lader brugeren gaette, om
          // knappen overhovedet gjorde noget (RUNE-ERFARINGER, MsGraphBud v8).
          const d2 = efter - foer;
          toast(d2 > 0 ? `${d2} new project${d2 === 1 ? '' : 's'} — ${efter} in total`
            : d2 < 0 ? `${-d2} project${d2 === -1 ? '' : 's'} gone — ${efter} left`
              : `No change — still ${efter} project${efter === 1 ? '' : 's'}`);
          // Listen kan have mistet et projekt, et doda-projekt pegede paa.
          // Serveren har ryddet koblingen; fladen skal se det samme.
          await hentState();
        } catch (ex) {
          ny.disabled = false;
          ny.textContent = 'Refresh';
          toast(ex.message);
        }
      });
    }
    const fra = boks.querySelector('#tvOff');
    if (fra) {
      fra.addEventListener('click', async () => {
        // Sig hvad der SKER med det, der allerede findes - ellers toer man
        // ikke trykke (RUNE-ERFARINGER, doda v35).
        if (!window.confirm('Disconnect tovo? Every hour you have recorded stays in tovo, '
          + 'and doda remembers which task is which — so connecting again picks up where '
          + 'you left off. Only the record buttons go away.')) return;
        try {
          tegn(await api('DELETE', '/api/v1/tovo', {}));
          state.tovo = { connected: false, timer: null, url: '', projects: [] };
          opdaterTimerIkoner();
        } catch (ex) { toast(ex.message); }
      });
    }
    const form = boks.querySelector('#tvForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fejl = boks.querySelector('#tvErr');
        fejl.hidden = true;
        const knap = form.querySelector('button');
        knap.disabled = true;
        knap.textContent = 'Testing…';
        try {
          tegn(await api('POST', '/api/v1/tovo', {
            url: boks.querySelector('#tvUrl').value.trim(),
            key: boks.querySelector('#tvKey').value.trim(),
          }));
          // Knapperne skal frem uden et genindlaes - forbindelsen er jo lige
          // blevet proevet, saa der er ingen tvivl at vente paa.
          await hentTovo();
        } catch (ex) {
          fejl.textContent = ex.message;
          fejl.hidden = false;
          knap.disabled = false;
          knap.textContent = 'Connect';
        }
      });
    }
  };

  try { tegn(await api('GET', '/api/v1/tovo')); } catch { boks.innerHTML = ''; }
}

async function bindNotion() {
  const boks = document.getElementById('notionBox');
  if (!boks) return;

  const tegn = (d) => {
    boks.innerHTML = d.connected
      ? `<div class="keyrow" style="margin-top:12px">
           <div class="keyrow-main">
             <div class="keyrow-name">Connected${d.workspace ? ` · ${esc(d.workspace)}` : ''}</div>
             <div class="meta" id="ntSeen">checking what doda can see…</div>
           </div>
           <button class="btn ghost" id="ntOff">Disconnect</button>
         </div>`
      : `<form id="ntForm" class="keyform" style="margin-top:12px">
           <input class="input" id="ntToken" type="password" autocomplete="off"
             placeholder="ntn_… (internal integration secret)" required>
           <button class="btn primary" type="submit">Connect</button>
         </form>
         <p class="gate-error" id="ntErr" hidden></p>`;

    /* Det vigtigste svar paa "hvorfor kan doda ikke finde min side?" er,
       hvor mange sider den overhovedet kan se. En tom soegning giver alt,
       integrationen har adgang til - saa staar tallet der, og man behoever
       ikke gaette paa, om delingen er gaaet igennem. */
    const set = boks.querySelector('#ntSeen');
    if (set) {
      api('GET', '/api/v1/notion/search?q=').then((s) => {
        const n = s.pages.length;
        set.innerHTML = n
          ? `can see ${n}${n >= 12 ? '+' : ''} page${n === 1 ? '' : 's'} · e.g. ${esc(s.pages[0].title)}`
          : 'can see <strong>no pages yet</strong> — share one with the integration in Notion';
      }).catch(() => { set.textContent = 'could not ask Notion right now'; });
    }

    const af = boks.querySelector('#ntOff');
    if (af) {
      af.addEventListener('click', async () => {
        await api('DELETE', '/api/v1/notion', {});
        tegn({ connected: false });
        toast('Notion disconnected');
      });
    }
    const form = boks.querySelector('#ntForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fejl = boks.querySelector('#ntErr');
        fejl.hidden = true;
        try {
          // Serveren proever tokenet mod Notion, FOER den siger ja. Et token,
          // der ikke virker, maa ikke blive liggende og ligne en forbindelse.
          const d2 = await api('POST', '/api/v1/notion', { token: boks.querySelector('#ntToken').value });
          tegn(d2);
          toast(`Connected to Notion${d2.workspace ? ` · ${d2.workspace}` : ''}`);
        } catch (ex) { fejl.textContent = ex.message; fejl.hidden = false; }
      });
    }
  };

  try { tegn(await api('GET', '/api/v1/notion')); }
  catch (ex) { boks.innerHTML = `<p class="lead">${esc(ex.message)}</p>`; }
}

/* ---- p9_guide.js ---- */
'use strict';
/* doda - skaermen "Guide": en samlet gennemgang af appen, bygget som tingdos
   egen /settings/guide/. Formen derfra, indholdet fra doda.

   Tingdos opbygning, som denne foelger: store DELE (»How it works«,
   kommandobaren, tastaturet), inde i dem GRUPPER med et lille versalt maerke
   (CAPTURE, ACT, ORGANISE ...), og inde i dem EMNER med en kort indledning,
   et par raekker med et maerke i venstre side, og af og til en »In short«.

   Fem regler for indholdet:

   1. Guiden ma ALDRIG love mere end koden kan. En hjaelpetekst er en
      kravspecifikation - det er derfor "/projekt" stod i paletten i fire
      versioner uden at virke (RUNE-ERFARINGER, doda v9). Alt herunder er
      skrevet ud fra app/shared/parse.js og skaermenes egen adfaerd.
   2. doda er ikke tingdo. Fokus TAGER ikke tid (der er ingen registrering),
      der er ingen "Scheduled"-liste, og gentagelser findes kun her. Skriv
      dodas virkelighed, ikke forlaeggets.
   3. Ingen tekst gentages, hvis den findes ét sted i forvejen: syntaksen
      kommer fra syntaksTabel(), genvejene fra GENVEJE - og en tast, der staar
      i tastatur-afsnittet, gentages ikke oppe i emnerne.
   4. ÉN paastand pr. raekke, én saetning pr. indledning. Teksten er det eneste
      i denne fil, der koster plads i install-scriptet: maalt med leave-one-out
      fylder guidens tekst 6.274 tegn og dens CSS 364. Hver begrundelse, der
      kan undvaeres, er derfor plads til en funktion senere.
   5. Hvert EMNE er en <h2>, saa sideoversigten i hoejre kant bygger sig selv
      (byggToc laeser netop h2 i #pageHost) - den er guidens indholdsfortegnelse
      og skulle ikke bygges. */

/*
 * Maerket i venstre side er enten en TAST eller MARKOER (monospace, ordret)
 * eller en TILSTAND (versal etiket, som chipsene i detaljeruden).
 *
 * Afgoerelsen skal traeffes paa teksten selv, ikke paa dens laengde: etiketten
 * er skrevet med versaler i kilden, og alt andet er noget, brugeren skal kunne
 * taste af. Med en laengderegel blev "!every monday" til en etiket - og
 * `text-transform: uppercase` gjorde den til "!EVERY MONDAY", altsaa en
 * syntaks, der ikke findes. Et maerke uden bogstaver ("+", "//", "~") er
 * altid en markoer.
 */
function guideMaerke(t) {
  const erEtiket = /[a-zA-Z]/.test(t) && t === t.toUpperCase();
  return erEtiket
    ? `<span class="guide-tag">${esc(t)}</span>`
    : `<code class="guide-key">${esc(t)}</code>`;
}

/*
 * Indledningen og knap-raekken har faste afstande: klasser, ikke 25 inline-styles.
 *
 * Et emne uden raekker faar intet kort - men skal stadig kunne have sin knap,
 * ellers forsvinder »Open Logbook«, i samme oejeblik raekken over den skaeres
 * vaek. En betingelse, der bortkaster to ting paa én gang, er en faelde.
 */
function guideEmne(e) {
  const krop = (e.raekker || []).map(([m, tekst]) => `<div class="guide-row">
        <div class="guide-badge">${guideMaerke(m)}</div>
        <div class="guide-text">${tekst}</div></div>`).join('')
    + (e.kort ? `<p class="guide-short"><strong>In short:</strong> ${e.kort}</p>` : '');
  const knapper = e.go ? guideGo(e.go) : '';
  return `<h2>${esc(e.titel)}</h2>
    <p class="lead guide-lead">${e.lead}</p>
    ${krop ? `<div class="card guide-card">${krop}${knapper}</div>` : knapper}`;
}

function guideGo(liste) {
  return `<div class="guide-go">${liste.map(([v, t]) =>
    `<button class="btn ghost" data-guide-go="${esc(v)}">${esc(t)}</button>`).join(' ')}</div>`;
}

/* ------------------------------------------------------------ indholdet */

const GUIDE_DELE = [
  {
    del: 'How doda works',
    lead: 'The method is Getting Things Done: one place you trust, so your head can stop keeping track.',
    grupper: [
      {
        gruppe: 'Capture',
        emner: [
          {
            titel: 'The inbox',
            lead: 'Capture first, decide later. A title is all it needs.',
            raekker: [
              ['any key', 'On any screen, start typing and the command bar opens with what you typed.'],
              ['+', 'A task, said explicitly. Plain text does the same.'],
              ['*', 'A note. It lands in Notes and never joins an action list.'],
              ['//', 'Everything after <code> // </code>, or after a line break, becomes the description.'],
              ['WHERE', 'The screen fills in what your text left out: on Waiting For or Someday it lands there, on a project page it joins that project, on a context-filtered list it carries that context. A chip says so before you press Enter, and anything you write yourself wins.'],
            ],
            kort: 'an empty inbox is the goal — not today, but over time.',
            go: [['inbox', 'Open Inbox']],
          },
          {
            titel: 'Speak or paste',
            lead: 'Talk freely, or paste a long text, and an AI finds the tasks in it.',
            raekker: [
              ['SPEAK', 'Press the microphone in the command bar, then <strong>Speak</strong>. Ramble, and correct yourself as you go.'],
              ['PASTE', 'An e-mail or meeting notes work the same way.'],
              ['CHECK', 'Each suggestion is a line you can edit with the usual markers. Untick what you do not want — nothing is created before you say so.'],
              ['SETUP', 'Connect an AI under Settings → Connections. The microphone shows up when you have.'],
            ],
          },
          {
            titel: 'Emptying the inbox',
            lead: 'Open an item and ask one thing: is this actionable?',
            raekker: [
              ['YES', 'Give it a context and move it to Next Actions.'],
              ['NO', 'Then it is a Someday idea, a note, or nothing at all.'],
              ['REVIEW', 'The weekly review walks the inbox one item at a time.'],
            ],
          },
        ],
      },
      {
        gruppe: 'Act',
        emner: [
          {
            titel: 'Next Actions',
            lead: 'What you can do right now, grouped by context.',
            raekker: [
              ['#', 'The chips above the list narrow it to one context.'],
              ['FOLD', 'Click a group heading to fold that context away. The count stays, so you still know how much is under it.'],
              ['~', '<code>~in 2 weeks</code> hides a task until then. Not late — just not yet.'],
              ['!', '<code>!friday</code> is a real deadline, and the only thing that reaches your calendar.'],
            ],
            go: [['next', 'Open Next Actions']],
          },
          {
            titel: 'What you can set on a task',
            lead: 'The fields are chips you press, and none of them are required.',
            raekker: [
              ['PROJECT', 'The outcome it belongs to.'],
              ['STATUS', 'Next Actions, Waiting For, Someday — or back to the inbox.'],
              ['DATE', 'A deadline, and separately a day to hide it until.'],
              ['#', 'Contexts. Typing <code>#name</code> in the title works here too.'],
              ['FOCUS', 'One task, everything else out of the way.'],
            ],
          },
        ],
      },
      {
        gruppe: 'Organise',
        emner: [
          {
            titel: 'Projects',
            lead: 'Any outcome that takes more than one step. Write <code>@Name</code> while capturing and it exists.',
            raekker: [
              ['DONE', 'A field for what done looks like — writing it is often where the next step appears.'],
              ['NEXT', 'A project with open work but no next action says so quietly.'],
              ['↑ ↓', 'Order tasks by hand. The buttons work with a thumb as well as a mouse.'],
              ['DROP', 'Dropping a project takes its open tasks with it; finished ones are never touched.'],
              ['FOLD', 'Click an area heading to fold it away. The count stays.'],
            ],
            go: [['projects', 'Open Projects']],
          },
          {
            titel: 'Areas',
            lead: 'A part of life you keep going. There is nothing to complete.',
            raekker: [
              [':', 'One level above projects: the half marathon ends, the health it serves does not.'],
              ['GROUP', 'Projects are grouped by area, so many projects still read as a few responsibilities.'],
            ],
            kort: 'a project is something you finish, an area is something you maintain.',
          },
          {
            titel: 'Contexts',
            lead: 'The situation you are in: <code>#calls</code>, <code>#computer</code>, <code>#errands</code>.',
            raekker: [
              ['#', 'Filter by situation, not by topic — topic is what projects are for.'],
              ['NEW', 'An unknown context is confirmed with one extra Enter, so a typo never becomes a list.'],
            ],
            kort: 'the project says why, the context says when.',
            go: [['contexts', 'Open Contexts']],
          },
        ],
      },
      {
        gruppe: 'Park and keep',
        emner: [
          {
            titel: 'Waiting For',
            lead: 'What you handed to someone else. You are waiting, not working.',
            raekker: [
              ['NAME', 'Put the person in the title, so the list reads as who owes you what.'],
              ['!', 'A follow-up date keeps the handoff in view.'],
            ],
          },
          {
            titel: 'Someday',
            lead: 'Parked without a commitment. Nothing here nags.',
            raekker: [
              ['s', 'Park it the moment you know it is not next.'],
              ['REVIEW', 'The weekly review is where this list is read again.'],
            ],
          },
          {
            titel: 'Notes',
            lead: 'Things you keep, not things you owe. Markdown, and never in an action list.',
            raekker: [
              ['*', 'Type <code>*</code> in the command bar to file one.'],
              ['SWAP', 'A note can become a task and go back again, losing nothing.'],
            ],
            go: [['notes', 'Open Notes']],
          },
          {
            titel: 'Recurring',
            lead: 'Todoist’s syntax, where a <code>!</code> right after <em>every</em> is the whole difference.',
            raekker: [
              ['!every monday', '<strong>Fixed schedule.</strong> It comes around on its date either way.'],
              ['!every! monday', '<strong>From completion.</strong> The next one appears when you finish this one.'],
              ['MORE', '<code>!every 3 days · !every mon, thu · !every weekday at 16 · !every month on the 3rd · !last workday of the month</code>'],
              ['SKIPS', 'An overdue schedule rolls forward and the skips are counted — that number is how you notice a habit is not working.'],
            ],
            kort: 'never more than one open occurrence, and it stays invisible until it is current.',
            go: [['repeat', 'Open Recurring']],
          },
        ],
      },
      {
        gruppe: 'Focus and review',
        emner: [
          {
            titel: 'Focus',
            lead: 'One task, everything else stepped back.',
            raekker: [
              ['TIMER', 'It starts itself and survives closing the app: what is kept is when you began.'],
              /*
               * Raekken sagde »Nothing is recorded and nothing is reported«.
               * Med tovo forbundet er det ikke laengere sandt, og en
               * forklaring, der er blevet forkert, er vaerre end ingen
               * (DESIGN.md 7i). De to udgaver staar derfor hver for sig.
               */
              ['none', 'Nothing is recorded and nothing is reported.'],
              ['esc', 'Leave again. The task is unchanged.'],
            ],
            naar: () => !state.tovo.connected,
          },
          {
            titel: 'Focus',
            lead: 'One task, everything else stepped back — and the clock runs in tovo.',
            raekker: [
              ['TIMER', 'It reads its time from tovo, so it is right even after you close the app.'],
              ['STOP', 'Ends the entry and leaves the task open — for when you have to stop without finishing.'],
              ['DONE', 'Stops the clock and closes the task.'],
              ['esc', 'Leave the screen. The clock keeps running.'],
            ],
            naar: () => state.tovo.connected,
          },
          {
            titel: 'Time',
            lead: 'The record button on a task starts a timer in tovo, where your hours live.',
            raekker: [
              ['t', 'Start or stop it from the list, without opening the task.'],
              ['%', 'Capture with a % and the clock starts the moment the task exists.'],
              ['ONE', 'Only one timer runs at a time — starting a second one stops the first, and the button says so before you press it.'],
              ['DONE', 'Ticking a task off stops its clock. Ticking off a different one does not.'],
              ['AGAIN', 'Picking the same task up tomorrow adds to its total instead of making a second task.'],
              ['TOTAL', 'How long you have spent on a task is at the bottom of the task, counted by tovo.'],
              ['PROJECT', 'Which tovo project the hours land on is set on the doda project.'],
            ],
            kort: 'nothing is synchronised — doda asks tovo to start a timer, and that is all either of them does to the other.',
            naar: () => state.tovo.connected,
          },
          {
            titel: 'The weekly review',
            lead: 'Six steps: inbox, projects, Waiting For, Someday, the skipped recurrences, the week.',
            raekker: [
              ['SPEED', 'Inbox and projects, nothing else.'],
              ['SIMPLE', 'Every list, one at a time.'],
              ['FOCUSED', 'Pick this week’s projects first, then go all the way through.'],
              ['PAUSE', 'Stop halfway and the step waits on the server — another device continues it.'],
            ],
            kort: 'pick a weekday and doda shows a quiet band that day. A band, not a push: the real deadlines already leave through your calendar.',
            go: [['review', 'Open Review']],
          },
          {
            titel: 'Logbook',
            lead: 'What you finished, day by day. No numbers, no graphs, no score — the point is overview, not measurement.',
            go: [['log', 'Open Logbook']],
          },
        ],
      },
    ],
  },
  {
    del: 'The command bar',
    lead: 'One field that finds, creates and navigates. Creating is always the top result, so searching never gets in the way of a thought.',
    grupper: [
      {
        gruppe: 'Using it',
        emner: [
          {
            titel: 'Open and close',
            lead: 'It opens by itself the moment you type, wherever you are.',
            raekker: [
              ['any key', 'Opens with the character you typed already in it.'],
              ['/', 'Opens it empty.'],
              ['esc', 'Closes it.'],
              ['⌫', 'On an empty field, leaves the mode you were in.'],
            ],
          },
          {
            titel: 'Modes',
            lead: 'The first character picks a mode, and the pill inside the field shows which.',
            raekker: [
              ['+', 'New task.'],
              ['*', 'New note.'],
              ['/', 'Projects — find, jump to, or create.'],
              ['#', 'Contexts — the same.'],
              [':', 'Areas — the same.'],
            ],
          },
          {
            titel: 'While you capture',
            lead: 'Markers can stand anywhere in the line, and the chips show how each was understood.',
            syntaks: true,
            kort: 'a marker has to touch its word (<code>#home</code>, not <code># home</code>) — that is what keeps <code>you@example.com</code> from becoming a project.',
          },
          {
            titel: 'Dates',
            lead: 'Both languages work, and a date doda cannot read never blocks the capture — the item is created anyway.',
            raekker: [
              ['!tomorrow', 'Also <code>!today</code>, <code>!friday</code>, <code>!next week</code>.'],
              ['!in 2 weeks', 'Days, weeks or months from today. <code>!om 2 uger</code> does the same.'],
              ['!in 3 hours', 'Hours and minutes set a <strong>time</strong> too, and roll over midnight. '
                + '<code>!om 3 timer</code>, <code>!om 30 minutter</code>.'],
              ['!3/9', '<code>!3/9-2027</code>, <code>!3 sep</code> and <code>!sep 3 at 9</code> all land.'],
              ['~', 'The same words, but for hiding a task until that day.'],
              ['!friday', 'A date is a decision: the task goes straight to <strong>Next '
                + 'Actions</strong> and hides itself until that day. Write <code>~</code> '
                + 'yourself, or <code>&gt;waiting</code>, to overrule it.'],
            ],
          },
          {
            titel: 'Stages',
            lead: 'Where the task starts out. Without one it goes to the Inbox — unless it has a date.',
            raekker: [
              ['&gt;waiting', 'Straight to Waiting For. <code>&gt;w</code> is the same.'],
              ['&gt;next', 'Straight to Next Actions. <code>&gt;n</code>.'],
              ['&gt;someday', 'Parked without a commitment. <code>&gt;s</code>.'],
              ['&gt;inbox', 'The default — say it out loud when a date would otherwise move it.'],
            ],
          },
          {
            titel: 'In a title you edit',
            lead: 'The markers keep working afterwards: they move into the fields when you leave the field.',
            raekker: [
              ['KEEP', 'Only what was understood is removed. “Remember !important” stays as you wrote it.'],
              ['NEW', 'A name that does not exist yet shows as “— new” and is created when you save.'],
              ['RULE', 'In a recurring task the rule is the one thing a title never touches.'],
            ],
          },
        ],
      },
    ],
  },
  {
    del: 'Keyboard',
    lead: 'The keys outside the command bar. Clarifying the inbox never needs the mouse.',
    grupper: [{
      gruppe: '',
      emner: [{
        titel: 'All the keys',
        lead: 'Press <code>?</code> anywhere to see this same list without leaving what you are doing.',
        genveje: true,
      }],
    }],
  },
  {
    del: 'Beyond the browser',
    lead: 'doda is one file on your own server, and everything it can do is reachable from outside it.',
    grupper: [
      {
        gruppe: 'Everyday',
        emner: [
          {
            titel: 'On your phone, and without a signal',
            lead: 'In Safari, <strong>Share → Add to Home Screen</strong>: full screen, own icon, no address bar.',
            raekker: [
              ['READ', 'Offline you can still read your lists as they were, and a mark says so.'],
              ['QUEUE', 'Capturing, ticking off, moving and deleting are queued and sent in order when there is a signal.'],
              ['https', 'Home screen and offline need https — a browser rule, not a choice.'],
            ],
          },
          {
            titel: 'Reminders',
            lead: 'They come through your calendar: Settings → Calendar subscription gives you an address it can follow.',
            raekker: [
              ['IPHONE', 'The subscription must have <em>Remove Alarms</em> switched <strong>off</strong>, or iOS strips the alarm silently.'],
              ['ONLY', 'The feed carries deadlines — never your whole list, and never your notes.'],
              ['PUSH', 'Web Push is there instead, under Notifications. On iPhone only once doda is on the home screen.'],
            ],
          },
          {
            titel: 'Files, links and Notion',
            lead: 'Drag files onto an open item, or press <strong>Add images or files</strong>.',
            raekker: [
              ['25 MB', 'The limit per file. Files live in the data folder, so the panel’s backup has them.'],
              ['SAFE', 'Only ordinary image formats are shown inline; everything else is a plain download.'],
              ['LINK', 'Connect Notion and you can search for a page from here, and unfold it. doda keeps no copy.'],
            ],
          },
        ],
      },
      {
        gruppe: 'For other clients',
        emner: [
          {
            titel: 'Keys, Siri and Claude',
            lead: 'The web interface uses the same <code>/api/v1/</code> API as everything else — there is no back door.',
            raekker: [
              ['SCOPE', 'Pick the narrowest key that solves the job: a capture key cannot read a single task.'],
              ['SIRI', 'The capture endpoint takes a plain line of text, so a Shortcut needs one field.'],
              ['MCP', 'Claude connects on <code>/mcp</code> with the same keys and scopes, and can be revoked under Connected apps.'],
            ],
          },
          {
            titel: 'Your data',
            lead: 'Settings → Your data. Everything is one open JSON file, and import matches on id, so the same file can run twice.',
            raekker: [
              ['SECRET', 'The calendar address is left out of an export — it is a file you might pass on.'],
              ['BACKUP', 'For a copy of everything, including the database, use the panel’s backup.'],
            ],
            go: [['settings', 'Open Settings']],
          },
        ],
      },
    ],
  },
];

function sideGuide() {
  return `<section class="page">
    <div class="page-head">
      <h1>Guide</h1>
      <p class="lead">${esc(BESKRIVELSER.guide)}</p>
    </div>
    ${GUIDE_DELE.map((d) => `
      <div class="guide-part">
        <div class="guide-part-name">${esc(d.del)}</div>
        <p class="lead" style="margin:0">${esc(d.lead)}</p>
      </div>
      ${d.grupper.map((g) => `
        ${g.gruppe ? `<div class="guide-group">${esc(g.gruppe)}</div>` : ''}
        ${/*
          * `naar` er en valgfri betingelse pr. emne: staar den, og er den
          * falsk, findes emnet ikke paa siden. Den blev sat ind, fordi
          * tidtagningen kun eksisterer, naar tovo er forbundet - og guiden
          * maa ALDRIG love mere, end koden kan (regel 1 oeverst i filen).
          * Noterne havde deres egen betingelse skrevet i haanden; nu er der
          * ét sted, en tredje kan skrives.
          */ ''}
        ${g.emner.filter((e) => (e.titel !== 'Notes' || state.notesEnabled)
    && (!e.naar || e.naar())).map((e) => {
    if (e.syntaks) {
      return `<h2>${esc(e.titel)}</h2><p class="lead guide-lead">${e.lead}</p>
        <div class="card">${syntaksTabel()}
          <p class="guide-short"><strong>In short:</strong> ${e.kort}</p></div>`;
    }
    if (e.genveje) {
      return `<h2>${esc(e.titel)}</h2><p class="lead guide-lead">${e.lead}</p>
        <div class="card">${GENVEJE.map(([gruppe, liste]) => `
          <div class="meta" style="margin:14px 0 8px">${esc(gruppe)}</div>
          <table class="shortcuts">${liste.map(([tast, hvad]) =>
    `<tr><td><kbd>${esc(tast)}</kbd></td><td>${esc(hvad)}</td></tr>`).join('')}</table>`).join('')}</div>`;
    }
    return guideEmne(e);
  }).join('')}`).join('')}`).join('')}
  </section>`;
}

function bindGuide() {
  document.querySelectorAll('[data-guide-go]').forEach((el) => {
    el.addEventListener('click', () => gaaTil(el.dataset.guideGo));
  });
}

/* ---- pa_ai.js ---- */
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
