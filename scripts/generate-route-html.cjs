/**
 * scripts/generate-route-html.cjs
 *
 * Post-build static route HTML & semantic fallback generator for MedAT Prep.
 * 1. Emits dist/<route>/index.html ONLY for canonical routes + explicit noindex app routes
 *    (skips 301-redirected alias routes so Vercel handles redirects cleanly without duplicate files).
 * 2. Injects route-specific <title>, <meta name="description">, <meta name="robots">,
 *    <link rel="canonical">, Open Graph, Twitter cards, and Schema.org JSON-LD.
 * 3. Populates <div id="root"> with semantic fallback HTML (H1, H2s, factual domain copy,
 *    and canonical internal navigation links) so non-JS crawlers, Googlebot Wave 1,
 *    and AI search bots never receive a 0-word empty shell. ReactDOM.createRoot()
 *    cleanly mounts the interactive SPA over it on client boot.
 */

const fs = require("fs");
const path = require("path");

const DIST_DIR = path.join(__dirname, "../dist");
const BASE_INDEX_PATH = path.join(DIST_DIR, "index.html");

if (!fs.existsSync(BASE_INDEX_PATH)) {
  console.error("Error: dist/index.html not found. Run vite build first.");
  process.exit(1);
}

function escapeAttr(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const seoTsContent = fs.readFileSync(path.join(__dirname, "../src/lib/seo.ts"), "utf8");
const routeBlockRegex = /"(\/[a-z0-9\-_]*)":\s*\{([\s\S]*?)\},/g;
const routes = {};

let match;
while ((match = routeBlockRegex.exec(seoTsContent)) !== null) {
  const routeKey = match[1];
  const block = match[2];

  const titleMatch = block.match(/title:\s*"([^"]+)"/);
  const descMatch = block.match(/description:\s*"([^"]+)"/);
  const canMatch = block.match(/canonical:\s*"([^"]+)"/);
  const kwMatch = block.match(/keywords:\s*"([^"]+)"/);
  const ogMatch = block.match(/ogType:\s*"([^"]+)"/);
  const noindex = /noindex:\s*true/.test(block);

  if (titleMatch && descMatch && canMatch) {
    routes[routeKey] = {
      title: titleMatch[1],
      description: descMatch[1],
      canonical: canMatch[1],
      keywords: kwMatch ? kwMatch[1] : "",
      ogType: ogMatch ? ogMatch[1] : "website",
      noindex,
    };
  }
}

const TOP_NAV_LINKS = [
  { href: "/", label: "Startseite" },
  { href: "/medat-vorbereitung", label: "MedAT-Guide" },
  { href: "/medat-rechner", label: "MedAT-Rechner" },
  { href: "/einstufungstest", label: "Einstufungstest" },
  { href: "/bms-masterplan-vorbereitung", label: "BMS" },
  { href: "/kff-strategie-schnellste-punkte", label: "KFF" },
  { href: "/medat-2027-termine-fristen", label: "Termine 2027" },
  { href: "/blog", label: "Ratgeber" },
];

const FOOTER_GROUPS = [
  {
    title: "Vorbereitung",
    links: [
      { href: "/medat-vorbereitung", label: "MedAT 2027 Leitfaden" },
      { href: "/medat-rechner", label: "MedAT Punkterechner" },
      { href: "/einstufungstest", label: "Gratis Einstufungstest" },
      { href: "/bms-masterplan-vorbereitung", label: "BMS-Masterplan" },
      { href: "/kff-strategie-schnellste-punkte", label: "KFF-Systemtraining" },
      { href: "/tv-sek-emotionen-textverstaendnis", label: "Textverständnis & SEK" },
    ],
  },
  {
    title: "Ratgeber & Daten",
    links: [
      { href: "/medat-2027-termine-fristen", label: "Termine & Fristen 2027" },
      { href: "/quoten-bewerberzahlen-analyse", label: "Quoten & Bewerberzahlen" },
      { href: "/medat-kurs-vergleich", label: "Vorbereitungskurs-Vergleich" },
      { href: "/testtag-protokoll-mentale-staerke", label: "Testtag-Protokoll" },
      { href: "/medat-telegram-gruppe", label: "Telegram-Gruppe 2027" },
      { href: "/blog", label: "Blog & Wissens-Hub" },
    ],
  },
  {
    title: "Recht & Vertrauen",
    links: [
      { href: "/ueber-uns", label: "Über uns (Wien)" },
      { href: "/kontakt", label: "Kontakt & Support" },
      { href: "/datenschutz", label: "Datenschutz (DSGVO)" },
      { href: "/agb", label: "AGB & Widerruf" },
      { href: "/haftungsausschluss", label: "Haftungsausschluss" },
      { href: "/impressum", label: "Impressum (§ 5 ECG)" },
    ],
  },
];

