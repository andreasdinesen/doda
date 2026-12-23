# doda — beslutninger

Alle valg her er truffet én gang, så de ikke skal genforhandles hver session.
Ændres noget, rettes det **her** først.

---

## 1 · Teknologi

Samme gennemprøvede rune-skabelon som Bogreolen/Beanledger/Kokkeri:
**node:24-alpine · `node:http` + `node:sqlite` + `node:crypto` · nul npm-pakker.**

Det er også svaret på sikkerhedskravet: uden afhængigheder er der ingen transitiv
forsyningskæde at patche. Det eneste »underliggende program« er Node selv og
SQLite i imaget — se §5.

## 2 · Design (tingdo-inspireret)

Bemærk: RUNE-ERFARINGER §4 siger »design efter Yggdrasil Panel« (mørk, kølig).
**Det gælder ikke her** — Andreas vil have tingdos varme, lyse udtryk. Alt andet i
§4 (tokens, `data-theme`, `[hidden]`, 900 px-grænsen, `overflow-wrap`) holder uændret.

### Tokens

| Rolle | Lys | Mørk |
|---|---|---|
| Baggrund | `#EFE9E2` | `#141210` |
| Sidebar | `#E7E0D7` | `#1A1714` |
| Kort/panel | `#F7F3EE` | `#211D19` |
| Kant | `#DCD3C7` | `#312A23` |
| Tekst | `#1C1917` | `#EDE8E1` |
| Dæmpet tekst | `#8B8078` | `#95897C` |
| Accent (okker) | `#B07D14` | `#D9A441` |
| Accent, dæmpet | `#F0E4CB` | `#3A2E17` |

- **Ingen røde tællere. Ingen alarmfarver.** Handover-princip 1 og acceptkriterie 7.
  Der findes ingen `--danger`-token til statusvisning; kun til bekræftelsesknapper
  ved sletning.
- Radius: `--r-sm 8px`, `--r 14px`, `--r-lg 20px`, kommandobar `999px` (pille).
- Skygger: næsten ingen. `0 1px 2px rgba(0,0,0,.04)` på kort, en blødere ring på
  den åbne kommandobar.
- **Meta-labels i små kapitæler**: `text-transform: uppercase; letter-spacing:.12em;
  font-size:11px; color: var(--muted)` — tingdos »0 DONE · 2 CAPTURED«-stribe og
  sektionsoverskrifter.
