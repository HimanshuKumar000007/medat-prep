import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import Exam, { StatsBand, TopicTicker } from "./components/Exam";
import Quiz from "./components/Quiz";
import Method from "./components/Method";
import Social from "./components/Social";
import Pricing from "./components/Pricing";
import Faq from "./components/Faq";
import { CountdownCTA, Footer, Toast } from "./components/Closing";
import Dashboard from "./dashboard/Dashboard";
import EinstufungstestModal from "./dashboard/EinstufungstestModal";
import { RouteSeoManager } from "./lib/seo";
import PreLoginOnboarding from "./components/PreLoginOnboarding";
import PremiumSuccessModal from "./components/PremiumSuccessModal";
import BlogPage from "./pages/BlogPage";
import AboutPage from "./pages/AboutPage";
import ContactPage from "./pages/ContactPage";
import PrivacyPage from "./pages/PrivacyPage";
import TermsPage from "./pages/TermsPage";
import DisclaimerPage from "./pages/DisclaimerPage";
import ImpressumPage from "./pages/ImpressumPage";
import MedAT2027TerminePage from "./pages/MedAT2027TerminePage";
import MedATVorbereitungGuidePage from "./pages/MedATVorbereitungGuidePage";
import MedATKursVergleichPage from "./pages/MedATKursVergleichPage";
import KFFStrategiePage from "./pages/KFFStrategiePage";
import QuotenAnalysePage from "./pages/QuotenAnalysePage";
import BMSMasterplanPage from "./pages/BMSMasterplanPage";
import TVSEKPage from "./pages/TVSEKPage";
import TesttagProtokollPage from "./pages/TesttagProtokollPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import MedATTelegramPage from "./pages/MedATTelegramPage";
import MedATRechnerPage from "./pages/MedATRechnerPage";
import EinstufungstestPage from "./pages/EinstufungstestPage";
import AmbassadorPage from "./pages/AmbassadorPage";
import { captureReferralFromUrl } from "./lib/ambassador";
import { PracticeProvider, usePractice } from "./dashboard/practiceContext";
import { isUserLoggedIn, track } from "./lib/core";
import { LangBanner, LangProvider } from "./lib/i18n";
import { supabase } from "./lib/supabase";

