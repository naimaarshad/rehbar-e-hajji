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

/**
 * Props the pages already pass are all still accepted:
 *  backgrounds, active, panelClass  → accepted, ignored
 *  eyebrow / title / subtitle       → hero text
 *  maxWidth                         → tailwind max-w class (default "max-w-2xl")
 *  panel                            → ivory card around children (default true)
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
  maxWidth = "max-w-2xl",
  panel = true,
  // eslint-disable-next-line no-unused-vars
  panelClass,
  children,
}) {
  return (
    <div className="relative z-10">
      <PageBackdrop />

      {/* Hero (sits on the dark backdrop, so the text is light) */}
      <div className={`mx-auto ${maxWidth} px-1 text-center ${title ? "pt-10 pb-6 lg:pt-14" : "pt-8 lg:pt-12"}`}>
        {eyebrow && (
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-gold-soft">
            {eyebrow}
          </p>
        )}
        {title && (
          <h1 className="mt-2 font-display text-4xl lg:text-5xl font-bold text-paper leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.5)]">
            {title}
          </h1>
        )}
        {subtitle && (
          <p className="inline-block mt-4 text-sm text-paper font-mono bg-forest/80 border border-paper/20 rounded-full px-4 py-1.5">
            {subtitle}
          </p>
        )}
        {title && (
          <div className="mx-auto mt-6 h-px w-24 bg-gradient-to-r from-transparent via-gold-soft to-transparent" />
        )}
      </div>

      {panel ? (
        <div
          className={`mx-auto ${maxWidth} mb-10 rounded-3xl border border-gold/40 bg-[#E8DBC1] p-4 sm:p-6 lg:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.35)]`}
        >
          {children}
        </div>
      ) : (
        <div className={`mx-auto ${maxWidth} mb-10`}>{children}</div>
      )}
    </div>
  );
}