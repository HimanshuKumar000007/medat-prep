/**
 * src/pages/MedATRechnerPage.tsx
 *
 * Dedicated interactive MedAT-H & MedAT-Z Score & Cutoff Calculator (/medat-rechner).
 * Uses the official scoring formula from medizinstudieren.at:
 * - MedAT-H: BMS 40% (94 Q) + KFF 40% (75 Q) + TV 10% (12 Q) + SEK 10% (ER, EE, SE avg)
 * - MedAT-Z: BMS 40% (94 Q) + KFF 30% (65 Q without IMP) + MF 20% (Draht + Formen) + SEK 10%
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Footer } from "../components/Closing";
import { track } from "../lib/core";
import { IconArrowRight, IconCheck, IconChevron, LogoMark } from "../lib/icons";

type TestTrack = "H" | "Z";
type UniId = "wien" | "innsbruck" | "graz" | "linz";
type QuotaId = "at" | "eu" | "noneu";

interface UniCutoff {
  id: UniId;
  name: string;
  seatsH: number;
  seatsZ: number;
  cutoffs: Record<QuotaId, number>;
}

const UNI_CUTOFFS: Record<UniId, UniCutoff> = {
  wien: {
    id: "wien",
    name: "MedUni Wien",
    seatsH: 680,
    seatsZ: 80,
    cutoffs: { at: 79.4, eu: 81.8, noneu: 79.8 },
  },
  innsbruck: {
    id: "innsbruck",
    name: "MedUni Innsbruck",
    seatsH: 370,
    seatsZ: 40,
    cutoffs: { at: 78.6, eu: 81.2, noneu: 79.0 },
  },
  graz: {
    id: "graz",
    name: "MedUni Graz",
    seatsH: 336,
    seatsZ: 34,
    cutoffs: { at: 78.1, eu: 80.7, noneu: 78.5 },
  },
  linz: {
    id: "linz",
    name: "JKU Linz (nur Humanmedizin)",
    seatsH: 310,
    seatsZ: 0,
    cutoffs: { at: 78.0, eu: 80.5, noneu: 78.2 },
  },
};

const RECHNER_FAQS = [
  {
    q: "Wie wird der MedAT-H Gesamtwert exakt berechnet?",
    a: "Laut offizieller Auswertung (medizinstudieren.at) zählt jede richtige Antwort 1 Punkt, falsche Antworten geben 0 Punkte (kein Abzug). Pro Hauptblock wird der Prozentanteil richtiger Antworten ermittelt und gewichtet: BMS (40 %), KFF (40 %), Textverständnis (10 %) und SEK (10 %, Durchschnitt aus Emotionen regulieren, Emotionen erkennen und Soziales Entscheiden).",
  },
  {
    q: "Wie unterscheidet sich die Berechnung beim MedAT-Z (Zahnmedizin)?",
    a: "Beim MedAT-Z entfallen Textverständnis (TV) und Implikationen erkennen (IMP). Die Gewichtung lautet offiziell: BMS 40 %, KFF 30 % (aus FZ, GM, ZF, WF), Manuelle Fertigkeiten (MF: Drahtbiegen und Formen spiegeln) 20 % und SEK 10 %.",
  },
  {
    q: "Welcher Gesamtwert reicht für einen Studienplatz in Wien, Graz, Innsbruck oder Linz?",
    a: "Entscheidend ist nicht ein fester Prozentwert, sondern dein relativer Rangplatz pro Standort und Kontingent (75 % AT-Quote, 20 % EU-Quote, 5 % Nicht-EU). Historisch lagen die Grenzwerte in der Österreich-Quote meist bei ca. 77–80 % und in der EU-Quote bei ca. 80–83 %.",
  },
  {
    q: "Warum sind Testteile im MedAT unterschiedlich viel wert pro Einzelaufgabe?",
    a: "Da jeder Hauptblock prozentual gewichtet wird, hat z. B. eine einzelne Frage im Textverständnis (1 von 12 Fragen für 10 % Gesamtwert ≈ 0,83 Prozentpunkte) einen deutlich höheren Hebel pro Frage als eine einzelne Biologie- oder Chemiefrage im BMS (1 von 94 Fragen für 40 % ≈ 0,43 Prozentpunkte).",
  },
];

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}

export default function MedATRechnerPage() {
  const [trackType, setTrackType] = useState<TestTrack>("H");
  const [uni, setUni] = useState<UniId>("wien");
  const [quota, setQuota] = useState<QuotaId>("at");

  // BMS (94)
  const [bio, setBio] = useState(32);
  const [chem, setChem] = useState(18);
  const [phys, setPhys] = useState(12);
  const [math, setMath] = useState(9);

  // KFF
  const [fz, setFz] = useState(11);
  const [gm, setGm] = useState(21);
  const [zf, setZf] = useState(8);
  const [wf, setWf] = useState(11);
  const [imp, setImp] = useState(8);

  // TV (12) & MF (%)
  const [tv, setTv] = useState(9);
  const [mfPct, setMfPct] = useState(76);

  // SEK (%)
  const [sekEr, setSekEr] = useState(75);
  const [sekEe, setSekEe] = useState(78);
  const [sekSe, setSekSe] = useState(72);

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    track("page_view", { page: "medat-rechner" });
  }, []);

  // Ensure Linz switches to Graz if user selects MedAT-Z (Linz offers MedAT-H only)
  useEffect(() => {
    if (trackType === "Z" && uni === "linz") {
      setUni("wien");
    }
  }, [trackType, uni]);

  const calc = useMemo(() => {
    const bmsPoints = clamp(bio, 0, 40) + clamp(chem, 0, 24) + clamp(phys, 0, 18) + clamp(math, 0, 12);
    const bmsPct = (bmsPoints / 94) * 100;

    const kffBasePoints = clamp(fz, 0, 15) + clamp(gm, 0, 25) + clamp(zf, 0, 10) + clamp(wf, 0, 15);
    const kffPoints = trackType === "H" ? kffBasePoints + clamp(imp, 0, 10) : kffBasePoints;
    const kffMax = trackType === "H" ? 75 : 65;
    const kffPct = (kffPoints / kffMax) * 100;

    const tvPct = (clamp(tv, 0, 12) / 12) * 100;
    const sekPct = (clamp(sekEr, 0, 100) + clamp(sekEe, 0, 100) + clamp(sekSe, 0, 100)) / 3;
    const mfClamped = clamp(mfPct, 0, 100);

    const total =
      trackType === "H"
        ? bmsPct * 0.4 + kffPct * 0.4 + tvPct * 0.1 + sekPct * 0.1
        : bmsPct * 0.4 + kffPct * 0.3 + mfClamped * 0.2 + sekPct * 0.1;

    const cutoff = UNI_CUTOFFS[uni].cutoffs[quota];
    const diff = total - cutoff;

    // Identify biggest headroom block
    const gaps =
      trackType === "H"
        ? [
            { label: "KFF (40 %)", potential: (100 - kffPct) * 0.4, to: "/kff-strategie-schnellste-punkte" },
            { label: "BMS (40 %)", potential: (100 - bmsPct) * 0.4, to: "/bms-masterplan-vorbereitung" },
            { label: "Textverständnis (10 %)", potential: (100 - tvPct) * 0.1, to: "/tv-sek-emotionen-textverstaendnis" },
            { label: "SEK (10 %)", potential: (100 - sekPct) * 0.1, to: "/tv-sek-emotionen-textverstaendnis" },
          ]
        : [
            { label: "BMS (40 %)", potential: (100 - bmsPct) * 0.4, to: "/bms-masterplan-vorbereitung" },
            { label: "KFF (30 %)", potential: (100 - kffPct) * 0.3, to: "/kff-strategie-schnellste-punkte" },
            { label: "Manuelle Fertigkeiten (20 %)", potential: (100 - mfClamped) * 0.2, to: "/medat-vorbereitung" },
            { label: "SEK (10 %)", potential: (100 - sekPct) * 0.1, to: "/tv-sek-emotionen-textverstaendnis" },
          ];
    gaps.sort((a, b) => b.potential - a.potential);

    return {
      bmsPoints,
      bmsPct,
      kffPoints,
      kffMax,
      kffPct,
      tvPct,
      sekPct,
      mfClamped,
      total,
      cutoff,
      diff,
      topLever: gaps[0],
    };
  }, [trackType, uni, quota, bio, chem, phys, math, fz, gm, zf, wf, imp, tv, mfPct, sekEr, sekEe, sekSe]);

  const applyPreset = (preset: "target" | "starter") => {
    if (preset === "target") {
      setBio(35);
      setChem(20);
      setPhys(14);
      setMath(10);
      setFz(13);
      setGm(23);
      setZf(9);
      setWf(12);
      setImp(8);
      setTv(10);
      setMfPct(82);
      setSekEr(80);
      setSekEe(82);
      setSekSe(78);
    } else {
      setBio(26);
      setChem(14);
      setPhys(9);
      setMath(6);
      setFz(9);
      setGm(16);
      setZf(6);
      setWf(8);
      setImp(6);
      setTv(7);
      setMfPct(65);
      setSekEr(68);
      setSekEe(70);
      setSekSe(65);
    }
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
            <span className="hidden rounded-full border border-primary/20 bg-primary-subtle px-2.5 py-0.5 text-[11px] font-bold text-primary md:inline-block">
              MedAT-Rechner 2027
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4">
            <Link
              to="/einstufungstest"
              className="hidden text-xs sm:text-sm font-semibold text-ink-2 hover:text-primary sm:inline-block"
            >
              Einstufungstest (0 €)
            </Link>
            <Link
              to="/onboarding?mode=register"
              className="btn btn-primary btn-sm px-3.5 sm:px-4 text-xs sm:text-sm font-bold shadow-sm"
            >
              Kostenlos trainieren →
            </Link>
          </div>
        </div>
      </header>

      <div className="flex h-1" aria-hidden="true">
        <span className="flex-1 bg-primary" />
        <span className="flex-1 bg-paper" />
        <span className="flex-1 bg-primary" />
      </div>

      <main className="py-10 sm:py-14">
        <div className="wrap max-w-5xl space-y-12">
          {/* Hero */}
          <section className="space-y-4">
            <nav aria-label="Breadcrumb" className="text-xs font-medium text-ink-3 flex items-center gap-1.5">
              <Link to="/" className="hover:text-ink">Startseite</Link>
              <span>/</span>
              <span className="text-ink font-semibold">MedAT-Rechner 2027</span>
            </nav>
            <h1 className="display text-[28px] xs:text-[34px] sm:text-[44px] leading-[1.08] tracking-tight text-ink">
              MedAT-Rechner 2027: Gesamtwert &amp; Zulassungschancen berechnen
            </h1>
            <p className="max-w-3xl text-[15px] sm:text-[17px] leading-relaxed text-ink-2">
              Berechne deinen offiziellen Prozentwert für den <strong>MedAT-H</strong> (Humanmedizin) oder{" "}
              <strong>MedAT-Z</strong> (Zahnmedizin) nach dem Schlüssel der Medizinischen Universitäten Wien,
              Innsbruck, Graz und JKU Linz — inklusive Quoten-Grenzrang-Check und Punktehebel-Analyse.
            </p>
          </section>

          {/* Interactive Calculator */}
          <section aria-labelledby="calc-heading" className="grid gap-6 lg:grid-cols-[7fr_5fr] items-start">
            <div className="rounded-3xl border border-line bg-paper p-5 sm:p-7 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <h2 id="calc-heading" className="text-lg sm:text-xl font-extrabold text-ink">
                    Deine Punkte pro Testteil
                  </h2>
                  <p className="text-xs text-ink-3 mt-0.5">
                    Passe die Regler an deine letzte Generalprobe oder dein Zielergebnis an.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-line bg-paper-2 p-1">
                  {(["H", "Z"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTrackType(t)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        trackType === t ? "bg-night text-paper shadow-xs" : "text-ink-2 hover:text-ink"
                      }`}
                    >
                      {t === "H" ? "MedAT-H (Human)" : "MedAT-Z (Zahn)"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-ink-3">Schnellauswahl:</span>
                <button
                  type="button"
                  onClick={() => applyPreset("starter")}
                  className="rounded-lg border border-line bg-paper-2 px-2.5 py-1 font-semibold text-ink-2 hover:border-primary/40 hover:text-ink cursor-pointer"
                >
                  Ausgangsbasis (~65 %)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("target")}
                  className="rounded-lg border border-primary/30 bg-primary-subtle px-2.5 py-1 font-semibold text-primary hover:bg-primary/15 cursor-pointer"
                >
                  Zulassungs-Ziel (~82 %)
                </button>
              </div>

              {/* BMS */}
              <div className="rounded-2xl border border-line bg-paper-2/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    1. BMS — Basiskenntnistest (40 % Gewichtung)
                  </h3>
                  <span className="num text-xs font-extrabold text-primary">
                    {calc.bmsPoints} / 94 ({calc.bmsPct.toFixed(1)} %)
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { id: "bio", label: "Biologie", val: bio, set: setBio, max: 40 },
                    { id: "chem", label: "Chemie", val: chem, set: setChem, max: 24 },
                    { id: "phys", label: "Physik", val: phys, set: setPhys, max: 18 },
                    { id: "math", label: "Mathematik", val: math, set: setMath, max: 12 },
                  ].map((item) => (
                    <label key={item.id} className="block space-y-1 text-xs">
                      <span className="flex justify-between font-semibold text-ink-2">
                        <span>{item.label}</span>
                        <span className="num text-ink">{item.val} / {item.max}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={item.max}
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* KFF */}
              <div className="rounded-2xl border border-line bg-paper-2/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    2. KFF — Kognitive Fähigkeiten ({trackType === "H" ? "40 %" : "30 %"} Gewichtung)
                  </h3>
                  <span className="num text-xs font-extrabold text-primary">
                    {calc.kffPoints} / {calc.kffMax} ({calc.kffPct.toFixed(1)} %)
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { id: "fz", label: "Figuren zusammensetzen", val: fz, set: setFz, max: 15 },
                    { id: "gm", label: "Gedächtnis & Merkfähigkeit", val: gm, set: setGm, max: 25 },
                    { id: "zf", label: "Zahlenfolgen", val: zf, set: setZf, max: 10 },
                    { id: "wf", label: "Wortflüssigkeit", val: wf, set: setWf, max: 15 },
                    ...(trackType === "H"
                      ? [{ id: "imp", label: "Implikationen erkennen", val: imp, set: setImp, max: 10 }]
                      : []),
                  ].map((item) => (
                    <label key={item.id} className="block space-y-1 text-xs">
                      <span className="flex justify-between font-semibold text-ink-2">
                        <span>{item.label}</span>
                        <span className="num text-ink">{item.val} / {item.max}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={item.max}
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* TV or MF */}
              {trackType === "H" ? (
                <div className="rounded-2xl border border-line bg-paper-2/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-ink">
                      3. TV — Textverständnis (10 % Gewichtung)
                    </h3>
                    <span className="num text-xs font-extrabold text-primary">
                      {tv} / 12 ({calc.tvPct.toFixed(1)} %)
                    </span>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="flex justify-between font-semibold text-ink-2">
                      <span>Richtige Antworten (4 Texte à 3 Fragen)</span>
                      <span className="num text-ink">{tv} / 12</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      value={tv}
                      onChange={(e) => setTv(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </label>
                </div>
              ) : (
                <div className="rounded-2xl border border-line bg-paper-2/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-ink">
                      3. MF — Manuelle Fertigkeiten (20 % Gewichtung)
                    </h3>
                    <span className="num text-xs font-extrabold text-primary">
                      {calc.mfClamped.toFixed(0)} %
                    </span>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="flex justify-between font-semibold text-ink-2">
                      <span>Drahtbiegen &amp; Formen spiegeln (geschätzter Wert in %)</span>
                      <span className="num text-ink">{mfPct} %</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={mfPct}
                      onChange={(e) => setMfPct(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </label>
                </div>
              )}

              {/* SEK */}
              <div className="rounded-2xl border border-line bg-paper-2/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    4. SEK — Sozial-emotionale Kompetenzen (10 % Gewichtung)
                  </h3>
                  <span className="num text-xs font-extrabold text-primary">
                    Ø {calc.sekPct.toFixed(1)} %
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { id: "er", label: "Emotionen regulieren (%)", val: sekEr, set: setSekEr },
                    { id: "ee", label: "Emotionen erkennen (%)", val: sekEe, set: setSekEe },
                    { id: "se", label: "Soziales Entscheiden (%)", val: sekSe, set: setSekSe },
                  ].map((item) => (
                    <label key={item.id} className="block space-y-1 text-xs">
                      <span className="flex justify-between font-semibold text-ink-2">
                        <span>{item.label}</span>
                        <span className="num text-ink">{item.val} %</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Result Sticky Card */}
            <aside className="rounded-3xl border border-night-2 bg-night p-6 sm:p-7 text-paper shadow-xl space-y-6 lg:sticky lg:top-24">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                  Dein berechneter Gesamtwert ({trackType === "H" ? "MedAT-H" : "MedAT-Z"})
                </p>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="display-num text-[44px] sm:text-[52px] leading-none text-paper">
                    {calc.total.toFixed(2).replace(".", ",")} %
                  </span>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-night-2">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      calc.diff >= 0 ? "bg-emerald-500" : "bg-primary"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, calc.total))}%` }}
                  />
                </div>
              </div>

              {/* Uni + Quota selector */}
              <div className="space-y-3 border-t border-night-2 pt-4">
                <label className="block text-xs space-y-1.5">
                  <span className="font-bold uppercase tracking-wider text-slate-400">Ziel-Universität</span>
                  <select
                    value={uni}
                    onChange={(e) => setUni(e.target.value as UniId)}
                    className="w-full rounded-xl border border-night-2 bg-night-2 px-3 py-2 text-sm font-semibold text-paper"
                  >
                    <option value="wien">MedUni Wien</option>
                    <option value="innsbruck">MedUni Innsbruck</option>
                    <option value="graz">MedUni Graz</option>
                    {trackType === "H" && <option value="linz">JKU Linz (Humanmedizin)</option>}
                  </select>
                </label>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "at", label: "AT (75 %)" },
                      { id: "eu", label: "EU (20 %)" },
                      { id: "noneu", label: "Dritt (5 %)" },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setQuota(q.id)}
                      className={`rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        quota === q.id ? "bg-primary text-paper" : "bg-night-2 text-slate-300 hover:text-paper"
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cutoff verdict */}
              <div
                className={`rounded-2xl border p-4 text-xs leading-relaxed space-y-1.5 ${
                  calc.diff >= 0
                    ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-100"
                    : "border-rose-500/40 bg-rose-950/40 text-rose-100"
                }`}
              >
                <p className="font-bold text-sm">
                  {calc.diff >= 0
                    ? `Über Richtwert (+${calc.diff.toFixed(1).replace(".", ",")} %P)`
                    : `Noch ${Math.abs(calc.diff).toFixed(1).replace(".", ",")} %P bis Richtwert`}
                </p>
                <p className="opacity-90">
                  Historischer Richtwert {UNI_CUTOFFS[uni].name}: ca.{" "}
                  <strong>{calc.cutoff.toFixed(1).replace(".", ",")} %</strong> (Orientierungswert, jährlicher Rang entscheidet).
                </p>
              </div>

              {/* Subtest contributions */}
              <div className="space-y-2 border-t border-night-2 pt-4 text-xs">
                <p className="font-bold uppercase tracking-wider text-slate-400">Beitrag zum Gesamtwert</p>
                <div className="flex justify-between text-slate-200">
                  <span>BMS (40 %)</span>
                  <span className="num font-bold">{(calc.bmsPct * 0.4).toFixed(2).replace(".", ",")} %P</span>
                </div>
                <div className="flex justify-between text-slate-200">
                  <span>KFF ({trackType === "H" ? "40 %" : "30 %"})</span>
                  <span className="num font-bold">
                    {(calc.kffPct * (trackType === "H" ? 0.4 : 0.3)).toFixed(2).replace(".", ",")} %P
                  </span>
                </div>
                {trackType === "H" ? (
                  <div className="flex justify-between text-slate-200">
                    <span>Textverständnis (10 %)</span>
                    <span className="num font-bold">{(calc.tvPct * 0.1).toFixed(2).replace(".", ",")} %P</span>
                  </div>
                ) : (
                  <div className="flex justify-between text-slate-200">
                    <span>Manuelle Fertigkeiten (20 %)</span>
                    <span className="num font-bold">{(calc.mfClamped * 0.2).toFixed(2).replace(".", ",")} %P</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-200">
                  <span>SEK (10 %)</span>
                  <span className="num font-bold">{(calc.sekPct * 0.1).toFixed(2).replace(".", ",")} %P</span>
                </div>
              </div>

              {/* Top lever recommendation */}
              <div className="rounded-2xl border border-night-2 bg-night-2/60 p-4 space-y-2 text-xs">
                <p className="font-bold text-[#F87171]">Größter Punktehebel jetzt:</p>
                <p className="text-slate-300">
                  In <strong>{calc.topLever.label}</strong> liegen noch{" "}
                  <strong className="text-paper">+{calc.topLever.potential.toFixed(1).replace(".", ",")} %P</strong>{" "}
                  Gesamtpotenzial.
                </p>
                <Link
                  to={calc.topLever.to}
                  className="inline-flex items-center gap-1 font-bold text-paper underline underline-offset-4 hover:text-[#F87171]"
                >
                  Trainingsleitfaden öffnen <IconArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="space-y-2.5">
                <Link
                  to="/einstufungstest"
                  className="btn btn-primary w-full justify-center py-3 text-sm font-bold"
                >
                  Echten Stand im Einstufungstest prüfen →
                </Link>
                <Link
                  to="/onboarding?mode=register"
                  className="block text-center text-xs font-semibold text-slate-300 hover:text-paper underline underline-offset-4"
                >
                  Kostenlosen Account mit 4 Generalproben starten
                </Link>
              </div>
            </aside>
          </section>

          {/* Explanation & Formula Section */}
          <section className="rounded-3xl border border-line bg-paper-2 p-6 sm:p-8 space-y-4">
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
              Offizielle MedAT-Berechnungsformel (MedAT-H &amp; MedAT-Z)
            </h2>
            <p className="text-sm leading-relaxed text-ink-2">
              In allen Multiple-Choice-Blöcken zählt jede korrekte Antwort einen Punkt; falsche Antworten ergeben null
              Punkte ohne Abzug. Pro Hauptteil wird dein Prozentanteil berechnet und anschließend mit dem
              gesetzlichen Gewichtungsfaktor multipliziert:
            </p>
            <div className="grid gap-4 sm:grid-cols-2 text-xs sm:text-sm">
              <div className="rounded-2xl border border-line bg-paper p-4 space-y-1.5">
                <h3 className="font-bold text-ink">MedAT-H (Humanmedizin)</h3>
                <p className="text-ink-2 font-mono text-xs">
                  Gesamtwert = (BMS % × 0,40) + (KFF % × 0,40) + (TV % × 0,10) + (SEK % × 0,10)
                </p>
                <p className="text-ink-3 text-xs">94 BMS-Fragen, 75 KFF-Aufgaben, 12 TV-Fragen, 3 SEK-Untertests.</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4 space-y-1.5">
                <h3 className="font-bold text-ink">MedAT-Z (Zahnmedizin)</h3>
                <p className="text-ink-2 font-mono text-xs">
                  Gesamtwert = (BMS % × 0,40) + (KFF % × 0,30) + (MF % × 0,20) + (SEK % × 0,10)
                </p>
                <p className="text-ink-3 text-xs">Textverständnis und Implikationen entfallen; stattdessen MF (20 %).</p>
              </div>
            </div>
          </section>

          {/* FAQ */}
          <section className="space-y-4">
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
              Häufige Fragen zum MedAT-Rechner
            </h2>
            <div className="space-y-2.5">
              {RECHNER_FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="rounded-2xl border border-line bg-paper overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="flex w-full items-center justify-between p-4 text-left text-sm font-bold text-ink hover:text-primary cursor-pointer"
                    >
                      <span className="pr-4">{item.q}</span>
                      <IconChevron className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180 text-primary" : "text-ink-4"}`} />
                    </button>
                    {open && (
                      <div className="border-t border-line/60 bg-paper-2 p-4 text-xs sm:text-sm text-ink-2 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Related Guides */}
          <section className="border-t border-line pt-8 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-ink-3">
              Weiterführende MedAT-Leitfäden
            </h2>
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <Link to="/quoten-bewerberzahlen-analyse" className="rounded-xl border border-line bg-paper p-4 hover:border-primary/50 transition-colors">
                <span className="font-bold text-ink block">Quoten &amp; Grenzränge 2027</span>
                <span className="text-ink-3 mt-1 block">Wien, Graz, Innsbruck &amp; Linz im Detail</span>
              </Link>
              <Link to="/bms-masterplan-vorbereitung" className="rounded-xl border border-line bg-paper p-4 hover:border-primary/50 transition-colors">
                <span className="font-bold text-ink block">BMS Masterplan &amp; Stichwortliste</span>
                <span className="text-ink-3 mt-1 block">40 % des MedAT gezielt trainieren</span>
              </Link>
              <Link to="/kff-strategie-schnellste-punkte" className="rounded-xl border border-line bg-paper p-4 hover:border-primary/50 transition-colors">
                <span className="font-bold text-ink block">KFF-Strategie &amp; Loci-Methode</span>
                <span className="text-ink-3 mt-1 block">Schnellste Punktesteigerung im KFF</span>
              </Link>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