function Homepage() {
  const { isLoggedIn } = usePractice();
  const loggedIn = isLoggedIn || isUserLoggedIn();

  const isResetSuccess =
    typeof window !== "undefined" &&
    (window.location.hash.includes("reset=success") ||
      window.location.search.includes("reset=success") ||
      sessionStorage.getItem("medat_reset_success") === "true");

  // If user arrives via password recovery link, route to reset-password with query intact
  const hasToken =
    !isResetSuccess &&
    typeof window !== "undefined" &&
    (window.location.hash.includes("token=") || window.location.search.includes("token="));
  const isRecoveryArrival =
    !isResetSuccess &&
    typeof window !== "undefined" &&
    (hasToken ||
      window.location.hash.includes("type=recovery") ||
      window.location.search.includes("type=recovery") ||
      window.location.hash.includes("access_token=") ||
      window.location.search.includes("access_token="));

  if (isRecoveryArrival) {
    let tokenParam = "";
    const s = window.location.search || "";
    const h = window.location.hash || "";
    if (s.includes("token=")) {
      const tok = new URLSearchParams(s).get("token");
      if (tok) tokenParam = `?token=${encodeURIComponent(tok)}`;
    } else if (h.includes("token=")) {
      const q = h.includes("?") ? h.split("?")[1] : "";
      const tok = new URLSearchParams(q).get("token");
      if (tok) tokenParam = `?token=${encodeURIComponent(tok)}`;
    }
    return <Navigate to={`/reset-password${tokenParam}`} replace />;
  }

  // If arriving from Paddle checkout success redirect (?upgraded=true), send logged-in
  // users to their dashboard, otherwise stay on homepage (they may need to log in).
  const isUpgradeReturn =
    typeof window !== "undefined" &&
    window.location.search.includes("upgraded=true");
  if (isUpgradeReturn && loggedIn) {
    return <Navigate to="/app?upgraded=true" replace />;
  }

  /* Scroll-depth instrumentation: 25 / 50 / 75 / 100 % */
  useEffect(() => {
    if (loggedIn) return;
    const marks = [25, 50, 75, 100];
    const fired = new Set<number>();
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      if (max <= 0) return;
      const pct = (h.scrollTop / max) * 100;
      for (const m of marks) {
        if (pct >= m && !fired.has(m)) {
          fired.add(m);
          track("scroll_depth", { depth: m, page: "homepage" });
        }
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [loggedIn]);

  if (loggedIn) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="min-h-screen bg-paper font-sans text-ink">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          const el = document.getElementById("main");
          el?.scrollIntoView({ block: "start" });
          el?.focus({ preventScroll: true });
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-lg focus:bg-primary focus:px-5 focus:py-3 focus:font-semibold focus:text-paper"
      >
        Zum Inhalt springen
      </a>
      <Navbar />
      <main id="main">
        <Hero />
        <TopicTicker />
        <StatsBand />
        <Exam />
        <Quiz />
        <Method />
        <Social />
        <Pricing />
        <Faq />
        <CountdownCTA />
      </main>
      <Footer />
    </div>
  );
}

function ScrollManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function ReferralAttributionManager() {
  const { search } = useLocation();
  useEffect(() => {
    if (search.includes("ref=")) {
      void captureReferralFromUrl();
    }
  }, [search]);
  return null;
}

function AuthRedirectManager() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // 1. Supabase auth recovery event
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        navigate("/reset-password", { replace: true });
      }
    });

    // 2. Direct URL and session checks
    const h = window.location.hash || "";
    const s = window.location.search || "";
    const p = location.pathname || "";

    const isResetSuccess =
      h.includes("reset=success") ||
      s.includes("reset=success") ||
      sessionStorage.getItem("medat_reset_success") === "true";

    const hasToken = !isResetSuccess && (h.includes("token=") || s.includes("token="));
    const isRecovery =
      !isResetSuccess &&
      (hasToken ||
        h.includes("type=recovery") ||
        s.includes("type=recovery") ||
        p.includes("type=recovery") ||
        p.startsWith("/access_token=") ||
        p.startsWith("/error=") ||
        h.includes("error_code=otp_expired") ||
        h.includes("error=access_denied") ||
        sessionStorage.getItem("medat_recovery_pending") === "true");

    if (isRecovery && !p.startsWith("/reset-password") && !p.startsWith("/passwort-zuruecksetzen")) {
      let tokenParam = "";
      if (s.includes("token=")) {
        const token = new URLSearchParams(s).get("token");
        if (token) tokenParam = `?token=${encodeURIComponent(token)}`;
      } else if (h.includes("token=")) {
        const queryPart = h.includes("?") ? h.split("?")[1] : "";
        const token = new URLSearchParams(queryPart).get("token");
        if (token) tokenParam = `?token=${encodeURIComponent(token)}`;
      }
      navigate(`/reset-password${tokenParam}`, { replace: true });
    }

    return () => {
      authListener?.subscription?.unsubscribe?.();
    };
  }, [location, navigate]);

  return null;
}

function CatchAllRoute() {
  const location = useLocation();
  const h = window.location.hash || "";
  const s = window.location.search || "";
  const p = location.pathname || "";

  const isResetSuccess =
    h.includes("reset=success") ||
    s.includes("reset=success") ||
    sessionStorage.getItem("medat_reset_success") === "true";

  const hasToken = !isResetSuccess && (h.includes("token=") || s.includes("token="));
  if (
    !isResetSuccess &&
    (hasToken ||
      h.includes("type=recovery") ||
      s.includes("type=recovery") ||
      p.includes("type=recovery") ||
      p.startsWith("/access_token=") ||
      p.startsWith("/error=") ||
      h.includes("error_code=otp_expired") ||
      h.includes("error=access_denied") ||
      sessionStorage.getItem("medat_recovery_pending") === "true")
  ) {
    let tokenParam = "";
    if (s.includes("token=")) {
      const token = new URLSearchParams(s).get("token");
      if (token) tokenParam = `?token=${encodeURIComponent(token)}`;
    } else if (h.includes("token=")) {
      const queryPart = h.includes("?") ? h.split("?")[1] : "";
      const token = new URLSearchParams(queryPart).get("token");
      if (token) tokenParam = `?token=${encodeURIComponent(token)}`;
    }
    return <Navigate to={`/reset-password${tokenParam}`} replace />;
  }

  return <Navigate to="/" replace />;
}