const ROUTE_FALLBACKS = {
  "/": {
    h1: "MedAT 2027 gezielt bestehen — mit adaptivem Lernplan",
    lead: "MedAT Prep ist die digitale Vorbereitungsplattform aus Wien für Humanmedizin (MedAT-H) und Zahnmedizin (MedAT-Z) an MedUni Wien, MedUni Innsbruck, MedUni Graz und JKU Linz.",
    sections: [
      {
        h2: "Alle vier Testteile strukturiert trainieren",
        body: "Der MedAT-H bewertet den Basiskenntnistest Medizinische Studien (BMS) mit 40 % (94 Fragen aus Biologie, Chemie, Physik und Mathematik), die Kognitiven Fähigkeiten und Fertigkeiten (KFF) mit 40 %, Textverständnis (TV) mit 10 % und Sozial-emotionale Kompetenzen (SEK) mit 10 %. Beim MedAT-Z entfallen Textverständnis und Implikationen erkennen; die Gewichtung beträgt BMS 40 %, KFF 30 %, Manuelle Fertigkeiten (Drahtbiegen und Formen spiegeln) 20 % und SEK 10 %.",
        bullets: [
          "Kostenloser 24-Fragen-Einstufungstest mit sofortiger Auswertung über alle Module",
          "Über 5.000 BMS-Übungsfragen entlang des offiziellen VMC-Stichwortkatalogs mit Rechenwegen",
          "Adaptiver Lernplan, KFF-Generatoren (Loci-Ausweise, Zahlenfolgen, Figuren, Wortflüssigkeit) und Generalproben",
          "Interaktiver MedAT-Punkterechner für Cut-off-Vergleiche in AT-, EU- und Nicht-EU-Quote",
        ],
      },
      {
        h2: "Wichtige Eckdaten für den MedAT 2027",
        body: "Die offizielle Online-Anmeldung und Bezahlung des Kostenbeitrags auf medizinstudieren.at läuft von 1. bis 31. März 2027. Der Testtag findet am Freitag, 9. Juli 2027 gleichzeitig in Wien, Innsbruck, Graz und Linz statt. Die Ergebnisse folgen ab Kalenderwoche 32.",
      },
    ],
  },
  "/einstufungstest": {
    h1: "Kostenloser MedAT Einstufungstest 2027: Wo stehst du heute?",
    lead: "Finde in 8 bis 10 Minuten heraus, welche Themen im BMS, bei den Kognitiven Fähigkeiten (KFF), im Textverständnis (TV) und bei SEK bereits sitzen und wo deine größten Punktehebel liegen.",
    sections: [
      {
        h2: "Aufbau der 24 Orientierungsfragen",
        body: "Unser kostenloser MedAT-H & MedAT-Z Einstufungstest simuliert den offiziellen Zeitdruck kompakter Einzelaufgaben ohne Taschenrechner oder Formelsammlung. Direkt nach Abschluss erhältst du ein klares Stärken-Schwächen-Profil und eine realistische Stundenempfehlung bis zum Testtag am 9. Juli 2027.",
        bullets: [
          "BMS (10 Fragen): Biologie (3), Chemie (3), Physik (2) und Mathematik (2) nach VMC-Katalog",
          "KFF (6 Aufgaben): Zahlenfolgen, Figuren zusammensetzen, Wortflüssigkeit und Implikationen",
          "Textverständnis (4 Fragen): Evidenzbasiertes Prüfen streng anhand der Textgrundlage",
          "SEK (4 Aufgaben): Emotionen regulieren, Emotionen erkennen und Soziales Entscheiden",
        ],
      },
      {
        h2: "Vom Standortcheck zum individuellen Lernplan",
        body: "Nach der Auswertung kannst du deinen erreichten Gesamtwert im MedAT-Punkterechner simulieren oder direkt mit dem BMS-Masterplan und dem täglichen KFF-Systemtraining starten.",
      },
    ],
  },
  "/medat-rechner": {
    h1: "MedAT Rechner 2027: Gesamtwert, Punkteverteilung & Grenzränge",
    lead: "Berechne deinen prozentualen Gesamtwert exakt nach dem offiziellen Auswertungsmodell von medizinstudieren.at für Humanmedizin (MedAT-H) und Zahnmedizin (MedAT-Z).",
    sections: [
      {
        h2: "Offizielle Gewichtung für MedAT-H und MedAT-Z",
        body: "Im MedAT zählt jede richtige Antwort einen Punkt, falsche Antworten ergeben keinen Abzug. Jeder Hauptblock wird separat prozentual ausgewertet und anschließend mit seinem gesetzlichen Gewicht zum Gesamtwert kombiniert.",
        bullets: [
          "MedAT-H Gewichtung: BMS 40 % (94 Fragen) + KFF 40 % (75 Fragen) + TV 10 % (12 Fragen) + SEK 10 % (ER, EE, SE)",
          "MedAT-Z Gewichtung: BMS 40 % (94 Fragen) + KFF 30 % (65 Fragen ohne Implikationen) + MF 20 % (Drahtbiegen & Formen spiegeln) + SEK 10 %",
          "Standort- & Quotenvergleich für MedUni Wien, MedUni Innsbruck, MedUni Graz und JKU Linz (AT 75 %, EU 20 %, Nicht-EU 5 %)",
        ],
      },
      {
        h2: "Welcher Testteil hat den größten Punktehebel?",
        body: "Da alle Blöcke prozentual eingehen, entspricht eine einzelne Frage im Textverständnis (10 % auf 12 Fragen ≈ 0,83 Prozentpunkte Gesamtwert) fast doppelt so viel wie eine einzelne BMS-Frage (40 % auf 94 Fragen ≈ 0,43 Prozentpunkte). Nutze die Hebelanalyse, um gezielt die effizientesten Trainingsbereiche auszuwählen.",
      },
    ],
  },
  "/medat-vorbereitung": {
    h1: "MedAT Vorbereitung 2027: Der ultimative Leitfaden zum Studienplatz",
    lead: "Von den Grundlagen bis zur 80-%-Marke: Alles über Prüfungsaufbau, den 16-Wochen-Lernplan, Active Recall, Spaced Repetition und die häufigsten Fehler bei der Vorbereitung auf Wien, Graz, Innsbruck und Linz.",
    sections: [
      {
        h2: "Prüfungsaufbau, Gewichtung & Lernumfang",
        body: "Insgesamt vergeben die vier öffentlichen Medizinischen Universitäten Österreichs rund 1.950 Studienplätze im Verhältnis 75 % Österreicher-Quote, 20 % EU-Quote und 5 % Nicht-EU-Quote. Für eine Zulassung zählt dein relativer Rangplatz innerhalb deines Kontingents — historisch reichten je nach Standort und Quote meist rund 77 % bis 82 % Gesamtwert.",
        bullets: [
          "MedAT-H Blöcke: BMS 40 % (94 Fragen in 75 Min.), KFF 40 % (5 Untertests), TV 10 % (12 Fragen), SEK 10 %",
          "MedAT-Z Blöcke: BMS 40 %, KFF 30 % (ohne Implikationen), Manuelle Fertigkeiten 20 %, SEK 10 %",
          "Empfohlene Netto-Lernzeit: ca. 350 bis 500 Stunden über 4 bis 6 Monate vor dem 9. Juli 2027",
          "Mindestens 4 vollständige 5,5-Stunden-Generalproben unter realem Prüfungstakt einplanen",
        ],
      },
      {
        h2: "Die 5 häufigsten Fehler in der MedAT-Vorbereitung",
        body: "Passives Durchlesen von Lehrbüchern ohne Selbstabfrage erzeugt eine Illusion des Wissens. Wer dagegen ab Woche 1 konsequent auf Active Recall mit Single-Choice-Fragen, täglichen 25-Minuten-KFF-Drills und einem Fehlerprotokoll setzt, spart Zeit und vermeidet unnötige Kurskosten.",
      },
    ],
  },
  "/medat-kurs-vergleich": {
    h1: "MedAT Vorbereitungskurse im Vergleich 2027: Präsenzkurs vs. Lernsoftware",
    lead: "Braucht man wirklich einen 1.500-Euro-Präsenzkurs, um den MedAT zu bestehen? Ein nüchterner Vergleich von Kosten, Didaktik, Übungsumfang und Zeitersparnis.",
    sections: [
      {
        h2: "Frontalunterricht gegen aktives Systemtraining",
        body: "Während klassische Vorbereitungskurse oft 1.200 € bis 2.500 € kosten und Stoff in kompakten Wochenendblöcken frontal vortragen, erfordert der MedAT langfristiges Wiederholen über Monate. Insbesondere bei Kognitiven Fähigkeiten (KFF) lassen sich Muster wie Zahlenfolgen oder Gedächtnis-Ausweise durch endlose algorithmische Übungsgänge deutlich nachhaltiger festigen als durch einmalige Vorträge.",
        bullets: [
          "Kostenvergleich: Kostenloser Basis-Zugang (200 Aufgaben + Einstufungstest) und Jahreszugang für 39 € gegenüber Präsenzkursen ab 1.200 €+",
          "Didaktischer Vergleich: Sofortiges Feedback nach 47,9 Sekunden pro BMS-Frage statt passivem Mitschreiben",
          "Vollständige Abdeckung des offiziellen VMC-Stichwortkatalogs sowie 4 realitätsnahe Generalproben",
        ],
      },
      {
        h2: "Für wen sich welche Lernform eignet",
        body: "Wer eigenständig nach klarem Wochenplan arbeitet, profitiert maximal von adaptiver Software, Spaced-Repetition-Wiederholungslisten und der kostenlosen Wiener Lerngruppe über unsere Telegram-Community.",
      },
    ],
  },
  "/medat-2027-termine-fristen": {
    h1: "MedAT 2027 Fristen, Termine & Gebühren — Offizieller Leitfaden",
    lead: "Alle offiziellen Termine für Humanmedizin (MedAT-H) und Zahnmedizin (MedAT-Z) an den Medizinischen Universitäten Wien, Innsbruck, Graz und JKU Linz auf einen Blick.",
    sections: [
      {
        h2: "Zeitplan von Anmeldung bis Studienplatzzusage",
        body: "Die Zulassungsverfahren werden zentral über das Portal medizinstudieren.at abgewickelt. Alle Fristen sind gesetzliche Ausschlussfristen — eine Nachreichung oder verspätete Überweisung ist nicht möglich.",
        bullets: [
          "Internet-Anmeldung & Zahlung des Kostenbeitrags: 01.03.2027 bis 31.03.2027 (verbindliche Ausschlussfrist)",
          "Kostenbeitrag: 110 € fristgerecht per Kreditkarte, EPS oder Überweisung mit exakter Zahlungsreferenz",
          "Testtag MedAT-H und MedAT-Z: Freitag, 09.07.2027 (Einlass morgens ab ca. 07:30 Uhr an allen Standorten)",
          "Bekanntgabe der Testergebnisse und Studienplatzvergabe: ab Kalenderwoche 32 / August 2027",
        ],
      },
      {
        h2: "Häufige Formfehler bei Anmeldung und Testtag vermeiden",
        body: "Überprüfe bei der Überweisung die persönliche Bearbeitungsnummer im Verwendungszweck, nutze vorzugsweise Kreditkarte oder EPS-Sofortzahlung und nimm einen gültigen amtlichen Lichtbildausweis zum Testort mit.",
      },
    ],
  },
  "/bms-masterplan-vorbereitung": {
    h1: "Der BMS-Masterplan: Biologie, Chemie, Physik & Mathematik meistern",
    lead: "So strukturierst du den gesamten VMC-Stichwortkatalog in 16 Wochen — mit klarer Gewichtung nach den 94 Prüfungsfragen und Fokus auf die wichtigsten Trennschärfe-Themen.",
    sections: [
      {
        h2: "Aufbau und Fragenverteilung im BMS (40 % des MedAT)",
        body: "Der Basiskenntnistest für Medizinische Studien umfasst 94 Single-Choice-Fragen in 75 Minuten — das entspricht exakt 47,9 Sekunden pro Frage ohne Taschenrechner. Taschenrechner und Formelsammlungen sind nicht erlaubt.",
        bullets: [
          "Biologie (40 Fragen, 30 Min.): Zellbiologie, Humangenetik, Evolution, Immunsystem und menschliche Organphysiologie",
          "Chemie (24 Fragen, 18 Min.): Atombau, Stöchiometrie, Säure-Base-Gleichgewichte, Redox und funktionelle Gruppen",
          "Physik (18 Fragen, 16 Min.): Mechanik, Elektrizitätslehre, Optik, Thermodynamik und Einheitenumrechnung",
          "Mathematik (12 Fragen, 11 Min.): Zehnerpotenzen, Prozentrechnung, Vektorrechnung und Geometrie im Kopf",
        ],
      },
      {
        h2: "Active Recall statt Textmarker: Dein 16-Wochen-Takt",
        body: "Löse von Woche 1 an Themenfragen nach dem Testing-Effect, pflege ein konsequentes Fehlerlogbuch und wiederhole schwache VMC-Stichworte in wachsenden Abständen bis zum 9. Juli 2027.",
      },
    ],
  },
  "/kff-strategie-schnellste-punkte": {
    h1: "KFF-Strategie: Warum Kognitive Fähigkeiten deine schnellsten Punkte bringen",
    lead: "40 % des MedAT-H (und 30 % des MedAT-Z) hängen an fünf bzw. vier rein logisch-kognitiven Untertests — ganz ohne Auswendiglernen großer Lehrbücher.",
    sections: [
      {
        h2: "Die 5 Untertests der Kognitiven Fähigkeiten und Fertigkeiten",
        body: "Jeder KFF-Untertest besitzt feste Regeln und einen engen Zeitrahmen. Regelmäßige 25-Minuten-Einheiten steigern Verarbeitungsgeschwindigkeit und Trefferquote über 12 bis 16 Wochen erheblich.",
        bullets: [
          "Figuren zusammensetzen (15 Aufgaben, 20 Min.): Systematisches Abgleichen markanter Kanten, Winkel und Flächen",
          "Gedächtnis & Merkfähigkeit (8 Min. Einprägen + 25 Fragen in 15 Min.): Loci-Methode für Allergieausweise und Patientendaten",
          "Zahlenfolgen (10 Aufgaben, 15 Min.): Differenzenreihen, alternierende Sprünge, Fibonacci-Varianten und Multiplikationsketten",
          "Wortflüssigkeit (15 Aufgaben, 20 Min.): Vokalanker-Methode sowie häufige Präfixe und Suffixe deutscher Substantive",
          "Implikationen erkennen (10 Aufgaben, 10 Min., nur MedAT-H): Aussagenlogik exakt mit Mengendiagrammen prüfen",
        ],
      },
      {
        h2: "Warum KFF-Training BMS-Pauken oft schlägt",
        body: "Da kein endloses Faktenwissen geprüft wird, zählt Routine unter Stoppuhr: Wer Muster automatisiert, gewinnt wertvolle Sicherheit für den gesamten Nachmittagsblock.",
      },
    ],
  },
  "/quoten-bewerberzahlen-analyse": {
    h1: "MedAT Quoten & Bewerberzahlen: Was die Grenzwerte wirklich bedeuten",
    lead: "Österreicher-Quote (75 %), EU-Quote (20 %) und Nicht-EU-Quote (5 %) nach § 71b Universitätsgesetz objektiv erklärt — für MedUni Wien, Innsbruck, Graz und Linz.",
    sections: [
      {
        h2: "Das österreichische Quotenmodell im Medizinstudium",
        body: "Auf rund 1.950 bundesweite Studienplätze bewerben sich jährlich rund 16.000 bis 17.000 gemeldete Personen, wovon typischerweise etwa 13.000 tatsächlich antreten. Entscheidend ist nicht der absolute Prozentwert eines Vorjahres, sondern dein Rangplatz innerhalb deiner jeweiligen Quote.",
        bullets: [
          "Österreich-Quote (mind. 75 %): ca. 1.460+ Studienplätze für Personen mit österreichischer Matura bzw. Gleichgestellte",
          "EU-Quote (max. 20 %): hochkompetitives Feld bis ca. 390 Plätze für Bewerber:innen aus Deutschland und dem EU-Raum",
          "Nicht-EU-Quote (max. 5 %): knapp 98 Studienplätze im Drittstaatenkontingent an allen vier Standorten",
        ],
      },
      {
        h2: "Standortvergleich Wien, Graz, Innsbruck und Linz",
        body: "Historisch lagen die Zulassungsschwellen in allen vier Städten nahe beieinander — häufig zwischen 76,5 % und 79,5 % in der AT-Quote sowie ca. 80 % bis 82,5 % in der EU-Quote. Simuliere deinen eigenen Stand im MedAT-Rechner.",
      },
    ],
  },
  "/tv-sek-emotionen-textverstaendnis": {
    h1: "Textverständnis & SEK: Die unterschätzten 20 % für deinen Studienplatz",
    lead: "Viele Bewerber:innen konzentrieren sich ausschließlich auf BMS und KFF — dabei entscheiden Textverständnis (10 %) und Sozial-emotionale Kompetenzen (10 %) oft über die Vergabe der letzten Grenzplätze.",
    sections: [
      {
        h2: "Textverständnis (TV): Strikte Texttreue ohne Vorwissen",
        body: "Im MedAT-H beantwortest du 12 anspruchsvolle Fragen zu wissenschaftlichen Texten in 35 Minuten (im MedAT-Z entfällt TV). Entscheidend ist die Scanning-Technik: Markiere Schlüsselbegriffe aus den Antwortoptionen und überprüfe Kausalität, Einschränkungen und Verneinungen ausschließlich am Wortlaut des Textes — niemals anhand von eigenem medizinischem Vorwissen.",
        bullets: [
          "Häufige Distraktoren: unzulässige Verallgemeinerungen ('immer', 'nie'), Verdrehungen von Ursache und Wirkung, fachlich wahre aber textfremde Aussagen",
          "SEK im MedAT-H und MedAT-Z: 10 % Gesamtwertung aus Emotionen regulieren (ER), Emotionen erkennen (EE) und Soziales Entscheiden (SE)",
          "Soziales Entscheiden basiert maßgeblich auf konsistenten ethischen Maßstäben und postkonventioneller Argumentation nach Kohlberg",
        ],
      },
      {
        h2: "Gezieltes Training vor dem Testtag",
        body: "Trainiere medizinethische Fallvignetten und systematische Emotionsbewertungen regelmäßig, statt SEK am Vorabend dem Bauchgefühl zu überlassen.",
      },
    ],
  },
  "/testtag-protokoll-mentale-staerke": {
    h1: "Testtag-Protokoll: Mentale Stärke, Pausenmanagement & Packliste",
    lead: "Ein 8-stündiger Prüfungstag in den Messehallen von Wien, Graz, Innsbruck oder am Campus in Linz verlangt saubere Logistik, stabile Energie in der Mittagspause und mentale Reset-Routinen.",
    sections: [
      {
        h2: "Was ins durchsichtige Plastiksackerl gehört",
        body: "In den Prüfungshallen herrschen strenge Ordnungsregeln. Bereite dein transparentes Plastiksackerl und deinen gültigen amtlichen Lichtbildausweis bereits am Vortag vollständig vor.",
        bullets: [
          "Gültiger Reisepass oder Personalausweis (zwingend für Einlass und Platzkontrolle)",
          "Zugelassene schwarze Kugelschreiber bzw. Schreibmaterial gemäß offizieller Einladungsmail",
          "Transparentes Sackerl, ruhige analoge Armbanduhr ohne Wecker/Smart-Funktion, Ohrstöpsel und Taschentücher",
          "Verpflegung für die 60-Minuten-Mittagspause: komplexe Kohlenhydrate, Nüsse und Wasser statt stark zuckerhaltiger Snacks",
        ],
      },
      {
        h2: "Uhrzeiten und mentale Block-Resets",
        body: "Der Vormittag (ab ca. 08:30 Uhr) prüft BMS sowie je nach Schiene Textverständnis oder Manuelle Fertigkeiten. Nach der einstündigen Pause folgen KFF und SEK. Nutze die Pause zum mentalen Reset — abgeschlossene Untertests werden nicht mehr nachgerechnet.",
      },
    ],
  },
  "/medat-telegram-gruppe": {
    h1: "MedAT 2027 Telegram-Gruppe: Kostenlose Lerngruppe für Österreich",
    lead: "Tausche dich direkt mit zukünftigen Medizinstudierenden für MedUni Wien, Innsbruck, Graz und JKU Linz aus — zu Lernplänen, kniffligen BMS-Aufgaben, KFF-Methoden und Prüfungsfristen.",
    sections: [
      {
        h2: "Was dich in der MedAT Prep Community erwartet",
        body: "Gemeinsam durchzuhalten reduziert Prüfungsstress spürbar. In unserer moderierten Telegram-Gruppe vernetzen sich Bewerber:innen aller vier Standorte sowie der Human- und Zahnmedizin.",
        bullets: [
          "Tägliche Lernpartner:innen für Wien, Graz, Innsbruck, Linz und Online-Lernsessions",
          "Erinnerungen an wichtige Anmeldefristen (1.–31. März 2027) und Testtag-Updates",
          "Fachlicher Austausch zu Biologie-, Chemie-, Physik- und Mathematik-Lösungswegen",
        ],
      },
      {
        h2: "Direkt einsteigen & Wissen kombinieren",
        body: "Kombiniere den Austausch in der Gruppe mit dem kostenlosen Einstufungstest und dem MedAT-Punkterechner auf unserer Plattform.",
      },
    ],
  },
  "/blog": {
    h1: "MedAT 2027 Ratgeber & Wissens-Hub",
    lead: "Evidenzbasierte Strategien, offizielle Fristen-Updates, VMC-BMS-Anleitungen, KFF-Methoden und Quotenanalysen für MedAT-H und MedAT-Z.",
    sections: [
      {
        h2: "Alle Leitfäden und Tools auf einen Blick",
        body: "Unser Wissens-Hub bündelt alle kostenlosen Fachartikel und interaktiven Werkzeuge rund um den Aufnahmetest für Human- und Zahnmedizin in Österreich.",
        bullets: [
          "MedAT Vorbereitung 2027: Der komplette 16-Wochen-Leitfaden",
          "MedAT 2027 Termine, Anmeldung (1.–31. März) & Testtag (9. Juli 2027)",
          "BMS-Masterplan: Biologie, Chemie, Physik und Mathematik nach VMC-Katalog",
          "KFF-Strategie: Loci-Methode, Zahlenfolgen, Figuren zusammensetzen und Wortflüssigkeit",
          "Quoten- und Bewerberzahlen-Analyse nach § 71b UG sowie Kurs-Vergleich",
          "Textverständnis & SEK Strategien sowie das Testtag-Protokoll für alle Messehallen",
        ],
      },
    ],
  },
  "/ueber-uns": {
    h1: "Über MedAT Prep — Unser Wiener Team, Mission & Didaktik",
    lead: "MedAT Prep wurde in Wien entwickelt, um medizinisch fundierte und faire Aufnahmetest-Vorbereitung ohne überteuerte 1.500-Euro-Kurse für alle zugänglich zu machen.",
    sections: [
      {
        h2: "Wissenschaftliche Didaktik statt Frontalunterricht",
        body: "Unser Team aus Wiener Mediziner:innen, Kognitionspsycholog:innen und Lernsoftware-Entwickler:innen setzt konsequent auf Active Recall, Spaced Repetition und transparente Testsimulationen entlang des offiziellen VMC-Stichwortkatalogs.",
        bullets: [
          "Standort Wien (Praterstraße 1, 1020 Wien) mit direktem Support auf Deutsch",
          "Kostenloser Basis-Zugang und Einstufungstest dauerhaft gratis ohne versteckte Kosten",
          "100 % DSGVO-konforme Datenhaltung innerhalb der Europäischen Union",
        ],
      },
    ],
  },
  "/kontakt": {
    h1: "Kontakt & Support — Schnelle Hilfe für deine MedAT-Vorbereitung",
    lead: "Fragen zum Lernplan, technischen Funktionen, Fachaufgaben oder zu deinem Zugang? Unser Wiener Support-Team hilft dir direkt weiter.",
    sections: [
      {
        h2: "Direkte Erreichbarkeit & Servicezeiten",
        body: "Du erreichst uns jederzeit per E-Mail an medatprep@gmail.com oder über das Support-Formular direkt auf dieser Seite. Vertragliche Anliegen wie das gesetzliche 14-Tage-Widerrufsrecht nach FAGG bearbeiten wir unkompliziert und ohne Hürden.",
        bullets: [
          "Support-E-Mail: medatprep@gmail.com",
          "Montag bis Freitag 08:30 – 19:00 Uhr, Samstag 09:00 – 14:00 Uhr",
          "Standort: MedAT Prep GmbH, Praterstraße 1, 1020 Wien, Österreich",
        ],
      },
    ],
  },
  "/datenschutz": {
    h1: "Datenschutzerklärung (DSGVO) — Deine Lerndaten bleiben privat",
    lead: "Informationen zur Verarbeitung personenbezogener Daten gemäß DSGVO und österreichischem Datenschutzgesetz (DSG) bei der Nutzung von medatprep.at.",
    sections: [
      {
        h2: "Europäisches Hosting & Betroffenenrechte",
        body: "Verantwortlich ist die MedAT Prep GmbH, Praterstraße 1, 1020 Wien (E-Mail: medatprep@gmail.com). Benutzerkonten und Lernstatistiken werden verschlüsselt auf EU-Servern verarbeitet und niemals an Dritte verkauft. Dir stehen jederzeit Auskunft, Berichtigung, Löschung, Einschränkung und Datenübertragbarkeit gemäß Art. 15–20 DSGVO zu.",
      },
    ],
  },
  "/agb": {
    h1: "Allgemeine Geschäftsbedingungen & Gesetzliches Widerrufsrecht (FAGG)",
    lead: "Transparente Vertragsbedingungen nach österreichischem Konsumentenschutzgesetz (KSchG) und Fern- und Auswärtsgeschäfte-Gesetz (FAGG).",
    sections: [
      {
        h2: "14 Tage gesetzliches Rücktrittsrecht ohne Risiko",
        body: "Verbraucher:innen können geschlossene Verträge binnen 14 Tagen ab Vertragsabschluss ohne Angabe von Gründen per formloser E-Mail an medatprep@gmail.com widerrufen. Es gilt österreichisches Recht.",
      },
    ],
  },
  "/impressum": {
    h1: "Impressum & Offenlegung gemäß § 5 ECG und § 25 Mediengesetz",
    lead: "Gesetzliche Unternehmensangaben der MedAT Prep GmbH mit Sitz in Wien, Österreich.",
    sections: [
      {
        h2: "Unternehmensdaten & Kontakt",
        body: "MedAT Prep GmbH, Praterstraße 1, 1020 Wien, Österreich. Kontakt: medatprep@gmail.com. Zweck des Angebots ist die unabhängige digitale Prüfungsvorbereitung auf den MedAT-H und MedAT-Z.",
      },
    ],
  },
  "/haftungsausschluss": {
    h1: "Haftungsausschluss & Unabhängigkeitserklärung (MedUni)",
    lead: "MedAT Prep ist eine unabhängige E-Learning-Plattform und steht in keiner offiziellen Verbindung zu den Medizinischen Universitäten.",
    sections: [
      {
        h2: "Hinweis zu offiziellen Prüfungsquellen & Zulassung",
        body: "Offizielle und rechtsverbindliche Informationen zu Anmeldung, Fristen und Stichwortlisten veröffentlichen ausschließlich die Medizinischen Universitäten Wien, Innsbruck, Graz und JKU Linz auf medizinstudieren.at. MedAT Prep trifft keinerlei Zulassungs- oder Auswahlentscheidungen.",
      },
    ],
  },
};

