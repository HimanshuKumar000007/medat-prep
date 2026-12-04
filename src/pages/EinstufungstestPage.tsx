/**
 * src/pages/EinstufungstestPage.tsx
 *
 * Dedicated SEO-rich landing page for /einstufungstest so Google & users get
 * unique, intent-matched content instead of duplicating the homepage.
 */

import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Footer } from "../components/Closing";
import { track } from "../lib/core";
import { IconArrowRight, IconCheck, IconClock, IconTarget, LogoMark } from "../lib/icons";

const TEST_PILLARS = [
  {
    code: "BMS",
    weight: "10 Fragen",
    topics: "Biologie (3), Chemie (3), Physik (2), Mathematik (2) nach VMC-Katalog",
    to: "/bms-masterplan-vorbereitung",
  },
  {
    code: "KFF",
    weight: "6 Aufgaben",
    topics: "Zahlenfolgen, Figuren zusammensetzen, Wortflüssigkeit & Implikationen",
    to: "/kff-strategie-schnellste-punkte",
  },
  {
    code: "TV",
    weight: "4 Fragen",
    topics: "Wissenschaftliche Lesekompetenz & präzise Textanalyse unter Zeitdruck",
    to: "/tv-sek-emotionen-textverstaendnis",
  },
  {
    code: "SEK",
    weight: "4 Aufgaben",
    topics: "Emotionen regulieren, Emotionen erkennen & Soziales Entscheiden",
    to: "/tv-sek-emotionen-textverstaendnis",
  },
];

export default function EinstufungstestPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
    track("page_view", { page: "einstufungstest" });
  }, []);

  const openModal = () => {
    track("einstufungstest_open", { location: "einstufungstest_page" });
    window.dispatchEvent(new CustomEvent("mprep:open-einstufungstest"));
  };

  return (
    <div className="min-h-screen bg-paper font-sans text-ink selection:bg-primary-subtle selection:text-primary">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/95 backdrop-blur-md">
        <div className="wrap flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-semibold text-ink-3 transition-colors hover:text-primary"
            >
              <span>←</span>
              <span className="hidden sm:inline">Startseite</span>
            </Link>
            <div className="h-4 w-px bg-line" />
            <Link to="/" className="flex items-center gap-2.5">
              <LogoMark className="h-7 w-7" />
              <span className="display text-[15px] sm:text-[17px] text-ink">
                MedAT <span className="font-sans font-medium text-slate-500">Prep</span>
              </span>
            </Link>
            <span className="hidden rounded-full border border-emerald-500/20 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 md:inline-block">
              Gratis · Ohne Anmeldung
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4">
            <Link
              to="/medat-rechner"
              className="hidden text-xs sm:text-sm font-semibold text-ink-2 hover:text-primary sm:inline-block"
            >
              MedAT-Rechner
            </Link>
            <button
              type="button"
              onClick={openModal}
              className="btn btn-primary btn-sm px-3.5 sm:px-4 text-xs sm:text-sm font-bold shadow-sm"
            >
              Test jetzt starten →
            </button>
          </div>
        </div>
      </header>

      <div className="flex h-1" aria-hidden="true">
        <span className="flex-1 bg-primary" />
        <span className="flex-1 bg-paper" />
        <span className="flex-1 bg-primary" />
      </div>

      <main className="py-10 sm:py-16">
        <div className="wrap max-w-5xl space-y-12">
          {/* Hero */}
          <section className="rounded-3xl border border-line bg-paper-2 p-6 sm:p-10 space-y-6">
            <nav aria-label="Breadcrumb" className="text-xs font-medium text-ink-3 flex items-center gap-1.5">
              <Link to="/" className="hover:text-ink">Startseite</Link>
              <span>/</span>
              <span className="text-ink font-semibold">MedAT Einstufungstest</span>
            </nav>

            <div className="space-y-4 max-w-3xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary-subtle px-3 py-1 text-xs font-bold text-primary">
                24 Originalfragen · 8–10 Minuten · 0 €
              </span>
              <h1 className="display text-[28px] xs:text-[34px] sm:text-[46px] leading-[1.08] tracking-tight text-ink">
                Kostenloser MedAT Einstufungstest 2027: Wo stehst du heute?
              </h1>
              <p className="text-[15px] sm:text-[17px] leading-relaxed text-ink-2">
                Prüfe deinen aktuellen Wissensstand für Human- und Zahnmedizin (MedUni Wien, Graz, Innsbruck und
                JKU Linz) direkt im Browser — mit Sofortauswertung über BMS, KFF, Textverständnis und SEK.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={openModal}
                className="btn btn-primary px-6 py-3.5 text-sm font-bold shadow-md justify-center"
              >
                24-Fragen-Einstufungstest jetzt starten
                <IconArrowRight className="h-4 w-4" />
              </button>
              <Link
                to="/medat-rechner"
                className="btn btn-secondary px-5 py-3.5 text-sm font-semibold justify-center"
              >
                Gesamtwert im MedAT-Rechner prüfen
              </Link>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-3 pt-1">
              <span className="flex items-center gap-1.5">
                <IconCheck className="h-4 w-4 text-emerald-600" /> Sofort ohne Konto spielbar
              </span>
              <span className="flex items-center gap-1.5">
                <IconClock className="h-4 w-4 text-primary" /> ~8–10 Min. Bearbeitungszeit
              </span>
              <span className="flex items-center gap-1.5">
                <IconTarget className="h-4 w-4 text-primary" /> Individuelle Stärken-Schwächen-Diagnose
              </span>
            </div>
          </section>

          {/* Breakdown */}
          <section className="space-y-5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
              Was der MedAT Einstufungstest abdeckt
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {TEST_PILLARS.map((p) => (
                <div key={p.code} className="rounded-2xl border border-line bg-paper p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-extrabold text-ink">{p.code}</h3>
                    <span className="rounded-md bg-primary-subtle px-2.5 py-0.5 text-xs font-bold text-primary">
                      {p.weight}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">{p.topics}</p>
                  <Link
                    to={p.to}
                    className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline pt-1"
                  >
                    Zum {p.code}-Leitfaden <IconArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          </section>

          {/* Next steps */}
          <section className="rounded-3xl border border-line bg-paper p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="text-lg sm:text-xl font-extrabold text-ink">
                Du willst eine ganze 4,5-Stunden-Simulation?
              </h2>
              <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">
                Im kostenlosen Basis-Konto wartet Generalprobe #1 inklusive 200 BMS-Übungsfragen, Zeitmessung und
                deinem persönlichen 16-Wochen-Lernplan auf dich.
              </p>
            </div>
            <Link
              to="/onboarding?mode=register"
              className="btn btn-primary px-6 py-3 text-sm font-bold whitespace-nowrap shrink-0 justify-center"
            >
              Kostenlos registrieren →
            </Link>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
