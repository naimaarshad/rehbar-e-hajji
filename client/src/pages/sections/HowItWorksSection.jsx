"use client";

import { useTranslation } from "react-i18next";
import { RevealText } from "../../components/animations";

const STAGES = [
  {
    key: "prepare",
    number: "01",
    arabic: "النِّيَّة",
    translit: "Niyyah",
    titleKey: "landing.stage1",
    descKey: "landing.stage1Desc",
    defaultTitle: "Prepare",
    defaultDesc:
      "Set your intention, pack your essentials, and learn the rites before you depart. Our checklist makes sure nothing is forgotten.",
  },
  {
    key: "ihram",
    number: "02",
    arabic: "الإِحْرَام",
    translit: "Ihram",
    titleKey: "landing.stage2",
    descKey: "landing.stage2Desc",
    defaultTitle: "Ihram",
    defaultDesc:
      "Enter the sacred state with the proper niyyah, talbiyah, and observances. Step-by-step guidance through every requirement.",
  },
  {
    key: "rituals",
    number: "03",
    arabic: "الْمَنَاسِك",
    translit: "Manasik",
    titleKey: "landing.stage3",
    descKey: "landing.stage3Desc",
    defaultTitle: "Rituals",
    defaultDesc:
      "Navigate each day of Hajj or Umrah with real-time guidance, duas for every moment, and a Tawaf counter that tracks your circuits.",
  },
  {
    key: "return",
    number: "04",
    arabic: "حَجٌّ مَبْرُور",
    translit: "Hajj Mabrur",
    titleKey: "landing.stage4",
    descKey: "landing.stage4Desc",
    defaultTitle: "Return",
    defaultDesc:
      "Complete your pilgrimage and carry its blessings home. Reflect on your journey with your personalized planner and saved duas.",
  },
];

/**
 * HowItWorksSection
 *
 * The four stages of pilgrimage as calligraphy cards on a vivid emerald
 * background with a faint gold geometric pattern. No photos — each stage is
 * represented by its Arabic term.
 */
export default function HowItWorksSection() {
  const { t } = useTranslation();

  return (
    <section className="relative section-ivory py-20 lg:py-28 overflow-hidden">
      {/* Top gold accent line */}
      <div className="absolute top-0 left-0 right-0">
        <div className="h-[3px] bg-gradient-to-r from-transparent via-gold to-transparent" />
      </div>

      {/* Section header */}
      <div className="relative max-w-4xl mx-auto px-4 text-center mb-14">
        <span className="typo-eyebrow">{t("landing.howLabel", "The Pilgrim's Path")}</span>
        <RevealText
          as="h2"
          mode="words"
          stagger={0.04}
          duration={0.6}
          className="typo-heading text-forest mt-3 mb-4"
        >
          {t("landing.howTitle", "Four stages, one sacred journey")}
        </RevealText>
        <RevealText
          as="p"
          mode="words"
          stagger={0.03}
          duration={0.5}
          className="typo-body !text-ink/70 max-w-xl mx-auto"
        >
          {t(
            "landing.howSub",
            "From preparation to completion — each phase has its own steps, duas, and guidance tailored to you.",
          )}
        </RevealText>
      </div>

      {/* Stage cards */}
      <div className="relative max-w-6xl mx-auto px-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {STAGES.map((stage) => (
          <article
            key={stage.key}
            className="group relative flex flex-col overflow-hidden rounded-2xl border border-gold/40 bg-forest p-7 shadow-xl shadow-forest/30 transition-all duration-500 hover:-translate-y-2 hover:border-gold hover:bg-pine"
          >
            {/* Corner glow */}
            <div
              className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full opacity-60 transition-opacity duration-500 group-hover:opacity-100"
              style={{ background: "radial-gradient(circle, rgba(233,165,129,0.30) 0%, rgba(233,165,129,0) 70%)" }}
              aria-hidden="true"
            />

            {/* Number */}
            <span className="relative flex h-11 w-11 items-center justify-center rounded-full border border-gold-soft/70 font-mono text-sm text-gold-soft">
              {stage.number}
            </span>

            {/* Arabic calligraphy */}
            <div className="relative mt-8 mb-2">
              <div
                dir="rtl"
                lang="ar"
                className="font-arabic text-gold-soft text-5xl xl:text-6xl leading-tight"
              >
                {stage.arabic}
              </div>
              <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-sand/70">
                {stage.translit}
              </div>
            </div>

            <div className="my-5 h-px w-full bg-gradient-to-r from-gold-soft/60 via-gold-soft/20 to-transparent" />

            <h3 className="font-display text-2xl font-semibold text-paper mb-3">
              {t(stage.titleKey, stage.defaultTitle)}
            </h3>
            <p className="text-sm leading-relaxed text-paper/75">
              {t(stage.descKey, stage.defaultDesc)}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}