function buildFallbackHtml(route, meta) {
  if (meta.noindex) {
    return `<div data-ssr-fallback="true" style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:48px auto;padding:0 20px;color:#111827"><main><h1>${escapeHtml(
      meta.title.split("|")[0].trim()
    )}</h1><p>${escapeHtml(meta.description)}</p><p><a href="/">Zur Startseite von MedAT Prep</a></p></main></div>`;
  }

  const content = ROUTE_FALLBACKS[route] || {
    h1: meta.title.split("|")[0].trim(),
    lead: meta.description,
    sections: [],
  };

  const topNavHtml = TOP_NAV_LINKS.map(
    (item) => `<a href="${item.href}">${escapeHtml(item.label)}</a>`
  ).join(" | ");

  const sectionsHtml = (content.sections || [])
    .map((sec) => {
      const bulletsHtml =
        sec.bullets && sec.bullets.length
          ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
          : "";
      return `<section><h2>${escapeHtml(sec.h2)}</h2><p>${escapeHtml(sec.body)}</p>${bulletsHtml}</section>`;
    })
    .join("");

  const footerColsHtml = FOOTER_GROUPS.map(
    (col) =>
      `<section><h2>${escapeHtml(col.title)}</h2><ul>${col.links
        .map((l) => `<li><a href="${l.href}">${escapeHtml(l.label)}</a></li>`)
        .join("")}</ul></section>`
  ).join("");

  return [
    `<div data-ssr-fallback="true" style="font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:24px 20px;color:#111827;line-height:1.6">`,
    `<header><nav aria-label="Hauptnavigation">${topNavHtml}</nav></header>`,
    `<main><article>`,
    `<h1>${escapeHtml(content.h1)}</h1>`,
    `<p>${escapeHtml(content.lead)}</p>`,
    sectionsHtml,
    `</article></main>`,
    `<footer><nav aria-label="Seitenverzeichnis">${footerColsHtml}</nav></footer>`,
    `</div>`,
  ].join("");
}

