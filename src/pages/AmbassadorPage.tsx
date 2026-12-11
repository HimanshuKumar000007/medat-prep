/**
 * src/pages/AmbassadorPage.tsx
 *
 * MedAT Prep — Lightweight Single-Page Ambassador Referral System (/ambassador)
 * Primary language: German. Commission: €8.00 (800 cents) per eligible purchase.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  Share2,
  Sparkles,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Footer } from "../components/Closing";
import { toast, track } from "../lib/core";
import { IconArrowRight, IconCheck, IconChevron, LogoMark } from "../lib/icons";
import {
  type AmbassadorReferralSummary,
  type AmbassadorStatsPayload,
  fetchActiveAmbassadorStats,
  formatEurMinor,
  formatGermanDate,
  generateAmbassadorLink,
  isAmbassadorFrontendEnabled,
  isInviteRequired,
  logoutAmbassadorStats,
  lookupAmbassadorStats,
} from "../lib/ambassador";

const AMBASSADOR_FAQS = [
  {
    q: "Wie funktioniert das MedAT Prep Ambassador-Programm?",
    a: "Du erstellst auf dieser Seite mit einem Klick deinen persönlichen Empfehlungslink und erhältst gleichzeitig eine private Zugangs-ID. Teile deinen öffentlichen Link mit zukünftigen MedAT-Teilnehmenden. Für jeden qualifizierten ersten Kauf eines neuen Kunden über deinen Link werden dir 8,00 € Provision gutgeschrieben.",
  },
  {
    q: "Wofür brauche ich die private Zugangs-ID?",
    a: "Da wir kein separates Ambassador-Benutzerkonto anlegen, dient deine private Zugangs-ID als dein persönlicher Schlüssel zur Statistik-Abfrage. Gib sie niemals an andere Personen weiter und teile ausschließlich deinen öffentlichen Empfehlungslink.",
  },
  {
    q: "Was passiert, wenn ich meine private Zugangs-ID verliere?",
    a: "Aus Sicherheitsgründen speichern wir nur einen kryptografischen Hash deiner privaten Zugangs-ID und bieten keine automatische Wiederherstellung per E-Mail an. Speichere sie daher direkt nach der Erstellung sicher ab (z. B. im Passwortmanager oder als Screenshot).",
  },
  {
    q: "Wie lange gilt das 30-Tage-Attributionsfenster?",
    a: "Wenn jemand über deinen Empfehlungslink auf medatprep.at landet und der Messung zustimmt, bleibt die Zuordnung 30 Tage lang aktiv. Registriert sich die Person innerhalb dieses Zeitraums und schließt danach ihren ersten qualifizierten Kauf ab, wird die Empfehlung dir zugeordnet.",
  },
  {
    q: "Wann wird eine Provision nicht gutgeschrieben oder rückgebucht?",
    a: "Für reine Link-Klicks, kostenlose Registrierungen, abgebrochene oder fehlgeschlagene Zahlungen, Eigenkäufe (Self-Referrals) sowie Testtransaktionen wird keine Provision vergeben. Bei Rückerstattungen oder Chargebacks wird die Provision entsprechend korrigiert.",
  },
  {
    q: "Wie erfolgen die Auszahlungen?",
    a: "Auszahlungen erfolgen manuell nach Prüfung deiner Identität, der akzeptierten Teilnahmebedingungen und deiner Auszahlungsdaten. Es gibt keine automatischen Bankabbuchungen oder -überweisungen über das Frontend.",
  },
];

const CALC_PRESETS = [1, 10, 25, 50, 100, 500];

export default function AmbassadorPage() {
  const featureEnabled = isAmbassadorFrontendEnabled();
  const inviteRequired = isInviteRequired();

  const generatorRef = useRef<HTMLElement>(null);
  const lookupRef = useRef<HTMLElement>(null);

  // Generator state
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generatedReferral, setGeneratedReferral] = useState<AmbassadorReferralSummary | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>("");

  // Lookup & Statistics state
  const [privateIdInput, setPrivateIdInput] = useState("");
  const [showPrivateInput, setShowPrivateInput] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [stats, setStats] = useState<AmbassadorStatsPayload | null>(null);

  // Earnings Calculator state
  const [calcPurchases, setCalcPurchases] = useState(25);

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    window.scrollTo(0, 0);
    track("page_view", { page: "ambassador" });

    // Restore short-lived HttpOnly session if still valid (never stores private ID in browser storage)
    if (featureEnabled) {
      fetchActiveAmbassadorStats().then((active) => {
        if (active) setStats(active);
      });
    }
  }, [featureEnabled]);

  const scrollToSection = (el: HTMLElement | null) => {
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCopy = async (value: string, fieldKey: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      toast(`${label} kopiert!`, "success");
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 2200);
    } catch {
      toast("Kopieren fehlgeschlagen. Bitte manuell markieren.", "error");
    }
  };

  const handleShare = async (url: string, code: string) => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "MedAT Prep 2027 Empfehlung",
          text: `Bereite dich optimal auf den MedAT vor – hier ist mein Empfehlungslink (Code: ${code}):`,
          url,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    await handleCopy(url, "share_link", "Empfehlungslink");
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    setGenerateError(null);

    if (!termsAccepted) {
      setGenerateError("Bitte akzeptiere die Teilnahmebedingungen und Datenschutzhinweise.");
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    setIsGenerating(true);
    try {
      const referral = await generateAmbassadorLink({
        termsAccepted,
        inviteCode: inviteCode.trim(),
        idempotencyKey: idempotencyKeyRef.current,
      });
      setGeneratedReferral(referral);
      idempotencyKeyRef.current = "";
      toast("Dein persönlicher Empfehlungslink ist bereit!", "success");
    } catch (err) {
      idempotencyKeyRef.current = "";
      setGenerateError(
        err instanceof Error ? err.message : "Empfehlungslink konnte nicht erstellt werden."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLookingUp) return;
    setLookupError(null);

    if (!privateIdInput.trim()) {
      setLookupError("Bitte gib deine private Zugangs-ID ein.");
      return;
    }

    setIsLookingUp(true);
    try {
      const result = await lookupAmbassadorStats(privateIdInput.trim());
      setStats(result);
      setPrivateIdInput("");
      toast("Statistik erfolgreich geladen.", "success");
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : "Die eingegebene private Zugangs-ID ist ungültig."
      );
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleRefreshStats = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const updated = await fetchActiveAmbassadorStats();
      if (updated) {
        setStats(updated);
        toast("Statistik aktualisiert.", "success");
      } else {
        setStats(null);
        setLookupError("Deine Sitzung ist abgelaufen. Bitte gib deine private Zugangs-ID erneut ein.");
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCloseStats = async () => {
    await logoutAmbassadorStats();
    setStats(null);
    setLookupError(null);
  };

  const estimatedEarningsMinor = useMemo(() => {
    const safeCount = Math.max(0, Math.min(10000, Math.floor(calcPurchases || 0)));
    return safeCount * 800;
  }, [calcPurchases]);

  return (
    <div className="min-h-screen bg-paper font-sans text-ink selection:bg-primary-subtle selection:text-primary overflow-x-hidden">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/95 backdrop-blur-md">
        <div className="wrap flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-semibold text-ink-3 transition-colors hover:text-primary shrink-0"
            >
              <span>←</span>
              <span className="hidden xs:inline">Startseite</span>
            </Link>
            <div className="h-4 w-px bg-line shrink-0" />
            <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="MedAT Prep">
              <LogoMark className="h-6 w-6" />
              <span className="text-[15px] font-bold tracking-tight text-ink">
                MedAT<span className="text-primary">Prep</span>
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection(lookupRef.current)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-1.5 text-xs font-semibold text-ink-2 transition-colors hover:border-line-2 hover:text-ink"
            >
              Meine Empfehlungen
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(generatorRef.current)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-paper shadow-red transition-colors hover:bg-primary-hover"
            >
              Link erstellen
              <IconArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="pb-20">
        {/* 1. HERO / AMBASSADOR INTRODUCTION */}
        <section className="relative overflow-hidden border-b border-line bg-gradient-to-b from-paper-3 to-paper py-14 sm:py-20">
          <div className="wrap">
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary-subtle px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                MEDAT PREP AMBASSADOR PROGRAM
              </div>

              <h1 className="mt-5 font-heading text-3xl font-extrabold tracking-tight text-ink sm:text-5xl sm:leading-[1.12]">
                Empfehle MedAT Prep.{" "}
                <span className="text-primary">Verdiene 8 € pro Empfehlung.</span>
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">
                Teile deinen persönlichen Empfehlungslink mit zukünftigen Medizinstudierenden und
                erhalte 8 € für jeden qualifizierten Kauf über deinen Link.
              </p>

              {/* 4 Core Benefits */}
              <div className="mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-2">
                {[
                  "Kein separates Benutzerkonto erforderlich",
                  "Persönlicher Empfehlungslink",
                  "Transparente Provisionsübersicht",
                  "Flexible Teilnahme",
                ].map((benefit) => (
                  <div
                    key={benefit}
                    className="flex items-center gap-2.5 rounded-xl border border-line bg-paper px-4 py-3 shadow-sm"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success-subtle text-success">
                      <IconCheck className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-sm font-semibold text-ink">{benefit}</span>
                  </div>
                ))}
              </div>

              {/* Hero CTAs */}
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => scrollToSection(generatorRef.current)}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-paper shadow-cta transition-all hover:bg-primary-hover active:scale-[0.99]"
                >
                  Empfehlungslink erstellen
                  <IconArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection(lookupRef.current)}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-line bg-paper px-6 py-3.5 text-sm font-bold text-ink transition-colors hover:border-line-2 hover:bg-paper-2"
                >
                  Meine Empfehlungen ansehen
                </button>
              </div>

              <p className="mt-5 text-xs text-ink-3">
                Hinweis: Vergütungen hängen von erfolgreichen, qualifizierten Käufen neuer Kund:innen
                ab und sind nicht garantiert.
              </p>

              {!featureEnabled && (
                <div className="mx-auto mt-6 max-w-xl rounded-xl border border-warning/40 bg-warning-subtle px-4 py-3 text-xs font-medium text-ink">
                  Das Ambassador-Programm befindet sich aktuell in der vorbereitenden Testphase. Die
                  Live-Freischaltung erfolgt in Kürze.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 2. REFERRAL LINK GENERATOR & SUCCESS STATE */}
        <section ref={generatorRef} id="link-generator" className="py-12 sm:py-16 scroll-mt-20">
          <div className="wrap">
            <div className="mx-auto max-w-2xl">
              {!generatedReferral ? (
                <div className="rounded-2xl border border-line bg-paper p-6 shadow-md sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="inline-block rounded-md bg-primary-subtle px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
                        Schritt 1
                      </span>
                      <h2 className="mt-2 font-heading text-2xl font-extrabold text-ink sm:text-3xl">
                        Dein persönlicher Empfehlungslink
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">
                        Erstelle deinen eigenen Link und teile ihn mit Freunden, Bekannten oder
                        zukünftigen MedAT-Teilnehmenden.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleGenerate} className="mt-6 space-y-5">
                    {inviteRequired && (
                      <div>
                        <label
                          htmlFor="ambassador-invite-code"
                          className="block text-xs font-bold uppercase tracking-wider text-ink-2"
                        >
                          Einladungscode (Testphase)
                        </label>
                        <input
                          id="ambassador-invite-code"
                          type="text"
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value)}
                          placeholder="Einladungscode eingeben"
                          className="mt-1.5 w-full rounded-xl border border-line bg-paper-2 px-4 py-3 text-sm text-ink outline-none transition-colors focus:border-primary focus:bg-paper"
                        />
                      </div>
                    )}

                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-paper-2 p-4 transition-colors hover:border-line-2">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-2 accent-primary"
                      />
                      <span className="text-xs leading-relaxed text-ink-2 sm:text-sm">
                        Ich akzeptiere die{" "}
                        <Link to="/agb" className="font-semibold text-primary underline">
                          Teilnahmebedingungen des Ambassador-Programms
                        </Link>{" "}
                        (8,00 € Provision pro qualifiziertem Erstkauf) und habe die{" "}
                        <Link to="/datenschutz" className="font-semibold text-primary underline">
                          Datenschutzhinweise
                        </Link>{" "}
                        zur Kenntnis genommen.
                      </span>
                    </label>

                    {generateError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-primary/30 bg-primary-subtle px-4 py-3 text-sm font-medium text-primary"
                      >
                        {generateError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isGenerating || !featureEnabled}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-4 text-sm font-bold text-paper shadow-red transition-all hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isGenerating ? "Empfehlungslink wird erstellt..." : "Empfehlungslink erstellen"}
                      {!isGenerating && <IconArrowRight className="h-4 w-4" />}
                    </button>
                  </form>
                </div>
              ) : (
                /* SUCCESS CARD */
                <div className="animate-pop-in rounded-2xl border-2 border-success/40 bg-paper p-6 shadow-lg sm:p-8">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-subtle text-success">
                      <Check className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-heading text-xl font-extrabold text-ink sm:text-2xl">
                        Dein Empfehlungslink ist bereit!
                      </h2>
                      <p className="text-xs font-medium text-ink-3 sm:text-sm">
                        Provision pro qualifiziertem Kauf:{" "}
                        <strong className="text-ink">
                          {formatEurMinor(generatedReferral.commissionRateMinor)}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Public Link & Code */}
                  <div className="mt-6 space-y-4">
                    <div className="rounded-xl border border-line bg-paper-2 p-4">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-3">
                        Öffentlicher Empfehlungslink (zum Teilen)
                      </div>
                      <div className="mt-1.5 break-all font-mono text-sm font-semibold text-ink sm:text-base">
                        {generatedReferral.publicUrl}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(generatedReferral.publicUrl, "pub_url", "Empfehlungslink")
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-paper transition-colors hover:bg-primary-hover"
                        >
                          {copiedField === "pub_url" ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedField === "pub_url" ? "Kopiert!" : "Link kopieren"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleShare(generatedReferral.publicUrl, generatedReferral.publicCode)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-4 py-2.5 text-xs font-bold text-ink transition-colors hover:bg-paper-3"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Link teilen
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-line bg-paper-2 p-4">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-3">
                          Öffentlicher Empfehlungscode
                        </div>
                        <div className="mt-1.5 font-mono text-lg font-extrabold tracking-wider text-ink">
                          {generatedReferral.publicCode}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              generatedReferral.publicCode,
                              "pub_code",
                              "Empfehlungscode"
                            )
                          }
                          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-paper-3"
                        >
                          {copiedField === "pub_code" ? (
                            <Check className="h-3.5 w-3.5 text-success" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Empfehlungscode kopieren
                        </button>
                      </div>

                      <div className="rounded-xl border border-warning/50 bg-warning-subtle/60 p-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink">
                          <Lock className="h-3.5 w-3.5 text-warning" />
                          Private Zugangs-ID (Geheim!)
                        </div>
                        <div className="mt-1.5 break-all font-mono text-sm font-bold text-ink">
                          {generatedReferral.privateAccessId}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              generatedReferral.privateAccessId || "",
                              "priv_id",
                              "Private Zugangs-ID"
                            )
                          }
                          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-xs font-bold text-paper transition-opacity hover:opacity-90"
                        >
                          {copiedField === "priv_id" ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Private ID kopieren
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Highlighted Security Warning */}
                  <div className="mt-6 rounded-xl border border-warning/50 bg-warning-subtle p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                      <div className="space-y-1.5 text-xs leading-relaxed text-ink sm:text-sm">
                        <p className="font-bold">Wichtig: Speichere deine private Zugangs-ID.</p>
                        <p className="text-ink-2">
                          Mit dieser ID kannst du jederzeit deine Empfehlungen und Provisionen
                          einsehen. Mache einen Screenshot oder speichere sie an einem sicheren Ort.
                          Teile ausschließlich deinen öffentlichen Empfehlungslink mit anderen
                          Personen.
                        </p>
                        <p className="text-xs font-medium text-ink-3">
                          Hinweis: Es gibt keine Wiederherstellungsfunktion. Bei Verlust der privaten
                          Zugangs-ID ist ein späterer Zugriff auf deine Statistik möglicherweise nicht
                          mehr möglich.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. REFERRAL STATISTICS LOOKUP & INTERFACE */}
        <section
          ref={lookupRef}
          id="stats-lookup"
          className="border-y border-line bg-paper-2 py-12 sm:py-16 scroll-mt-20"
        >
          <div className="wrap">
            <div className="mx-auto max-w-4xl">
              {/* Lookup Card */}
              <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-paper p-6 shadow-md sm:p-8">
                <span className="inline-block rounded-md bg-paper-3 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ink-2 border border-line">
                  Statistik-Abfrage
                </span>
                <h2 className="mt-2 font-heading text-2xl font-extrabold text-ink sm:text-3xl">
                  Meine Empfehlungen
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">
                  Gib deine private Zugangs-ID ein, um deine Empfehlungen und Provisionen
                  einzusehen.
                </p>

                <form onSubmit={handleLookup} className="mt-5 space-y-4">
                  <div className="relative">
                    <input
                      type={showPrivateInput ? "text" : "password"}
                      value={privateIdInput}
                      onChange={(e) => setPrivateIdInput(e.target.value)}
                      placeholder="Private Zugangs-ID eingeben"
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Private Zugangs-ID eingeben"
                      className="w-full rounded-xl border border-line bg-paper-2 py-3.5 pl-4 pr-12 font-mono text-sm text-ink outline-none transition-colors focus:border-primary focus:bg-paper"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPrivateInput((v) => !v)}
                      aria-label={showPrivateInput ? "ID verbergen" : "ID anzeigen"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-3 hover:bg-paper-3 hover:text-ink"
                    >
                      {showPrivateInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  {lookupError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-primary/30 bg-primary-subtle px-4 py-3 text-sm font-medium text-primary"
                    >
                      {lookupError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLookingUp || !featureEnabled}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-6 py-3.5 text-sm font-bold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isLookingUp ? "Statistik wird geladen..." : "Statistik anzeigen"}
                  </button>
                </form>
              </div>

              {/* Revealed Statistics Interface (directly below input, no redirect) */}
              {stats && (
                <div className="mt-8 space-y-6 animate-fade-up">
                  {/* Top Bar with Personal Public Link + Refresh + Close */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-line bg-paper p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-3">
                        Dein öffentlicher Empfehlungslink ({stats.referral.publicCode})
                      </div>
                      <div className="mt-1 truncate font-mono text-sm font-semibold text-ink">
                        {stats.referral.publicUrl}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(stats.referral.publicUrl, "stats_url", "Empfehlungslink")
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink hover:bg-paper-2"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Kopieren
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleShare(stats.referral.publicUrl, stats.referral.publicCode)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink hover:bg-paper-2"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        Teilen
                      </button>
                      <button
                        type="button"
                        onClick={handleRefreshStats}
                        disabled={isRefreshing}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink hover:bg-paper-2 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                        Aktualisieren
                      </button>
                      <button
                        type="button"
                        onClick={handleCloseStats}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary-subtle px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Schließen
                      </button>
                    </div>
                  </div>

                  {/* 7 KPI Cards */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                    {[
                      { label: "Link-Klicks", value: String(stats.kpis.clicks) },
                      { label: "Registrierungen", value: String(stats.kpis.registrations) },
                      { label: "Erfolgreiche Käufe", value: String(stats.kpis.successfulPurchases) },
                      {
                        label: "Gesamtprovision",
                        value: formatEurMinor(stats.kpis.totalEarnedMinor),
                        accent: true,
                      },
                      { label: "Offene Provision", value: formatEurMinor(stats.kpis.unpaidMinor) },
                      { label: "Bereits ausgezahlt", value: formatEurMinor(stats.kpis.paidMinor) },
                      {
                        label: "Conversion-Rate",
                        value: `${stats.kpis.conversionRate.toFixed(1).replace(".", ",")} %`,
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-xl border border-line bg-paper p-4 shadow-sm"
                      >
                        <div className="text-[11px] font-semibold text-ink-3">{kpi.label}</div>
                        <div
                          className={`mt-1.5 font-heading text-lg font-extrabold sm:text-xl ${
                            kpi.accent ? "text-primary" : "text-ink"
                          }`}
                        >
                          {kpi.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Lightweight Activity Chart (using existing recharts) */}
                  {stats.activity && stats.activity.length > 0 && (
                    <div className="rounded-2xl border border-line bg-paper p-5 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-primary" />
                          <h3 className="text-sm font-bold text-ink">
                            Aktivität der letzten 14 Tage
                          </h3>
                        </div>
                        <span className="text-xs text-ink-3">Klicks & Käufe</span>
                      </div>
                      <div className="h-48 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={stats.activity} margin={{ top: 5, right: 8, left: -24, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis
                              dataKey="date"
                              tick={{ fontSize: 10, fill: "#64748b" }}
                              tickFormatter={(v) => String(v).slice(5)}
                            />
                            <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                            <Tooltip
                              contentStyle={{
                                borderRadius: "0.75rem",
                                borderColor: "#e2e8f0",
                                fontSize: "12px",
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="clicks"
                              name="Klicks"
                              stroke="#64748b"
                              fill="#f1f5f9"
                              strokeWidth={2}
                            />
                            <Area
                              type="monotone"
                              dataKey="purchases"
                              name="Käufe"
                              stroke="#dc2626"
                              fill="#fef2f2"
                              strokeWidth={2}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Recent Referral History */}
                  <div className="rounded-2xl border border-line bg-paper p-5 shadow-sm sm:p-6">
                    <h3 className="font-heading text-base font-bold text-ink sm:text-lg">
                      Letzte Empfehlungen
                    </h3>

                    {stats.history.length === 0 ? (
                      <div className="mt-4 rounded-xl border border-dashed border-line bg-paper-2 p-6 text-center text-sm text-ink-3">
                        Noch keine Empfehlungen erfasst. Teile deinen persönlichen Link, um deine
                        ersten Klicks und Empfehlungen zu sammeln.
                      </div>
                    ) : (
                      <>
                        {/* Desktop Table */}
                        <div className="mt-4 hidden overflow-x-auto sm:block">
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-ink-3">
                                <th className="py-3 pr-4">Empfehlungs-ID</th>
                                <th className="py-3 pr-4">Datum</th>
                                <th className="py-3 pr-4">Status</th>
                                <th className="py-3 text-right">Provision</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {stats.history.map((row) => (
                                <tr key={row.referenceId}>
                                  <td className="py-3 pr-4 font-mono text-xs font-bold text-ink">
                                    {row.referenceId}
                                  </td>
                                  <td className="py-3 pr-4 text-ink-2">
                                    {formatGermanDate(row.date)}
                                  </td>
                                  <td className="py-3 pr-4">
                                    <span
                                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                        row.statusCode === "REVERSED"
                                          ? "bg-primary-subtle text-primary"
                                          : row.amountMinor > 0
                                            ? "bg-success-subtle text-success"
                                            : "bg-paper-3 text-ink-2"
                                      }`}
                                    >
                                      {row.status}
                                    </span>
                                  </td>
                                  <td className="py-3 text-right font-semibold text-ink">
                                    {formatEurMinor(row.amountMinor)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Card Layout */}
                        <div className="mt-4 space-y-3 sm:hidden">
                          {stats.history.map((row) => (
                            <div
                              key={row.referenceId}
                              className="rounded-xl border border-line bg-paper-2 p-3.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono text-xs font-bold text-ink">
                                  {row.referenceId}
                                </span>
                                <span className="text-xs text-ink-3">
                                  {formatGermanDate(row.date)}
                                </span>
                              </div>
                              <div className="mt-2 flex items-center justify-between">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                    row.statusCode === "REVERSED"
                                      ? "bg-primary-subtle text-primary"
                                      : row.amountMinor > 0
                                        ? "bg-success-subtle text-success"
                                        : "bg-paper-3 text-ink-2"
                                  }`}
                                >
                                  {row.status}
                                </span>
                                <span className="text-sm font-bold text-ink">
                                  {formatEurMinor(row.amountMinor)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 4. EARNINGS CALCULATOR */}
        <section id="earnings-calculator" className="py-12 sm:py-16">
          <div className="wrap">
            <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-paper p-6 shadow-md sm:p-8">
              <span className="inline-block rounded-md bg-primary-subtle px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
                Provisionsrechner
              </span>
              <h2 className="mt-2 font-heading text-2xl font-extrabold text-ink sm:text-3xl">
                Was kannst du verdienen?
              </h2>
              <p className="mt-2 text-sm text-ink-2">
                Wähle die Anzahl qualifizierter Käufe über deinen Empfehlungslink (8,00 € pro Kauf):
              </p>

              <div className="mt-6 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label htmlFor="calc-purchases-input" className="text-sm font-bold text-ink">
                    Erfolgreiche Käufe:
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      id="calc-purchases-input"
                      type="number"
                      min={0}
                      max={1000}
                      value={calcPurchases}
                      onChange={(e) =>
                        setCalcPurchases(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))
                      }
                      className="w-24 rounded-xl border border-line bg-paper-2 px-3 py-2 text-center font-heading text-base font-bold text-ink outline-none focus:border-primary"
                    />
                    <span className="text-xs font-medium text-ink-3">Käufe × 8,00 €</span>
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={500}
                  step={1}
                  value={Math.min(500, calcPurchases)}
                  onChange={(e) => setCalcPurchases(Number(e.target.value))}
                  aria-label="Anzahl erfolgreicher Käufe"
                  className="w-full accent-primary cursor-pointer"
                />

                <div className="flex flex-wrap gap-2">
                  {CALC_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCalcPurchases(preset)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                        calcPurchases === preset
                          ? "border-primary bg-primary-subtle text-primary"
                          : "border-line bg-paper-2 text-ink-2 hover:text-ink"
                      }`}
                    >
                      {preset} {preset === 1 ? "Kauf" : "Käufe"}
                    </button>
                  ))}
                </div>

                <div className="rounded-xl border border-primary/20 bg-primary-subtle/50 p-5 text-center">
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-2">
                    Geschätzte Provision
                  </div>
                  <div className="mt-1 font-heading text-3xl font-extrabold text-primary sm:text-4xl">
                    {formatEurMinor(estimatedEarningsMinor)}
                  </div>
                  <p className="mt-2 text-xs text-ink-3">
                    Beispielrechnung ohne Einkommensgarantie. Maßgeblich sind ausschließlich
                    tatsächlich abgeschlossene, qualifizierte Käufe.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. FREQUENTLY ASKED QUESTIONS */}
        <section id="faq" className="border-t border-line bg-paper-2 py-12 sm:py-16">
          <div className="wrap">
            <div className="mx-auto max-w-2xl">
              <h2 className="text-center font-heading text-2xl font-extrabold text-ink sm:text-3xl">
                Häufige Fragen zum Ambassador-Programm
              </h2>
              <div className="mt-8 space-y-3">
                {AMBASSADOR_FAQS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div
                      key={item.q}
                      className="rounded-xl border border-line bg-paper overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-ink transition-colors hover:bg-paper-2 sm:text-base"
                      >
                        <span>{item.q}</span>
                        <IconChevron
                          className={`h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-line px-5 py-4 text-sm leading-relaxed text-ink-2">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
