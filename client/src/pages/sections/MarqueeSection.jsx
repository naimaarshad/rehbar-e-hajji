"use client";

import { useTranslation } from "react-i18next";
import { Marquee } from "../../components/animations";

// Ayat shown in the moving strip: Arabic text, short English meaning, reference.
// (The last item is the Talbiyah, not an ayah.)
const AYAT = [
  { ar: "وَأَذِّن فِي النَّاسِ بِالْحَجِّ", en: "And proclaim to the people the Hajj", ref: "Al-Hajj 22:27" },
  { ar: "وَأَتِمُّوا الْحَجَّ وَالْعُمْرَةَ لِلَّهِ", en: "Complete the Hajj and Umrah for Allah", ref: "Al-Baqarah 2:196" },
  { ar: "وَتَزَوَّدُوا فَإِنَّ خَيْرَ الزَّادِ التَّقْوَىٰ", en: "Take provisions — the best provision is taqwa", ref: "Al-Baqarah 2:197" },
  { ar: "إِنَّ الصَّفَا وَالْمَرْوَةَ مِن شَعَائِرِ اللَّهِ", en: "Safa and Marwa are among the signs of Allah", ref: "Al-Baqarah 2:158" },
  { ar: "وَلْيَطَّوَّفُوا بِالْبَيْتِ الْعَتِيقِ", en: "And let them circumambulate the Ancient House", ref: "Al-Hajj 22:29" },
  { ar: "رَبَّنَا تَقَبَّلْ مِنَّا ۖ إِنَّكَ أَنتَ السَّمِيعُ الْعَلِيمُ", en: "Our Lord, accept this from us", ref: "Al-Baqarah 2:127" },
  { ar: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً", en: "Our Lord, grant us good in this world and the next", ref: "Al-Baqarah 2:201" },
  { ar: "لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ", en: "Here I am, O Allah, here I am", ref: "The Talbiyah" },
];

const STATS = [
  { number: "10,000+", key: "pilgrims", label: "Pilgrims guided" },
  { number: "4", key: "languages", label: "Languages" },
  { number: "24/7", key: "support", label: "AI support" },
  { number: "100%", key: "offline", label: "Offline-ready" },
];

const FEATURE_PILLS = [
  { key: "guide", label: "Ritual Guide" },
  { key: "counter", label: "Tawaf Counter" },
  { key: "planner", label: "AI Planner" },
  { key: "ask", label: "Ask Pilgrim" },
  { key: "emergency", label: "Emergency Contacts" },
  { key: "multilingual", label: "Multilingual" },
];

/**
 * MarqueeSection
 *
 * Full-width emerald band with heading, stat counters, marquee ticker,
 * and feature pills — fills the blank space with purposeful content.
 */
export default function MarqueeSection() {
  const { t } = useTranslation();

  return (
    <section className="relative overflow-hidden" aria-label={t("landing.marqueeLabel", "Key features")}>
      {/* Top bleed — emerald fills the gap from the section divider */}
      <div className="bg-emerald pt-6" />

      {/* Content area */}
      <div className="bg-emerald pb-1">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <span className="typo-eyebrow text-sand!">
            {t("landing.marqueeEyebrow", "Everything in one place")}
          </span>
          <h2 className="font-display text-2xl sm:text-3xl text-paper font-semibold mt-1 mb-5 leading-tight">
            {t("landing.marqueeTitle", "Your complete pilgrimage companion")}
          </h2>
        </div>

        {/* Stats row */}
        <div className="max-w-3xl mx-auto px-4 grid grid-cols-2 sm:grid-cols-4 gap-6 mb-6">
          {STATS.map((stat) => (
            <div key={stat.key} className="text-center">
              <div className="font-display text-3xl sm:text-4xl text-gold-gradient font-bold leading-none">
                {stat.number}
              </div>
              <div className="text-paper/80 text-xs mt-1.5 font-medium tracking-wide">
                {t(`landing.stat.${stat.key}`, stat.label)}
              </div>
            </div>
          ))}
        </div>

        {/* Feature pills */}
        <div className="max-w-3xl mx-auto px-4 flex flex-wrap items-center justify-center gap-2 mb-6">
          {FEATURE_PILLS.map((pill) => (
            <span
              key={pill.key}
              className="inline-block px-2.5 py-0.5 rounded-full border border-paper/35 text-paper text-[11px] font-medium tracking-wide"
            >
              {t(`landing.pill.${pill.key}`, pill.label)}
            </span>
          ))}
        </div>
      </div>

      {/* Ayat ticker */}
      <div className="bg-forest py-4 border-y border-gold/40">
        <Marquee speed={45} direction="left" pauseOnHover ariaLabel={t("landing.ayatLabel", "Verses about Hajj")}>
          {AYAT.map((a, i) => (
            <span key={i} className="inline-flex items-center gap-10">
              <span className="inline-flex w-[34rem] flex-col items-center text-center">
                <span dir="rtl" lang="ar" className="font-arabic text-[1.5rem] sm:text-[1.7rem] text-gold-soft">
                  {a.ar}
                </span>
                {t(`landing.ayat.${i + 1}.en`, a.en) && (
                  <span className="text-paper/70 text-xs sm:text-sm">{t(`landing.ayat.${i + 1}.en`, a.en)}</span>
                )}
                <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-gold-soft/80 mt-0.5">
                  {t(`landing.ayat.${i + 1}.ref`, a.ref)}
                </span>
              </span>
              <span className="text-gold-soft text-base leading-none">✦</span>
            </span>
          ))}
        </Marquee>
      </div>

      {/* Bottom gold accent + emerald bleed */}
      <div className="bg-emerald pb-6" />
      <div className="h-[3px] bg-gradient-to-r from-transparent via-gold to-transparent" />
    </section>
  );
}