function getRouteStructuredData(route, meta) {
  const org = {
    "@type": "EducationalOrganization",
    "@id": "https://medatprep.at/#org",
    name: "MedAT Prep",
    url: "https://medatprep.at/",
    logo: "https://medatprep.at/logo.png",
    description: "Österreichs interaktive Vorbereitungsplattform für den MedAT 2027.",
    sameAs: ["https://t.me/medat_prep"],
  };

  const breadcrumbs = {
    "@type": "BreadcrumbList",
    "@id": `${meta.canonical}#breadcrumb`,
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://medatprep.at/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: meta.title.split("—")[0].split(":")[0].trim(),
        item: meta.canonical,
      },
    ],
  };

  const graph = [org, breadcrumbs];

  if (route === "/medat-rechner") {
    graph.push({
      "@type": "WebApplication",
      "@id": `${meta.canonical}#app`,
      name: "MedAT-H & MedAT-Z Gesamtwert Rechner 2027",
      description: meta.description,
      url: meta.canonical,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      inLanguage: "de-AT",
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    });
    graph.push({
      "@type": "FAQPage",
      "@id": `${meta.canonical}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "Wie wird der MedAT-H Gesamtwert exakt berechnet?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Laut offizieller Auswertung zählt jede richtige Antwort 1 Punkt ohne Abzug. Pro Hauptblock wird der Prozentanteil gewichtet: BMS 40 % (94 Fragen), KFF 40 % (75 Fragen), Textverständnis 10 % (12 Fragen) und SEK 10 %.",
          },
        },
        {
          "@type": "Question",
          name: "Wie unterscheidet sich die Berechnung beim MedAT-Z (Zahnmedizin)?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Beim MedAT-Z entfallen Textverständnis und Implikationen erkennen. Die Gewichtung beträgt BMS 40 %, KFF 30 % (65 Fragen), Manuelle Fertigkeiten (Drahtbiegen und Formen spiegeln) 20 % und SEK 10 %.",
          },
        },
      ],
    });
  } else if (route.includes("kurs-vergleich")) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${meta.canonical}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "Lohnt sich ein 1.500 € MedAT Präsenzkurs?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Digitale Lernsoftware wie MedAT Prep deckt den gesamten VMC-Stichwortkatalog mit über 5.000 Fragen, KFF-Drilltools und Generalproben flexibel und zu einem Bruchteil klassischer Kurskosten ab.",
          },
        },
        {
          "@type": "Question",
          name: "Wie bereite ich mich am besten auf den MedAT 2027 vor?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Die effektivste Vorbereitung kombiniert systematisches Lernen des offiziellen VMC-BMS-Katalogs mit täglichem KFF-Drill (Zahlenfolgen, Figuren, Gedächtnis) und mehreren realistischen Generalproben unter Prüfungszeit.",
          },
        },
      ],
    });
  } else if (route.includes("termine")) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${meta.canonical}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "Wann ist die Anmeldung für den MedAT 2027?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Die offizielle Internet-Anmeldung für den MedAT 2027 läuft von 1. bis 31. März 2027 auf medizinstudieren.at.",
          },
        },
        {
          "@type": "Question",
          name: "Wie hoch ist die MedAT-Kostenbeitragsgebühr?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Der Kostenbeitrag der Medizinischen Universitäten beträgt 110 Euro und muss fristgerecht im März eingezahlt werden.",
          },
        },
        {
          "@type": "Question",
          name: "Wann findet der MedAT 2027 Testtag statt?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Der MedAT 2027 Testtag findet am Freitag, 9. Juli 2027 zeitgleich an den Standorten Wien, Graz, Innsbruck und Linz statt.",
          },
        },
      ],
    });
  } else if (route.includes("quoten")) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${meta.canonical}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "Wie ist die MedAT Quotenregelung aufgebaut?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Mindestens 75 % der Humanmedizin-Studienplätze sind für Bewerber:innen mit österreichischem Reifezeugnis reserviert (Österreich-Quote), maximal 20 % für EU-Bürger:innen und maximal 5 % für Nicht-EU-Bürger:innen.",
          },
        },
        {
          "@type": "Question",
          name: "Welcher Grenzrang ist nötig, um den MedAT zu bestehen?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Historisch lagen die Mindestergebnisse in der Österreich-Quote je nach Universität meist bei rund 76,5 % bis 79,5 % und in der EU-Quote bei rund 80 % bis 82,5 %.",
          },
        },
      ],
    });
  } else if (route === "/einstufungstest") {
    graph.push({
      "@type": "Course",
      "@id": `${meta.canonical}#course`,
      name: "Kostenloser MedAT Einstufungstest 2027",
      description:
        "24 Orientierungsfragen zur Bestimmung des Ausgangsniveaus für BMS, KFF, Textverständnis und SEK.",
      provider: { "@id": "https://medatprep.at/#org" },
      isAccessibleForFree: true,
      inLanguage: "de-AT",
    });
  } else if (route.includes("bms")) {
    graph.push({
      "@type": "Course",
      "@id": `${meta.canonical}#course`,
      name: "BMS Masterplan Vorbereitung MedAT 2027",
      description:
        "Lernplan und Fragensammlung für Biologie, Chemie, Physik und Mathematik nach dem offiziellen VMC-Stichwortkatalog.",
      provider: { "@id": "https://medatprep.at/#org" },
      isAccessibleForFree: true,
      inLanguage: "de-AT",
    });
  } else if (!meta.noindex) {
    graph.push({
      "@type": "Article",
      "@id": `${meta.canonical}#article`,
      headline: meta.title,
      description: meta.description,
      url: meta.canonical,
      publisher: { "@id": "https://medatprep.at/#org" },
      inLanguage: "de-AT",
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

const baseHtml = fs.readFileSync(BASE_INDEX_PATH, "utf8");
let generatedCount = 0;
let skippedAliasCount = 0;

for (const [route, meta] of Object.entries(routes)) {
  const isCanonicalRoute = route === "/" || meta.canonical === `https://medatprep.at${route}`;
  if (!isCanonicalRoute && !meta.noindex) {
    skippedAliasCount++;
    continue;
  }

  let customHtml = baseHtml;

  customHtml = customHtml.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(meta.title)}</title>`
  );

  customHtml = customHtml.replace(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="description" content="${escapeAttr(meta.description)}" />`
  );

  const robotsContent = meta.noindex
    ? "noindex, follow"
    : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1";

  if (/<meta\s+name="robots"/i.test(customHtml)) {
    customHtml = customHtml.replace(
      /<meta\s+name="robots"\s+content="[\s\S]*?"\s*\/?>/i,
      `<meta name="robots" content="${robotsContent}" />`
    );
  } else {
    customHtml = customHtml.replace(
      /(<meta\s+name="description"[\s\S]*?>)/i,
      `$1\n    <meta name="robots" content="${robotsContent}" />`
    );
  }

  if (meta.keywords) {
    customHtml = customHtml.replace(
      /<meta\s+name="keywords"\s+content="[\s\S]*?"\s*\/?>/i,
      `<meta name="keywords" content="${escapeAttr(meta.keywords)}" />`
    );
  }

  customHtml = customHtml.replace(
    /<link\s+rel="canonical"\s+href="[\s\S]*?"\s*\/?>/i,
    `<link rel="canonical" href="${meta.canonical}" />`
  );

  customHtml = customHtml.replace(
    /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`
  );
  customHtml = customHtml.replace(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`
  );

  if (/property="og:url"/i.test(customHtml)) {
    customHtml = customHtml.replace(
      /<meta\s+property="og:url"\s+content="[\s\S]*?"\s*\/?>/i,
      `<meta property="og:url" content="${meta.canonical}" />`
    );
  } else {
    customHtml = customHtml.replace(
      /(<meta\s+property="og:description"[\s\S]*?>)/i,
      `$1\n    <meta property="og:url" content="${meta.canonical}" />`
    );
  }

  if (/property="og:type"/i.test(customHtml)) {
    customHtml = customHtml.replace(
      /<meta\s+property="og:type"\s+content="[\s\S]*?"\s*\/?>/i,
      `<meta property="og:type" content="${escapeAttr(meta.ogType || "website")}" />`
    );
  }

  customHtml = customHtml.replace(
    /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`
  );
  customHtml = customHtml.replace(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`
  );

  if (route !== "/" && !meta.noindex) {
    const routeSchema = getRouteStructuredData(route, meta);
    const jsonLdTag = `<script type="application/ld+json">\n${JSON.stringify(
      routeSchema,
      null,
      2
    )}\n    </script>`;
    if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/i.test(customHtml)) {
      customHtml = customHtml.replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
        jsonLdTag
      );
    } else {
      customHtml = customHtml.replace("</head>", `    ${jsonLdTag}\n  </head>`);
    }
  }

  const fallbackHtml = buildFallbackHtml(route, meta);
  const ssrHideStyle = `<style>html.js-ready [data-ssr-fallback]{display:none!important}html:not(.js-ready) [data-js-loader]{display:none!important}@keyframes medatSpin{to{transform:rotate(360deg)}}</style><script>document.documentElement.classList.add("js-ready");</script>`;
  customHtml = customHtml.replace("</head>", `    ${ssrHideStyle}\n  </head>`);
  const loaderHtml = `<div data-js-loader="true" style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#ffffff;font-family:system-ui,-apple-system,sans-serif"><div style="display:flex;flex-direction:column;align-items:center;gap:12px"><div style="width:32px;height:32px;border:3px solid #e2e8f0;border-top-color:#dc2626;border-radius:9999px;animation:medatSpin 0.8s linear infinite"></div><span style="font-size:13px;font-weight:600;color:#64748b">MedAT Prep wird geladen...</span></div></div>`;
  customHtml = customHtml.replace(
    /<div\s+id="root">\s*<\/div>/i,
    `<div id="root">${fallbackHtml}${loaderHtml}</div>`
  );

  if (route === "/") {
    fs.writeFileSync(BASE_INDEX_PATH, customHtml, "utf8");
    generatedCount++;
    console.log(`✓ [Root] / -> canonical: ${meta.canonical}`);
  } else {
    const routeFolder = path.join(DIST_DIR, route.replace(/^\//, ""));
    if (!fs.existsSync(routeFolder)) {
      fs.mkdirSync(routeFolder, { recursive: true });
    }
    const routeIndexPath = path.join(routeFolder, "index.html");
    fs.writeFileSync(routeIndexPath, customHtml, "utf8");
    generatedCount++;
    console.log(
      `✓ [${meta.noindex ? "Noindex" : "Route"}] ${route} -> ${path.relative(
        DIST_DIR,
        routeIndexPath
      )}`
    );
  }
}

console.log(
  `\nGenerated ${generatedCount} static route HTML files (${skippedAliasCount} 301-alias routes skipped).`
);
