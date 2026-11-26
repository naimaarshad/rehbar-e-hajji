"use client";

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext";
import { RevealText, MagneticButton } from "../../components/animations";

export default function HeroSection() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sectionImages, setSectionImages] = useState(null);

  useEffect(() => {
    fetch("/section-images.json")
      .then((r) => r.json())
      .then(setSectionImages)
      .catch(() => {});
  }, []);

  const bg = sectionImages?.hero?.background || "/images/hero-kaaba.jpg";
  const overlay =
    sectionImages?.hero?.overlay ||
    "linear-gradient(180deg, rgba(34,45,33,0.62) 0%, rgba(34,45,33,0.38) 45%, rgba(34,45,33,0.85) 100%)";

  return (
    <section className="relative min-h-screen overflow-hidden bg-forest">
      {/* Full-bleed background photo */}
      <div
        className="hero-zoom absolute inset-0 z-0 bg-cover bg-no-repeat"
        style={{ backgroundImage: `url('${bg}')`, backgroundPosition: "center 40%" }}
        aria-hidden="true"
      />
      {/* Sage overlay */}
      <div className="absolute inset-0 z-[1]" style={{ background: overlay }} aria-hidden="true" />

      {/* Warm terracotta glow behind the headline */}
      <div
        className="absolute inset-0 z-[1] pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 60% 45% at 50% 45%, rgba(200,100,59,0.16) 0%, rgba(200,100,59,0) 70%)",
        }}
        aria-hidden="true"
      />

      {/* Fade into the next section */}
      <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-emerald to-transparent pointer-events-none z-[2]" />

      <div className="relative z-[3] flex min-h-screen flex-col items-center justify-center px-4 py-24 text-center">
        <div className="mb-6">
          <span className="typo-eyebrow inline-block rounded-full border border-paper/40 bg-forest/40 px-4 py-1.5 text-paper! backdrop-blur-sm">
            {t("landing.badge", "Hajj & Umrah Companion")}
          </span>
        </div>

        <div className="max-w-5xl">
          <RevealText
            as="h1"
            mode="words"
            stagger={0.035}
            duration={0.7}
            distance={30}
            threshold={0.01}
            className="typo-hero text-paper mb-6 drop-shadow-[0_2px_24px_rgba(0,0,0,0.5)]"
          >
            {t(
              "landing.heroHeadline",
              "From your first intention to your last step — a guide that walks with you",
            )}
          </RevealText>
        </div>

        <RevealText
          as="p"
          mode="words"
          stagger={0.03}
          duration={0.6}
          distance={20}
          threshold={0.3}
          className="typo-body max-w-2xl text-paper/90! mx-auto mb-10 drop-shadow-[0_1px_8px_rgba(0,0,0,0.5)]"
        >
          {t(
            "landing.heroSub",
            "A step-by-step ritual planner, Tawaf counter, AI-powered Q&A, and emergency contacts — built for pilgrims, tested by pilgrims.",
          )}
        </RevealText>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <MagneticButton
            onClick={() => navigate(user ? "/planner" : "/register")}
            className="btn-gold text-base sm:text-lg px-10 py-3.5 min-w-[200px]"
          >
            {t("landing.ctaStart", "Begin Your Guide")}
          </MagneticButton>
          <button onClick={() => navigate("/login")} className="btn-ghost-light text-sm">
            {t("landing.loginLink", "Already have an account? Log in")}
          </button>
        </div>

        <div className="mt-16 flex flex-col items-center gap-2 text-paper/70">
          <span className="text-[10px] tracking-widest uppercase font-mono">
            {t("landing.scroll", "Scroll")}
          </span>
          <svg width="16" height="24" viewBox="0 0 16 24" fill="none" className="animate-bounce">
            <rect x="1" y="1" width="14" height="22" rx="7" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="2" fill="currentColor" />
          </svg>
        </div>
      </div>
    </section>
  );
}