function HashUrlCompatManager() {
  const navigate = useNavigate();

  useEffect(() => {
    const handleHash = () => {
      const h = window.location.hash || "";
      if (h.startsWith("#/")) {
        const target = h.slice(1);
        // Clean hash without refreshing page
        window.history.replaceState(null, "", target);
        navigate(target, { replace: true });
      }
    };
    handleHash();
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, [navigate]);

  return null;
}

function GlobalEinstufungstestManager() {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener("mprep:open-einstufungstest", handleOpen);
    return () => window.removeEventListener("mprep:open-einstufungstest", handleOpen);
  }, []);

  const handleClose = () => {
    setIsOpen(false);
  };

  return (
    <EinstufungstestModal
      isOpen={isOpen}
      onClose={handleClose}
      onNav={(screen) => {
        if (screen === "plan") navigate("/app");
      }}
    />
  );
}

export default function App() {
  return (
    <LangProvider>
      <PracticeProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ScrollManager />
          <ReferralAttributionManager />
          <HashUrlCompatManager />
          <AuthRedirectManager />
          <RouteSeoManager />
          <GlobalEinstufungstestManager />
          <Routes>
            <Route path="/" element={<Homepage />} />
            <Route path="/einstufungstest" element={<EinstufungstestPage />} />
            <Route path="/ambassador" element={<AmbassadorPage />} />
            <Route path="/medat-rechner" element={<MedATRechnerPage />} />
            <Route path="/medat-punkte-rechner" element={<Navigate to="/medat-rechner" replace />} />
            <Route path="/rechner" element={<Navigate to="/medat-rechner" replace />} />
            <Route path="/blog" element={<BlogPage />} />
            {/* MedAT Vorbereitung Pillar & Aliases */}
            <Route path="/medat-vorbereitung" element={<MedATVorbereitungGuidePage />} />
            <Route path="/der-medat" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/was-ist-der-medat" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/medat-aufbau" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/medat-struktur" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/medat-vorbereitung-guide" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/medat-vorbereitung-tipps" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/medat-lernen" element={<Navigate to="/medat-vorbereitung" replace />} />
            <Route path="/vorbereitung" element={<Navigate to="/medat-vorbereitung" replace />} />

            {/* Kurs Vergleich & Aliases */}
            <Route path="/medat-kurs-vergleich" element={<MedATKursVergleichPage />} />
            <Route path="/medat-vorbereitungskurs-vergleich" element={<Navigate to="/medat-kurs-vergleich" replace />} />
            <Route path="/beste-medat-vorbereitung" element={<Navigate to="/medat-kurs-vergleich" replace />} />
            <Route path="/warum-medat-prep" element={<Navigate to="/medat-kurs-vergleich" replace />} />
            <Route path="/kurs-vergleich" element={<Navigate to="/medat-kurs-vergleich" replace />} />

            {/* Telegram Community */}
            <Route path="/medat-telegram-gruppe" element={<MedATTelegramPage />} />
            <Route path="/telegram" element={<Navigate to="/medat-telegram-gruppe" replace />} />
            <Route path="/telegram-gruppe" element={<Navigate to="/medat-telegram-gruppe" replace />} />
            <Route path="/medat-telegram" element={<Navigate to="/medat-telegram-gruppe" replace />} />
            <Route path="/medat-community" element={<Navigate to="/medat-telegram-gruppe" replace />} />

            {/* Termine & Fristen */}
            <Route path="/medat-2027-termine-fristen" element={<MedAT2027TerminePage />} />
            <Route path="/medat-2027-termine" element={<Navigate to="/medat-2027-termine-fristen" replace />} />
            <Route path="/termine-2027" element={<Navigate to="/medat-2027-termine-fristen" replace />} />
            <Route path="/fristen" element={<Navigate to="/medat-2027-termine-fristen" replace />} />

            {/* KFF Strategie */}
            <Route path="/kff-strategie-schnellste-punkte" element={<KFFStrategiePage />} />
            <Route path="/kff-strategie" element={<Navigate to="/kff-strategie-schnellste-punkte" replace />} />
            <Route path="/kff-punkte" element={<Navigate to="/kff-strategie-schnellste-punkte" replace />} />
            <Route path="/kff-training" element={<Navigate to="/kff-strategie-schnellste-punkte" replace />} />
            <Route path="/kff" element={<Navigate to="/kff-strategie-schnellste-punkte" replace />} />

            {/* Quoten & Bewerberzahlen */}
            <Route path="/quoten-bewerberzahlen-analyse" element={<QuotenAnalysePage />} />
            <Route path="/quoten" element={<Navigate to="/quoten-bewerberzahlen-analyse" replace />} />
            <Route path="/bewerberzahlen" element={<Navigate to="/quoten-bewerberzahlen-analyse" replace />} />
            <Route path="/grenzraenge" element={<Navigate to="/quoten-bewerberzahlen-analyse" replace />} />

            {/* BMS Masterplan */}
            <Route path="/bms-masterplan-vorbereitung" element={<BMSMasterplanPage />} />
            <Route path="/bms-masterplan" element={<Navigate to="/bms-masterplan-vorbereitung" replace />} />
            <Route path="/bms" element={<Navigate to="/bms-masterplan-vorbereitung" replace />} />
            <Route path="/bms-lernplan" element={<Navigate to="/bms-masterplan-vorbereitung" replace />} />

            {/* TV & SEK */}
            <Route path="/tv-sek-emotionen-textverstaendnis" element={<TVSEKPage />} />
            <Route path="/tv-sek" element={<Navigate to="/tv-sek-emotionen-textverstaendnis" replace />} />
            <Route path="/textverstaendnis" element={<Navigate to="/tv-sek-emotionen-textverstaendnis" replace />} />
            <Route path="/sek" element={<Navigate to="/tv-sek-emotionen-textverstaendnis" replace />} />

            {/* Testtag Protokoll */}
            <Route path="/testtag-protokoll-mentale-staerke" element={<TesttagProtokollPage />} />
            <Route path="/testtag-protokoll" element={<Navigate to="/testtag-protokoll-mentale-staerke" replace />} />
            <Route path="/testtag" element={<Navigate to="/testtag-protokoll-mentale-staerke" replace />} />
            <Route path="/packliste" element={<Navigate to="/testtag-protokoll-mentale-staerke" replace />} />

            {/* Company & Legal Pages */}
            <Route path="/ueber-uns" element={<AboutPage />} />
            <Route path="/about" element={<Navigate to="/ueber-uns" replace />} />
            <Route path="/kontakt" element={<ContactPage />} />
            <Route path="/contact" element={<Navigate to="/kontakt" replace />} />
            <Route path="/datenschutz" element={<PrivacyPage />} />
            <Route path="/privacy" element={<Navigate to="/datenschutz" replace />} />
            <Route path="/agb" element={<TermsPage />} />
            <Route path="/terms" element={<Navigate to="/agb" replace />} />
            <Route path="/widerruf" element={<Navigate to="/agb" replace />} />
            <Route path="/cancellation" element={<Navigate to="/agb" replace />} />
            <Route path="/haftungsausschluss" element={<DisclaimerPage />} />
            <Route path="/disclaimer" element={<Navigate to="/haftungsausschluss" replace />} />
            <Route path="/impressum" element={<ImpressumPage />} />
            <Route path="/imprint" element={<Navigate to="/impressum" replace />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/passwort-zuruecksetzen" element={<ResetPasswordPage />} />
            <Route path="/passwort-aendern" element={<ResetPasswordPage />} />
            <Route path="/update-password" element={<ResetPasswordPage />} />
            <Route path="/access_token=*" element={<Navigate to="/reset-password" replace />} />
            <Route path="/error=*" element={<Navigate to="/reset-password" replace />} />
            <Route path="/login" element={<Navigate to="/onboarding?mode=login" replace />} />
            <Route path="/register" element={<Navigate to="/onboarding?mode=signup" replace />} />
            <Route path="/signup" element={<Navigate to="/onboarding?mode=signup" replace />} />
            <Route path="/onboarding" element={<PreLoginOnboarding />} />
            <Route path="/dashboard" element={<Navigate to="/app" replace />} />
            <Route path="/app" element={<Dashboard />} />
            <Route path="*" element={<CatchAllRoute />} />
          </Routes>
          <PremiumSuccessModal />
          <Toast />
          <LangBanner />
        </BrowserRouter>
      </PracticeProvider>
    </LangProvider>
  );
}
