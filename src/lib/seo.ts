/**
 * src/lib/seo.ts
 *
 * Dedicated Route SEO & Metadata Manager for MedAT Prep.
 * Targets: "MedAT 2027", "MedAT Vorbereitung", "BMS üben", "MedAT-H", "MedAT-Z",
 * and Austrian city terms (Wien, Graz, Innsbruck, Linz).
 * Updates document.title, meta description, Open Graph tags, Twitter card,
 * and canonical link on every route transition.
 */

import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export interface RouteMeta {
  title: string;
  description: string;
  canonical: string;
  keywords?: string;
  ogType?: string;
  noindex?: boolean;
}

export const ROUTE_SEO_MAP: Record<string, RouteMeta> = {
  "/": {
    title: "MedAT 2027 Vorbereitung — BMS, KFF & Tests | MedAT Prep",
    description: "Online-Vorbereitung für den MedAT 2027 (MedAT-H & MedAT-Z). Adaptiver Lernplan, 5.000+ Fragen, Probetests & gratis Einstufungstest.",
    canonical: "https://medatprep.at/",
    keywords: "MedAT 2027, MedAT Vorbereitung, BMS üben, MedAT-H, MedAT-Z, MedUni Wien, Graz, Innsbruck, Linz, Einstufungstest, Aufnahmetest Medizin",
    ogType: "website",
  },
  "/einstufungstest": {
    title: "MedAT Einstufungstest 2027 kostenlos | MedAT Prep",
    description: "Mach den kostenlosen 24-Fragen-Einstufungstest für den MedAT 2027. Sofortige Auswertung für BMS, KFF, Textverständnis & SEK.",
    canonical: "https://medatprep.at/einstufungstest",
    keywords: "Einstufungstest MedAT, MedAT 2027 Einstufungstest, MedAT Testsimulation kostenlos, BMS üben, KFF Test, MedUni Wien",
    ogType: "website",
  },
  "/medat-rechner": {
    title: "MedAT-Rechner 2027: Gesamtwert & Chancen | MedAT Prep",
    description: "Berechne deinen MedAT-H oder MedAT-Z Gesamtwert mit offizieller Gewichtung (BMS, KFF, TV, MF, SEK) und vergleiche ihn mit den Grenzwerten.",
    canonical: "https://medatprep.at/medat-rechner",
    keywords: "MedAT Rechner, MedAT-H Rechner, MedAT-Z Rechner, MedAT Gesamtwert berechnen, MedAT Punkteverteilung, MedAT Grenzrang",
    ogType: "website",
  },
  "/ambassador": {
    title: "MedAT Prep Ambassador – Empfehlungen teilen und verdienen",
    description: "Erstelle deinen persönlichen MedAT Prep Empfehlungslink und erhalte 8 € pro qualifiziertem Kauf. Verfolge deine Empfehlungen und Provisionen einfach online.",
    canonical: "https://medatprep.at/ambassador",
    keywords: "MedAT Prep Ambassador, MedAT Empfehlungsprogramm, MedAT weiterempfehlen",
    ogType: "website",
  },
  "/medat-vorbereitung": {
    title: "MedAT Vorbereitung 2027: Lernplan & Tipps | MedAT Prep",
    description: "Kompletter Leitfaden für die MedAT 2027 Vorbereitung: BMS, KFF, 16-Wochen-Lernplan, Quoten und Strategien für Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-vorbereitung",
    keywords: "MedAT Vorbereitung, MedAT 2027, MedAT Lernplan, MedAT-H Vorbereitung, MedAT-Z Vorbereitung, BMS üben, Wien, Graz, Innsbruck, Linz",
    ogType: "article",
  },
  "/der-medat": {
    title: "MedAT Vorbereitung 2027: Lernplan & Tipps | MedAT Prep",
    description: "Kompletter Leitfaden für die MedAT 2027 Vorbereitung: BMS, KFF, 16-Wochen-Lernplan, Quoten und Strategien für Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-vorbereitung",
    keywords: "Der MedAT, MedAT 2027 Aufbau, MedAT Struktur, MedAT-H, MedAT-Z, MedUni Wien, Aufnahmetest Medizin Österreich",
    ogType: "article",
  },
  "/medat-kurs-vergleich": {
    title: "MedAT Vorbereitungskurse Vergleich 2027 | MedAT Prep",
    description: "MedAT Vorbereitungskurs vs. digitale Lernsoftware: Kosten, Lerneffekt und Alternativen zu 1.500-€-Kursen für MedAT-H und MedAT-Z im Check.",
    canonical: "https://medatprep.at/medat-kurs-vergleich",
    keywords: "MedAT Vorbereitungskurs, MedAT Kurs Vergleich, Beste MedAT Vorbereitung, MedAT Kosten, MedAT 2027, Wien, Graz, Innsbruck, Linz",
    ogType: "article",
  },
  "/medat-2027-termine-fristen": {
    title: "MedAT 2027 Termine, Anmeldung & Fristen | MedAT Prep",
    description: "Alle MedAT 2027 Termine: Online-Anmeldung 1.–31. März 2027, 110 € Kostenbeitrag und Testtag am 9. Juli 2027 in Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-2027-termine-fristen",
    keywords: "MedAT 2027 Termine, MedAT Anmeldung, MedAT Fristen, MedAT 2027 Testtag, MedAT Gebühr 110 Euro, medizinstudieren.at",
    ogType: "article",
  },
  "/bms-masterplan-vorbereitung": {
    title: "BMS MedAT 2027: Stichwortliste & Üben | MedAT Prep",
    description: "BMS üben nach VMC-Stichwortkatalog 2027: Biologie, Chemie, Physik und Mathematik mit 16-Wochen-Lernplan, Formeln und Active-Recall-Strategie.",
    canonical: "https://medatprep.at/bms-masterplan-vorbereitung",
    keywords: "BMS MedAT, BMS üben, MedAT Stichwortliste, VMC MedAT, Biologie MedAT, Chemie MedAT, Physik MedAT, Mathematik MedAT",
    ogType: "article",
  },
  "/kff-strategie-schnellste-punkte": {
    title: "KFF MedAT 2027: Strategien & Übungen | MedAT Prep",
    description: "KFF im MedAT meistern: Zahlenfolgen, Gedächtnis & Merkfähigkeit (Loci), Figuren zusammensetzen, Wortflüssigkeit und Implikationen trainieren.",
    canonical: "https://medatprep.at/kff-strategie-schnellste-punkte",
    keywords: "KFF MedAT, Kognitive Fähigkeiten MedAT, Zahlenfolgen MedAT, Figuren zusammensetzen MedAT, Wortflüssigkeit MedAT, Gedächtnis Loci",
    ogType: "article",
  },
  "/quoten-bewerberzahlen-analyse": {
    title: "MedAT Quoten & Grenzrang 2027 Analyse | MedAT Prep",
    description: "MedAT Quotenregelung nach § 71b UG: Österreich-Quote (75 %), EU-Quote (20 %), Bewerberzahlen und Grenzränge für Wien, Graz, Innsbruck & Linz.",
    canonical: "https://medatprep.at/quoten-bewerberzahlen-analyse",
    keywords: "MedAT Quoten, Österreicher-Quote, EU-Quote MedAT, Grenzrang MedAT, Bewerberzahlen MedUni Wien, Graz, Innsbruck, Linz 2027",
    ogType: "article",
  },
  "/tv-sek-emotionen-textverstaendnis": {
    title: "MedAT Textverständnis & SEK Strategien | MedAT Prep",
    description: "Textverständnis (TV) und SEK für den MedAT 2027: Signalwort-Scanning, Emotionen regulieren & erkennen sowie Soziales Entscheiden nach Kohlberg.",
    canonical: "https://medatprep.at/tv-sek-emotionen-textverstaendnis",
    keywords: "MedAT SEK, Textverständnis MedAT, Soziales Entscheiden, Emotionen regulieren MedAT, Emotionen erkennen MedAT",
    ogType: "article",
  },
  "/testtag-protokoll-mentale-staerke": {
    title: "MedAT Testtag 2027: Ablauf & Packliste | MedAT Prep",
    description: "MedAT Testtag-Protokoll 2027: Zeitplan, erlaubte Gegenstände fürs Plastiksackerl, Messehallen Wien/Graz/Innsbruck/Linz und Pausenernährung.",
    canonical: "https://medatprep.at/testtag-protokoll-mentale-staerke",
    keywords: "MedAT Testtag, MedAT Packliste, MedAT Ablauf, MedAT Einlass, Messe Wien, Messe Graz, Messe Innsbruck, JKU Linz",
    ogType: "article",
  },
  "/medat-telegram-gruppe": {
    title: "MedAT 2027 Telegram-Gruppe & Austausch | MedAT Prep",
    description: "Tritt der kostenlosen MedAT 2027 Telegram-Gruppe bei: Lernpartner:innen für Wien, Graz, Innsbruck und Linz finden und Fragen gemeinsam klären.",
    canonical: "https://medatprep.at/medat-telegram-gruppe",
    keywords: "MedAT Telegram Gruppe, MedAT Community, MedAT Lerngruppe Wien, Graz, Innsbruck, Linz, MedAT 2027 Austausch",
    ogType: "website",
  },
  "/blog": {
    title: "MedAT Ratgeber & Wissens-Hub 2027 | MedAT Prep",
    description: "MedAT 2027 Ratgeber: Evidenzbasierte Lernstrategien, Termin-Updates, BMS- & KFF-Guides sowie Quotenanalysen für Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/blog",
    keywords: "MedAT Blog, MedAT Ratgeber, MedAT 2027 Vorbereitung, BMS üben, KFF Strategien, Medizinstudium Österreich",
    ogType: "blog",
  },
  "/about": {
    title: "Über uns — Team & Didaktik Wien | MedAT Prep",
    description: "Das Team hinter MedAT Prep aus Wien: Mediziner:innen und Didaktik-Profis für eine faire, wissenschaftliche MedAT-Vorbereitung.",
    canonical: "https://medatprep.at/ueber-uns",
    keywords: "Über MedAT Prep, MedAT Team, MedAT Ärzte Wien, Didaktische Leitung, MedUni Wien Absolventen",
    ogType: "website",
  },
  "/ueber-uns": {
    title: "Über uns — Team & Didaktik Wien | MedAT Prep",
    description: "Das Team hinter MedAT Prep aus Wien: Mediziner:innen und Didaktik-Profis für eine faire, wissenschaftliche MedAT-Vorbereitung.",
    canonical: "https://medatprep.at/ueber-uns",
    keywords: "Über MedAT Prep, MedAT Team, MedAT Ärzte Wien, Didaktische Leitung, MedUni Wien Absolventen",
    ogType: "website",
  },
  "/contact": {
    title: "Kontakt & Support Wien | MedAT Prep",
    description: "Fragen zur MedAT 2027 Vorbereitung oder zu deinem Konto? Unser Support-Team in Wien hilft dir persönlich und schnell weiter.",
    canonical: "https://medatprep.at/kontakt",
    keywords: "MedAT Kontakt, MedAT Support, MedAT Prep Hilfe, Wien Kundenservice",
    ogType: "website",
  },
  "/kontakt": {
    title: "Kontakt & Support Wien | MedAT Prep",
    description: "Fragen zur MedAT 2027 Vorbereitung oder zu deinem Konto? Unser Support-Team in Wien hilft dir persönlich und schnell weiter.",
    canonical: "https://medatprep.at/kontakt",
    keywords: "MedAT Kontakt, MedAT Support, MedAT Prep Hilfe, Wien Kundenservice",
    ogType: "website",
  },
  "/privacy": {
    title: "Datenschutz & DSGVO | MedAT Prep",
    description: "Datenschutzerklärung von MedAT Prep gemäß DSGVO und österreichischem DSG: EU-Serverstandorte und transparente Datenverarbeitung.",
    canonical: "https://medatprep.at/datenschutz",
    keywords: "MedAT Datenschutz, MedAT DSGVO, Privatsphäre MedAT Prep",
    ogType: "website",
  },
  "/datenschutz": {
    title: "Datenschutz & DSGVO | MedAT Prep",
    description: "Datenschutzerklärung von MedAT Prep gemäß DSGVO und österreichischem DSG: EU-Serverstandorte und transparente Datenverarbeitung.",
    canonical: "https://medatprep.at/datenschutz",
    keywords: "MedAT Datenschutz, MedAT DSGVO, Privatsphäre MedAT Prep",
    ogType: "website",
  },
  "/terms": {
    title: "AGB & 14 Tage Widerrufsrecht | MedAT Prep",
    description: "Allgemeine Geschäftsbedingungen und gesetzliche Widerrufsbelehrung (14 Tage nach FAGG & KSchG) für MedAT Prep.",
    canonical: "https://medatprep.at/agb",
    keywords: "MedAT AGB, Widerrufsbelehrung MedAT Prep, Verbraucherschutz Österreich",
    ogType: "website",
  },
  "/agb": {
    title: "AGB & 14 Tage Widerrufsrecht | MedAT Prep",
    description: "Allgemeine Geschäftsbedingungen und gesetzliche Widerrufsbelehrung (14 Tage nach FAGG & KSchG) für MedAT Prep.",
    canonical: "https://medatprep.at/agb",
    keywords: "MedAT AGB, Widerrufsbelehrung MedAT Prep, Verbraucherschutz Österreich",
    ogType: "website",
  },
  "/impressum": {
    title: "Impressum & Offenlegung (§ 5 ECG) | MedAT Prep",
    description: "Impressum, Unternehmensangaben und Offenlegung gemäß § 5 ECG und § 25 Mediengesetz für MedAT Prep (Wien).",
    canonical: "https://medatprep.at/impressum",
    keywords: "Impressum MedAT Prep, Offenlegung Paragraph 5 ECG, Wien",
    ogType: "website",
  },
  "/haftungsausschluss": {
    title: "Haftungsausschluss & Unabhängigkeit | MedAT Prep",
    description: "Hinweis zur Unabhängigkeit von MedAT Prep gegenüber MedUni Wien, Graz, Innsbruck und JKU Linz sowie zu offiziellen Prüfungsquellen.",
    canonical: "https://medatprep.at/haftungsausschluss",
    keywords: "Haftungsausschluss MedAT Prep, Unabhängigkeit MedUni Wien, Graz, Innsbruck, Linz",
    ogType: "website",
  },
  "/disclaimer": {
    title: "Haftungsausschluss & Unabhängigkeit | MedAT Prep",
    description: "Hinweis zur Unabhängigkeit von MedAT Prep gegenüber MedUni Wien, Graz, Innsbruck und JKU Linz sowie zu offiziellen Prüfungsquellen.",
    canonical: "https://medatprep.at/haftungsausschluss",
    keywords: "Haftungsausschluss MedAT Prep, Unabhängigkeit MedUni Wien, Graz, Innsbruck, Linz",
    ogType: "website",
  },
  "/onboarding": {
    title: "Kostenlos starten & Anmelden | MedAT Prep",
    description: "Starte kostenlos mit deinem MedAT 2027 Lernplan, 200 Übungsfragen und Generalprobe #1.",
    canonical: "https://medatprep.at/onboarding",
    noindex: true,
    ogType: "website",
  },
  "/reset-password": {
    title: "Passwort festlegen | MedAT Prep",
    description: "Sichere Kontowiederherstellung für dein MedAT Prep Konto.",
    canonical: "https://medatprep.at/reset-password",
    noindex: true,
    ogType: "website",
  },
  "/app": {
    title: "Lern-Dashboard | MedAT Prep",
    description: "Dein persönliches MedAT 2027 Lern-Dashboard.",
    canonical: "https://medatprep.at/app",
    noindex: true,
    ogType: "website",
  },
  // High-Intent SEO Aliases (Canonicalized to primary routes)
  "/medat-vorbereitung-guide": {
    title: "MedAT Vorbereitung 2027: Lernplan & Tipps | MedAT Prep",
    description: "Kompletter Leitfaden für die MedAT 2027 Vorbereitung: BMS, KFF, 16-Wochen-Lernplan, Quoten und Strategien für Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-vorbereitung",
    keywords: "MedAT Vorbereitung, MedAT 2027, MedAT-H Vorbereitung, MedAT-Z Vorbereitung, BMS üben, Medizinstudium Österreich",
    ogType: "article",
  },
  "/medat-vorbereitung-tipps": {
    title: "MedAT Vorbereitung 2027: Lernplan & Tipps | MedAT Prep",
    description: "Kompletter Leitfaden für die MedAT 2027 Vorbereitung: BMS, KFF, 16-Wochen-Lernplan, Quoten und Strategien für Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-vorbereitung",
    keywords: "MedAT Vorbereitung, MedAT 2027, MedAT-H Vorbereitung, MedAT-Z Vorbereitung, BMS üben, Medizinstudium Österreich",
    ogType: "article",
  },
  "/beste-medat-vorbereitung": {
    title: "MedAT Vorbereitungskurse Vergleich 2027 | MedAT Prep",
    description: "MedAT Vorbereitungskurs vs. digitale Lernsoftware: Kosten, Lerneffekt und Alternativen zu 1.500-€-Kursen für MedAT-H und MedAT-Z im Check.",
    canonical: "https://medatprep.at/medat-kurs-vergleich",
    keywords: "MedAT Vorbereitungskurs, MedAT Kurs Vergleich, Beste MedAT Vorbereitung, MedAT Kosten, MedAT 2027",
    ogType: "article",
  },
  "/medat-vorbereitungskurs-vergleich": {
    title: "MedAT Vorbereitungskurse Vergleich 2027 | MedAT Prep",
    description: "MedAT Vorbereitungskurs vs. digitale Lernsoftware: Kosten, Lerneffekt und Alternativen zu 1.500-€-Kursen für MedAT-H und MedAT-Z im Check.",
    canonical: "https://medatprep.at/medat-kurs-vergleich",
    keywords: "MedAT Vorbereitungskurs, MedAT Kurs Vergleich, Beste MedAT Vorbereitung, MedAT Kosten, MedAT 2027",
    ogType: "article",
  },
  "/medat-2027-termine": {
    title: "MedAT 2027 Termine, Anmeldung & Fristen | MedAT Prep",
    description: "Alle MedAT 2027 Termine: Online-Anmeldung 1.–31. März 2027, 110 € Kostenbeitrag und Testtag am 9. Juli 2027 in Wien, Graz, Innsbruck und Linz.",
    canonical: "https://medatprep.at/medat-2027-termine-fristen",
    keywords: "MedAT 2027 Termine, MedAT Fristen, MedAT 2027 Testtag, MedAT Gebühr 110 Euro, medizinstudieren.at",
    ogType: "article",
  },
};