- Skrift: systemstakken (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`).
  **Ingen webfonts** — CSP forbyder eksterne kilder, og runen må ikke afhænge af CDN.
- Luft frem for linjer: sektioner adskilles med afstand og en enkelt 1px-kant, ikke bokse.

### Kommandobaren (appens signatur)

- Altid synlig øverst; klik eller `/` fokuserer den.
- **»Begynd bare at skrive«**: en global `keydown` fanger et printbart tegn uden
  modifikator, når intet felt har fokus, åbner baren og indsætter tegnet.
  Undtagelser: når en modal er åben, når `e.metaKey/ctrlKey/altKey`, og når
  `document.activeElement` er `input`/`textarea`/`[contenteditable]`.
- Under baren: **søgeresultater og »Opret …« side om side**. Oprettelse står altid
  øverst og kan altid nås med `Enter` — søgning må aldrig komme i vejen (handover §5.1).
- **Live-preview-chips** viser, hvordan teksten er tolket, mens der skrives:
  `#hjem` `@Køkken` `⏰ fre 21/8` `↻ hver mandag · fast plan`.
  Det er dem, der gør gentagelsestilstanden »tydelig for brugeren«.

### Skallen (v7)

- **Sidebaren kan foldes helt væk** til en hamburger, som i tingdo. Skjult
  ligger den som et **overlay** over indholdet i stedet for at skubbe det —
  ellers hopper hele siden, hver gang man kigger i menuen. Nålen i sidebarens
  top slår det til og fra, og valget huskes i `localStorage`.
- **Sideoversigt i højre side**, Notion-agtig: én streg pr. `h2` på siden, som
  folder sig ud med teksten på hover og markerer det afsnit, man er i. Den bor
  i `<body>`, ikke i `#pageHost` — alt derinde skiftes ud ved hver optegning.
  Vises kun ved to afsnit eller flere, og aldrig under mobilgrænsen.
  **Gribefladen er større end stregerne**: uden en usynlig venstre-margen er
  hvert mål kun ~24×10 px, og man skal ramme præcist for at folde ud.
- **Versionsnummeret står altid nederst i sidebaren.** Serveren melder sit eget
  tal i `/api/public-config`; er de forskellige, kører browseren en gammel
  `app.js` fra cachen, og linjen bliver til en »reload«-knap, der rydder
  service workerens cache først.
- **Tema skiftes med ét klik** ved siden af versionen. Knappen viser det tema,
  man skifter *til*. Alle tre valg (inkl. »Follow system«) bliver i Settings.
- **Log ud hører hjemme i en menu på brugerknappen**, ikke kun i Settings.

### Noter har deres egen skærm — og den hedder »Notes«

GTD kalder ikke-handlingsbart materiale for **reference**, og tingdo har en
skærm af det navn. doda kalder det **Notes**, fordi appen allerede har valgt
ordet: `*` opretter en *note*, detaljeruden siger *Make it a note*, ikonet er en
note, og datamodellen hedder `kind = 'note'`. To ord for det samme er ét for
meget.

Uden skærmen kunne en note **uden projekt** kun findes ved at søge — den stod
bogstaveligt talt ingen steder i menuen. Noterne grupperes efter projekt med
»No project« sidst, præcis som Next Actions grupperer efter kontekst.

En note får **ikke** en afkrydsningsring i listen, men sit notikon: en note er
reference, ikke arbejde, og skal derfor ikke engang *tilbyde* at blive markeret
udført. Mellemrumstasten gør heller ingenting på en note.

### Offline dækker handlinger, ikke kun fangst (v11)

F6 lagde fangst-køen i appen, ikke i service workeren. Den dækkede kun
*oprettelse* — at tikke en opgave af uden net gav browserens egen fejltekst.
Nu er køen **typet**: `capture`, `complete`, `status` og `delete` sendes ad
samme vej, én ad gangen og i rækkefølge.

To ting gør det sikkert:

- **En opgave, du opretter offline, er usynlig indtil den er sendt** — køen
  gemmer kun teksten. Du kan derfor aldrig komme til at køe en handling mod et
  id, serveren ikke kender. Den værste fælde er lukket af arkitekturen, ikke af
  en kontrol.
- **Køen efter en handling må ikke gentegne siden fra serveren.** `tegnSide()`
  henter, og uden net (eller uden noget i service workerens cache) ville listen
  blive erstattet af en fejlside — man tikker af og ser skærmen forsvinde. Kun
  den ramte række tegnes om, ud fra state og køen.

Rækken viser hvad der venter (»done — waiting to send«) og er dæmpet. Formen på
en kø-post er **bagudkompatibel**: en post uden `type` er en fangst, som køen så
ud før v11, og der kan ligge sådanne på en telefon.

### Påmindelser går gennem kalenderen, ikke gennem push (v12)

F11 valgte at lade være med at bygge Web Push til den ugentlige gennemgang:
VAPID-nøgler, en push-tjeneste, en SW-handler og et permission-prompt er en hel
infrastruktur for at råbe én gang om ugen. Begrundelsen sagde, at **de rigtige
deadlines allerede havde en vej ud — iCal-feedet**.

Det var rigtigt tænkt, men feedet manglede en `VALARM`, så abonnementet var
tavst: kalender-appen havde ingenting at give besked på. Nu er den der.

- **Kun opgaver med et klokkeslæt** får en alarm. En heldagsopgave ville ringe
  ved midnat, og »ingen røde tællere, ingen alarmfarver« (§2) gælder også for
  støj: en påmindelse man ikke bad om, er den hurtigste vej til at slå hele
  feedet fra.
- Standard er **et kvarter før**; brugeren kan vælge fra »ingen« til »1 time
  før«. Valget ligger i `ical_alarm`.
- Det virker **med appen lukket**, uden tilladelser og uden nøgler — og det er
  telefonens egen notifikationsmekanisme, som brugeren allerede stoler på.

**Gennemgangen kan nu også pushe — slået fra (v53).** Argumentet ovenfor holdt,
så længe push-infrastrukturen ikke fandtes: at bygge en hel kanal for ÉN
ugentlig påmindelse ville være at tilføje meget for at råbe lidt. Men kanalen
**blev** bygget i v13, og så koster det en gren, ikke en infrastruktur.

Andreas bad om den 23-08-2026. Princippet holdes, hvor det tæller: **den er
slukket, indtil man selv tænder den**, og båndet i appen er stadig det, man får
uden at bede om noget.

- Gennemgangen fik et **klokkeslæt** (`review_time`). En påmindelse uden et
  tidspunkt ville komme ved midnat.
- Kontakten vises kun, når der ER en gennemgangsdag: en påmindelse uden noget
  at minde om er en kontakt, der ikke kan gøre noget.
- `review_notified` er et **tidsstempel**, ikke en dato. Datoen ville række til
  »én gang om dagen«, men service workeren skal også kunne se, om pushen lige
  er sendt — den henter selv, hvad den skal vise, og skal kunne skelne
  gennemgangen fra en forfalden opgave.
- Notifikationen lander på `?view=review`, ikke på forsiden. **En besked, der
  beder om en handling, skal lande dér, hvor handlingen sker.**

**Gennemgangen som en opgave i Next — tredje valg (v105).** Båndet kræver, at
man åbner doda, og pushen kræver en enhed med notifikationer. En opgave i Next
kræver ingenting: den står dér, hvor man alligevel kigger — også i en
MCP-klient. Andreas bad om den 19-10-2026, **som et valg ved siden af de to
andre**, så Review-kortet har nu tre kontakter: banner, opgave, push.

- **Båndet er stadig standard** (`review_banner_off` slår det fra); opgaven er
  **slået fra** som pushen (`review_task`).
- Opgaven lægges ind på gennemgangsdagen **fra `review_time` og resten af
  dagen** — uden pushens ensidige vindue: en opgave vækker ingen, så den må
  gerne komme sent, hvis serveren har været nede. Klokkeslættet gælder derfor
  både push og opgave.
- **Én ad gangen.** Står sidste uges stadig åben, ER den påmindelsen.
  `review_task_made` (dato) stemples FØR oprettelsen, så en fejl ikke giver en
  ny opgave hvert minut.
- Linket ind i gennemgangen er **ikke** `link_url`: det skal være en fuld
  http(s)-adresse, og serveren kender ikke sin egen. Id'et huskes i
  `review_task_item`, klienten får det som `reviewTaskId` og giver netop den
  opgave et review-ikon i rækken og en »Open Review«-chip i ruden — begge
  `href="?view=review"`, så et ⌘-klik stadig virker.
- **Finish fuldfører opgaven.** Ellers stod den i Next og sagde noget, der
  ikke passede længere.

### Web Push (v13) — for den, der ikke abonnerer med sin kalender

Kalenderen er stadig den **primære** vej: den virker uden tilladelser, uden
nøgler og uden at doda skal kunne nå ud til noget. Push er alternativet.

To valg gør det lille nok til en rune uden pakker:

- **VAPID med `node:crypto`.** Et P-256-nøglepar og et ES256-JWT er alt, en
  push-tjeneste kræver. Den ene fælde: signaturen skal være **rå `r‖s`** (64 b)
  — Node giver DER som standard, så `dsaEncoding: 'ieee-p1363'` er ikke
  valgfri. Nøglen laves én gang og må aldrig skifte; gør den det, dør alle
  abonnementer.
- **Ingen nyttelast.** RFC 8291's kryptering (ECDH + HKDF + aes128gcm) er ~70
  linjer fedtet kryptokode, man selv skal holde rigtig. En tom push vækker
  service workeren, som selv henter fra serveren, hvad den skal vise. Gevinsten
  er større end de sparede linjer: **push-tjenesten ser aldrig, hvad opgaverne
  hedder.**

Dertil:

- En push **skal** ende i en synlig notifikation, ellers viser browseren sin
  egen »dette websted er opdateret i baggrunden«. Hver gren i service workeren
  slutter derfor med et `showNotification` — også når hentningen fejler.
- `notified_at` stemples **før** afsendelsen. Fejler pushen, er en manglende
  påmindelse bedre end en, der gentages hvert minut i en time.
- Vinduet er ensidigt og højst en time bredt: har serveren været nede et døgn,
  skal den ikke vække nogen med gårsdagens påmindelser, når den starter igen.
- UI'et siger **hvilken** forudsætning der mangler — https, browserunderstøttelse,
  eller på iOS at appen ligger på hjemmeskærmen. En knap, der bare ikke virker,
  er det værste svar.

### Gennemgangen har tre måder — og et ugeoverblik (v15)

Efter tingdo. Startsiden viser en kort forklaring, en hilsen og **ugens tal**,
og lader dig vælge hvordan du vil igennem:

| Måde | Trin |
|---|---|
| **Speed** | Inbox → projekter. Ikke andet. |
| **Simple** | Alle seks lister, én ad gangen. |
| **Focused** | Vælg ugens projekter først, gå så hele vejen igennem. |

Måderne er **udelukkende** en liste af trin-id'er (`MAADER`). Der er ingen
»hvis speed«-forgreninger nede i trinnene, og `reviewTrin()` slår op på trinnets
**id**, ikke dets nummer — ellers ville en ny måde flytte alle grenene.

Måden og ugens valgte projekter ligger på **serveren** ved siden af trinnet.
Genoptager man en gennemgang, skal man ikke pludselig gå en anden vej igennem,
og et afkrydset projekt skal ikke gå tabt ved »Continue later« — derfor gemmes
valget straks, ikke ved »Next«.

**Om ugens tal og §7.** `§7` siger »ingen statistik/streaks/gamification«, og
logbogen har med vilje hverken tal eller grafer. Tallene her er en bevidst,
snæver undtagelse: de er **fakta til samtalen**, som gennemgangen skal starte
med (har jeg fanget tyve og afklaret to?), og de vises kun dér. Ingen streaks,
ingen grafer, ingen sammenligning med sidste uge, ingen score. »Captured and
clarified« hedder det, den er — et skøn, fordi der ikke findes historik at
spørge, og et tal må ikke se præcist ud uden at være det.

### Notion-integrationen (v16) — og hvad den IKKE er

Linket i sig selv kræver ingen integration (v14). Tokenet giver to ting oveni:
man kan **søge** efter siden uden at skifte vindue, og chippen får sidens
**rigtige titel** i stedet for 40 tegn hex.

- **Tokenet bliver på serveren.** `GET /api/v1/notion` svarer kun
  `connected: true` — aldrig værdien. Søgningen proxies gennem doda, så
  hemmeligheden aldrig er i en browserfane (RUNE-ERFARINGER §6b).
- **Tokenet prøves mod Notion, før det gemmes.** Duer det ikke, ryddes det
  igen — et token, der ikke virker, må ikke blive liggende og *ligne* en
  forbindelse.
- **Notion viser kun sider, integrationen er delt med.** Et gyldigt token er
  ikke nok. Derfor siger en tom søgning ikke »ingen træffere«, men peger på
  delingen — det er den fejl, alle laver første gang.
- Titlen findes ved at lede efter egenskaben med **type `title`**, ikke efter
  nøglen `"title"` eller `"Name"`: i en database kan den hedde hvad som helst.

**Hemmeligheder i `settings` skal stå ét sted.** `HEMMELIGE_SETTINGS` bruges
både af `GET /api/v1/settings` og af eksporten. Ligger listen to steder,
glemmer man den ene, næste gang der kommer en hemmelighed til.

### Notion-sidens indhold vises i doda (v19)

En note med et Notion-link kan folde sidens indhold ud i detaljeruden.

- **Hentes på forlangende, ikke ved hver åbning.** En side kan være lang, og
  Notion er kilden. Svaret ligger i hukommelsen et kvarter — ikke i databasen:
  en kopi kunne blive forkert, uden at nogen opdagede det.
- **Blokke → markdown → dodas egen renderer.** Der bygges aldrig HTML af
  fremmed indhold. Renderen escaper først og laver kun de tags, den selv
  kender, så der er ingen vej fra en fremmed side til et tag, doda ikke har
  skrevet. Bevist i browseren: seks angreb fra et simuleret Notion-svar gav
  nul `script`, nul `img`, nul `iframe`, nul `on*` — og `javascript:` blev
  aldrig et link.
- **Billeder bliver til links — på BLOKKEN, ikke på filen.** doda's CSP er
  `img-src 'self' data:`, så et `<img>` mod Notions S3 ville være tomt. Men den
  vigtigere grund er, at Notions filadresser er **signerede**: de udløber efter
  en time, og de er ~1500 tegn. Et link til en af dem er dødt i morgen, og det
  sprænger `linkify`s 500-tegns grænse, så halen løber ud som rå tekst midt i
  ruden. Adressen er derfor **sidens id med blokken som anker** —
  `https://www.notion.so/<side-id>#<blok-id>`, 87 tegn, som holder evigt.
  Blok-id'et **alene** duer ikke: Notion prøver da at åbne blokken som en
  side, og en billedblok er ikke en side — man får en tom »Untitled«.
- **Loft på 300 blokke og ét niveau indlejring.** En fremmed side kan være hvor
  stor som helst, og doda skal ikke kunne væltes af en, nogen har delt.
- Det, doda ikke kan vise (tabeller, kolonner, synkroniserede blokke), siger
  den ærligt frem for at lade som ingenting. En ukendt bloktype mister ikke sin
  tekst — Notion tilføjer nye, og de skal ikke blive til tomhed.

### Dyb-link: `?item=<id>` (v23)

doda er en SPA uden ruter — der fandtes ingen adresse på ét element. Det gør
der nu, fordi kalenderfeedet skal kunne pege tilbage: kalenderen er der, hvor
man *ser* deadlinen, og det skal også være der, man kan springe hen og gøre
noget ved den.

- Adressen **ryddes** med `history.replaceState`, så snart ruden er åbnet. En
  genindlæsning skal ikke åbne den igen, og et element-id hører ikke hjemme i
  browserhistorikken.
- Er man ikke logget ind, bliver parameteren stående og bruges **efter** login
  — både ved kodeord og passkey. Ellers ville linket fra kalenderen tabes
  præcis på den enhed, hvor man sjældnest er logget ind.
- Et id fra en gammel kalenderpost peger på noget slettet. Det siges roligt
  (»That item is gone«) frem for at vise en fejlside.
- I feedet står linket **både** som `URL:` og i `DESCRIPTION`: `URL:` er den
  rigtige egenskab, men flere klienter viser den ikke særlig tydeligt.

### Tastaturet ind i listerne

`↑`/`↓` går **ind** i listen uden at åbne noget. Før kunne fokus kun komme fra
et klik, og et klik åbner opgaven — så genvejstasterne (`n`, `w`, `s`, slet) var
i praksis uopnåelige. `Esc` slipper listen igen, så bogstaverne går tilbage til
»begynd bare at skrive«. **Kun piletaster** må fange listen: gjorde `j`/`k` det
også, kunne man ikke længere fange en opgave, der begynder med dem.

### Paletten opretter også i `/`, `#` og `:`

De tre navigations-tilstande kunne kun søge. Nu står »NEW …« **nederst** i
listen — modsat fangst-tilstanden, hvor oprettelse står øverst. Grunden er, at
det normale her er at springe hen til noget, man har: med oprettelsen øverst
ville Enter lave en dublet, hver gang man skrev de første bogstaver af et navn,
der allerede findes. Er navnet en nøjagtig træffer, tilbydes oprettelse ikke.

## 2b · Sprog

**Interfacet er engelsk.** Andreas' valg undervejs i F1: æ, ø og å er besværlige at
taste i et felt, man bruger hundrede gange om dagen.

**Parseren er tosproget.** Engelsk er det primære (`!tomorrow`, `!next friday`,
`!every monday`), men de danske ord virker uændret (`!i morgen`, `!om 2 uger`,
`!hver mandag`). Det koster kun ekstra opslag i tabellerne og fjerner risikoen for,
at en indgroet vane pludselig fejler.

**Kode, kommentarer, README, PLAN og DESIGN er dansk.** Kun det, Andreas ser i appen,
er engelsk. Datoformatet i UI'et er `en-GB` (24-timers, dag før måned) — ikke `en-US`.

## 3 · Genvejssyntaks

| Tegn | Betydning | Eksempel |
|---|---|---|
| *(intet)* | Opgave i Inbox | `ring til lægen` |
| `+` | Opgave (eksplicit) | `+ køb mælk` |
| `*` | Note | `* kontonummer 1234` |
| `#` | Kontekst (bekræftes hvis ny) | `#telefon` |
| `@` | Projekt | `@Sommerhus` |
| `!` | Dato / gentagelse | `!i morgen`, `!hver mandag` |
| `~` | Skjul indtil | `~1/9` |

### `: Område` — den ene markør med mellemrum omkring (v55)

`#kontekst` og `@projekt` klæber til deres værdi. **Området gør ikke:** det
skrives `: Privat`, med mellemrum på begge sider.

Forskellen er ikke inkonsekvens, den er nødvendig. Kolon er et almindeligt tegn
i skreven tekst — »Møde: husk kaffe«, »forhold 3:1«, »12:30« — og guarden om
mellemrum *foran* en markør redder kun de to første. Kravet om mellemrum
**bagved** gør resten, så et kolon midt i en sætning aldrig bliver til et
område, ingen bad om.

Den farligste er klokkeslættet: `!` tager hele frasen frem til næste markør, så
`!i dag 12:30` måtte ikke brække midt over. Der er test på hver enkelt af dem.

Tab indsætter derfor `: Navn ` med mellemrummet, og legenden viser formen —
uden mellemrummet ville den sætte noget, parseren med vilje ikke læser.

### Beskrivelse og links

Hver opgave har ud over titlen et **beskrivelsesfelt** (flerlinjet, markdown,
gemmes i `items.body`). Både beskrivelsen og **selve titlen** må indeholde links:

- Rå URL'er (`https://…`) og `[tekst](url)` bliver klikbare.
- Kun `http:` og `https:` accepteres — `javascript:` og `data:` afvises i
  linkifiseringen, ellers er et link fra API'et eller en import en XSS-vej.
- Alle links får `target="_blank" rel="noopener noreferrer"`.
- I lister vises titlen, og under den **beskrivelsens første linjer** — som i
  Todoist (Andreas, 22-10-2026): højst **to linjer** (fra 23-10-2026), dæmpet,
  afkortet med `…`. En lang første linje fylder selv begge. Markdownens
  bloktegn og fremhævelser skrælles af (`beskrivelsesUddrag` i `p1_core.js`), links
  bevares og er klikbare. Kodeblokke og billeder springes over. Giver
  beskrivelsen ingen brugbar linje, vises i stedet det lille diskrete tegn.

### Dansk dato-tolkning — minimum i F1

`i dag` · `i morgen` · `i overmorgen` · `mandag`…`søndag` (næste forekomst) ·
`næste mandag` · `næste uge` · `næste måned` · `om N dage|uger|måneder` ·
`3/9` · `3/9-2027` · `3. sep` · `ultimo måneden`.
Kan ikke teksten tolkes, **oprettes opgaven alligevel** uden dato, og chippen siger
»forstod ikke datoen« — fangst må aldrig fejle på grund af en dato.

### Gentagelser — Todoist 1:1 (Andreas' valg)

`!` **efter »hver«** betyder *fra fuldførelse*. Uden er det fast plan.

```
!hver mandag          → fast plan: forfalder hver mandag, uanset om forrige blev lavet
!hver! mandag         → fra fuldførelse: næste opstår først når jeg har markeret udført
!hver dag             !hver! dag
!hver 2. uge          !hver! 3. dag
!hver måned den 3.    !hver år 24/12
!sidste hverdag i måneden
```

**Fra fuldførelse flytter også den DAG, reglen hænger på (v52).** `every! month`
har ingen dag i teksten, så månedsdagen udledes af *ankeret* — datoen, reglen
blev skrevet. Blev den lavet den 22., stod der `monthday: 22` i den for altid,
og selv om serveren regnede fra i dag, gav `naesteForekomst` den 22. i næste
måned: markér udført den 23., få den 22. tilbage.

`rykGentagelse()` gentolker derfor reglen med **fuldførelsesdatoen** som anker.
Teksten er uændret; kun de felter, der *er* udledt af ankeret, flytter sig — og
siger frasen selv en dag (`every! month on the 22nd`), bliver den stående. Den
gentolkede regel gemmes, ellers ville overskriften blive ved med at sige »on
the 22nd«, mens forfaldet lå den 23.

**En fast plan gentolkes ikke.** Den hænger på sin egen dato, og den må ikke
rykke sig, fordi nogen blev færdig på et andet tidspunkt. Der er test på begge.

Dette **afviger bevidst** fra handover §5.6, der gjorde »efter fuldførelse« til
standard. Andreas har valgt Todoist-kompatibilitet, fordi han kender syntaksen —
og synligheden løses i stedet af preview-chippen, der altid skriver tilstanden ud.

### En web app på hjemmeskærmen skal opdatere sig selv (v39)

Andreas' doda på telefonen stod på **v33**, mens serveren kørte v38. Fejl, der
var rettet for længst, blev ved med at vise sig — og han troede rimeligt nok,
at rettelserne ikke virkede.

Årsagen: `navigator.serviceWorker.register()` blev kun kaldt ved
sideindlæsning, og **en PWA på hjemmeskærmen bliver stort set aldrig
genindlæst.** Den lukkes ikke, den skjules. Så opdagede den aldrig, at der lå
en ny `sw.js`, og serverede sin egen cache videre.

- `reg.update()` kaldes nu, hver gang appen kommer frem igen — samme øjeblik
  som den henter data (§v26). Er der ingen ny version, koster det ingenting.
- Når en ny service worker tager over, **genindlæses siden**: `skipWaiting()`
  skifter arbejderen ud, ikke koden foran brugeren.
- Men kun hvis der var en controller i forvejen. Ved allerførste registrering
  fyrer `controllerchange` også (`clients.claim()`), og dér ville en
  genindlæsning være støj ved hver ny installation.

Versionslinjen i sidebaren har hele tiden kunnet vise »v33 · v38 available —
reload« og rydde cachen ved klik. Den virkede — den skulle bare **opdages**.
**En knap, brugeren selv skal få øje på, er ikke en opdateringsstrategi;** den
er en udvej for de gange, automatikken ikke slår til.

Og på telefonen kunne den slet ikke opdages: sidebaren stod med `height:
100vh`, og **på iPhone er `100vh` højere end det synlige felt**, så hele foden
— brugerknap, versionslinje og tema — lå under skærmkanten. Rettet med `100dvh`
(med `100vh` som fallback i en egen erklæring), `overflow-y: auto` så en lav
skærm kan rulle til foden, og `env(safe-area-inset-bottom)`, som bundnavigationen
i forvejen havde. **Udvejen skal virke netop dér, hvor automatikken svigtede** —
og det var på telefonen.

### Focus er en skærm, ikke kun en timer (v38)

Hjælpeteksten i detaljeruden har hele tiden lovet: *»Everything else out of the
way. This task on a screen of its own, with a timer that keeps running.«*
Knappen gjorde `luk(); startFokus(it)` — den lukkede ruden og satte en linje i
bunden, så man landede **i listen**. Altså præcis dét, fokus skulle fjerne.
Teksten var skrevet; funktionen var aldrig bygget færdig.

Det er samme fejl som §v9: **legenden er en kravspecifikation.** Her stod
kravet endda ordret, og ingen havde læst det op mod koden.

- Skærmen er `view: 'focus'` med `group: 0` — den står ikke i navigationen.
  Uden en opgave i fokus er der ingenting at gå ind til.
- **Timerlinjen forsvinder, mens man er på skærmen.** To ure på samme tid er en
  dublet, ikke en bekræftelse.
- **Linjens titel er vejen tilbage.** Uden den kunne man ikke finde skærmen
  igen, når man først havde navigeret væk.
- »Keep it running« forlader skærmen **uden** at stoppe fokus; »Stop« stopper
  og fører tilbage til listen, for en fokusskærm uden opgave er en tom skærm.
- Uret ruller nu minutterne med `% 60`. Det gjorde det ikke før, så efter en
  time og ét minut stod der `1:61:01`.

### Kilden og den færdige note er to udgaver — kun én ad gangen (v37)

Beskrivelsen i detaljeruden har både et redigeringsfelt og en renderet
visning. **Der må kun være én af dem fremme.** Indtil v37 blev kun previewet
styret — det skjultes, mens feltet havde fokus — mens selve tekstfeltet aldrig
blev skjult. Uden fokus stod noten derfor **to gange**: rå i feltet og renderet
nedenunder.

Det var usynligt, så længe noterne var korte. Først da MsGraphBud begyndte at
sende mails ind med en 300 tegn lang Outlook-adresse i beskrivelsen, fyldte
kilden mere end selve opgaven, og fejlen blev åbenlys.

- **I hvile:** den færdige udgave. Feltet er skjult.
- **Under redigering:** kilden. Previewet er skjult.
- **Et klik på previewet** bringer feltet tilbage med markøren i enden —
  **undtagen på et link**, som skal kunne følges (`e.target.closest('a')`).
- Feltet skal være synligt, *før* det kan få fokus, og `scrollHeight` er 0 så
  længe det er skjult — derfor måles højden først bagefter.

Den generelle regel: **viser man både en kilde og dens gengivelse, er
synligheden ét valg med to sider.** Styrer man kun den ene, står begge fremme i
den tilstand, ingen tænkte på.

### En fil på kommandobaren venter på titlen (v36)

Trækker man en fil ind på kommandobaren, **oprettes der ikke noget**. Filen
lægger sig som en chip ved siden af dato- og kontekst-chippene og venter på, at
man skriver en titel og trykker Enter. Er feltet tomt, foreslås filnavnet uden
endelse — men det overskriver aldrig noget, brugeren har skrevet, og **Esc
fortryder det hele uden at efterlade en opgave, ingen bad om**.

Filerne sendes **efter** at elementet findes (en vedhæftning skal have noget at
hænge på). Fejler en upload, er opgaven stadig oprettet: teksten er det
vigtige, filen er tilbehøret.

### »Queued« var en intern tilstand, der var sluppet ud (v36)

`queued` er dodas hvileplads for **noter** — og den, opgaver vækkes til, når et
droppet projekt genåbnes. Den har **ingen skærm**, men stod alligevel i
status-menuen og på `q`-tasten. En opgave sat dertil forsvandt fra Inbox, Next
Actions, Waiting For, Someday **og** logbogen og kunne kun findes ved at søge.

- Den er ude af menuen og af `q` — vil man parkere noget, hedder det Someday.
- Står et element allerede på Queued, **vises den stadig i menuen**, så man kan
  komme væk fra den.
- **Inbox viser nu `queued` opgaver** (`kind=task`, så noterne ikke rives med).
  Det lukker samtidig hullet med, at et genåbnet projekts opgaver landede i
  ingenmandsland.

Den generelle form: **en intern tilstand, der kan vælges i brugerfladen, er en
fælde** — den har ingen skærm, fordi den aldrig var ment som et valg.

### Noter kan slås fra — vejene ind, ikke dataene (v35)

Holder man sin reference i Notion, er dodas noter ét sted for meget.
`notes_off` i settings (fravær = til, så en ny installation ikke mangler noget)
fjerner **vejene ind**: Notes i navigationen, `*` i paletten og dens legende,
*Make it a note* i detaljeruden, hintet på projektsiden og guidens Notes-afsnit.

**Det, der findes, forsvinder aldrig.** Noterne bliver liggende, står stadig på
deres projekt, kan søges frem, og *Make it a task* bliver på en note, så en
enkelt kan flyttes over. En indstilling, der skjuler data, man ikke kan komme
til igen, er en datatabsmaskine med en pæn knap — derfor siger kortet også, hvor
mange noter der er, og hvad der sker med dem.

Flaget kommer med i `/api/v1/state` (ikke `public-config`), så det følger med
hver synk og virker på tværs af enheder uden en genindlæsning. **Hver flade,
der lover funktionen, skal kende flaget** — legenden er en kravspecifikation
(v9), og det gælder også guiden.

### En Notion-side kan oprettes fra doda (v35)

Link-vælgeren har to tilstande: *Link to a page* og *Create a page inside*. I
den anden betyder et klik på et søgeresultat »lav en ny side **under** denne«.

- **Notion kræver en forælder** — der findes ikke en »rod« at oprette i. Det
  passer med virkeligheden: siden skal ligge et sted, ejeren har peget på, og
  det er også dér, integrationen har adgang.
- Navnet foreslås ud fra opgavens eller projektets titel, men **overskriver
  aldrig noget, brugeren selv har skrevet**.
- Tilstanden ændrer kun, hvad et klik betyder — ingen ny liste, ingen ny
  tilstand at holde styr på. Knappen siger hvad den gør, mens den gør det
  (»Creating "…" inside«), for en side i Notion kan ikke tages tilbage herfra.

### Kommentarer til Notion — men doda ejer dem aldrig (v34)

Folder man en Notion-side ud, står sidens kommentarer nedenunder med et felt
til at skrive en ny. Den lander direkte på siden i Notion; doda gemmer intet.

- **Kommentarer er en SÆRSKILT tilladelse på integrationen i Notion.** Et
  token, der læser sider fint, får 403 på kommentarer, indtil fluebenene er
  sat. Fejlen skal derfor pege på *afkrydsningen*, ikke på tokenet — ellers
  fejlsøger man noget, der er i orden. Beskeden står ét sted (`MANGLER_LOV`),
  så begge veje ind siger det samme.
- **Kommentarer caches aldrig**, modsat sidens indhold. En gammel
  kommentarliste er værre end ingen, fordi den ser ud til at være hele
  samtalen.
- **Skrivning har lavere rate-limit end læsning** (60 mod 120 i timen): en
  kommentar går ud i verden og kan ikke tages tilbage fra doda. Den logges i
  auditsporet.
- **Forbindelsen tjekkes før linket og teksten.** Ellers får en bruger uden
  forbindelse at vide, at hans link er forkert. Rækkefølgen er let at bytte om
  på uden at opdage det, så der er en test på den.
- Svaret fra Notion **er** kommentaren, så den vises uden at hente listen igen.

### Titlen er en overskrift, der folder sig ud (v33)

Titelfeltet i detaljeruden var et `input`: en lang titel kunne kun ses gennem
et vindue, og man skulle rulle sidelæns for at finde ud af, hvad opgaven hed.
Nu er det en `textarea`, der vokser med teksten.

Den er stadig **én linje logisk set**, og det er ikke kosmetik: et linjeskift
ville blive gemt i titlen, og parseren læser alt efter det første linjeskift
som **beskrivelse** (`app/shared/parse.js`). Derfor spærres Enter — den
forlader feltet i stedet, så genvejssyntaksen kører — og indsat tekst med
linjeskift samles til én linje. ⌘+Enter gemmer som andre steder.

**To ting, skiftet afslørede på telefonbredde:**

- **En `textarea` har en indbygget mindstebredde** (~20 tegn, fra `cols`), og
  et grid-element må som standard ikke klemmes under sit indhold
  (`min-width: auto`). Kortet blev derfor 378 px på en 375 px skærm, og
  lukkeknappen lå uden for kanten. `min-width: 0` på `.modal-card` løser det.
- **`.modal-foot` kunne ikke bryde.** Delete, Make it a note, Cancel og Save er
  for meget til én linje på en telefon, og Save lå uden for kortet.

Projektsiden har samtidig fået samme **»Show the Notion page«** som en opgave —
den kalder `notionRude()`, så de to steder ikke kan drive fra hinanden.

### At gå til en skærm betyder at se den ren (v32)

`gaaTil()` nulstillede kun undertilstanden, **hvis skærmen skiftede**. Det gjorde
et projekt til en blindgyde: står man inde i ét, er `state.view` allerede
`projects`, så hverken sidebaren eller »← Projects« ændrede noget — `openProject`
blev stående, og siden tegnede sig selv igen. Der skete tilsyneladende ingenting.
Samme fejl ramte kontekstfilteret i Next Actions og projektfilteret i logbogen.

Reglen nu: **`gaaTil()` rydder altid `openProject`, `filterContext`,
`filterArea` og `logProject`**, og `opt` sætter det, der er ment
(`gaaTil('next', {context})`, `gaaTil('projects', {area})`). Et filter er noget,
man vælger — ikke noget, man arver.

Den generelle form, værd at kende igen: **en nulstilling, der er betinget af
»kun hvis noget skiftede«, svigter præcis dér, hvor brugeren står i en
undertilstand af den skærm, han klikker på.** Og det samme klikmål skal kunne
rydde den tilstand, det selv kan sætte.

### ⌘+Enter gemmer — bundet på knappen, ikke på »den primære« (v31)

En rude, man har tastet sig igennem, skal kunne afsluttes uden at gå efter
musen. ⌘+Enter (Ctrl+Enter) gemmer opgaven, gentagelsen og projektet.

Det afgørende er **hvor genvejen bindes**. Den nemme løsning — én global regel,
der trykker på `.modal .btn.primary` — ville også ramme spørgsmålet *»denne
gang eller alle fremtidige?«*, hvor den primære knap ændrer **hele serien**. Et
tastetryk må ikke kunne svare på et spørgsmål ved et uheld. Derfor kalder hver
rude selv `bindGemGenvej(host, dens egen knap)`, og en rude, der ikke gemmer
noget, kalder den ikke.

`preventDefault` er ikke pynt: uden den lægger beskrivelsesfeltet et linjeskift
ind i samme ombæring. Enter alene laver stadig linjeskift dér — kun med ⌘ gemmer den.

### Forslag mens man skriver et navn (v30)

Paletten viser nu de projekter og kontekster, der matcher et **halvskrevet**
`/`, `@` eller `#` midt i en linje. Uden det var den eneste vej til det rigtige
navn at huske det — og bekræftelsen (»Create @dod?«) fangede kun tastefejl
*efter* de var begået.

- **Forslagene følger parserens regler**, ikke sine egne: markøren skal stå ved
  linjestart eller efter et mellemrum, og navnet er ét ord. Ellers ville
  paletten foreslå noget, teksten bagefter blev tolket anderledes — og
  `navn@eksempel.dk` ville åbne en projektliste.
- **Det, der begynder med det skrevne, står øverst.** Med ren
  »indeholder«-sortering foreslog `/hus` projektet *Sommerhus* før *Hus og
  have*, og Tab satte det forkerte navn ind.
- **Forslagene står UNDER oprettelsen.** Ét Enter skal stadig fange — det er
  appens ældste regel (handover §5.1). **Tab** tager det øverste forslag;
  ruller man ned til et forslag, tager Enter dét, fordi Enter altid handler på
  den valgte række.
- Navne med mellemrum sættes i anførselstegn (`/"Hus og have"`), for det er
  den form, parseren læser.

Samme runde: **søgningen bruger den tolkede titel**, ikke den rå linje. Skrev
man `test /dod`, blev hele strengen sendt til søgningen, og de resultater, der
stod der et øjeblik før, forsvandt. Markørerne hører til tolkningen — brugeren
har stadig kun skrevet »test«.

### Den, der har handlet på tasten, ejer den (v29)

Fangst-handleren (»begynd bare at skrive«) trækker sig, når fokus står i en
liste med tastaturafklaring. Det værn hang på `document.activeElement` — og
v27's optimistiske opdatering rykkede tæppet væk under det: rækken fjernes nu
**inde i** tastetryk-håndteringen, og er det den **sidste** række i listen, er
der ingen næste at give fokus til. Fokus faldt til `body`, værnet så ingen
liste, og `s` både flyttede opgaven til Someday og åbnede paletten med et »s«.

To lag, fordi ét ikke er nok:

- **Rækken stopper udbredelsen** (`stopPropagation`), når den selv har
  handlet på tasten. `preventDefault()` alene gør det ikke.
- **Værnet ser på hændelsens `target`**, ikke kun på hvad der har fokus
  bagefter. Et element ved stadig, hvor det kom fra, også efter det er taget
  ud af dokumentet — det dækker alt, hvad der bygges oven på senere.

Lærestregen er større end fejlen: **en optimistisk opdatering, der fjerner det
fokuserede element, bryder ethvert værn, der spørger om fokus.** Og fejlen
findes kun ved den SIDSTE række — med to rækker opførte alt sig pænt.

### Skærmen udfylder — den bestemmer ikke (v28)

»Alt ind i Inbox« er stadig princippet: fang først, afklar bagefter. Men der er
forskel på **at fange** og **at stå et sted**. Trykker man en tast på en
vilkårlig skærm, er man i fangst-tilstand og har ikke besluttet noget. Går man
derimod *ind i* Waiting For eller Someday og skriver, er beslutningen taget ved
at gå derhen — at sende den til Inbox betyder, at man skal tage den igen.

| Skærm | Udfylder | Status |
|---|---|---|
| Waiting For · Someday | statussen | `waiting` · `someday` |
| En projektside | projektet | bliver `inbox` |
| Next Actions filtreret på en kontekst | konteksten | bliver `inbox` |

De to sidste bliver med vilje i Inbox: noget, der falder én ind midt i
arbejdet, er ikke afklaret, bare fordi man stod på en liste.

Fire regler holder det ærligt:

- **Teksten vinder altid.** Skriver man `@NogetAndet`, gælder det — skærmen må
  aldrig overskrive noget, brugeren udtrykkeligt har skrevet.
- **Kun `waiting` og `someday`** kan en skærm implicere. Aldrig `next`.
- **En note rives aldrig med.** Reference får ingen status af en skærm.
- **Ukendte id'er ignoreres i stilhed.** En fangst må aldrig kunne fejle på
  noget, brugeren ikke selv skrev.

Udfyldningen sendes som `from` til `/api/v1/capture`, og **serveren har det
sidste ord** (`skaermensUdfyldning()`). En klient uden skærm — iOS-genvej,
Siri, Claude — sender ingenting og får Inbox som før; det er den regel, der er
usynlig i browseren, og derfor den vigtigste i `tests/capturefrom.test.mjs`.
Og chippen under feltet siger hvor opgaven lander, **før** man trykker Enter:
udfylder appen noget, skal man kunne se det, mens man stadig kan ombestemme sig.

### Ventetiden hører bag brugeren, ikke foran ham (v27)

Et tryk på `n` ventede på **tre kald i træk** — gem, hent tal, hent liste —
før rækken rørte sig. Lokalt er det 24 ms og usynligt; over en tunnel er hver
rundtur ~180 ms, og så sidder man og trykker på en tast, der tilsyneladende
ikke virker. **Serveren svarer på under et millisekund; det var rækkefølgen,
der var forkert.**

- Rækken forlader listen **først**, tegnet af `state` alene, og serveren får
  besked bagefter. Tal og liste opfriskes derefter stille (`synk(false)`).
- **Fangst venter på ét kald i stedet for tre**: svaret fra `/capture`
  indeholder allerede elementet, så det sættes direkte ind i listen.
- Måles der i **kald**, ikke i millisekunder: et blokerende kald mere er
  altid mærkbart for den, der sidder langt væk fra serveren.

En optimistisk opdatering må aldrig kunne æde data. Derfor returnerer
`straksVaek()` en **fortryd-funktion**, som køres *før* den almindelige
fejlhåndtering — så `offlineKoe()` finder rækken, hvor den plejer, og kan
markere den »waiting to send«. Og den bruges kun på skærme, listen kan tegnes
af `state` alene (Inbox og Next Actions); alle andre går den gamle vej.

### Appen henter selv, når den kommer frem igen (v26)

En app på hjemmeskærmen bliver **aldrig** genindlæst. Den ligger i baggrunden,
og indtil v26 var den eneste vej til friske data at skifte skærm — hvert
sideskift henter jo sin egen liste. Det er ikke noget, brugeren skal kende:
en app, der viser gamle tal, er en app, man holder op med at stole på.

To ting, og de skal begge være der:

- **Automatisk** på `visibilitychange`, `pageshow` (iOS' bfcache) og `online`.
  Ved `online` tømmes udbakken **først** — det, man selv har lavet, skal ind,
  før der hentes ned. En 3-sekunders spærre, så et delings-ark, der blinker
  forbi, ikke udløser en hentning.
- **En synlig knap**, der samtidig siger *hvor gammelt* det viste er
  (»just now«, »8 min ago«). Uden det svar kan man ikke skelne »der er ikke
  sket noget« fra »appen har ikke spurgt«.

**En baggrunds-hentning må kun gøre siden nyere, aldrig tommere.** Derfor
findes flaget `stilleGentegning`: ingen »Loading…«-skelet, og en fejl undervejs
efterlader det, der står, i fred. Uden det ville et tabt signal midt i en synk
erstatte brugerens liste med en fejlside — samme fejlklasse som v11's regel om
aldrig at gentegne fra serveren efter en offline-handling.

### Guiden bor i brugermenuen, ikke i navigationen (v25)

En samlet gennemgang af appen — bygget som tingdos `/settings/guide/` — ligger
som en side med `group: 0`, altså uden for sidebaren. Den nås fra menuen på
brugerknappen, ved siden af Settings og genvejsarket: det er dér, man i forvejen
leder efter »om appen«-ting, og en ellevte linje i navigationen ville koste
plads hver eneste dag for noget, man læser to gange.

**Formen er tingdos, indholdet er dodas.** Fire **dele** (»How doda works«,
kommandobaren, tastaturet, uden for browseren), inde i dem **grupper** med et
versalt mærke (CAPTURE, ACT, ORGANISE …), og inde i dem **emner** med en kort
indledning, rækker med et mærke i venstre side, og af og til en »In short«.
Siden er ren data i `GUIDE_DELE` — teksten står ét sted, opsætningen et andet.

Tre ting holder guiden fra at komme til at lyve:

- **Fangst-syntaksen kommer fra `syntaksTabel()`** og genvejene fra `GENVEJE` —
  samme kilder som Settings og genvejsarket bruger. Ændres syntaksen ét sted,
  følger alle tre med.
- **doda er ikke tingdo, og guiden må ikke arve forlæggets funktioner.**
  Fokus *tager ikke tid* (der er ingen registrering), der er ingen
  »Scheduled«-liste, og gentagelser findes kun her.
- Mærket i venstre side afgøres af **teksten**, ikke af dens længde: er den
  skrevet med versaler, er den en etiket, ellers er den noget, man kan taste
  af. En længderegel gjorde `!every monday` til en etiket, og
  `text-transform: uppercase` skrev den som `!EVERY MONDAY` — altså en syntaks,
  der ikke findes.

Hvert emne er en `<h2>`, så sideoversigten i højre kant (§9b i erfaringsfilen)
bliver guidens indholdsfortegnelse uden en linje ny mekanik.

### Hvor syntaksen virker — og hvor den med vilje er skåret ned (v24)

Genvejssyntaksen virker tre steder: i fangst, i **titlen man retter** i
detaljeruden, og — fra v24 — i gentagelses-rudens titelfelt. De to første tager
det hele. Gentagelses-ruden tager **kun `#kontekst` og `@projekt`**.

Grunden er, at ruden har sit eget regelfelt lige under titlen. To veje til den
samme regel er præcis den forvirring, ruden er skruet sammen for at undgå — og
en `!`-tekst, der blev spist af parseren uden at kunne lande i et felt, ville
være tavst datatab. `anvendSyntaks(u, raa, kunNavne)` slår derfor dato-grenen
fra; alt med `!` bliver stående, som brugeren skrev det.

Navne, der ikke findes endnu, oprettes **først ved Save** og vises indtil da
som en chip eller et punkt i vælgeren mærket »— new«. Et Cancel må ikke kunne
efterlade et projekt, brugeren aldrig bad om.

## 4 · Datamodel

Ikke den generiske `items`-blob fra Kokkeri. Alt, der **forespørges eller filtreres**,
får en rigtig kolonne med indeks; kun blødt indhold (markdown, ekstrafelter) ligger i
`data` som JSON. Grunden er RUNE-ERFARINGER §4: endepunkter uden login (iCal) og
lister må aldrig scanne hele datasættet.

```
items      id, kind(task|note), status, title, body(JSON), project_id, area_id,
           due_date, due_time, defer_date, waiting_for, seq,
           recurrence_id, occurrence_of, skipped,
           created_at, updated_at, completed_at, deleted
projects   id, name, outcome, area_id, status, parent_id, seq, reviewed_at
areas      id, name, seq
contexts   id, name, seq
item_contexts  item_id, context_id
recurrences    id, rule(JSON), mode(schedule|completion), paused,
               template(JSON), next_due, skips, last_completed_at
tokens     id, name, hash, prefix, scope, created_at, last_used_at, revoked_at
audit      id, at, event, subject, detail
settings   key, value
```

### Datoer og tidszone

Deadlines gemmes som **lokal dato + valgfrit klokkeslæt** (`YYYY-MM-DD` + `HH:MM`),
aldrig som UTC-tidsstempel. Instantet beregnes først ved iCal-eksport og
notifikationer, i `Europe/Copenhagen`. Det er den eneste måde, »hver mandag kl. 8«
kan overleve sommertidsskiftet uden at drive (handover §5.6).

## 5 · Sikkerhed og opdatérbarhed

Andreas' to eksplicitte krav. Konkret:

1. **Nul afhængigheder** → ingen tredjeparts-CVE'er at jagte.
2. **`docker.image: "{{NODE_IMAGE}}"`** med default `node:24-alpine`. Skemaet
   templater `docker.image`, så Node-versionen bliver et **felt i panelet**: findes
   der en CVE, kan Andreas skifte til `node:24.9.1-alpine` eller `node:26-alpine`
   uden at røre en linje kode. Flydende tag som standard betyder desuden, at en
   geninstallation henter seneste patch.
3. **`update:`-blok i runen** (ny panelfunktion) — »Opdatér app«-knap der skriver
   app-filerne igen og lader `/data` stå. Adskilt fra geninstallation.
4. **Adgangsnøgler**: kun `sha256(nøgle)` i databasen, sammenlignet med
   `timingSafeEqual`. Vises én gang. Scopes `capture` (kun oprette) / `read` / `full`.
   `sidst brugt`-stempel. Tilbagekaldelse virker øjeblikkeligt (ingen cache).
5. **Streng CSP uden `unsafe-inline`**. Tema-scriptet skal køre før første paint og
   er derfor inline — `build_rune.py` beregner dets sha256 og stempler hashen ind i
   CSP-headeren. Ingen `eval`, ingen eksterne kilder.
   Desuden: `nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`,
   `base-uri 'none'`, restriktiv `Permissions-Policy`.
6. **Vedvarende rate-limit i databasen** (ikke in-memory som i Bogreolen) på login
   og på nøgle-brug — så en panel-genstart ikke nulstiller en igangværende angrebs-tælling.
7. **Audit-tabel** + `events:`-blok i runen, så fejllogin ruller op i panelets
   sikkerhedshistorik pr. IP.
8. `Content-Type: application/json` kræves på POST/DELETE (CSRF-barriere oven på
   `SameSite=Lax`). Body-loft, feltlængde-loft, whitelisting server-side.
9. **iCal-feedet slår op på et udtryks-indeks** og læser aldrig hele datasættet —
   kalender-apps poller hvert kvarter (RUNE-ERFARINGER §4, Kokkeris dyre lektie).
10. Passkeys **må aldrig erstatte kodeordet**: panelet tilgås på `IP:port` over http,
    hvor WebAuthn ikke findes. Kodeordslogin skal altid virke.
11. **OAuth 2.1 til claude.ai's connectors** (`app/oauth.js`, se `docs/OAUTH.md`).
    Valgene bag den:
    - Access-tokens får **ikke deres egen tabel**. De lægges i `tokens` med et
      `client_id` og et `expires_at`, så de valideres af `findToken` ad præcis
      samme vej som en håndlavet nøgle. Én validering, ét sted at tilbagekalde.
    - **Roterende refresh** og 8 timers levetid på access-tokenet. Koden er
      engangsbrug, lever ét minut og er bundet til både klient og redirect.
    - **PKCE med S256 er obligatorisk** — `plain` er ikke en beskyttelse.
      `redirect_uri` matches nøjagtigt; kun https udefra, `localhost` undtaget.
    - **Samtykkesiden har ingen JavaScript** (CSP'en tillader ikke inline
      scripts uden hash) og bærer et session-bundet bevis, fordi den er appens
      eneste cookie-godkendte rute uden en JSON-krop.
    - En connector kan **ikke administrere sig selv**: kodeordsskift, nøgler og
      tilbagekaldelse af forbindelser kræver stadig `requireUser()`.

## 6 · Handoverens åbne spørgsmål (§11) — mine svar

**Hvor meget dansk dato-sprog?** Se §3. Bevidst lille start, udvides efter brug.
Uforståelig dato blokerer aldrig en fangst.

**Note til flere projekter?** Ét projekt. Andreas' egen hældning, og det holder
datamodellen og projektvisningen enkel.

**Dobbelt-fuldførelse samme dag?** Løst strukturelt frem for med en advarsel:
en forekomst kan kun fuldføres én gang (fuldførelse er bundet til forekomstens id),
og den **nye** forekomst er skjult indtil sin forfaldsdato. Ligger den i fremtiden,
kan den slet ikke rammes ved et uheld. Dertil et 10-sekunders fortryd i toasten,
som ruller både fuldførelsen og den nye forekomst tilbage.

**Hvad sker der med et droppet projekts opgaver?** Åbne opgaver får status
`Droppet` med samme tidsstempel og et `droppet_med_projekt`-flag — så de kan
rulles tilbage samlet, hvis projektet genåbnes. Allerede udførte opgaver røres ikke
(logbogen skal blive ved med at være sand). Noter beholdes urørt; de er reference,
ikke forpligtelse.

## 6b · Totrinsbekræftelse og QR (v56)

Passkeys er stærkere, hvor de virker — de kan ikke phishes. Men §10 slår fast,
at **kodeordet altid skal virke**, fordi panelet nås på `IP:port` over http,
hvor WebAuthn ikke findes. Passkeyen er derfor et *alternativ*, ikke et ekstra
lag: har nogen kodeordet, er de inde. TOTP lukker netop dét hul.

- **Slået fra som standard.** §5.12 gælder: en frisk installation begynder
  ikke at kræve noget, ingen har bedt om.
- **Det slås først til, når en kode er set.** Ellers kunne man låse sig selv
  ude ved at lukke fanen midt i opsætningen — der er ingen supportafdeling.
- **Ti nødudgangskoder**, hashet som kodeord. Uden dem er en mistet telefon
  det samme som en mistet konto.
- **Den samme kode kan ikke bruges to gange.** Vinduet er 30 sekunder; uden
  spærren kunne en opsnappet kode genbruges inden for det halve minut.
- **Kun kodeordet kan slå den fra.** En åben session er ikke nok — en ulåst
  skærm skal ikke kunne fjerne låget med ét klik.

### Det, QR-koden lærte os om at teste sin egen kode

QR-encoderen er håndskrevet (ingen pakker, ingen CDN — hemmeligheden skal ikke
forbi et fremmed domæne for at blive tegnet). Undervejs var den **ulæselig for
enhver scanner**, mens alle mine tests var grønne:

- Reed-Solomon passede mod standardens generator-polynomier.
- Strukturen var korrekt — finder-mønstre, timing, alignment.
- Og min egen **afkoder læste koden tilbage** til den præcise adresse.

Fejlen var, at format-informationen stod i **omvendt bit-rækkefølge**. Min
afkoder læste forkert på nøjagtig samme måde, som koderen skrev, så de var
enige om noget forkert.

**En test, hvor du selv har skrevet begge sider, kan bekræfte at du er
konsekvent — aldrig at du har ret.** Fejlen blev fundet ved at lade macOS
generere en reference med samme data: funktionsmønstrene var identiske, men
niveaubitsene gav `3/2/0/2` mod standardens `1/0/3/2`.

`tests/hjaelp/qrlaes.swift` er derfor en del af suiten: macOS' egen afkoder
læser fem koder fra version 1 til 10. Findes `swift` ikke, **springes testen
over med en besked** — en test, der stiltiende ikke kører, er værre end ingen.

## 6c · Kommandobaren, der bliver stående (v57)

Feltet er husets eneste vej til at fange, finde og navigere. At skulle scrolle
op for at nå det er en afgift på hver eneste af de tre ting, så baren klistrer
nu i toppen (`position: sticky`).

**Hele baren, ikke kun feltet.** Sticky binder et element til sin *forælders*
kasse. Havde jeg gjort `.omni-card` sticky, ville den klistre indtil `.topbar`s
bund passerede skærmens top — og så forsvinde alligevel. Prisen er, at
sync-knappen og tælleren følger med op; til gengæld er de netop de to ting, man
vil kunne se uden at scrolle.

**Luften over feltet har ét sted at bo.** Den kom fra `.main`s `padding-top`,
og den padding ligger ikke længere over baren, når den klistrer. Baren bærer
den derfor selv og trækker sig tilbage på plads med samme tal
(`padding-top: 22px; margin-top: -22px`). Ét tal at rette, ikke to i trit.
På mobil er tallet 64 px, fordi hamburgeren ligger `fixed` i de øverste 54 px —
uden den stribe klistrer feltet ind under den.

**En blød overgang i stedet for en kant.** `::after` med en gradient fra `--bg`
til gennemsigtig lader indholdet tone ud under baren. Den er usynlig, når der
ikke er scrollet — dér er det bg over bg — så der er ingen tilstand at holde
styr på. `pointer-events: none`, ellers spiser striben klik på den øverste
opgave.

### Den folder sig sammen, og det er hele forskellen (v58)

En bjælke, der bare klæber, tager en femtedel af en telefonskærm med sig ned
gennem hele listen. Så snart der er rullet, folder alt andet end selve feltet
sig sammen — tælleren og legenden læser man én gang, feltet vil man kunne nå
hele tiden. Mobil går fra 21 % til 9 % af skærmen, desktop fra 17 % til 10 %.

Porteret fra Sagus F20, som løste det samme ønske to dage før. To ting er
gjort anderledes: på mobil rykker feltet til side, så **hamburgeren får sin egen
plads** i stedet for at lande oven på søgeikonet, og overgangen nedad er den
gradient, v57 allerede havde, i stedet for en skygge.

`body.rullet` sættes af en observer på **vagtposten** (`.rulvagt`, 1 px lige
over bjælken), ikke på bjælken selv: en observer på noget, der ER sticky,
udløser aldrig — det forlader jo aldrig skærmen. Vagten står FØR bjælken, så
sammenfoldningen ikke kan bringe den i syne igen og sætte klassen i et blink
frem og tilbage.

**Ankrene måtte med.** `#pageHost h2` havde `scroll-margin-top: 24px` fra
dengang der ikke stod noget over indholdet. Klikker man på en overskrift i
sideoversigten, ruller browseren den til toppen — og så lå den bag feltet.
Sagu fandt og rettede præcis det samme.

**Ikke verificeret i panelet:** IntersectionObserver fyrer slet ikke i
preview-browseren — en kontrolprøve på et element, der helt sikkert var
synligt, fyrede også nul gange, så det er panelet, der ikke komponerer frames.
CSS-siden er målt med klassen sat i hånden; selve omskiftningen hviler på, at
mønsteret er kopieret uændret fra Sagu, hvor det virker.

### Hvem der scroller, er ikke det samme på de to bredder

Det, der kostede tid: min første måling sagde, at siden slet ikke scrollede.
`window.scrollTo(0, 1200)` efterlod `window.scrollY` på 0.

Under 900 px gør `html, body { overflow-x: hidden }` — nettet mod vandret
scroll fra lange ord — sammen med `height: 100%` tilsammen **body** til en
scroll-boks. Så er det `document.body.scrollTop`, der flytter siden, og
`window.scrollTo()` gør ingenting. På desktop scroller dokumentet som normalt.

Baren klistrer korrekt begge steder, fordi body's scrollport *er* skærmen. Men
den, der måler med `window.scrollY`, får at vide, at intet virker — og retter
så på noget, der ikke fejler. Det står nu i kommentaren over reglen.

Det gælder i øvrigt alt andet, der vil vide, hvor langt siden er scrollet:
pull-to-refresh, uendelig liste, »tilbage til toppen«. Spørg efter
scroll-containeren i stedet for at gå ud fra vinduet.

## 6d · Noten hører til i Sagu — også fra knappen (v58)

Reglen fra 21-08-2026 er, at er der koblet en note-app på, hører noterne
DERTIL. `*` i fangstfeltet rettede sig efter den; kommentaren i koden sagde
ligefrem »det er kun VEJEN IND, der lukkes«.

Men **»Make it a note« var også en vej ind**, og den blev ikke lukket. Knappen
hang på `notesEnabled`, som intet har med Sagu at gøre, så den lavede stille en
lokal doda-note ved siden af Sagu — netop den opsplitning, reglen skulle undgå.
Andreas fandt det ved at spørge, hvad knappen egentlig gjorde.

**Opgaven slettes.** Den er ikke længere en opgave; bliver den stående, har man
to ting at holde styr på i stedet for én. Det er `*`, der er undtagelsen: dér
er noten det nye, og opgaven er noget, man også ville have.

### Rækkefølgen er hele sikkerheden

Noten oprettes **først**, og opgaven slettes kun, hvis det lykkedes. Omvendt
ville en Sagu, der er nede, koste både opgaven og teksten i samme kald.

Fejler sletningen derimod, er noten allerede oprettet. Beskeden siger det
(»Note created in Sagu, but the task is still here«) i stedet for bare at melde
fejlen — ellers ser det ud, som om intet skete, og så trykker man igen og får
noten to gange.

**Intet `backUrl`.** `*` linker noten tilbage til sin opgave, men her slettes
opgaven; et link tilbage ville pege på noget, der ikke findes.

### Brødteksten kunne slet ikke sendes med

`opretNote` byggede kroppen selv — `# titel` plus et eventuelt tilbagelink — og
tog ingen tekst imod. En mail på tyve linjer ville altså blive til en tom note,
netop som opgaven med hele teksten blev slettet.

Kroppen sættes nu sammen af dele, og fordi det er let at få en ekstra tom linje
ind i en sådan omskrivning, låser en test **alle tre gamle former** fast: kun
titel, titel + tilbagelink, og begge dele. Uden den ville hver eneste note, `*`
opretter, kunne ændre sig, uden at noget klagede.

Grænsen er `GRAENSER.note`, den samme som feltet, teksten kommer fra. En
kortere grænse her ville klippe den tavst midt over.

### Vedhæftninger kan ikke følge med

En Sagu-note er tekst. Har opgaven filer, siger bekræftelsen **hvor mange**, der
ryger med — det skal stå før, ikke opdages bagefter, når sletningen ikke kan
fortrydes.

## 6e · Timer og minutter i `!` (v59)

»Doda forstår ikke `om 3 timer` eller `in 3 hours`« (Andreas, 24-08-2026).
Formen fandtes for dage, uger, måneder og år; timer og minutter manglede, og en
frase, parseren ikke kan læse, bliver **tavst** til ingenting.

To ting gør den anderledes end alle de andre former, og begge er med vilje:

**Den sætter også et klokkeslæt.** En opgave »om 3 timer« uden tidspunkt er
ingenting. Alle andre former lader `tid` være `null`, hvis brugeren ikke selv
skrev et.

**Den regnes i absolut tid.** Resten af filen regner på (år, måned, dag) — netop
så `om 3 dage` er tre *kalenderdage* hen over et sommertidsskifte, og et døgn
ikke bliver 23 eller 25 timer (§4). For timer er kravet det modsatte: `om 2
timer` er to *faktiske* timer. Natten til 25. oktober 2026 stilles uret fra 03
tilbage til 02, så 01:30 + 2 timer er 02:30 — ikke 03:30. Derfor må den form
**ikke** gå gennem `plusDage()`.

### Den fejl, der var let at lave

At regne klokkeslættet ud og lade datoen stå på i dag. Så ville `om 3 timer`
kl. 23 forfalde kl. 02 — fjorten timer *før* man skrev det. Datoen tages fra
det samme beregnede tidspunkt som klokkeslættet, og en test dækker midnat,
månedsskifte og årsskifte. Testen er set fejle med netop den fejl indbygget.

### Ingen konflikt med klokkeslæt-tolkningen

`findKlokkeslaet()` kører først og kunne have ædt tallet i »om 3 timer«. Det
gør den ikke: et bart tal kræver `at`/`kl` foran eller et kolon (§v49), så
`3` i »om 3 timer« er urørt. Det er en af de gange, hvor en stram regel fra før
betaler sig bagefter.

Skriver brugeren selv et klokkeslæt — »om 2 timer kl 15« — vinder det. Frasen
er modstridende, og dét, der står med rene ord, er det sikreste gæt; det er
også sådan alle de andre former opfører sig.

## 6f · Notes-skærmen, når noterne ligger i Sagu (v60)

Siden v44 laver `*` noten i Sagu, og siden v58 gør knappen det samme. Notes-skærmen
blev aldrig fulgt med: den viste kun dodas egne rækker med `kind = 'note'` og sagde
»No notes yet«, mens noterne fandtes — bare et andet sted (Andreas, 24-08-2026).

### Hvilke noter hører til her

**Dem, der er linket fra en opgave eller et projekt i doda.** Ikke alt i Sagu.
Skærmen skal svare på »hvad har jeg liggende derovre, som hører til det her«, ikke
være en dårligere kopi af Sagus egen forside — den er altid ét klik væk, og linket
i afsnittets højre side fører derhen.

Reglen for, hvad der ER en Sagu-adresse, står ét sted (`app/sagu.js`). Serveren
henter alt med et `link_url` og filtrerer med **den samme funktion** som klienten.
En `LIKE '%#note-%'` i SQL ville være en anden regel ved siden af, og to regler for
det samme driver fra hinanden, uden at nogen opdager det.

### Listen spørger ikke Sagu

Titlerne tages fra `link_title`, der allerede står i dodas base. Skærmen tegnes
derfor uden et eneste kald udad — også offline, og når Sagu er nede. Er en note
døbt om, retter `friskLinkTitel` det, når den åbnes; det er ikke listens opgave.

Og fejler kaldet til `/sagu/linked` alligevel, tegnes siden som før. **En
bekvemmelighed må ikke kunne vælte den side, den står på.**

Er Sagu ikke forbundet, svarer endepunktet med en tom liste og status 200 — ikke
400. Skærmen spørger kun, når den tror, Sagu er koblet på; tror den forkert, ville
en 400 stå som en rød fejl på en side, hvor afsnittet slet ikke skulle vises.

### Tre tilstande, ikke to

Skærmen havde »tom« og »har noter«. Nu er der tre: kun Sagu-noter, kun doda-noter,
eller begge. Den tomme tilstand må kun vises, når **begge** er tomme — ellers siger
siden »No notes yet« oven over en liste med noter.

### Testen, der slukkede lyset for de næste

Den nye test frakoblede Sagu for at prøve den sti og efterlod det slukket: otte
efterfølgende tests faldt. Værre var oprydningen — den brugte en nøgle, der ikke
fandtes, så genforbindelsen blev afvist **tavst**, og alt så stadig forkert ud.

Oprydningen ligger nu i `finally` **med en assertion på, at den lykkedes**. Deler
tests én server og kører i rækkefølge, ligner fejlen ellers en fejl i dét, der
køres bagefter — ikke i den test, der slukkede lyset.

## 6g · Da Notes-skærmen ikke blev tegnet (v61)

v60 gik i drift med en skærm, der kastede `ReferenceError`, hver gang den blev
åbnet. Man trykkede på **Notes**, og der skete ingenting — på både telefon og
Mac. Erstatningen, der indførte Sagu-afsnittet, slugte linjen `const hoved = …`,
mens tre `${hoved}` blev stående.

### Hvorfor intet fangede det

- `node --check` ser ingenting: det **er** gyldig syntaks.
- De 263 tests ser ingenting: de prøver serveren og parseren.
- doda har **ingen frontend-tests**, fordi `app.js` kræver en browser.

Et forsøg på at køre `app.js` i `node:vm` med en stub-browser hang på de
gensidige stubs og blev opgivet — det er større end den fejl, det skulle fange.

### Vagten i stedet (`tests/frontend.test.mjs`)

Grov med vilje: den leder efter navne, der bruges i en `${…}` og **ikke
optræder ét eneste andet sted i filen**. Et navn, der hverken er deklareret,
importeret eller parameter, kan ikke slås op — så siden kaster, når den tegnes.

Standard-JS filtreres af `globalThis` selv, så kun de browser-globale skal
holdes i en liste, og den bliver ikke lang. Der er en test af, at mønsteret
faktisk kan blive rødt: en grøn test, der ikke **kan** fejle, beviser ingenting
(§6b). Fejlen blev genskabt, og vagten fandt den.

Den fanger ikke alt — `${a.b}`-fejl og forkerte værdier slipper igennem. Den
fanger dét, der skete, og koster ingenting.

### Det, der ellers kom for dagen

Jagten gik først på iOS og eksterne links, og det var forkert. Men undervejs
dukkede to ægte fejl op med samme rod som §6c: **`window.scrollY` er altid 0
under mobilgrænsen**, fordi body er scroll-boksen.

- **Træk-for-at-genindlæse** troede, ethvert træk kom fra toppen. Vagten
  »kun fra toppen« holdt aldrig på en telefon, så et træk nedad midt i en lang
  liste genindlæste appen.
- **`window.scrollTo(0, 0)` ved sideskift** gjorde slet ingenting, så man
  landede midt i den nye side.

Begge går nu gennem `rulletNed()` og `tilToppen()` i `p1_core.js`, som læser og
sætter alle tre (`window`, `body`, `documentElement`). Det er billigere end at
gætte rigtigt om, hvem der scroller.

**Lærestykket:** §6c skrev, at »alt, der vil vide, hvor langt siden er scrollet
— pull-to-refresh, uendelig liste, op til toppen — skal spørge efter
scroll-containeren«. Det blev skrevet ned og ikke gjort. En erkendelse, der
kun bliver til en kommentar, er ikke en rettelse.

### Eksterne links i standalone

Ikke årsagen til fejlen, men taget med: iOS åbner ikke `target="_blank"` fra en
PWA på hjemmeskærmen — linket ser rigtigt ud, og der sker ingenting. Én
delegeret lytter frem for en handler pr. link, så et link tilføjet i morgen
virker uden at nogen husker at binde det. `href` og `target` bliver stående;
lytteren rører kun sagen i standalone, og kun for http(s), så `mailto:` går sin
egen vej. Verificeret: i en almindelig browser blander den sig **ikke**.

**Kaldet må ikke have `noopener`** (16-12-2026). `window.open` returnerer så altid
`null`, også når vinduet åbnede, og udvejen »gå derhen i appen« kørte hver gang:
YouTube åbnede både i et nyt vindue og inde i doda. Nu åbnes uden, og `opener`
sættes til `null` bagefter.

## 6h · Note-oversigten viser kun det levende (v62)

»I note oversigten skal den kun vise sagu noter på aktive opgaver og projekter«
(Andreas, 25-08-2026). Med 21 fuldførte opgaver druknede de få, der stadig var
i gang.

**Grænsen er `done`/`dropped`, ikke `active`.** `someday` bliver stående:
parkeret er ikke det samme som afsluttet, og en note på noget, man har lagt til
side, er stadig noget, man har liggende. Det gælder både opgaver og projekter —
selv om et projekt bogstaveligt har en status, der hedder `active`, ville den
snævre læsning skjule de parkerede projekters noter uden grund.

**Filtreret på serveren**, i samme forespørgsel — ikke i klienten. Der er ingen
grund til at sende rækker over ledningen, som skærmen alligevel kasserer.

Noterne bliver liggende i Sagu, og en afsluttet opgave kan stadig åbnes fra
Logbook med sit link. Det er **kun oversigten**, der holdes ren; intet slettes,
og intet bliver utilgængeligt.

### Den tomme tekst måtte følge med

Den sagde »No notes from doda yet«. Med filteret på ville det være løgn for
den, der netop har afsluttet det hele: der **er** noter, de hænger bare på
færdige opgaver. Nu siger den »Nothing here right now — this shows notes on
tasks and projects that are still open«.

Samme mønster som §6d og §6f: **ændrer man hvad en liste indeholder, ændrer man
også hvad dens tomme tilstand betyder.** En tekst, der lover noget, koden ikke
længere mener, er en fejl — den er bare tavs.

## 6i · Én bredde for hele spalten (v63)

»Indholdsfelterne skifter i bredde — de skal følge søgefeltet, uanset om der er
noget indhold« (Andreas, 25-08-2026). Det lød som en smagssag og var en fejl.

**`#pageHost` havde ingen bredde.** `.main` er en flex-kolonne med
`align-items: center`, så et barn uden `width` bliver shrink-to-fit. En side med
korte titler blev smal, en med lange bred — spalten skiftede bredde, hver gang
man gik fra menupunkt til menupunkt. Sagu ramte det samme (deres kommentar
henviser til tovo F0), så det er tredje gang i huset.

Kuren er **både** `width: 100%` og `max-width`: uden den første har max-width
ingen bredde at fylde ud.

### Tre tal, ingen holdt i trit

- statuslinjens bjælke: 940
- søgefeltet: 820
- siden: 760
- gennemgangs-notitsen: 760

Derfor fløj hverken venstre eller højre kant. Nu er der ét token, `--spalte`,
og de fire steder peger på det. **Fire tal, der skal holdes i trit, er tre for
mange** — det er samme grund til, at `HEMMELIGE_SETTINGS` og reglen for
Sagu-adresser hver bor ét sted.

Valget faldt på feltets 820, ikke sidens 760, fordi ønsket var, at indholdet
følger feltet. Prisen er 60 px længere tekstlinjer; den anden vej ville koste
et smallere felt. Ét tal at ændre, hvis vurderingen laver om.

`.focuspage` beholder sine 620: dér er det smalle med vilje.

### Målt, ikke antaget

Ved 1440 px ligger bjælke, felt, `#pageHost` og side alle på venstre 442,
højre 1262. Kort indhold blev derefter byttet ud med tyve lange titler i samme
side, og bredden rørte sig ikke — det er dét, sagen handlede om, så det er dét,
der skulle måles. På mobil flugter de også, uden vandret scroll.

## 6j · 16 px på felter, og to udgange fra et note-kort (v64)

»Teksten kan ikke læses i venstre side, når man står på projekter« (Andreas,
25-08-2026, med et skærmbillede).

### Det lignede et layoutbrud og var det ikke

Jeg forsøgte at genskabe det med lange API-nøgler, `<code>`, `<pre>` og et
kommentarfelt — alt brød pænt, og `.page` blev aldrig bredere end skærmen.
Sporet lå i billedet: **teksten var forstørret.**

`.input` havde ingen `font-size` og arvede body's **15 px**. iOS zoomer ind, så
snart et felt med skrift under 16 px får fokus, og så står siden forskudt med
venstre kant uden for skærmen. Teksten var der hele tiden; den lå uden for det,
telefonen havde zoomet ind på.

`.omni-input` fik sine 16 px af præcis den grund (§4). Alle de andre felter —
kommentaren til en Sagu-note, titel, beskrivelse, Settings — blev glemt. **En
regel, der kun blev anvendt ét sted**, for fjerde gang på fire dage (§6d, §6f,
§6g, §6i).

16 px er ikke en smagssag her. Det er grænsen, Safari måler på.

### Sidelæren: hvad et skærmbillede fortæller

To gange på to dage har billedet afgjort sagen på et sekund, hvor koden ikke
kunne: i §6g stod menupunktet markeret over det forrige indhold, og her var
skriften for stor. **Spørg efter et skærmbillede, før du begynder at gætte på
årsager** — »virker ikke« dækker over vidt forskellige fejl.

### To udgange fra kortet

Et Sagu-kort i note-oversigten var ét link til Sagu. Der var ingen vej tilbage
til den opgave eller det projekt, noten hører til — man skulle lede den op i en
anden liste.

Nu er kortet en `div` med to elementer: titlen (`<a>` til noten i Sagu) og en
linje under (`<button>` til tingen her). **Ikke** et anker inden i et anker —
det er ugyldigt — og ikke en usynlig knap oven på et link, som er en fælde for
både tastatur og skærmlæser.

Bindingen kaldes ved **alle tre udgange** af `sideNoter()` (tom, kun Sagu,
begge). En binding, der kun står ét sted, giver knapper, der ser rigtige ud og
ikke gør noget — det var netop dét, der ramte »Recent« og »Favourites« i Sagu.

## 6k · Afsluttede opgaver i et projekt (v65)

Rækkefølgen i et projekt er `seq` — den brugeren selv har trukket på plads — og
ikke status. En opgave, der blev lavet først og fuldført i sidste uge, lå derfor
**øverst** i listen over det, der stadig skal gøres (Andreas, 25-08-2026, med et
skærmbillede af netop dét).

**De bliver, men for sig.** Det, der er lavet, er projektets historie, og den
skal kunne ses uden at lede i Logbook. Derfor et eget **Done**-afsnit,
**udfoldet som standard**, og Tasks-tælleren tæller kun det åbne arbejde — det
er dét tal, man handler på.

**Foldningen huskes for ALLE projekter**, ikke ét ad gangen. Det er en vane
(»jeg vil se historik« / »jeg vil se arbejde«), ikke en egenskab ved det
enkelte projekt. Gemt i `localStorage` som temaet og sidebaren: det er en vane
ved denne skærm, ikke noget, der skal følge med til telefonen.

**Folden tegner ikke siden om.** En gentegning ville koste et kald til serveren
og sende fokus til toppen — for noget, der allerede er hentet.

### Vinklen, der ikke ville dreje

Jeg troede først, `<svg>` ikke kunne transformeres, og byggede en
`<span>`-wrapper udenom med en kommentar, der forklarede den teori.

Teorien var forkert. `h2.group` sætter `display: flex`, men reglen gælder kun
`h2` — knappen er en `button`, så svg'et var **`display: inline`**, og et
inline-element kan ikke transformeres. Heller ikke med `transform` sat inline
direkte på elementet: den beregnede værdi bliver identitetsmatricen, tavst.

Wrapperen blev rullet tilbage, og den rigtige forklaring står nu i CSS'en. **En
forkert kommentar er værre end ingen** — den næste ville lede efter et
SVG-problem, der ikke findes.

**Hvorfor det tog tid:** preview-panelet komponerer ikke frames, så en
`transition` bliver aldrig færdig, og målingen så ud, som om intet skete. Samme
grænse ramte IntersectionObserver i §6c. **Mål med `transition: none`**, når
det er slutstillingen og ikke animationen, der skal efterprøves.

## 6l · Markdown, der faktisk renderer noten (v66)

»Når doda viser Sagu-noter, burde den vise dem renderet og ikke i den rene
markdown — fx checkfelter« og »og at billede vises« (Andreas, 25-08-2026).

Rendereren var skrevet til dodas EGNE noter, som er korte. En note fra en
note-app ser anderledes ud, og tre ting brød:

- **Overskrifter krævede at stå alene i deres blok** (`linjer.length === 1`).
  `## API key til iphone` med nøglen på næste linje — den normale måde at
  skrive sådan en liste på — blev derfor ét afsnit med rå `##`.
- **Lister brugte `every()`**, så ét billede midt i en liste gjorde hele
  blokken til rå tekst.
- **Afkrydsninger fandtes ikke**, og et billede blev til et link med et løst
  udråbstegn foran, fordi `linkify` matcher `[navn](adresse)` — som står inde i
  `![navn](adresse)`.

### Billederne hentes gennem doda

Sagus billeder ligger bag dens nøgle og skrives i noten som `sagu:<id>`.
Serveren proxier dem, som den allerede proxier søgning og kommentarer; nøglen
bliver på serveren, og klienten ser kun `?id=`.

**Kun billed-mimetyper slipper igennem, og det er ikke en smagssag.** Doda
serverer svaret fra sin EGEN oprindelse, så kom en `text/html` igennem, kunne
en fremmed note køre script i dodas navn — med dodas cookie. Mimetypen prøves
på vej ud, og id'et skal være 32 hex, ellers når kaldet aldrig Sagu. Begge dele
har tests.

**Adresser ude i verden hentes ikke.** Et `![x](https://fremmed.dk/pixel.png)`
ville sende brugerens IP til et fremmed websted, blot fordi noten nævnte det.
De vises som en mærkat; noten selv er ét klik væk.

**Felterne er deaktiverede.** Noten hører til i Sagu; doda kigger med. Et felt,
man kan klikke på, uden at det bliver gemt, er værre end et, man ikke kan
klikke på — man ville tro, det var afkrydset. Samme regel som at
Sagu-kommentarer kun kan læses (§v19).

### Rendereren flyttede til `app/shared/`

Den tegner **fremmed** tekst, og med flere blokformer bliver den et sted, hvor
fejl — også sikkerhedsfejl — kan gemme sig. En frontend-fil kan ikke køres i
Node, så den havde ingen tests.

`esc` og `linkify` **injiceres** i stedet for at blive kopieret ind: samme
modulgrænse som `oauth.js` og `mcp.js`. To steder, der escaper hver for sig,
driver fra hinanden.

### En test, der ikke kunne skelne et tag fra teksten om et tag

Første udgave af sikkerhedstesten ledte efter `onerror=` i hele svaret og faldt
over `&lt;img src=x onerror=alert(1)&gt;` — som er præcis dét, escapen skal
lave: harmløs tekst.

Den prøver nu alle tags i svaret mod en **hvidliste**. En prøve, der ikke kan
skelne et tag fra teksten om et tag, siger intet om sikkerheden — den fejler
enten falsk eller består falsk.

## 6m · Et felt, der kan sættes uden at kunne læses (v67)

»Der mangler add details til en recurring task« (Andreas, 25-08-2026).

Det så ud som en ny funktion og var en halv en, der allerede lå der:

- `recurrences.template` har altid rummet en `note`.
- `opretForekomst()` har altid givet den videre til hver ny opgave.
- `POST /recurrences/:id` har altid taget imod `body.note`.

Kun vejen **ud** manglede: `hentGentagelser()` sendte `title`, `project_id` og
`contexts`, men ikke `note`. Ruden kunne derfor hverken vise eller rette den, og
der var ingen vej til at skrive noget.

Kommentaren lige ved siden af beskriver **præcis samme fejl for kontekster**:
»kunne sættes gennem API'et, men blev aldrig sendt UD igen«. Samme sted, to
gange.

**Et felt, der kan sættes uden at kunne læses, er usynligt for den, der bruger
det** — og det ser ud som en manglende funktion, ikke som en fejl. Når et felt
tilføjes til en skabelon, hører det med at sende det retur i samme ombæring.

Testen dækker også, at beskrivelsen kan **ryddes** igen: `if (body.note)` i
stedet for `typeof body.note === 'string'` ville have gjort det umuligt at
fjerne en, man havde skrevet. Den blev set fejle med vejen ud fjernet.

## 6n · Browserens egne dele følger `color-scheme` (v67)

Afkrydsningsfelter, rullebjælker og `select` tegnes af browseren efter
`color-scheme` — ikke efter vores farvevariabler. `index.html` siger
`content="light dark"`, altså »vi kan begge«, og så følger de **systemets**
valg.

Men doda har sit eget tema. Stod Mac'en i mørkt og doda i lyst, blev
afkrydsningerne i en Sagu-note kulsorte på en lys side.

`color-scheme` sættes nu de **samme tre steder**, hvor farverne sættes:
grundtilstanden (`light`), `[data-theme="dark"]`, og systemets mørke når intet
er valgt. Så er der kun ét sted at holde styr på, hvornår doda er mørk.

Målt med systemet i mørkt: doda lyst → `light`, auto → `dark`, mørkt → `dark`.
Rettelsen gælder også kontekstvælgeren, fokus-listen og rullebjælkerne, som
havde samme fejl uden at nogen havde nævnt det.

## 6o · Sagu-ruden kan foldes sammen (v68)

En note fra Sagu kan være lang, og på en projektside står den **over**
opgaverne. Med Andreas' egen Doda-note lå den øverste opgave 2321 px nede —
langt under skærmkanten. Foldet sammen står den 488 px nede.

Overskriften **In Sagu** er knappen, med samme `.foldknap` som Done-afsnittet
(§6k). **Udfoldet som standard:** noten er dét, man kom for. Valget huskes i
`localStorage` for alle projekter — det er en vane, ikke en egenskab ved det
enkelte projekt, præcis som §6k.

**Kommentartælleren bliver stående, når den er foldet.** Ellers ville en foldet
rude ikke kunne skelnes fra ingen note, og man ville skulle folde ud for at
opdage, at der ikke var noget nyt.

**Kommentarerne og skrivefeltet følger med ind i folden.** De hører til noten,
og det ville være mærkeligt at kunne skrive en kommentar til noget, der er
foldet væk.

**Folden tegner ikke ruden om.** En gentegning ville hente noten og
kommentarerne fra Sagu igen — to servere rundt — for noget, der allerede står
på skærmen.

Målt med `transition: none` (§6k): panelet komponerer ikke frames, så en
animation bliver aldrig færdig, og en måling midt i den ser ud, som om intet
sker.

## 6p · En tæller skal vise dét, listen viser (v69)

»Den må gerne vise hvor mange opgaver der er under hvert punkt, som den gør med
Inbox« (Andreas, 25-08-2026). Tallene lå der allerede — `GROUP BY status` — så
det så ud som en visning. Det var det ikke.

Optællingen var **næsten** rigtig, og derfor svær at opdage:

- **Inbox** viser også `queued` (en opgave kan have fået den status), men
  tælleren talte kun `inbox`.
- **Waiting** og **Someday** hentes uden `hideDeferred` og viser altså også
  udskudte; tælleren filtrerede dem fra.

Med kun Inbox synligt ramte det sjældent nok til at overleve. Med tal på alle
punkter ville det have stået og løjet ved siden af hver liste.

Hvert tal spejler nu præcis det kald, listen selv laver, og **testen prøver
tallet mod listen** — ikke mod et tal, jeg selv har regnet ud; det ville kun
bevise, at jeg er konsekvent (§6b).

`navAntal()` samler det ét sted. Udtrykket stod tre gange — sidebaren, den
foldede sidebar og bundlinjen på mobil — og et tal, der kun rettes to af
stederne, er værre end intet tal.

**Logbook og Review får ingen.** Et tal, der kun kan vokse, er ikke
information, og Review er ikke en liste.

## 6q · To måder at starte Logbook forfra (v69)

Andreas bad om at kunne »resette Logbook«. Det kan betyde at skjule eller at
slette, og den ene kan ikke fortrydes — så spørgsmålet blev stillet i stedet
for gættet. Svaret var **begge dele, som to knapper**.

**»Start Logbook over«** sætter et tidsstempel. Listen og tælleren begynder
derfra; intet slettes, alt bliver i eksporten, og en knap bringer det tilbage.
Grænsen læses ét sted (`logbookFra()`), fordi den bruges to — listen og
toplinjens tal. To udgaver af samme regel skrider fra hinanden (§6f).

**»Delete finished tasks«** sætter `deleted = 1` frem for at fjerne rækkerne:
synkroniseringen skal kunne fortælle andre enheder, at de er væk. Kun `done` og
`dropped`, uanset hvad kalderen sender — og der er en test på, at en åben og en
ventende opgave står urørte bagefter. To bekræftelser, netop fordi knappen står
ved siden af en, der *kan* fortrydes.

### Sekundet, der ikke kan deles

`completed_at` står i hele sekunder, så en opgave afsluttet i samme sekund som
nulstillingen kan ikke skelnes fra de gamle og ryger med. Testen flytter
tidsstemplet i stedet for at vente på uret: **det er grænsen, der prøves, ikke
klokken.**

### Og hvad der IKKE blev bygget

Jeg læste »skjul done opgaver i doda« som opgaverne selv og byggede en bredere
indstilling, der også fjernede Logbook fra menuen og Done-afsnittene fra
projekterne. Det var ikke ønsket — kun tallet i toplinjen skulle væk. Rullet
tilbage før udgivelse. **Et skærmbillede med en rød ramme om præcis dét, der
menes, afgør sagen hurtigere end endnu et gæt.**

## 6r · Raycast, med og uden Pro (v70)

»Kan du lave en integration til Raycast Pro?« — og bagefter: »kan det også
virke uden MCP?« (Andreas, 25-08-2026).

### Med Pro: der var ingenting at bygge

MCP er en Pro-funktion, og Raycast taler remote MCP over HTTP med både faste
headers og **dynamisk OAuth med PKCE** — præcis dét, doda allerede har fra
`claude.ai`-connectoren.

Det blev prøvet ende til ende mod en rigtig doda med Raycasts eget håndtryk:
`initialize` (2025-06-18), `tools/list` (11 værktøjer), `capture`,
`list_next_actions`, samt hele opdagelsesvejen — 401 med `WWW-Authenticate`,
`/.well-known/oauth-protected-resource/mcp` og registrering med `S256`.
`GET /mcp` svarer `405` med `Allow: POST`, som en server uden SSE-strøm skal.

**Det rigtige svar på »kan du bygge X« er nogle gange »det virker allerede«** —
men kun hvis man har prøvet det.

### Uden Pro: script-kommandoer, ikke en udvidelse

En Raycast-udvidelse er TypeScript, React, npm og en build. Det ville være det
eneste sted i doda med en værktøjskæde. **Script-kommandoer er bash og `curl`**
— i husets ånd, og de virker samme dag uden at nogen skal bygge noget.

Prisen er, at der ikke er en liste, man kan klikke i; man får tekst. Til at
fange og til at slå op er det nok, og har man Pro, er MCP der stadig.

### Tekst-vejen i API'et

`/next?format=text` fandtes fra iOS-genvejene. `/search`, `/items` og
`/capture` fik den samme, fordi **Raycast-scripts er ren `curl`** — der er
hverken `jq` eller `python3` at regne med på en frisk Mac.

Formateringen bor ét sted (`tekstListe()`); ellers ville de fire komme til at
se forskellige ud (§6f). Og `capture` svarer med hvad der blev **forstået** —
dato, kontekst, projekt — ikke bare »Added«: ellers opdages en tastefejl først
næste gang, appen åbnes.

### Nøglen i nøgleringen, ikke i mappen

Scriptene ligger et sted, man synkroniserer og sikkerhedskopierer. En nøgle med
`full`-scope hører ikke til dér i klar tekst, så `doda-setup.sh` lægger adresse
og nøgle i macOS' nøglering, og scriptene henter dem ved kørsel.

`_doda.sh` har med vilje **intet `@raycast`-hoved** — så viser Raycast den ikke
som en kommando.

### Testen, der ramte forbi

Første udgave kaldte `capture` med en **cookie** og fik `415`. Raycast bruger en
**nøgle**, og serveren er med vilje mere tilgivende der: en klient med ét
tekstfelt kan ikke bygge JSON (handover §5.10). **Prøv den vej, klienten
faktisk går** — ellers tester man en anden sti end den, brugeren rammer.

## 6s · En dato er en beslutning (v71)

»Sætter man en dato eller et tidspunkt, skal den automatisk lægge sig i Next
Actions, men skjule sig indtil datoen« (Andreas, 26-08-2026).

Det er en ændring af GTD-flowet, og den er rigtig: **har man skrevet `!fredag`,
har man allerede afklaret opgaven.** At lade den ligge i Inbox og vente på en
afklaring til er at bede om den samme beslutning to gange.

`defer_date` sættes til `due_date`, så den ikke fylder i Next Actions før sin
dag — den liste skal svare på »hvad kan jeg gøre NU«. Et klokkeslæt følger
samme regel: opgaven dukker op på **dagen**, ikke på slaget.

**Automatikken viger for et valg.** `>waiting !fredag` er et bevidst valg om at
vente, og et `~udskyd` er en bevidst dato. En automatik, der overskrev dem,
ville gøre markørerne ubrugelige netop dér, hvor de betyder mest — og fejlen
ville være tavs.

Ændringen brød `roundtrip`-testen, som forudsatte, at en opgave med dato lå i
Inbox. Den er rettet **og** udvidet, så den nu bærer den nye adfærd gennem
eksport og import.

## 6t · `>stadie` — og listen, der viser hvad man kan vælge (v71)

`SKAERM_STATUS` fandtes: fanger man fra Waiting For, lander opgaven dér. Det
hjalp ikke den, der fanger fra kommandobaren, fra en genvej eller fra Raycast.

`>` er valgt, fordi det **peger**: »læg den herhen«. Det kræver mellemrum
foran som de andre markører, så `> som pil` og `a>b` er urørte, og et ukendt
ord bliver stående med en advarsel i stedet for at forsvinde tavst.

**Forslagslisten er ikke pynt.** En markør, man skal huske fire ord til, bliver
ikke brugt. `>` genbruger mekanismen fra `#`, `@` og `:`, så filtrering, Tab og
tastaturnavigation følger med gratis. To ting måtte tilpasses:

- **Rækkefølgen.** Den almindelige sortering er alfabetisk og satte `inbox`
  først — den, man sjældnest skriver, fordi den er standarden. Stadierne står i
  menuens rækkefølge (`fast: true`), og kun det, der *begynder* med det
  skrevne, springer frem.
- **Ikonerne.** De fire ser ens ud som ord; ikonet er det, der forbinder dem
  med listerne i menuen.

## 6u · All Tasks, og tal kun hvor de betyder noget (v71)

**All Tasks** svarer på »hvad har jeg overhovedet?«, hvor de andre lister
svarer på »hvad nu?«. Derfor er **intet** filtreret fra — heller ikke det
udskudte, som Next Actions gemmer til sin dag. Det er netop dét, man leder
efter, når noget er blevet væk.

To grupper, fordi de læses forskelligt: det daterede er en kalender, resten er
en bunke. Står de i ét, ser den første uden dato ud, som om den hører til dagen
ovenover.

**Sorteringen sker i SQL** (`sort=due`), ikke i klienten: `LIMIT` klipper før,
så en liste sorteret bagefter ville mangle netop det, der skulle ligge forrest.

**Bundlinjen på mobil viser kun tal ved Next og Inbox.** Seks små ikoner med
hver sit badge blev til en række uden retning, og de fleste af dem tæller
noget, man alligevel går i sidebaren for at se på. Sidebaren viser dem alle.

## 6v · Tal kun dér, hvor de betyder noget (v72)

v69 satte tal ved næsten hvert punkt. Det var for meget, og det viste sig ved
brug: »de må gerne vise antallet inde på selve siden, men ikke ude i menuen«
(Andreas, 26-08-2026).

**Et badge i en menu er et krav om opmærksomhed.** Ved Next Actions, Inbox,
Waiting For og Someday er det rigtigt: tallet betyder »her ligger noget, du
skal tage stilling til«, og det går i nul, når du er færdig. Ved projekter,
kontekster, noter og gentagelser er tallet en **egenskab** — det ændrer sig
sjældent og kræver ingenting. Står de side om side, holder man op med at se
forskel, og så virker heller ikke de første.

**All Tasks flyttede ned under Review**, sammen med Logbook og gennemgangen.
Den svarer på »hvad har jeg overhovedet?«, ikke »hvad nu?«, og øverst i menuen
trak den blikket fra de to lister, man arbejder i. Den fik sit eget ikon: med
Logbooks ville de to stå ved siden af hinanden med samme billede.

**Antallet står på siden i stedet — og siger dér mere.** Badget ved Projects
talte kun de aktive; linjen på siden siger `3 active · 1 someday · 2 finished`.
Recurring viste ikke, hvor mange der var sat på pause. Tallet er svar på et
spørgsmål, man lige har stillet ved at klikke ind, og der er plads til at
svare ordentligt.

### Tællere, ingen henter, skal væk

`counts.repeat` og `counts.all` blev beregnet ved hvert opslag af `/state`, og
efter det her hentede ingen dem. To forespørgsler for noget, ingen viser.

Der er nu en test på, at `counts` indeholder **præcis** de tællere, der vises.
Et tal, der bliver beregnet uden at blive brugt, driver stille fra den liste,
det engang hørte til — og det var netop dét, der var galt i §6p.

`noteCount` blev derimod stående: Settings bruger den til at sige, hvor mange
noter man har, hvis man slår Notes fra. **Ryd op efter det, du fjernede — men
kig efter, hvem der ellers bruger det.**

## 6w · Da den klistrende bjælke fik siden til at flimre (v73)

»Scroller jeg ned i Next Actions, flimrer hele billedet, som om den går i hak«
(Andreas, 26-08-2026, på en side med fire opgaver).

### Loopet

Bjælken fra §6b vinder plads, når den folder sig sammen — og så bliver
**dokumentet kortere**. Er der mindre tilbage at rulle i end den højde,
bjælken gav slip på, klipper browseren rullepositionen til det, der er plads
til. Vagtposten kommer i syne, klassen ryger af, bjælken vokser, dokumentet
bliver længere, man kan rulle igen. Frem og tilbage, mange gange i sekundet.

Målt på præcis hans side: **0 px** tilbage at rulle i, mens bjælken gav
**60 px** slip. Betingelsen er `(dokument − skærm) < bjælkens krympning`.

### To tærskler i stedet for én

En `IntersectionObserver` på en vagtpost kan kun ét skifte. Der skal to til, og
**afstanden mellem dem skal være større end det, bjælken krymper** (60 px på
desktop, 93 px på mobil) — ellers kan browserens justering nå ned under den
nedre tærskel, og loopet er der igen. Folder ved 120, folder ud ved 8.

En rulle-lytter var utryg, da vagtposten blev valgt (§6b), fordi den skulle
vide, hvem der ruller. Det ved `rulletNed()` siden §6c.

### Og en anden fejl, som først målingen viste

Med to tærskler alene foldede bjælken sig **aldrig** på en kort side: der var
29 px at rulle i, og man kan ikke nå 120. Rettelsen fjernede flimmeret ved at
fjerne funktionen.

Derfor kræves der også **mindst 200 px rulleplads**. Er der mindre, er der
heller ingen plads at vinde — og så er det rigtige svar at lade bjælken stå.

**Lærestykket:** da den første rettelse var på plads, så tallene rigtige ud
(0 skift, ingen flimmer). Det var kun, fordi jeg målte *begge* tilfælde — kort
og lang side — at det viste sig, at den ene var blevet rigtig ved at gøre den
anden ubrugelig.

## 6x · Next Actions sorterer efter hastighed (v74)

»Vis de opgaver i toppen lige under dem, som er stjernemarkeret, når det
tidspunkt de er sat til nærmer sig« (Andreas, 26-08-2026).

Rækkefølgen inden for hver kontekstgruppe er nu:

1. **Stjernemarkerede** — også uden frist
2. **Det, klokken løber fra** — kronologisk
3. **Resten** — `seq`, altså den rækkefølge, brugeren selv har trukket på plads

### Der skulle ingen »nærmer sig«-grænse til

Det følger af §6s: en dateret opgave skjuler sig nu til sin egen dag, så **alt
med en dato i Next Actions er forfaldent i dag eller tidligere**. Kronologisk
rækkefølge *er* derfor »det mest presserende først«, og listen skifter af sig
selv, mens dagen går.

Det er bedre end en tærskel som »inden for to timer«: ingen kant, hvor en
opgave pludselig hopper, intet tal at vedligeholde, og ingen forskel på, om man
kigger klokken 8 eller 15.

**To regler, der er sat sammen, kan gøre den tredje overflødig.** Det er værd
at kigge efter, før man bygger en tærskel.

### Stjernen slår et tidspunkt

Den er den eneste markering, brugeren selv sætter for at sige »den her først«
(§v54). Lod et klokkeslæt den falde ned under noget andet, ville stjernen holde
op med at betyde noget. Der er en test på netop det.

Og `seq` sorterer **sidst**, ikke først: den manuelle rækkefølge gælder stadig
blandt dem, der ikke har et tidspunkt at rette sig efter.

### Testen opretter i modsat rækkefølge

Ellers beviser den kun, at listen ikke blev rodet rundt — ikke at den blev
sorteret.

## 6x3 · I dag før det forfaldne (v109)

»Altid stjernemarkeret, så opgaver sat til dagsdato, og efterfølgende det som er
ældst« (Andreas, 30-10-2026). Med én samlet liste (§6x2) lagde gamle opgaver fra
september sig ellers over det, der skal ske i dag.

`sort=urgent` er nu: **stjerne → i dag** (efter klokkeslæt) **→ forfaldent, ældst
først → uden dato** (`seq`). Dagens dato bindes som parameter i ORDER BY — det
er serverens `iDag()`, samme dag som `hideDeferred` bruger.

## 6x2 · Next Actions er én liste med flervalgsfilter (v108)

»Opdelt i context bliver den for lang. Jeg vil have én samlet liste, hvor jeg
stadig kan filtrere — og vælge flere contexts, fx Mail og huti på samme tid«
(Andreas, 30-10-2026).

- **Ingen grupper.** Rækkefølgen er §6x's `sort=urgent` for hele listen:
  stjerne → dato → `seq`. Klienten sorterer ikke om.
- **Filteret er flervalg** (`state.filterContexts`). Et element vises, hvis det
  har *bare én* af de valgte kontekster (ELLER). »All« rydder valget.
- **Filtreringen sker i klienten.** Listen hentes én gang uden `context=`, og et
  klik tegner bare om af state — ingen ventetid. `GET /items?context=` findes
  stadig til MCP og iOS-genveje.
- **Fangst arver kun en kontekst ved præcis ét valg.** Med to valgte er der
  ingen af dem, en ny opgave oplagt hører til.
- `gaaTil('next', { context })` (fra Contexts og `#` i paletten) vælger netop den ene.

## 6y · Faner i indstillingerne (v75)

Siden var vokset til **seksten afsnit** i én stribe. Opskriften står i
RUNE-ERFARINGER §9f — Sagu havde nøjagtig samme tal, og Andreas bad om, at det
bliver måden i alle runerne.

Dodas inddeling: **General · Account · Connections · Keys · Data**.

**Alt tegnes, ét vises** (`hidden`). Ikke af ryddelighed: `bindSettings()`
binder tredive elementer på deres `id`. Tegnede vi kun den åbne fane, fandtes
halvdelen ikke, og hver binding skulle laves om til noget, der kører igen ved
hvert faneskift — den slags omskrivning taber en knap undervejs, **uden at
noget fejler**.

De fire fælder fra §9f er fulgt: valget i `localStorage` (det hører til
maskinen, ikke kontoen), fald tilbage til første fane når en gemt ikke findes,
rækken ruller vandret frem for at ombryde, og understregningen tegnes altid
gennemsigtig, så rækken ikke hopper. Og der rulles til toppen ved skift.

### Sådan blev det efterprøvet

Opdelingen flytter blokke rundt i én stor skabelon, og en blok, der ryger ved
et uheld, ser ud som ingenting. Derfor blev kortene skåret ud **programmatisk**,
og delene sat sammen igen og sammenlignet med originalen, **før** noget blev
omordnet:

    assert hoved + ''.join(stykker) + hale == krop

Bagefter: 16 afsnit stadig til stede, 5 faner i DOM'en med 1 synlig, og hver
`getElementById` i `bindSettings()` har sit element i markup'en — altså også
dem i faner, der var **skjult ved tegningen**.

## 6z · To slags »væk« for en gentagelse (v75)

»Jeg mangler en slette-knap, så jeg kan slette den helt« (Andreas,
02-09-2026). Forskellen er den **åbne forekomst**:

- **Stop recurring** — vanen ophører, opgaven bliver stående som en almindelig.
  Man stopper en vane; man sletter ikke det, man allerede har taget på sig.
- **Delete** — også den. Der var ingen vej til det uden bagefter at finde den
  efterladte opgave og slette den for sig.

Bekræftelse på den sidste, netop fordi den står ved siden af en, der
**beholder** opgaven. To knapper, der begge fjerner noget, skal sige præcis
hvad de tager.

`deleted = 1` frem for `DELETE FROM`: synkroniseringen skal kunne fortælle
andre enheder, at rækken er væk — der er test på, at id'et kommer med i
`/changes`.

## 6æ · Push var et sort hul (v76)

»Jeg modtager ingen notifikationer på min iPhone« (Andreas, 02-09-2026).

Der var **intet at se på**. Fejler en push, sker der ingenting: ingen fejl i
appen, ingen markering ved enheden, kun en notifikation der udebliver. Og
»der kom ingen« kan være fem ting:

1. enheden er ikke tilmeldt
2. serveren kan ikke nå push-tjenesten
3. tjenesten afviser nøglen
4. abonnementet er dødt
5. opgaven havde intet klokkeslæt

**`POST /api/v1/push/test`** sender én med det samme og svarer pr. enhed. Det
skiller de fire første fra hinanden; den femte står i teksten under knappen.

Push-tjenesternes **svartekst** kom ikke med før — en `400` var bare en `400`.
Apple og Google skriver hvorfor (`VapidPkHashMismatch`, `BadJwtToken`), og
uden den kan man ikke se, om det er nøglen, `sub` eller uret, der er galt.

**Kun værtsnavnet i svaret, aldrig hele adressen.** Endepunktet *er*
hemmeligheden bag et abonnement — den, der har den, kan sende til telefonen.

### To prøver, fordi der er to led

»Send a test« sagde **kom igennem** fire gange, og der kom stadig intet frem på
telefonen — mens den samme server nåede Mac'en. Så er spørgsmålet ikke længere,
om doda sender, men om **iOS viser**.

**Vis en her** kalder `registration.showNotification()` direkte fra siden. Den
skiller de sidste to muligheder:

- kommer den frem, men pushen ikke → leveringen til den enhed
- kommer den heller ikke → tilladelsen eller Fokus, og der er intet i doda at
  rette

Den læser `Notification.permission` først og siger det rent ud, hvis iOS aldrig
har givet lov — det er en tilstand, brugeren ellers ikke kan se.

**To led, to prøver.** En enkelt knap, der dækker hele kæden, kan kun sige
»virker« eller »virker ikke«; den kan ikke sige hvor.

### Tallet var ikke nok — listen var

»Vis en her« kom frem på telefonen, mens pushen ikke gjorde. Så var fejlen i
**leveringen** — og skærmen sagde `6 devices in all`.

Tilmeldinger hober sig op: hvert »slå til« giver en ny, og de gamle bliver
liggende. **Apple svarer `201` på en forældet tilmelding** — `201` betyder
»modtaget«, ikke »leveret«. Prøven sagde derfor *kom igennem* seks gange og
forklarede ingenting.

Listen viser tjeneste, oprettelse, **sidst set** og fejl i træk. »Sidst set« er
det, der skiller en levende fra en efterladt: en, der aldrig har kvitteret, er
formentlig fra en app, der er væk. Hver har en **Fjern**-knap.

Og prøven rammer nu **kun den enhed, man sidder med** — det er den eneste, hvis
resultat man kan bedømme.

**Endepunktet forlader aldrig serveren.** Det er hemmeligheden bag et
abonnement; den, der har det, kan sende til telefonen. Listen viser værtsnavnet
og en `sha256`-hash, som også er det, sletningen bruger. Markeringen af »denne
enhed« regnes derfor i **browseren**: den hasher sit eget endepunkt og
sammenligner. De to udregninger blev efterprøvet mod hinanden.

### Den, der forsvinder mellem tjenesten og skærmen

Med ét friskt abonnement svarede Apple stadig `201`, »Vis en her« kom frem — og
pushen gjorde ikke. Så var både serveren og visningen renset, og der var kun ét
led tilbage: **service workeren**.

Den hentede `due-now` **før** den viste noget. iOS giver en push-handler meget
kort tid, og går kaldet gennem en tunnel til en hjemmeserver, kan handleren nå
at dø først. Apple har allerede kvitteret, så hverken serveren eller prøven
opdager det.

Kaldet er nu et kapløb med **to sekunder**. Uden svar vises den generelle
besked — den fortæller stadig, at noget forfalder, og appen er ét tryk væk.

**En tom push, der skal hente sit indhold, sætter en tidsgrænse, man ikke selv
bestemmer.** Det er stadig det rigtige valg her (push-tjenesten skal ikke kende
opgavernes navne, §v43), men hentningen må aldrig kunne bruge hele tidsrummet.

*Det var en hypotese, og den holdt ikke.* Rettelsen bliver stående — kaldet
skal stadig ikke kunne bruge hele tidsrummet — men den var ikke årsagen.

### Så: vækkes service workeren overhovedet?

Handleren viser nu noget som **allerførste handling**, før den rører ved noget
andet, og erstatter det med det rigtige via samme `tag`. Kommer dét ikke frem,
når push-hændelsen aldrig frem, og så er der intet i doda at rette.

**Og en tilstand, man ellers ikke kan se:** venter der en ny service worker på,
at appen lukkes helt, hører abonnementet til den gamle. Push-tjenesten
kvitterer stadig med `201`, men leveringen går til en worker på vej ud. Det
passer på, at Mac'en virker — dér lukkes fanen jævnligt, mens en PWA på
hjemmeskærmen kan ligge åben i dagevis.

`reg.waiting` afslører det, og prøven siger det nu højt med den rækkefølge, der
skal til: luk appen helt, åbn igen, slå til og fra, prøv.

**Rettelser, der ikke virkede, skal stå i dokumentationen.** Ellers prøver den
næste dem igen.

### Det, prøven ikke kan

`sendTil` taler kun https, så en attrap kræver et certifikat. Første udgave af
testen kørte en http-attrap og **så grøn ud** — men kaldene nåede den aldrig,
fordi protokol-vagten afviste dem først. Den prøvede altså noget andet, end den
påstod. Testen dækker nu dodas egen halvdel og siger udtrykkeligt, at et
rigtigt svar fra Apple ikke er med.

### Stemplet sættes før afsendelsen

`notified_at` sættes **før** pushen sendes, så en fejl ikke gentages hvert
minut i en time (§v43). Prisen er, at en enkelt fejlet push er tabt for altid
for netop den opgave. Det er stadig det rigtige valg, men det er værd at vide,
når man leder: har opgaverne allerede været forsøgt, kommer de aldrig igen.

## 6ø · To skærme, der sagde noget forskelligt (v76)

Datochippen i redigeringsruden viste kun dagen (`2 Sep`), mens listen udenfor
viste `today 20:20`. Tidspunktet var gemt hele tiden — `visDatoKort()` så bare
aldrig på `due_time`.

Det er en visningsfejl, men den kostede tid i en fejlsøgning: den så ud som
årsagen til, at pushen udeblev. **To visninger af det samme felt, der ikke
siger det samme, sender fejlsøgningen det forkerte sted hen.**

Chippen for »hidden until« bruger samme funktion og har intet klokkeslæt —
derfor er tiden en parameter, ikke noget funktionen selv finder.

## 7a · En markering er ikke et værn (v81)

Dropper man et foto i kommandobaren, blev filnavnet foreslået som titel —
markeret, så første tastetryk erstattede det (§v53). Men **klikker man i feltet
i stedet for bare at taste, ophæves markeringen**, og så stod
`352CCE7E-8578-4F56-BDBB-CDC14373DA19_1_105_c` blandet ind i titlen: »352CCE7E-…
test med hest«, »hej hej hej 352CCE7E-…« (Andreas, 02-09-2026).

Mekanismen virkede som beskrevet — brugeren fandt selv ud af det. Men det tog
tre forsøg, og det er sagens kerne: **et værn, ét klik kan ophæve, er ikke et
værn.**

Det rigtige var ikke at gøre markeringen stærkere, men at holde op med at
foreslå et navn, ingen ville skrive. `menneskeligtFilnavn()` afviser UUID'er,
`IMG_`/`DSC_`/`PXL_`+tal, skærmbilleder og navne, der er overvejende cifre —
og lader `faktura-2026.pdf` og `Kontrakt med Toni.docx` passere.

Funktionen er ren, så testen henter den **ud af den byggede `app.js`** og kører
den. Frontend-kode uden DOM-afhængighed kan prøves; det kræver bare, at man
gør det.

## 7b · Sideoversigten så det, brugeren ikke kunne (v81)

Fanerne i indstillingerne tegner alt og skjuler med `hidden` (§6y). Oversigten i
højre kant tog derfor **alle seksten afsnit**, uanset hvilken fane man stod på
— og klikkede man på et fra en anden fane, skete der ingenting, fordi målet var
skjult.

`closest('[hidden]')` filtrerer dem fra, og oversigten tegnes om ved hvert
faneskift.

**§9f advarede om præcis dette** med en henvisning til spolens lærdom om
`querySelector` kontra synlighed. Valget om at tegne alt er rigtigt for
bindingernes skyld — men fra det øjeblik gælder, at **alt andet, der leder i
DOM'en, skal spørge om synlighed, ikke om eksistens.**

## 7c · Serveren henter selv sin kode (v82)

Siden 2026-08-21 bar install-scriptet ikke længere app-koden — det **hentede**
den fra `refs/tags/v<N>`. Men taggen stod i runen, og runens versionsnummer var
det samme tal som appens. Så hver eneste udgivelse krævede stadig, at Andreas
gik gennem panelets to trin (**Reload rune**, så **Update**) for at flytte ét
tal i en YAML, som ingen læser.

Det er ceremoni, ikke sikkerhed. Andreas spurgte selv 03-09-2026, om det kunne
falde væk.

Nu kører `app/kilde.js` fra runens `startup`, **før** serveren starter: den
spørger GitHub efter den nyeste tag, henter arkivet, tjekker det og bytter
`app/` ud. **En genstart er opdateringen.**

### De tre regler

1. **En fejl må aldrig kunne forhindre serveren i at starte.** Alt i modulet
   ender med `exit 0`. Kan GitHub ikke nås, kører den kode, der ligger. Det er
   den vigtigste egenskab, ikke en høflighed: en netværksfejl på Hjorten må
   ikke kunne slukke for opgavelisten.
2. **Der byttes aldrig halvt.** Der pakkes ud i `.doda-ny/` **ved siden af**
   `app/` — ikke i `/tmp`, for `mv` mellem to filsystemer er en kopi, og en
   kopi kan afbrydes på midten. To omdøbninger inden for samme filsystem kan
   ikke. Mellem dem ligger den gamle app under `.doda-gammel`, og
   startup-kommandoen sætter den tilbage, hvis containeren dør præcis der.
   Uden det trin ville et dårligt sekund efterlade en container uden `app/` —
   og uden `app/` er der heller ingen `kilde.js` til at hente en ny.
3. **`KODE_VERSION` er en lås, ikke et ønske.** Står der et tal, hentes præcis
   den tag, også selv om der findes en nyere. Det er vejen tilbage fra en
   dårlig udgivelse: sæt tallet, genstart.

### Hvorfor tag-listen, og hvorfor det højeste tal

`refs/heads/main` ville være ét kald mindre, men main er arbejdsbordet. Taggen
`vN` er den eneste ref, der betyder *udgivet*.

Og listen skal **regnes** igennem, ikke læses fra toppen: GitHub sorterer tags
alfabetisk, og alfabetisk er `v9` nyere end `v80`. Tog vi `liste[0]`, ville
hver server rulle 72 udgaver tilbage ved næste genstart. Det er en fejl, der
ikke findes, før repoet har mere end ni tags — og så findes den overalt på én
gang. Testen holder rækkefølgen fast med præcis det tilfælde.

### To tal, med vilje

`APP_VERSION` er koden. `RUNE_VERSION` i `build_rune.py` er runen, og bumpes
kun, når YAML'en ændrer sig. Runen er blevet en **startsnor**: den installerer
én udgave, som doda straks opdaterer fra.

Det koster den invariant, `tests/version.test.mjs` hidtil holdt (*fem steder,
samme tal*). Den er erstattet af to nye: appens tre steder skal stadig følges
ad, og **runens tag-adresser skal følge runens egen version** — ellers kan
runen ikke installeres første gang, og det ville først vise sig hos en, der
installerer forfra.

### Prisen, og hvor den blev betalt

Serveren opdaterer sig selv fra internettet ved hver genstart. Det er en
tillid, der ikke fandtes før, og den er indsnævret tre steder: kun
`codeload.github.com` og `api.github.com`, kun repoets egne tags, og det
udpakkede træ skal både være en **hel** doda (`server.js`, `public/index.html`,
`public/app.js`, `shared/parse.js`) og bære **det versionsstempel, taggen
lover**. Er en tag flyttet oven på en anden commit, byttes der ikke — hellere
køre videre på det kendte end at starte noget, ingen kan navngive.

### Den ene vej, der er énvejs

Udgaver før v82 kan ikke hente sig selv. Låser man længere tilbage end 82,
forsvinder `kilde.js` sammen med resten, og en genstart opdaterer ikke mere.
Det er ikke spærret — v81 kan være præcis det, man vil tilbage til — men det
**siges i loggen, før det sker**, og vejen frem er panelets »Opdater doda«, som
falder tilbage til runens startsnor.

## 7d · Redningsvejen fik ikke de regler, hovedvejen fik (v84)

`kilde.js` blev bygget efter tre regler (§7c): ikke `/tmp`, flyt den gamle app
væk frem for at slette den, byt aldrig halvt. Runens `update:`-script har en
**else-gren**, der kun bruges, når `app/kilde.js` endnu ikke findes — altså
**præcis den ene opgradering, hele mekanikken handler om** — og den gren fik
ingen af de tre. Den stod, som den havde stået siden Sagu-broen:

```sh
rm -rf /tmp/doda-hent     # fast sti, delt mellem samtidige kørsler
rm -rf app                # et vindue helt uden app/ …
mv "$NY" app              # … og mv fra /tmp er en KOPI over to filsystemer
```

Startup-redningen leder efter `.doda-gammel`, og den mappe opstår aldrig ad
denne vej. Netop dér, hvor redningen skulle bruges, fandtes den ikke.

Fundet af Sagu v48 (05-09-2026) efter ti timers nedetid hos dem. **Det er
samme fejl som §7b, en gang til:** vi skrev reglerne ned, byggede hovedvejen
efter dem — og lod dem stå i den vej, der bruges én gang og er umulig at
fortryde.

### Låsen

Andreas trykkede på Sagus knap to gange med otte sekunders mellemrum, og de to
kørsler delte arbejdsmappe. doda fik samme lås — men **om hele scriptet**, ikke
om else-grenen. Fra v82 er `kilde.js`-vejen den almindelige, og to samtidige
`kilde.js` kan lige så godt bytte `app/` ud under hinanden. En lås, der kun
dækker den gren, der snart aldrig bruges, er ingen lås.

`mkdir` og ikke `[ -d ] + mkdir`: `mkdir` er atomisk på alle filsystemer, det
tochecks-mønster har et hul imellem sig. `trap … EXIT INT TERM` frigiver den,
fordi en fejlet hentning er den *almindelige* fejl — og en lås, der overlever
den, gør knappen død for altid. `startup` rydder en strandet lås, fordi
`trap` ikke når at køre ved et hårdt drab.

### Hvad sabotagen viste

Prøven kører **det udgivne script** fra YAML'en (kun transporten skiftes ud) og
starter to kørsler mod en *forsinket* server. Uden forsinkelsen består den ved
et tilfælde.

Den første sabotage-påstand var forkert: jeg skrev, at begge kørsler ville
komme igennem uden låsen. Målt gjorde de ikke — den ene faldt på
`mv: rename app to .doda-gammel: No such file or directory`, og `app/` endte
tilfældigvis hel.

**Og det er hele pointen.** Uden lås er skaden et spørgsmål om timing, ikke om
held: den ene kørsel fejlede, fordi den kunne se den andens filer. Havde
rækkefølgen været en anden, havde den flyttet den *nye* app væk og derefter
fejlet. Prøven måler derfor det, der er deterministisk — at taberen falder på
**låsen** og ikke på en fil, den anden lige har flyttet — og sabotagen kræver
det modsatte.

### Beskeden til sidst

Sagu foreslog en indrammet »GENSTART NU«, fordi deres måling sagde, at
`app-update` ikke genstarter serveren. Andreas' egen install-log for doda
(Yggdrasil v0.3.8, 03-09-2026) siger noget andet: efter `=== Update complete
===` står `Restarting the app ...`. Beskeden er derfor skrevet, så den er sand
i begge tilfælde, i stedet for at råbe om noget, panelet allerede gør.

## 7e · Ringen er en handling, ikke en indstilling (v85)

Detaljeruden er bygget som et **udkast**: alt redigeres i `u` og gemmes først
ved Save, så et fejlklik på en chip ikke ændrer noget bag om brugeren (§6y).
Afkrydsningsringen sad i den regel sammen med chipsene — den farvede sig selv
og ventede.

Men ringen er ikke en indstilling, man overvejer. Det er **den ene handling,
hele listen handler om**, og i listen afslutter den samme ring med det samme.
At netop den ene gang, man har opgaven åben, krævede to tryk mere, var
forskellen svær at forsvare (Andreas, 05-09-2026).

Ringen går gennem `/complete`, ikke `status: 'done'`. Kun det endepunkt lægger
næste forekomst af en gentagelse ind — og det er samme vej som listens ring, så
Undo, offline-køen og kvitteringen er dem, der allerede fandtes.

### Reglen gælder stadig for alt andet

Kun ringen har fået den her opførsel. En dato eller et projekt, man rammer ved
en fejl, må stadig kunne fortrydes ved at lukke ruden. **En undtagelse fra en
regel er kun en undtagelse, hvis den er navngivet** — ellers er det bare en
regel, der er begyndt at smuldre.

### Rettelser kommer med

Har man skrevet i detaljefeltet og derefter trykker på ringen, gemmes teksten
først. Alternativet — at smide den væk — er stik imod, hvad der står på
skærmen i det øjeblik man kvitterer for, at opgaven er klaret. Er intet
ændret, springes gemningen over, så det almindelige tilfælde stadig er ét
kald.

For en gentagelse med rettelser spørges der **ikke** »denne ene eller hele
serien?«. Der gemmes for denne ene — den mulighed, der ikke skriver noget om i
serien — fordi et ekstra spørgsmål ville ligge præcis i det tryk, ændringen
handlede om at fjerne.

### Hvad der ikke er efterprøvet

Serveren blev startet, og siden loader uden fejl i konsollen. **Selve klikket
er ikke prøvet i en browser:** det kræver en konto på instansen, og der
oprettes ikke konti herfra. Ændringen står altså på koden og på de 320 prøver,
ikke på en måling af selve trykket.

## 7f · Push: en manglende header og to fejl, der gjorde fejlsøgningen umulig (v86)

Efter en gennemgang 06-09-2026 er fejlen afgrænset: iPhonen **er** tilmeldt
(`web.push.apple.com · denne enhed`), iOS' tilladelse virker (»Vis en her«
viser en lokal notifikation), service workeren er aktiv, og Apple svarer
`201`. Alligevel vises den fjernleverede push aldrig. Det ligger altså i
**leveringen fra APNs til service workerens `push`-event** — ikke i
abonnementet, tilladelsen eller visningen.

### Headeren, der manglede

`sendTil()` sendte `Authorization`, `TTL` og `Content-Length` — men ikke
`Urgency`. Uden headeren er hastegraden **»normal«** (RFC 8030 §5.3), og så
*må* push-tjenesten udsætte leveringen af hensyn til modtagerens strøm. Apple
skriver det selv.

En tom push, hvis eneste formål er at vække service workeren, så den kan vise
en påmindelse, der forfalder **nu**, tåler ikke at blive udsat: kommer den en
time senere, er den ikke længere en påmindelse.

**Det er ikke bevist, at det var den, der holdt notifikationerne væk.** Apple
kvitterede med `201` hele vejen, og `201` betyder »modtaget«, ikke »leveret«.
Men det er en header, specifikationen siger skal være der, når leveringen ikke
kan vente — og den var her ikke.

### To fejl, der gjorde det svært at måle

Begge er værre end den manglende header, fordi de fik prøverne til at lyve:

**»Send a test« sendte til ALLE, hvis denne enhed ikke var tilmeldt.** Så
svarede den »kom igennem« — om andre enheder. Det er det stik modsatte af
spørgsmålet, man står med (»får telefonen her besked?«), og præcis den
forveksling, §6æ og v78 blev lavet for at rydde af vejen. Knappen er nu slået
fra, indtil enheden selv er tilmeldt.

**»Slå fra på denne enhed« kunne afmelde alle enheder.** Kunne telefonen ikke
finde sit eget abonnement — ryddet websted, ny service worker, iOS der har
smidt det væk — sendte `slaaPushFra()` et tomt `DELETE /api/v1/push`, og
serveren læste det som »slet alle«. En knap, hvis tekst lovede **én** enhed,
afmeldte MacBooken med. Og det kunne ikke ses bagefter: Apple kvitterer `201`
på et abonnement, der ikke findes mere.

Serveren kræver nu, at målet siges: `endpoint`, `id`, `keep` — eller
`all: true`. **En manglende oplysning må aldrig kunne betyde »det hele«.**
Appen sender slet ikke længere det tomme kald: det er ikke en fejl at slå
noget fra, der allerede er slået fra.

### apns-id

`sendTil()` læser nu Apples `apns-id` fra svaret, og det står i prøvens svar
og i serverloggen. Det er det eneste håndtag, der findes på **én** levering:
uden det er »kom igennem« et udsagn om, at Apple svarede — ikke om hvad Apple
gjorde bagefter, og to prøver kan ikke skelnes fra hinanden.

### Declarative Web Push — bygget i v87

`Urgency` hjalp ikke (Andreas, 07-09-2026). Se §7g.

## 7g · Nyttelasten, der ikke koster hemmeligheden (v87)

Seks forklaringer på den manglende push på iPhone er nu prøvet af og faldet:
`sub`-claimet, timeout i workeren, vis-først, abonnementernes ophobning,
`Urgency: high` — og de to måle-fejl i §7f. Tilbage står ét led: **iOS skal
vække en service worker og lade den køre JavaScript, før noget kan vises.**

Declarative Web Push går uden om det. Bærer pushen en nyttelast med
`web_push: 8030`, viser **systemet** notifikationen selv — ingen worker.

### Jeg tog fejl om prisen

I §7f skrev jeg, at »en payload betyder, at der står noget i pushen«, og at
det ville koste løftet i README om, at push-tjenesten aldrig lærer, hvad
opgaverne hedder.

**Det er forkert.** Nyttelasten krypteres efter RFC 8291 med abonnementets
*egne* nøgler (`p256dh`/`auth`), som kun findes på enheden. Apple videresender
en byteklump, den ikke kan læse; Safari dekrypterer den lokalt. Løftet holder
uændret.

Det var aldrig **tomheden**, der beskyttede titlerne — det var fraværet af en
kanal, Apple kunne læse. Kryptering giver den samme egenskab, og den er nu
skrevet i stedet for undgået. Den oprindelige begrundelse i `push.js` (»~70
linjer fedtet kryptokode, man selv skal holde rigtig«) var ærlig om prisen i
arbejde, men den blev med tiden læst som en privatlivs-begrundelse, og det var
den ikke.

### Ét kald dækker begge veje

Nyttelasten er en **tilføjelse**, ikke et skifte:

- Kan browseren læse den deklarative form, viser systemet notifikationen uden
  en worker.
- Kan den ikke, vækkes workeren som før — men nu med `event.data`, så den
  **slipper for at hente noget**. Det var den langsomme del, og på iOS er tid
  netop dét, en push-handler ikke har.
- Mangler et abonnement nøgler (de ældste rækker), sendes den tomme push som
  før. En enhed må ikke holde op med at få besked, fordi den blev tilmeldt for
  længe siden.

### Det, der faktisk bliver anderledes

Teksten lægges fast ved **afsendelsen**, ikke ved visningen. Lukkes opgaven,
inden pushen når frem, kan notifikationen nå at vise noget, der allerede er
klaret — den garanti gav den tomme push (`due-now` svarede altid friskt).
Derfor er `TTL` sat til **600** i stedet for 3600, når der er en nyttelast.

### Hvordan krypteringen er bevist

Der er ingen Apple at spørge, og en kryptering, der kun er enig med sig selv,
er ikke bevist. `tests/push.test.mjs` implementerer derfor **modtagersiden
forfra** — RFC 8188 og 8291, som en browser ville gøre det, uden en linje delt
med `krypter()` — og pakker nyttelasten ud igen.

Prøvet af med en sabotage: ændres record-markøren fra `0x02` til `0x01`,
bliver den rød. Uden det ville jeg kun vide, at koden er enig med sig selv.

Prøverne dækker også, at to pushes til samme enhed **aldrig** deler salt eller
efemert nøglepar (genbrug med samme nonce brækker AES-GCM helt), og at en
forkert `auth`-hemmelighed ikke kan pakke den ud.

### Og en måling ved siden af

Rettelsen kan stadig vise sig ikke at være rettelsen. Derfor skriver service
workeren nu **selv ned**, hver gang den vækkes — lokalt i en cache, der
overlever en ny udgave, og som en besked hjem til serveren. Det står under
Settings → Notifications.

Det er det svar, der har manglet hele vejen: er der optegnelser, men ingen
notifikation, er det **visningen**. Er der ingen, nåede pushen aldrig ind i
workeren — og så nytter det ikke at vise noget hurtigere.

## 7h · En relativ adresse i en payload, systemet læser (v88)

v87 virkede ikke, og skærmbilledet var det klareste, vi har haft:

> THE SERVICE WORKER HAS **NEVER** BEEN WOKEN BY A PUSH ON ANY DEVICE.
> WEB.PUSH.APPLE.COM — KOM IGENNEM · APNS-ID FCF3A700-…

Apple kvitterer med et apns-id. Intet vises. Workeren vækkes aldrig.

Fejlen var min egen, i v87: nyttelasten sendte `icon: './icon-192.png'`.
**Nyttelasten læses af systemet, ikke af en side** — der er ingen base at
opløse en relativ adresse imod. En streng parser kasserer så hele
`notification`-objektet, og resultatet er præcis det billede: pushen er
accepteret af APNs, den deklarative vej har slugt den, og der er ingenting
tilbage at vise eller vække.

Alle adresser er nu absolutte, og `icon` udelades helt, hvis den ikke kan
gøres absolut — **et ikon er ikke værd at miste en notifikation for.**

### Målingen gjorde forskellen

Uden vækningsloggen fra v87 ville det her have været endnu en runde »prøv
igen, det virkede ikke«. Med den kunne fejlen indkredses til det led, der
hverken viser eller vækker — altså til nyttelastens format, ikke til
leveringen. Det er første gang i syv forsøg, at et negativt svar pegede et
sted hen.

### Og en prøve, der kan svare, hvis det stadig ikke virker

»Send a test (empty)« sender den **gamle** form uden nyttelast. De to
spørgsmål, den skiller ad:

- Vækker den tomme workeren, mens den fulde ikke gør → det er nyttelasten,
  og der er noget i doda at rette.
- Vækker ingen af dem noget → pushen når slet ikke frem, og så er det hverken
  formatet eller hastigheden, men noget uden for appen.

Det er et måleredskab, ikke en funktion, og det står der, indtil spørgsmålet
er besvaret.

## 7i · Svaret, og de tre ting der så løj (v89)

v88 virkede. Og den **tomme** prøve gjorde ikke — hvilket er selve beviset:

| | Kræver at workeren vækkes | Kom frem |
|---|---|---|
| med nyttelast | nej, systemet viser den selv | **ja** |
| tom | ja | nej |

**iOS vækker aldrig dodas service worker.** Det er derfor syv rettelser slog
fejl: `sub`-claimet, timeout, vis-først, oprydning i abonnementer, `Urgency`,
og de to målefejl. De forsøgte alle sammen at gøre det led hurtigere eller mere
robust — og det led findes ikke på telefonen.

### Tre ting, der blev usande undervejs

Alle tre stod på skærmen og påstod noget forkert. Det er samme mønster som
§7b og §7d: en regel eller en forklaring, der blev rigtig ét sted og glemt et
andet.

1. **»The push itself is empty«** stod under Notifications i to udgaver efter
   at v87 lagde teksten med i pushen. Den lovede noget om Andreas' data, der
   ikke længere passede. Løftet holder — titlerne krypteres med nøgler, der
   kun findes på enheden — men *begrundelsen* var en anden, og en forklaring,
   der er blevet forkert, er værre end ingen.
2. **»The push is not reaching doda at all«** var det rigtige svar, da linjen
   blev skrevet. Nu er »aldrig vækket« den *normale* tilstand på iPhone, og
   linjen ville stå og melde fejl på en telefon, hvor alt virker. Den siger nu
   kun noget, når der er noget at sige.
3. **»Send a test (empty)«** var et måleredskab, ikke en funktion. Den har
   svaret på sit spørgsmål og ville fra nu af fejle *hver* gang på den enhed,
   den betød mest for. En knap, hvis fiasko er forventet, læses som en fejl i
   appen hver gang man ser den. Den er væk; målingen findes stadig som
   `POST /api/v1/push/test {"mode":"tom"}`.

### Og en konsekvens, der ikke var synlig

Et abonnement **uden nøgler** kan ikke få en krypteret nyttelast, og så sendes
den tomme push — som på iOS aldrig når frem. Sådan en række er død på en
iPhone, og det kunne ikke ses på noget. Den er nu mærket i listen.

### Det, der er værd at tage med

Målingen fandt både svaret og min egen fejl i v87. Efter to-tre fejlslagne
rettelser er den næste ting, man bygger, ikke en rettelse mere — **det er et
instrument.** Og når instrumentet har svaret, skal det ud igen, før dets
formuleringer begynder at lyve.

## 7j · Billedruden — Sagus, ikke en ny (v90)

»Når man klikker på et billede, skal det give mulighed for at kopiere det —
på samme måde som i Sagu« (Andreas, 10-09-2026).

**Samme måde** er taget bogstaveligt: `visLightbox()`, `kopierBillede()` og
`tilPngBlob()` er Sagus (RUNE-ERFARINGER §9e), ned til de tre ikoner. Det er
ofte *Sagus* billeder, man klikker på — en note vist inde i doda må ikke føles
som et fremmed sted, fordi den er tegnet af en anden app.

De valg, der bæres med, og som ikke er indlysende:

- **Billedet, ikke adressen.** En `/api/v1/files/<id>` kan ikke sættes ind i
  en mail, og den kræver at modtageren er logget ind.
- **PNG, uanset filtypen** — browserne tager kun `image/png`.
- **`ClipboardItem` får et LØFTE, ikke en færdig blob.** Safari kræver, at det
  oprettes i selve klik-hændelsen; venter man på hentningen først, er
  brugerhandlingen udløbet, og skrivningen afvises uden at noget ser i stykker
  ud.

### Én lytter, ikke én pr. rendering

Billeder dukker op syv steder: Sagu-noter på en opgave og på et projekt,
notekort, et projekts udfald, forhåndsvisningen i detaljeruden, en hentet
Notion-side og vedhæftninger. En binding pr. sted er **præcis den fejl, der er
gået igen hele vejen** gennem projektet (§7b, §7d, §7i) — reglen kommer ind ét
sted og glemmes det ottende. Derfor delegering på `document`, som også dækker
det, der bliver tegnet i morgen.

Men kaldet sidder i `bindShell()`, og den kører ved **hvert** login og logout,
mens `document` ikke glemmer en lytter, fordi `#root` skrives om. Uden et flag
ville hvert login lægge en lytter mere oven i. **Det ville ingen se:**
`visLightbox()` fjerner den forrige rude, så der står stadig kun én på
skærmen. Målt i browseren: fire registreringer, to klik → **to** åbninger.
Uden flaget: otte.

### To ting, målingen fandt

- **Billedteksten var blevet en etikette.** `.meta` er dodas versal-stil (11
  px, uppercase, spatieret), og Sagus markup havde `meta saetning` — men
  `saetning` findes ikke i doda. »Skitse fra Sagu-noten« blev til »SKITSE FRA
  SAGU-NOTEN«. En klasse lånt fra en anden app betyder ikke det samme her.
- **Vedhæftningens billede ligger i et `<a target="_blank">`.** Uden
  `preventDefault()` åbnede klikket en fane *bag* billedruden. Målt:
  `defaultPrevented === true`.

### Hvad der ikke er efterprøvet

Selve skrivningen til udklipsholderen kræver et ægte brugerklik, og
browserruden kunne ikke levere et her. Konverteringen er målt (`image/png`,
2 KB ud af dodas eget ikon), og resten er ordret Sagus, hvor den er i drift.

## 7k · To delegerede lyttere, og den ene kom først (v91)

v90 virkede ikke. Andreas klikkede på et vedhæftet billede, og **billedet
åbnede i sit eget vindue** i stedet for i billedruden — to gange, fordi han
prøvede igen.

doda har **to** delegerede klik-lyttere på `document`:

1. **Link-lytteren** (§v45, `p1_core`) registreres, når `app.js` læses, og
   åbner i en hjemmeskærms-app ethvert `a[target="_blank"]` med `window.open`,
   fordi iOS ikke gør det selv.
2. **Billedvagten** (v90) sættes fra `bindShell()` — altså senere.

Begge i boblefasen, og listeners på samme node kører i registreringsrækkefølge.
Billedvagten kom derfor **efter**: vinduet var allerede åbnet, og
`preventDefault()` var for sent. Billedruden *blev* tegnet — den lå bare bag
det nye vindue.

Rettelsen er fangfasen: `addEventListener('click', …, true)` på `document`
kører før alt andet i stien, og `stopPropagation()` betyder, at hændelsen
aldrig når hverken link-lytteren eller filkortets egne handlere.

### Hvorfor min egen prøve ikke så det

Jeg målte billedvagten **isoleret** — på login-siden, som ikke er standalone,
så link-lytteren trak sig tilbage med det samme. Den viste, at vagten kan køre
alene, og det var aldrig spørgsmålet.

**En delegeret lytter skal prøves sammen med de andre delegerede lyttere.**
Målt bagefter, med `display-mode: standalone` foregøglet og `window.open`
talt:

| | Vinduer åbnet | Billedrude |
|---|---|---|
| boblefasen (v90) | **1** | bag vinduet |
| fangfasen (v91) | **0** | fremme |

Det er samme fejlform som §7d og §7i: mekanismen var rigtig, konteksten var
ikke med i målingen.

## 7l · Et link i en titel (v92)

En opgave fanget fra en webshop hed
`[Tjek om der ligger ordre i webshoppen](https://webshop.eksempel.dk/...)` —
seks linjer markdown, hvor der skulle stå fem ord (Andreas, 11-09-2026).

`linkify()` har kunnet oversætte `[tekst](adresse)` siden v45. Den blev bare
**kun** brugt ét sted: listerækken. Noterkort, gentagelser, gennemgangen,
logbogen og detaljeruden viste råt `esc(title)`.

Det er samme mønster som §7b, §7d, §7i og §7k, femte gang: en regel kommer ind
ét sted og glemmes de andre. Den er nu anvendt alle steder, en titel **vises**
— og bevidst ikke to steder:

- **Søgerækken** er en `<button>`, og et `<a>` inde i en knap er ugyldig HTML.
  Rækken findes desuden for at *åbne* opgaven, ikke for at forlade den.
- **Redigeringsfeltet** er kilden. Der skal man kunne rette selve markdown'en.

### To lag om den samme titel

Men detaljeruden var dét, Andreas kiggede på, og et `<textarea>` kan ikke
indeholde et link. Derfor ligger der nu en **visning** ovenpå feltet, så længe
titlen indeholder et link og feltet ikke har fokus. Et klik på teksten — alt
andet end selve linket — bytter tilbage til feltet med markøren for enden.

De to lag deler `.detail-title`, så titlen ikke hopper i det øjeblik man
klikker for at rette den. Målt i browseren: `fontSize`, `fontWeight`,
`lineHeight`, `letterSpacing`, `color` og `fontFamily` er identiske.

`opdaterTitelVis()` kaldes **altid** ved blur — ikke kun når `anvendSyntaks()`
fandt noget. Ellers ville visningen kun komme tilbage, hvis man tilfældigvis
havde skrevet et `#`.

### Og en regel, der fulgte med

En række, der åbner opgaven ved klik, skal nu spørge, om klikket ramte et
link — ellers går man to steder hen på én gang: linket åbner, **og** opgaven
åbner bagved. Det er en navngiven funktion, `paaLink(e)`, og ikke en `if` hvert
sted, så den kan findes med et grep, når der kommer en række mere.

Den er med vilje **ikke** en delegeret lytter. Den eneste måde at stoppe
rækken på fra `document` ville være `stopPropagation()` i fangfasen — og så
ville den også stoppe link-lytteren, som er den, der overhovedet åbner links i
en app på hjemmeskærmen (§7k). To delegerede lyttere, der slår hinanden ihjel,
er præcis den fejl, v91 lige har ryddet op efter.

## 7m · Opgavens alder (v93)

»Er det muligt at tilføje oprettelsesdato til opgaverne? Det behøver ikke
være søgbart, blot et infofelt, så man kan se hvor gammel opgaven er«
(Andreas, 13-09-2026).

**Datoen fandtes allerede.** `items.created_at` er `NOT NULL` i skemaet og har
været med i `ITEM_FELTER` — altså i hvert eneste svar til appen — fra dag ét.
Den blev bare aldrig vist. Derfor er det en ren visningsændring, og de gamle
opgaver får deres *rigtige* dato med det samme: intet skulle efterudfyldes,
og intet er gættet.

Linjen står i detaljeruden lige over knapperne: `Created 3 weeks ago · 21 Aug
2026`. Holder man musen over, står hele tidspunktet.

### Alder først, dato bagefter

Spørgsmålet er »hvor længe har den ligget?«. `visTid()` skifter til en dato
efter et døgn — rigtigt for »tilføjet« på en nøgle — men »21 Aug« kræver
hovedregning. `alder()` svarer i den enhed, der er til at forholde sig til:
timer, `yesterday`, dage, uger, måneder, år. Datoen har årstal med, for noget
der er måneder gammelt, er året en del af svaret.

Grænserne er prøvet, fordi det er dér, den slags glider: ingen `1 days ago`,
intet `0 weeks`, et døgn bliver `yesterday` og ikke `24 hours ago`, og et ur,
der er en smule foran serverens, giver ikke `-1 hours ago`.

### Kun en oplysning

Den kan hverken rettes eller søges i, og den står ikke i listen. Andreas bad om
et infofelt — og en dato på hver række ville være støj i en liste, der skal
læses på et øjeblik.

## 7n · »Fra fuldførelse« døde stille ad chippen (v94)

»Når jeg bruger `!every!`, og den er sat til den 20-9 og afsluttes den 21-9,
forventede jeg, at næste forekomst blev 21-10« (Andreas, 14-09-2026).

**Forventningen er rigtig, og motoren gjorde det allerede.** `rykGentagelse()`
har gentolket reglen med fuldførelsesdatoen som anker siden v52. Målt gennem
en rigtig server: `every! month` afsluttet i dag, med en regel der var skrevet
for seks dage siden, gav en måned efter *i dag*. `every! week` gav syv dage.

Så fejlen var ikke i regnestykket. Den var i **vejen derhen**.

### Den glemte vej

Kun `/complete` rullede gentagelsen frem. Status-chippen i detaljeruden (vælg
*Done*, tryk Save), MCP's `update_item`, Raycast og iOS-genveje satte
`status: 'done'` gennem den generelle opdateringsrute — som bare kaldte
`opdaterItem`. Målt på v93:

```
next_due før=2026-09-14  efter=2026-09-14  åbne_forekomster=0
```

`next_due` blev stående på den gamle dato, og **der kom aldrig en ny
forekomst**: `rulFrem()` rører kun faste planer. Gentagelsen døde stille, og
Recurring-siden blev ved med at vise den gamle dato — ordret »i stedet for
20-9«.

**v85 rettede ringen til `/complete`. Chippen blev glemt.** Sjette gang i det
her projekt: reglen blev lagt ét sted (§7b, §7d, §7i, §7k, §7l).

### Én vej ind, på serveren

Reglen ligger nu i `fuldfoerItem()` på serveren, ikke i en klient. `/complete`,
MCP's `complete_task`, den generelle rute og MCP's `update_item` bruger den
alle. En klient, der skrives i morgen, ender samme sted uden at nogen husker
det.

- **`done`** fra en åben status = fuldfør og rul frem.
- **`dropped`** fra en åben status = spring denne gang over. Samme regel som
  skip-ruten: tæl springet, regn fra forekomstens egen dato. Uden det ville et
  drop via chippen have efterladt gentagelsen uden forekomst, præcis som done.
- **Allerede afsluttet** = almindelig rettelse. Tre gange `done` giver stadig
  én forekomst — samme idempotens som `/complete`.
- Rettelser i **samme gem** (titel, noter) lægges på først, så de ikke tabes,
  fordi status også skiftede.

Prøverne er kørt mod v93-koden: de tre, der beskriver fejlen, bliver røde.

### Og en fælde i regnevejen, der gav nøjagtig samme symptom

`rykGentagelse` kalder `tolkGentagelse(tekst, iDag())` — med datoen som
**tekst**. `new Date("2026-09-21")` er UTC-midnat, og i enhver tidszone vest
for UTC er det den 20. om aftenen. Målt:

| Tidszone | `every! month` afsluttet 21-9 |
|---|---|
| Europe/Copenhagen, UTC | 21-10 |
| America/New_York, Pacific/Honolulu | **20-10** |

doda tvinger Europe/Copenhagen, så den ramte ikke i drift. Men den lå lige i
den regnevej, hvor ingen ville lede, og en panel-variabel ville have været
nok til at vække den — med præcis den fejl, Andreas beskrev.

Den samme to-linjers konstruktion stod **to** steder: i `tolkGentagelse` og i
`tolkDato`. Rettet med én hjælper brugt begge steder — ellers havde
`!tomorrow` og `!every! month` regnet »i dag« forskelligt.

**Og den første udgave af rettelsen brød noget.** Jeg erstattede begge linjer
med `const iDag = somDag(nu)` — men `tolkDato` brugte stadig `base` til
`!om 3 timer`, som regner i *absolut* tid med klokkeslæt. Fire prøver blev
røde. Det er v60-fejlen igen: en erstatning slugte en erklæring, mens brugen
blev stående. Nu er det to hjælpere: `somTidspunkt()` beholder klokkeslættet,
`somDag()` stripper det. Prøven kører
parseren i fem tidszoner fra UTC−10 til UTC+14, hver i sin egen node, fordi
`TZ` læses første gang en `Date` bruges.

## 7o · Gruppeoverskrifter kan foldes sammen (v95)

»Jeg vil gerne kunne folde #context-områderne sammen, så hvis jeg fx ikke vil
se YouTube-listen, men blot overskriften og hvor mange opgaver der ligger under
den« (Andreas, 16-09-2026). Det gælder **både Next Actions og Projects**.

Otte kontekster med otte videoer i den ene fyldte hele skærmen, og de fem ting,
man faktisk kunne gøre nu, lå under folden. Det er ikke støj, der skal væk —
YouTube-listen er rigtige opgaver — det er støj, der skal kunne **lægges
sammen**, og tallet er det, der gør sammenlægningen til et svar frem for en
forsvinding: `YOUTUBE 8` siger, at der ligger otte, uden at tage plads fra de
andre.

### Mekanikken, og hvorfor den bor i `p1_core`

Formen fandtes allerede: **Done**-afsnittet på et projekt (§6o-slægten) er en
`button.group.foldknap` med en vinkel, der drejer. Den er nu trukket ud som
`foldGrupper(noegle)` i `p1_core`, og begge skærme kalder den. Én form, ét
sted — ellers driver de to lister fra hinanden, som §6ø handler om.

Tre valg, der ikke er vilkårlige:

- **Rækkerne bliver stående i dokumentet, bare `hidden`.** Så koster en
  foldning ingen rundtur, `data-i`-nummereringen holder, og en foldet gruppe
  kan foldes ud igen midt i en stille synkronisering.
- **Vi gemmer de SAMMENFOLDEDE navne, ikke de udfoldede.** En ny kontekst står
  ikke i listen og er derfor altid udfoldet. Gemte vi det modsatte, ville
  enhver ny kontekst blive født usynlig — en fejl, man først opdager uger
  senere, med en opgave man var sikker på at have fanget.
- **Valget bor i `localStorage`, ikke på serveren** — som temaet, sidebaren og
  `faerdigeFoldet()`. Det er en vane ved *denne* skærm: på telefonen kigger man
  typisk efter noget andet end ved skrivebordet.

Nøglerne har præfiks på Projects (`area:Hjem`, `status:someday`), fordi et
område godt må hedde »Someday« uden at folde statusafsnittet nedenfor.

### De to ting, der kunne gå galt uden at se galt ud

**Piletasterne.** En række i en foldet gruppe er stadig i DOM'en.
`naboRaekke()` og dokumentets egen pilelytter spurgte efter `.item-row` og
ville derfor sende fokus ud i det usynlige — ingen fejl, ingen log, bare en
liste der ser ud til at springe over sig selv. Begge går nu gennem
`synligeRaekker()`, som spørger efter `[hidden]` frem for at måle geometri.
Dokumentets vagt blev samtidig strammet fra `closest('[data-keynav]')` til
`closest('.item-row')`: foldeknappen ligger **også** inde i `[data-keynav]`, og
efter et klik på den ville piletasterne ellers ikke længere kunne komme ned i
listen.

**Klikket.** En lytter pr. knap ville hobe sig op: `bindListe()` køres også,
når en *enkelt* række er tegnet om (`gentegnRaekke`), og to lyttere på samme
knap folder gruppen sammen og ud igen ved ét klik — altså ser ud, som om intet
skete. Derfor én delegeret lytter på `document`. Boblefasen rækker her, i
modsætning til §7k: knappen ligger ikke inde i en række, så den slås ikke med
hverken linklytteren eller rækkens egne handlere.

Målt efter fem gentegninger i træk: ét klik = ét skift, og en gennemløbning af
hele listen med `naboRaekke()` ramte en skjult række **nul** gange (13 rækker,
11 synlige). Regnestykket har sin egen prøve i `tests/foldegrupper.test.mjs`,
der henter funktionerne **ud af** `app/public/app.js` — en prøve på en
afskrift beviser kun, at afskriften virker.

## 7p · Next 7 Days — ugen som oversigt (v110)

»Til planlægning og overblik giver det tit mening at kunne se, hvilke opgaver man
har for den kommende fremtid« (Andreas, 12-11-2026).

En ny skærm i første gruppe, under Inbox: **i dag + seks dage**, én overskrift pr.
dag. **Alle syv dage vises, også de tomme** (»Nothing planned.«) — det er en kalender,
og en tom dag er netop dét, man planlægger efter. Sideoversigten i højre side får
dagene som punkter af sig selv (de er `h2`).

Pr. dag:

- opgaver med **frist** den dag (klokkeslæt først),
- opgaver, der **starter** den dag (`defer_date` uden frist i vinduet) — mærket
  `STARTS`, fordi det er dagen, de dukker op i Next, ikke dagen, de skal være færdige,
- **kommende forekomster** af faste gentagelser, regnet frem i klienten med den
  delte `naesteForekomst`. De findes ikke som opgaver endnu, så de står dæmpet,
  kan ikke fuldføres (mellemrum gør intet) og åbner gentagelsen, ikke en opgave.
  `!every!` (fra fuldførelse) regnes **ikke** frem: dens næste dato afhænger af,
  hvornår man bliver færdig, og en gættet dato ville lyve. Den åbne forekomst står
  der i forvejen som opgave.

Det forfaldne står for sig selv øverst under **Earlier** — roligt, uden farve
(krav §3: appen må aldrig råbe). Ingen tæller i menuen (§6v): det er en oversigt,
ikke noget at tage stilling til.

**Det er en oversigt, ikke en redigeringsflade** (krav §10). Man kan fuldføre og
åbne som i de andre lister, men ikke trække en opgave til en anden dag.

**Filteret sker i SQL** (`from`/`until` på `GET /api/v1/items`): frist ≤ `until`
eller start mellem `from` og `until`. I klienten ville `LIMIT` kunne klippe netop de
udskudte uden frist, som `sort=due` lægger bagerst.

## 7 · Uden for scope

Handover §10 gælder uændret: ingen flere brugere, ingen
statistik/streaks/gamification, ingen tovejs-sync, ingen notifikationer ud over
deadlines og gennemgangspåmindelsen.

**»Ingen prioritetsniveauer« blev til én stjerne (v54).** Fravalget stod, fordi
niveauer koster tre beslutninger pr. opgave, og fordi »lav« i praksis bliver et
sted at gemme det, man alligevel ikke laver. Andreas bad om prioritet
23-08-2026, og det, han ville, var at **løfte** en opgave i Next Actions — ikke
at mærke den.

Derfor ét flag: `starred`, 0 eller 1. Det har én betydning og én virkning, og
det er stadig ikke niveauer. Sorteringen er `starred DESC, seq, created_at`, så
rækkefølgen **inden for** hver gruppe er uændret — det, man selv har trukket på
plads, bliver stående.

**Enkeltbruger er en beslutning, ikke en forglemmelse.** Den er grunden til, at ingen
datatabel har en `user_id`, at `settings` er global, og at token-godkendelsen henter
brugeren med `LIMIT 1`. Andreas spurgte 2026-08-17, hvad flere brugere ville koste;
undersøgelsen ligger i git-historikken (commit `0753b09`, afsnittet »Mulige udvidelser«). **Der er ikke truffet
nogen beslutning** — men rører du de tabeller, så læs den først, så antagelsen ikke
bliver brudt halvt.

---

## Sagu-broen (2026-08-21)

Sagu er søsterappen, hvor noterne bor — den skal afløse Notion. **`notion.js`
bliver stående**, indtil migreringen er kørt færdig: to kilder til det samme
felt er i orden, så længe feltet er *generisk*. Det er `link_url`/`link_title`
med vilje; de blev aldrig døbt `notion_url`, og det er dét, der gør, at Sagu
kan glide ind uden en ny kolonne.

### Adressen afgør, hvem der skal spørges

Ikke en tilstand, nogen skal huske. En Sagu-note hedder `…/#note-<32 hex>` —
den adresse, Sagu selv åbner på. `linkRude()` vælger rude ud fra adressen, og
`/api/v1/link/refresh` vælger kilde på samme måde.

**Ruten hed `notion/refresh`, indtil den også svarede for Sagu.** Så skulle den
skifte navn: et navn, der lover noget andet end det, koden gør, er den dyreste
slags fejl. Det gælder også funktionen bag (`friskLinkTitel`).

### Titlen opfriskes hvert minut, ikke hvert døgn (v50)

Vinduet i `/api/v1/link/refresh` var **86.400 sekunder**. Døber man en note om
i Sagu, viste doda derfor det gamle navn indtil i morgen — mens den almindelige
gang er »skift app, ret noget, skift tilbage« og tager to minutter.

Sagu ramte nøjagtig det samme på opgavestatus (deres §33) og gik til 60
sekunder. Her gælder samme tal, så de to tvillinger ikke opfører sig
forskelligt om det samme.

Det er billigt, fordi kaldet sker ved optegning af **én** opgave eller **ét**
projekt — ikke pr. række i en liste. Og »kig efter, når fanen kommer frem«
kræver ingen ny kode: appen genindlæser i forvejen ved `visibilitychange`, og
projektsiden tegnes om, så titlen er frisk med det samme.

**Tallet er pinnet af en test.** Sættes det op igen, skal det være et valg.

**FORMEN afgøres først — ikke om en forbindelse er sat.** En Sagu-adresse
slutter på 32 hex, og Notions id-genkendelse leder efter præcis det. Uden en
første sortering ville doda spørge *Notion* om en Sagu-note, så snart Sagu ikke
var forbundet. **En test fandt det; øjet ville aldrig have set det.**

### Hvad broen må

Nøglen fra Sagu er en **`link`-nøgle**: den kan søge og oprette — og ikke
slette. Det scope findes, fordi denne bro skulle bruge det; uden det måtte doda
have en `full`-nøgle til hele notearkivet for at skrive ét link. Der er en test
mod en rigtig Sagu på, at nøglen får **403 på en sletning**.

Kommentarerne kan kun **læses**. Skal man svare, hører det hjemme i Sagu, hvor
samtalen står — og en kommentar fra wikien er fremmed indhold, så den går
gennem den samme renderer som Notion-sider: escape først, match bagefter.

### `*` fik en række mere — og blev siden til Sagu alene (v44)

Planen sagde »`*` i fangstfeltet opretter en Sagu-note«. Først blev det en
**række mere**: `*` betyder allerede *ny note i doda*, og at lade markøren
skifte betydning, fordi en indstilling er sat, ville ændre det, ét Enter gør,
**uden at nogen bad om det**. Førstepladsen var urørt, så appens ældste regel
holdt.

**Andreas bad om det den 21-08-2026,** og så faldt den begrundelse væk. Er der
koblet en note-app på, hører noterne dertil — to rækker er to steder at lede
efter den samme note bagefter, og et valg, der skal træffes forfra hver gang,
selv om svaret altid er det samme.

Så: er Sagu forbundet, er `*` en note **i Sagu**. Legenden siger det nu også
(»`*` note in Sagu«) — den er en kravspecifikation (§v9).

- **Det er vejen ind, der lukkes — ikke dataene** (§v35). De noter, der ligger
  i doda, bliver liggende, står stadig på deres projekt og kan søges frem.
- **Nødudgangen skal findes, netop når den bruges.** Før pegede fejlstien på
  »vælg den almindelige note ovenover« — den række findes ikke længere. Uden
  en vej ud ville en note være *umulig* at gemme, mens Sagu er nede, og
  teksten ville stå i feltet uden noget sted at gå hen. Fejler Sagu, tilbyder
  beskeden derfor **»Keep in doda«**. Det er en nødudgang, ikke et valg, man
  skal træffe hver gang.

Rækken siger fortsat selv, hvad den gør (»NEW NOTE IN SAGU · linked both
ways«) — før den gør det.

**Rækkefølgen var valgt — og blev vendt i v45.** Oprindeligt kom noten først:
fejlede Sagu, var der ikke oprettet noget, og den modsatte vej ville efterlade
en opgave, der lover et link, den ikke har.

Men opgavens id findes ikke på det tidspunkt. Linket tilbage kunne derfor kun
pege på doda **som sådan** (`location.origin`), så noten sagde »From doda:
[titel](https://doda.dk)« og førte til forsiden. **Halvdelen af »linked both
ways« var aldrig rigtig der** — og det opdagede ingen, fordi et link, der
virker, ser rigtigt ud, indtil man klikker.

Nu: opgaven først, så noten med `?item=<id>` (§v23), så linket den anden vej.

Fejler Sagu, står der en opgave uden link tilbage, **og den beholdes med
vilje.** Siden v44 er `*` den eneste vej til en note, så »intet oprettet«
ville betyde, at teksten var tabt. En opgave uden link lover ingenting; den er
bare en opgave. **Hvilken vej man vil fejle, afhænger af, hvad alternativet
er — og det ændrede sig, da doda-noten forsvandt fra paletten.**

**Paletten kan ikke spørge om noget** — ét tastetryk har ikke plads til et
spørgsmål. Derfor er der et valg i Settings for, hvilken notesbog hurtige noter
lander i; dialogen spørger stadig hver gang. Uden det landede de uden for
enhver bog, og planens accept siger *i den rigtige notesbog*.

### Payloaden — doda tog samme udvej som Sagu

Med broen nåede install-scriptet **122.701 / 126.000 tegn (97 %)**, og tre
flader var ikke bygget endnu. doda henter derfor nu app-koden fra GitHub i
stedet for at bære den: **1.753 tegn**, konstant. YAML'en gik fra 266.890 til
5.932 b.

Repoet var **privat**, og det kostede to ting mere end i Sagu: et
`GITHUB_TOKEN` i en `secret: true`-variabel, og at GitHubs 404 dækkede over
*to* ting — »findes ikke« og »dit token har ikke dette repo«. Fejlbeskeden
måtte nævne begge, ellers fejlsøgte man et token, der var helt i orden.

**Begge dele bortfaldt 2026-08-21**, da Andreas gjorde repoet offentligt.
Install-scriptet gik fra 1.753 til **1.586 tegn**, og token-feltet er fjernet
fra runen — ikke bare fordi det er overflødigt, men fordi **en indstilling,
der ikke længere gør noget, ligner en spærring uden at være en.** Den, der en
dag ikke kan installere runen, ville lede efter fejlen i et tomt token-felt i
stedet for i det, der faktisk er galt. En 404 betyder nu ét: taggen er ikke
pushet.

Prisen for at gå offentligt, sagt højt: **historikken kom med.** De 55
commits, der lå der i forvejen, indeholder Andreas' rigtige adresse og
værtsnavn — det var hans beslutning, truffet med tallene på bordet. De
*nuværende* filer blev renset først (`navn@eksempel.dk`, `doda.eksempel.dk`),
og fra nu af auditeres hver ændring, før den pushes.

**Konsekvens, der ikke må glemmes:** en udgivelse er nu tre trin — commit →
`git tag v<N>` → `git push --tags`. Runens version N henter `refs/tags/vN`.
Og de genererede filer (`app/public/app.js`, ikonerne) **skal** være committet:
det, GitHub har, er det, der installeres. `tjek_git()` i build'et fælder ellers.

### Målt

| | |
|---|---|
| Tests | **193 grønne** (+15 i `tests/sagu.test.mjs`) |
| Hver vagt set fejle | tilbagerulning · `wrong_scope` · linket på sin egen linje · stemplet på titel-opslaget |
| Mod en RIGTIG Sagu | note oprettet i den rigtige notesbog med link tilbage · fundet igen ved søgning · `link`-nøglen får 403 på en sletning |
| Install-script | 122.701 → **1.753 tegn** |

---

## tovo-broen (2026-09-18)

tovo er søsterappen, hvor **timerne** bor. Fra nu af har hver opgave i doda en
optageknap — i listerne og inde i opgaven — så et klik starter en tidtagning i
tovo uden at forlade doda.

### Det er et link, ikke en synkronisering

Det er den samme beslutning som Sagu-broens, og den er værd at sige højt, fordi
tovos egne regler indtil i dag lød »**ingen kobling til doda**«. Den regel var
rettet mod *synkronisering* — to apps, der holder hinandens data ved lige, og
som derfor kan overskrive hinanden. Det sker ikke her:

- doda **spørger**; tovo svarer. tovo ved ikke, at doda findes, og har ikke
  fået en eneste linje kode af det her.
- Ingen felter holdes i trit. Døber man opgaven om i doda, hedder den stadig
  det gamle i tovo — se nedenfor, det er ikke en mangel.
- Tiden er tovos, opgaven er dodas. Ingen af dem er en kopi af den anden.

### tovo behøvede ikke at blive ændret

Alt, broen bruger, fandtes: `/api/v1/state` (projekter **og** den kørende timer
i ét kald), `/api/v1/items` (opret en opgave uden at gå gennem fangst-parseren),
og `/api/v1/timer/start|stop|current`. Nøglen skal være **`full`** — broen både
læser, hvilken timer der kører, og starter nye.

### Koblingen har én ejer: doda

`items.tovo_task_id` og `projects.tovo_project_id` (migration m14). De ligger
her og **ikke** i tovo som et `dodaTaskId`, selv om tovo har præcis det mønster
til Planner og ServiceNow. Grunden er, at en kobling med to ejere kan blive
uenig med sig selv, og så er der ingen at spørge. doda er den, der spørger, så
doda holder nøglen.

To følger, som begge er prøvet:

- **`tovo_task_id` skal stå i `IMPORT_TABELLER`.** Importen er
  `INSERT OR REPLACE`; en kolonne, der ikke er med, bliver NULL ved en
  gendannelse — tavst — og næste tidtagning ville oprette en dublet i tovo ved
  siden af den, timerne står på.
- **Koblingen overlever en frakobling.** Den er en kendsgerning om opgaven
  (»her ligger dens tid«), ikke en følge af en indstilling. Ryddede vi den,
  ville en genforbindelse lave et nyt sæt opgaver ved siden af de gamle.

### doda opretter i tovo — og rører den aldrig igen

tovos `POST /api/v1/items` gemmer en **hel** opgave. Et bart objekt med kun
titlen sletter estimat, note, kolonne og links — tovos egen dyrekøbte lektie
(`flet()`/`luk()`). En »ret lige titlen med«-funktion herfra ville altså kunne
rydde felter, doda ikke aner findes. Derfor: opret én gang, læs bagefter.

Oprettelsen går **uden om `/api/v1/capture`**. Fangstlinjen ville tolke titlen,
og en doda-titel er ikke skrevet til tovos parser: dér betyder `#` et mærkat og
`~` et estimat. »Møde @ 9 om #12 ~ kaffe« ville komme ud i den anden ende som
noget andet, end der står i doda.

### Ikonet viser tilstand — det er ikke pynt

tovo håndhæver i databasen, at der kun kører **én** timer. Et tryk på opgave B
stopper altså uret på A. Det skal kunne ses **før** trykket, ellers er knappen
en fælde, så knappen har tre tilstande: ring med prik (start), firkant med et
tikkende ur (denne kører, tryk stopper), og dæmpet ring (en anden kører — og
`title` siger *hvilken*).

Den kørende timer hentes i **et kald for sig**, aldrig som en del af
`/api/v1/state`. En rundtur til en fremmed server ved hver optegning er præcis
den fejl, Sagu-broen allerede har betalt for. Opfriskningen sker ved opstart og
på `visibilitychange` — tovo har SSE og opdager selv en timer startet fra
telefonen, doda har ikke, og en poll hvert minut døgnet rundt ville være dyrt
for noget, der kun betyder noget, når man kigger.

**Svarer tovo ikke, ryddes den kendte timer ikke.** Det var første udgave, og
den var forkert: tovo kører stadig sin tidtagning — det er kun forbindelsen,
der er væk — så et ikon, der falder tilbage til »ingenting kører«, lyver. Værre:
næste tryk ville være en *start* på en opgave, der allerede løb, og tovo ville
lukke posten og åbne en ny. Én tidtagning blev til to.

### Stop og Done er to ting (Andreas, 18-09-2026)

Fokusskærmen havde allerede tre knapper, og det viste sig at være det rigtige
svar på et krav, der først blev stillet nu: **man kan være nødt til at holde op
uden at blive færdig.**

| Knap | Hvad der sker |
|---|---|
| **Stop** | Tidsposten lukkes. Opgaven forbliver **åben**. |
| **Keep it running** | Forlader kun skærmen — uret kører videre, nu på en server. |
| **Done** | Stopper uret **og** afslutter opgaven. |

At tage fat igen i morgen er så bare et tryk mere: `tovo_task_id` står stadig på
opgaven, så den nye tidspost lander på den **samme** tovo-opgave, og tovos
`forbrugPaaOpgave` lægger dem sammen. Én opgave over tre dage giver ét samlet
tal og tre linjer i timesedlen — hvilket er det rigtige begge steder.

**Fokusuret læser sit starttidspunkt fra tovo,** når tovo er forbundet. Før
talte det fra et tidspunkt i `localStorage`, og det var rigtigt, så længe
browseren stod åben. To ure på den samme opgave, der viser hver sit, er værre
end ét ur.

### Projektkoblingen er ikke valgfri pynt

Uden den lander alle timer i tovos »no project«, og ugerapporten — som er hele
grunden til, at tovo findes — kan ikke bruges til noget. Valget står på
**projektet** i doda, ikke på en indstillingsside: et felt pr. projekt er ét
sted at vedligeholde det, en liste over samtlige projekter ville være to.
Forsvinder et projekt i tovo, ryddes koblingen ved næste opfriskning — ellers
ville doda blive ved med at vise et navn, der er slettet, mens tiden i
virkeligheden landede i »no project«, og **intet ville fejle**.

### Timeren går aldrig i offline-køen

En »start«, der sendes 40 minutter senere, registrerer et forkert
starttidspunkt og **ser rigtig ud**. Uden net siger doda det i stedet:
*»No connection — a timer has to be started while you are online.«*

### Målt

| | |
|---|---|
| Tests | **395 grønne** (+22 i `tests/tovo.test.mjs`) |
| Hver vagt set fejle | `tovo_task_id` ud af `IMPORT_TABELLER` → backup-prøven rød · genbrug af koblingen fjernet → fire prøver røde |
| Mod en RIGTIG tovo | opgave oprettet i det rigtige projekt · start → stop → genoptag gav **to tidsposter på samme opgave** · opgaven stod stadig åben efter Stop |
| Ændringer i tovo | **ingen** |

---

## Gendannelsen, der slettede links (2026-09-18)

Fundet under tovo-broens arbejde, hvor den samme fælde var ved at blive
gentaget med `tovo_task_id`.

**Eksporten er `SELECT *`. Importen er `INSERT OR REPLACE` med en eksplicit
kolonneliste.** De to er ikke hinandens spejl, og forskellen er tavs: en
kolonne, der ikke står i `IMPORT_TABELLER`, ligger med i backupfilen og bliver
**NULL**, når filen læses ind igen. Intet fejler, loggen er tom, og antallet af
importerede rækker er det rigtige.

Fire kolonner manglede:

| Kolonne | Hvad en gendannelse gjorde |
|---|---|
| `items.link_url` · `link_title` | slettede **hvert eneste** Sagu- og Notion-link på opgaver |
| `projects.link_url` · `link_title` | det samme på projekter |
| `link_checked_at` (begge) | titlerne blev hentet forfra — harmløst, men det er stadig data |
| `items.notified_at` | **sendte dagens påmindelser igen**, fordi stemplet er det eneste værn i `paamind()` |

Den sidste er den værste, fordi den er aktiv: en backup, lagt ind midt på
dagen, ville fyre notifikationer af for opgaver, der allerede var mindet om.

### Hvorfor den kunne ligge der så længe

Fejlen viser sig **kun** hos den, der faktisk gendanner. Man tester
eksport/import ved at køre en fil ind i den base, den kom fra — og dér ser en
række, der allerede var rigtig, rigtig ud bagefter. Prøven kører derfor to
servere: en **tom** base i en anden proces er den eneste form, der beviser
noget om en gendannelse.

### Vagten, ikke kun rettelsen

At rette fire kolonner løser i dag. Den næste kolonne, nogen tilføjer, er den
samme fejl igen, og den ville være lige så tavs. `tests/import.test.mjs`
sammenligner derfor hvidlisten med det **virkelige** skema, læst med
`pragma_table_info` ud af en base, serveren selv har migreret.

To valg i den prøve, som begge er betalt for andetsteds:

- **Listen læses ud af kilden, ikke skrevet af.** En afskrift beviser kun, at
  afskriften er rigtig (samme regel som tovos `opdatering.test.mjs`, der kører
  panelets eget script).
- **Skemaet læses fra databasen, ikke fra `CREATE TABLE`-teksten.** Alle fire
  manglende kolonner kom fra `ALTER TABLE ... ADD COLUMN` i senere
  migrationer — de står ikke i den første erklæring. En prøve, der granskede
  kildeteksten, ville have overset præcis dem, den skulle finde.

Vil man bevidst udelade en kolonne, står undtagelsen i `MED_VILJE_UDE` i
prøven **med en begrundelse**. En udeladelse uden en er ikke til at skelne fra
en forglemmelse.

Der er også en prøve på, at eksporten og importen er enige om *tabellerne*:
tilføjer man en tabel til `byggEksport()` alene, ligger dataene i filen og
bliver aldrig læst ind — og backuppen ser komplet ud.

---

## `.hint` betød to ting (2026-09-18)

Fundet under tovo-broens arbejde, hvor jeg var ved at skrive en tredje.

`.hint` var **`position: fixed; right: 22px; bottom: 20px`** — mærket »A · type
to capture« i skærmens nederste højre hjørne. Men `hint` er et *almindeligt
ord*, så den blev grebet to steder mere som underetiket inde i en `<label>`:

- **loginruden**, hjælpeteksten til totrinskoden
- **gennemgangens indstillinger**, teksten om push

Begge steder blev teksten revet ud af sin rude og tegnet nede i hjørnet. Den
anden af dem var 799 px bred, tværs over bunden af Review-siden, oven i det
rigtige mærke — altså synlig for enhver med en valgt gennemgangsdag, ikke bare
i login med totrin.

### Navnet er fejlen, ikke brugen

Det havde været nok at give underetiketterne deres egen klasse. Det er ikke
nok: så står `.hint` der stadig som et generisk ord med `position: fixed`
bagved, og den næste, der skriver `class="hint"` i en etiket, får præcis det
samme. Derfor er **begge** omdøbt:

| | |
|---|---|
| `.capturehint` | mærket i hjørnet. Navnet siger hvad det **er**. |
| `.fieldhint` | den lille forklaring under en feltetiket, i almindeligt flow. |

`.hint` findes ikke længere. Skriver nogen den igen, sker der **ingenting** —
og det er til at se. Det er bedre end tavst at få noget andet, end man bad om.

### Specificiteten var halvdelen af arbejdet

Første udgave af `.fieldhint` satte vægt, størrelse og farve. Kun **farven**
slog igennem: `.field span` er (0-1-1) og sætter allerede
`font-weight: 600; font-size: 13px` på alt inde i en etiket, mens et bart
`.fieldhint` er (0-1-0). Teksten var altså dæmpet, men stadig fed og lige så
stor som etiketten over den — hvilket ligner en tekst, der bare er lidt grå,
og derfor ikke ser forkert ud nok til at blive opdaget.

Selektoren er nu `.fieldhint, .field .fieldhint`. **Målt i browseren**
(12,5 px / 400 mod etikettens 13 px / 600), ikke sluttet ud fra CSS'en.

### Sidegevinst

Mobilreglen `.hint { display: none }` gjaldt før *begge* betydninger, så
hjælpeteksten til totrinskoden var usynlig på en telefon. Nu skjules kun
`.capturehint` — som er det eneste rigtige: et tastaturmærke hører ikke til på
en telefon, men en forklaring til et felt gør.

### Vagten

`tests/fastnavne.test.mjs` er bevidst **smal** — der findes ingen generel måde
at måle »den her klasse betyder to ting«. Men reglen kan skrives ned:

- ingen klasse med `position: fixed` må hedde noget fra en liste over for
  generiske ord (`hint`, `label`, `note`, `text`, `box`, `small`, `info`,
  `tip`, `help`). `.modal`, `.sidebar` og `.lightbox` står med vilje ikke der:
  de navngiver en bestemt ting, og skriver man dem, mener man dem.
- `.hint` må ikke komme igen, hverken i CSS'en eller i markupen.
- `.fieldhint` må ikke selv blive fast placeret — så var fejlen flyttet, ikke
  rettet — og `.field .fieldhint` skal stå der, ellers taber den kampen igen.

Prøven fandt i øvrigt en fejl i sig selv, første gang den kørte: dens
CSS-læser tog kommentaren **over** en regel med som en del af selektoren, så
`.fieldhint`, nævnt i kommentaren ved `.capturehint`, blev læst som fast
placeret. Kommentarerne strimles nu væk først.

---

## tovo-broen, fase 2 (2026-09-18)

Tre ting oven på fase 1: **registreret tid i ruden**, **stop ved afkrydsning**
og **`%` i fangstlinjen**. Projektkoblingen landede allerede i fase 1.

### Tallet regnes af tovo — også når det koster en omvej

tovo afrunder **pr. tidspost** efter en indstilling, doda ikke kender
(`beregn.js`, `afrund`). En sum lavet her kunne derfor vise noget andet end
den timeseddel, der bliver skrevet af — og to udregninger er to sandheder,
som er tovos egen første regel.

Der findes ingen »tid på én opgave«-rute i tovo. Men `spent` pr. opgave ligger
**allerede** på to ruter, regnet med `forbrugPaaOpgave`: projektruden og
»opgaver uden projekt«. Broen spørger ad dem. Projektet først, når koblingen
kendes; ellers — og hvis opgaven er flyttet i tovo siden sidst — de
projektløse. To rundture i det sjældne tilfælde, én i det normale, og **ingen
ny rute i tovo**.

`visMinutter()` i doda er **formatering**, ikke udregning: tallet kommer
færdigt, doda skriver det bare på engelsk.

**Findes opgaven ingen af stederne, er svaret `null` — ikke 0.** »0m tracked«
på noget, man lige har brugt en time på, ville være en påstand om en måling.
(At tovo selv svarer 0 for en tidtagning på tyve sekunder er en anden sag —
det er det rigtige tal, og doda viser det, tovo siger.)

### Stoppet ligger i ét knudepunkt — og det stopper ikke bare »det, der kører«

`stopUretFor()` kaldes fra `fuldfoerItem` og `springItemOver`, samt fra
`opdaterMedGentagelse` for den gren, der ikke når nogen af dem (en almindelig
opgave sat til done/dropped med status-chippen). Det er dodas egen lektie fra
v94: alle veje skal gå det samme sted hen — ringen i listen, ringen i ruden,
status-chippen, `/complete`, en iOS-genvej og Claude.

To ting den **ikke** gør:

- **Den venter ikke.** En afkrydsning må aldrig blive langsom — eller fejle —
  fordi en anden server ikke svarer. Målt: en afkrydsning med tovo nede tager
  under et sekund og lykkes.
- **Den stopper ikke blindt.** `stopHvisDenne()` læser først: afslutter man
  opgave A, mens uret løber på B, skal B blive ved.

Fladen **spørger** bagefter i stedet for at sætte `state.tovo.timer = null`.
Stoppet er bedste forsøg; satte fladen selv timeren til null, ville den påstå
noget, den ikke ved, og ikonet ville lyve, hvis tovo var nede.

### `%` er tovos tegn, med vilje

Koden er porteret **ordret** fra tovos `parse.js`, ned til kravet om mellemrum
eller linjeslut efter tegnet — så `100% færdig` er tekst og ikke en timer, der
går i gang. Samme tastetryk, samme betydning i begge apps; retter man den ene,
skal man rette den anden.

Markøren håndteres i **ruten**, ikke i `fangst()`: den er synkron og kaldes
også fra MCP, og en fremmed server hører ikke hjemme i en funktion, der ellers
kun rører dodas egen base.

Her **ventes** der på svaret, i modsætning til stoppet ved en afkrydsning.
Forskellen er, hvad brugeren bad om: tidtagningen er en del af handlingen, og
»Added« uden at vide, om uret kører, ville være et halvt svar.

**Er tovo ikke forbundet, oprettes opgaven alligevel, og svaret siger hvorfor.
Markøren spises.** Det afviger bevidst fra tovos `/syntax`, hvor `%` bliver
stående i titlen: dér findes der slet ingen modtager for begrebet, her blev
markøren *forstået* — modtageren kunne bare ikke handle.

`%` står kun i syntakstabellen og i palettens legende, **når tovo er
forbundet**. En legende, der lover mere end koden kan, er den fejl, `/projekt`
var i fire versioner.

### To fejl, browseren fandt, og prøverne ikke

Begge var i fladen, begge så rigtige ud i koden:

1. **Paletten kastede svaret væk.** Serveren startede uret korrekt, men
   kvitteringen sagde »Added to Inbox«, og ikonet forblev slukket. Nu adopteres
   `svar.timer`, og serverens `message` vises ordret.
2. **Flaget blev læst efter `luk()`**, som nulstiller `omniState` — så det var
   altid `null`, og beskeden kom aldrig. Nu læses `svar.parsed.startTimer`,
   hvilket desuden er den rigtige kilde: det er dén tolkning, der blev handlet
   på. Prøven asserterer nu på `parsed.startTimer`, fordi det er **kontrakten**
   med fladen.

Og en fejl i en **prøve**: »afkrydsning af en anden opgave lader uret køre
videre« bestod, selv når `stopHvisDenne` blev byttet ud med et blindt `stop()`.
Opgave B havde aldrig været timet, så `stopUretFor` trak sig på sin egen
`tovo_task_id`-vagt, og sammenligningen blev aldrig nået. B timet og stoppet
først — nu fælder prøven substitutionen.

### Målt

| | |
|---|---|
| Tests | **413 grønne** (+11 i `tests/tovo.test.mjs`) |
| Hver vagt set fejle | blindt `stop()` → uret på A stoppes · parser-flaget fjernet → tre prøver røde |
| I browseren | `%` i paletten: chip før Enter, kvittering, ikon tændt · 2h 15m i ruden · afkrydsning stoppede uret i tovo og lukkede posten |
| Ændringer i tovo | **ingen** |

## Tallet på app-ikonet (2026-09-25)

»Kan du lave så når doda er gemt som en app på telefonen viser antallet af opgaver
i next actions? På samme måde som todoist appen« (Andreas, 25-09-2026).

**Det er Next Actions og kun den.** Det er det samme tal som ved punktet i menuen
og i bundlinjen, og det tælles præcis som listen: det udskudte først på sin dag
(`taelNext()` — /state, pushen og /due-now spørger alle den). §6v's regel holder:
et tal udenfor appen er et krav om opmærksomhed, og dét er Next Actions' tal.

**Slået TIL som standard, men kan slås fra** (`app_badge_off = '1'`). §2 siger
»ingen røde tællere« — det her er en rød tæller, han selv bad om. Kontakten står i
Notifications-kortet, fordi iOS kun viser tallet, når notifikationer er tilladt.

**To veje, fordi iOS ikke giver flere.** En hjemmeskærms-webapp kan ikke opdatere
sit ikon i baggrunden: ingen periodisk synkronisering, og en push SKAL vise en
notifikation — en tavs push til tallet alene findes ikke.

1. **Mens doda er åben:** `navigator.setAppBadge()` fra `opdaterNav()`, fordi alle
   tællere ender dér (hentState, ny opgave, afkrydsning). Samme tal to gange sendes
   ikke igen.
2. **Mens doda er lukket:** hver push har `app_badge` med — Declarative Web Push'
   eget felt, som systemet sætter uden at vække workeren. Den gamle vej (workeren)
   læser samme felt, eller `badge` fra /due-now.

Følgen, der skal siges højt: **tallet kan være forældet**, hvis opgaver ændres et
andet sted (Mac, MCP, iOS-genvej), og der hverken kommer en påmindelse eller
åbnes doda på telefonen. Todoist har en rigtig app og kan mere; det her er det
mest, en webapp kan.

`app_badge: 0` fjerner tallet; slået fra udelades feltet helt, så ikonet ikke
røres af en push.

## Fælles tastaturgenveje på tværs af apps (v102, 2026-10-10)

doda, tovo, qlk og Sagu skal tale samme tastatursprog, så hånden ikke skal skifte
app sammen med hovedet. Reglen (godkendt af Andreas):

- **Overalt:** `⌘K`/`Ctrl+K` → søgefeltet (i doda: kommandobaren), `?` →
  oversigten, `Esc` lukker, `⌘↵` gemmer.
- **I en liste:** `↑`/`↓` går ind, derefter også `j`/`k`; `Enter` åbner; `Esc`
  forlader. Når en række har fokus, **ejer den bogstaverne** (§v29).
- **Fælles bogstaver på en række:** mellemrum = udført, `e` = rediger, `m` = flyt
  (projekt/samling), `#` = tag/kontekst, `s` = stjerne, `⌫` = slet, `t` = timer,
  `x` = markér, `c` = kopiér.

**dodas afvigelser, med vilje:**

- `n`/`w`/`s` bliver — det er GTD's egne statusser og hele pointen med
  tastaturafklaringen. `s` er derfor **Someday**, ikke stjerne.
- »Begynd bare at skrive« bliver: et bogstav uden fokus i et felt eller en række
  åbner kommandobaren med bogstavet i. `/` åbner dermed paletten i
  projekt-tilstand — dodas `/` er en mode i paletten, ikke kun »fokusér søgning«.
- `e` og `x`/`c` (markér/kopiér) findes ikke i doda endnu. `x` og `c` er bevidst
  **frigjort** (før: slet og kontekst), så de ikke betyder noget andet end i de
  andre apps, hvis de en dag kommer.

**Det, der ændrede sig:** slet `x` → `⌫` (Backspace/Delete), kontekst `c` → `#`,
projekt `p` → `m`, og `⌘K` er ny. `⌫` på en række kalder `mit()` (preventDefault +
stopPropagation), så tasten aldrig bliver til browserens »tilbage«. `#` kræver
Shift på mange tastaturer; `raekkeTaster` afviser kun meta/ctrl/alt og læser
`e.key`, så det er tegnet `#`, der sammenlignes.

**`⌘K` mens en dialog er åben** sluger tasten, men flytter ikke fokus: paletten
ligger bag dialogens baggrund, og fokus dernede ville være usynligt. `Esc` først.

**Mærkaterne følger maskinen.** `modTast()` (p8, samme regel som Sagus) viser `⌘`
på Mac/iPhone/iPad og `Ctrl+` ellers — både for `⌘K` og `⌘ enter`. Koden lytter i
forvejen på begge (`metaKey || ctrlKey`).

## Gem og annullér i alle ruder · dato bagefter · indsæt billede (v103, 2026-10-16)

**`⌘ enter` / `Ctrl+enter` gemmer og `Esc` annullerer — i alle ruder** (Andreas,
16-10-2026). Genvejen sad på den enkelte rude og virkede kun, mens fokus var inde
i den; et klik på en chip, der tegner sig om, smed fokus ud på `<body>`, og så
skete der ingenting. Nu er der ÉN lytter på dokumentet (`p1_core`), og den svarer
kun for den **øverste** rude:

- `⌘ enter` trykker på den knap, ruden selv har registreret med
  `bindGemGenvej()`. Har den ingen (»This one, or all future ones?«), sker der
  intet — heller ikke i ruden bagved. Reglen om, at et tastetryk ikke må svare
  på et spørgsmål, står ved magt.
- `Esc` trykker på rudens `[data-esc]`-knap (Cancel/Close/Done), ellers på
  baggrunden. Nøglen og nødkoderne, der kun vises én gang, lytter ikke på
  baggrunden — og lukker derfor heller ikke på `Esc`.
- **Boblefasen** med vilje: kommentarfelterne ejer selv deres `⌘ enter`, og
  lysboksen ejer sin `Esc` i fangfasen.

**En dato sat bagefter flytter også til Next** (§6s gjaldt kun fangsten).
Reglen ligger i `opdaterMedGentagelse`, så web, MCP og genveje deler den: kun fra
`inbox`, kun når status ikke er ændret i samme ombæring (detaljeruden sender altid
sin status — uændret `inbox` = ikke valgt), og udskydelsen følger datoen, medmindre
der er en i forvejen.

**`⌘V` med et skærmbillede i kommandobaren** gav ingenting: et `<input>` kan ikke
rumme et billede. Nu bliver det en ventende fil som ved træk-og-slip, omdøbt fra
`image.png` til »Screenshot ÅÅÅÅ-MM-DD TT.MM.png«, og et tomt felt får titlen
»Screenshot 16 Oct 14:05« markeret, så ét Enter er nok. Ligger der også tekst på
udklipsholderen, indsættes teksten som altid. Detaljeruden vedhæfter et indsat
billede direkte.

## `?` i kommandobaren og × på en ventende fil (2026-10-16)

**`?` alene i kommandobaren åbner Guiden** — ikke genvejsoversigten, som `?`
udenfor feltet viser, fordi Guiden forklarer mere end tasterne og har dem alle under
»All the keys«. Kun når `?` er hele feltet og ingen fil venter. Samme regel i Sagu
(Sagu §65), hvor den åbner oversigten, fordi Sagu ikke har en guide.

**En ventende fil i kommandobaren har et ×.** Et indsat skærmbillede, man
fortrød, kunne kun fjernes med `Esc`, og den tog titlen med. Krydset fjerner kun
filen, og feltet beholder fokus (`mousedown` forhindres). **Krydset på en
vedhæftning i en åben opgave** sås kun ved hover og var derfor usynligt på en
telefon; under `@media (hover: none)` står det nu altid fremme.

## Afkrydsningsringen har sin egen farve (2026-12-06)

Ringen var tegnet med `--border` (#dcd3c7), og i det lyse tema gav det kun
1,23:1 mod baggrunden. Ringen var svær at se, og det er den ene handling, hele
listen handler om (§7e). Den har nu sin egen variabel, `--tick`: **#978a7d** i
lyst (2,8:1), varm som resten og lysere end `--muted`, så den ikke konkurrerer
med teksten. I mørkt havde ringen samme problem (1,32:1); fra v112 er den
**#6b6056** (3,05:1 mod baggrunden, 2,74:1 på en markeret række), altså samme
løft som i lyst.

## Tal eller indsæt: AI'en foreslår, brugeren opretter (2026-12-23)

- **AI'en opretter aldrig noget.** `/api/v1/ai/plan` svarer med forslag, og
  opgaverne laves bagefter gennem det almindelige `/api/v1/capture`. Teksten kan
  være en fremmed mail, så den må gerne påvirke et forslag, men aldrig en
  handling. Modellen får derfor heller ingen værktøjer.
- **Et forslag er en linje i fangstsyntaksen**, ikke et nyt format. Så er chips,
  rettelser, nye projekter og fejl de samme som i kommandobaren.
  `tilLinje()` i `app/ai.js` renser titlen for tegn, parseren ville læse som noget
  andet (`#1`, `@bo`, `//`). En gentagelse, doda ikke forstår, skrives i noten i
  stedet for at forsvinde. Prøverne holder hver form, prompten lover, op mod den
  rigtige parser.
- **Kun navne sendes med**, ikke opgaver: projekter, kontekster og områder.
- **Nøglen følger udbyder og adresse.** Skifter man, skal den tastes igen. Ellers
  ville en Claude-nøgle kunne ende hos en fremmed server.
- **Talen er et særskilt valg**, fordi Claudes API ikke tager imod lyd. Rækkefølge:
  optagelse + udskrift hos OpenAI, hvis der er en nøgle; ellers browserens
  `SpeechRecognition`; ellers kun tekst. Browserens er ikke førstevalg: på iOS 27
  starter den, men svarer aldrig (WebKit-fejl 321436), så efter 8 sekunders
  tavshed peger vinduet på tastaturets mikrofon.
- **En optagelse må ikke gå tabt.** Lykkes udskriften ikke, beholdes den til et
  nyt forsøg, også hvis vinduet lukkes (men ikke efter en genindlæsning). Et klik
  ved siden af vinduet lukker det ikke, mens der optages.
- **Fejl fra udbyderen er 422, aldrig 502**, som Cloudflare erstatter med sin
  egen side.
- **Mikrofonen vises kun, når en AI er koblet til.** Uden den er doda uændret.
