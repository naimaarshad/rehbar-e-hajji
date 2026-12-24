"use client";

/**
 * PageShell — name-pattern backdrop + hero title + ivory content panel.
 *
 * ── CHANGE THE BACKGROUND HERE ──────────────────────────────────────────
 *  src       image path inside client/public (e.g. "/images/allah-pattern.jpg")
 *  mode      "tile"  = the image repeats (use for a seamless pattern)
 *            "cover" = one big image that fills the screen
 *  tileSize  size of one tile in px (only for "tile"; bigger = larger names)
 *  color     colour shown behind / while the image loads
 *  shade     0 to 1, darkness added on top so the page stays calm (0 = none)
 * ────────────────────────────────────────────────────────────────────────
 */
const BACKDROP = {
  src: "/images/bgg.png",
  mode: "tile",
  tileSize: 420,
  color: "#1F2A1E",
  shade: 0.15,
};

const WIDTH = "max-w-6xl";
const PANEL_MIN_H = "min-h-[calc(100vh-17rem)]";

// ── FIT-TO-SCREEN (used when a page passes the `fit` prop) ──────────────
// On large screens the panel is exactly as tall as the space under the
// navbar + title, so nothing needs scrolling. If you still see a page
// scrollbar, make 12.5rem bigger (e.g. 13.5rem). If there is empty space
// at the bottom, make it smaller.
const FIT_HEIGHT = "lg:h-[calc(100svh-12.5rem)] lg:min-h-[26rem] lg:[@media(max-height:760px)]:h-[calc(100svh-11rem)]";

/**
 * Props the pages already pass are all still accepted:
 *  backgrounds, active, maxWidth, panelClass → accepted, ignored
 *  eyebrow / title / subtitle                → hero text
 *  panel                                     → ivory card around children (default true)
 *  fit                                       → compact hero + panel that fits the screen
 *
 * The panel has NO backdrop-filter/transform, so `position: fixed`
 * children (timelines, drawers) keep working.
 */

export function PageBackdrop() {
  const tile = BACKDROP.mode === "tile";
  return (
    <div
      className="fixed inset-0 -z-10 pointer-events-none"
      style={{ backgroundColor: BACKDROP.color }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${BACKDROP.src})`,
          backgroundRepeat: tile ? "repeat" : "no-repeat",
          backgroundSize: tile ? `${BACKDROP.tileSize}px auto` : "cover",
          backgroundPosition: "center",
        }}
      />
      {/* soft shade + gentle vignette so the card and title stay readable */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(120% 90% at 50% 40%, rgba(0,0,0,${BACKDROP.shade}) 40%, rgba(0,0,0,${
            BACKDROP.shade + 0.25
          }) 100%)`,
        }}
      />
    </div>
  );
}

export default function PageShell({
  // eslint-disable-next-line no-unused-vars
  backgrounds,
  // eslint-disable-next-line no-unused-vars
  active = "default",
  eyebrow,
  title,
  subtitle,
  // eslint-disable-next-line no-unused-vars
  maxWidth,
  panel = true,
  // eslint-disable-next-line no-unused-vars
  panelClass,
  fit = false,
  children,
}) {
  // ── Hero ──
  const heroSpacing = fit
    ? "pt-4 pb-2 lg:pt-4 lg:pb-2"
    : title
      ? "pt-10 pb-6 lg:pt-14"
      : "pt-8 lg:pt-12";

  return (
    <div className="relative z-10">
      <PageBackdrop />

      {/* Hero (sits on the dark backdrop, so the text is light) */}
      <div className={`mx-auto ${WIDTH} px-1 text-center ${heroSpacing}`}>
        {eyebrow && (
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-gold-soft">
            {eyebrow}
          </p>
        )}
        {title && (
          <h1
            className={`font-display font-bold text-paper leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.5)] ${
              fit ? "mt-1 text-3xl lg:text-4xl [@media(max-height:760px)]:text-2xl" : "mt-2 text-4xl lg:text-5xl"
            }`}
          >
            {title}
          </h1>
        )}
        {subtitle && (
          <p
            className={`inline-block text-sm text-paper font-mono bg-forest/80 border border-paper/20 rounded-full px-4 ${
              fit ? "mt-2 py-1 [@media(max-height:760px)]:hidden" : "mt-4 py-1.5"
            }`}
          >
            {subtitle}
          </p>
        )}
        {title && !fit && (
          <div className="mx-auto mt-6 h-px w-24 bg-gradient-to-r from-transparent via-gold-soft to-transparent" />
        )}
      </div>

      {panel ? (
        fit ? (
          <div
            className={`mx-auto ${WIDTH} mb-6 flex flex-col rounded-3xl border-2 border-gold bg-[#E8DBC1] p-4 sm:p-5 lg:overflow-hidden ${FIT_HEIGHT} shadow-[0_20px_60px_rgba(0,0,0,0.35)]`}
          >
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
          </div>
        ) : (
          <div
            className={`mx-auto ${WIDTH} ${PANEL_MIN_H} mb-10 rounded-3xl border-2 border-gold bg-[#E8DBC1] p-4 sm:p-6 lg:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.35)]`}
          >
            {children}
          </div>
        )
      ) : (
        <div className={`mx-auto ${WIDTH} mb-10`}>{children}</div>
      )}
    </div>
  );
}