export function applyRouteMeta(pathname: string) {
  // Normalize pathname: strip trailing slash except for root
  const cleanPath = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const meta =
    ROUTE_SEO_MAP[cleanPath] ||
    (cleanPath.startsWith("/app") ? ROUTE_SEO_MAP["/app"] : ROUTE_SEO_MAP["/"]);

  document.title = meta.title;

  const setMeta = (name: string, content: string, attr: "name" | "property" = "name") => {
    let el = document.querySelector(`meta[${attr}="${name}"]`);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attr, name);
      document.head.appendChild(el);
    }
    el.setAttribute("content", content);
  };

  setMeta("description", meta.description);
  if (meta.keywords) setMeta("keywords", meta.keywords);
  setMeta(
    "robots",
    meta.noindex
      ? "noindex, follow"
      : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1"
  );

  // Open Graph
  setMeta("og:title", meta.title, "property");
  setMeta("og:description", meta.description, "property");
  setMeta("og:url", meta.canonical, "property");
  setMeta("og:type", meta.ogType || "website", "property");
  setMeta("og:locale", "de_AT", "property");

  // Twitter
  setMeta("twitter:title", meta.title);
  setMeta("twitter:description", meta.description);

  // Canonical link
  let canonicalEl = document.querySelector('link[rel="canonical"]');
  if (!canonicalEl) {
    canonicalEl = document.createElement("link");
    canonicalEl.setAttribute("rel", "canonical");
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.setAttribute("href", meta.canonical);
}

export function RouteSeoManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    applyRouteMeta(pathname);
  }, [pathname]);

  return null;
}
