"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import gsap from "gsap";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useAlert } from "../components/Alert";
import { RevealText } from "../components/animations";
import useReducedMotion from "../hooks/useReducedMotion";
import SlidingPill from "../components/SlidingPill";
import PageShell from "../components/PageShell";

// ═══════════════════════════════════════════════════════════
//  Constants
// ═══════════════════════════════════════════════════════════

const CIRCUITS_TOTAL = 7;
const RING_SIZE = 200; // viewBox & CSS size (smaller so the page fits the screen)
const STROKE_W = 8;

// Short per-round guidance (fallbacks; override via i18n keys tawaf.tip.<mode>.<n>)
const TIPS = {
  tawaf: [
    "Begin at the Black Stone. Say “Bismillahi Allahu Akbar” and keep the Kaaba on your left.",
    "Make dua freely in any language. Your needs are heard.",
    "Between the Yemeni Corner and the Black Stone, recite the dua below.",
    "Stay present. Dhikr, Quran and silent dua are all welcome.",
    "Past the halfway point. Keep a gentle, steady pace.",
    "Almost there. Ask for what your heart needs most.",
    "Final circuit. Afterwards pray two rak'ahs behind Maqam Ibrahim.",
  ],
  sai: [
    "Begin at Safa. Face the Kaaba, raise your hands and make dua.",
    "Walk calmly towards Marwah. Men jog lightly between the green lights.",
    "At Marwah, face the Kaaba and make dua. This completes one round.",
    "Return to Safa. Keep your dhikr going.",
    "Halfway through. Stay patient and focused.",
    "Almost there. Remember Hajar's trust in Allah.",
    "Final round ends at Marwah. Alhamdulillah.",
  ],
};
const DUA_AR = "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ";
const DUA_EN = "Our Lord, give us good in this world and good in the Hereafter, and protect us from the punishment of the Fire. (2:201)"; // English default; translated via tawaf.duaMeaning

/** Return SVG arc length & computed offset for a given count out of 7. */
function ringGeometry(count) {
  const r = (RING_SIZE - STROKE_W) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(Math.max(count / CIRCUITS_TOTAL, 0), 1);
  return { radius: r, circumference: c, offset: c * (1 - pct) };
}

// ═══════════════════════════════════════════════════════════
//  TactileRing — the main tap target
// ═══════════════════════════════════════════════════════════

function TactileRing({ count, onTap, loading, completed }) {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();

  const svgRef = useRef(null);
  const ringRef = useRef(null);
  const glowRef = useRef(null);
  const numeralRef = useRef(null);
  const labelRef = useRef(null);

  const { radius, circumference, offset } = ringGeometry(count);

  // ── Flash the circuit line you just completed ──
  const prevCountRef = useRef(count);
  const [flash, setFlash] = useState(null); // { idx, key }
  useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = count;
    if (count > prev) {
      setFlash({ idx: count - 1, key: Date.now() });
      const timer = setTimeout(() => setFlash(null), 1100);
      return () => clearTimeout(timer);
    }
    setFlash(null);
  }, [count]);

  // Helper: chord for a given segment index
  const segPoints = (i) => {
    const segAngle = (2 * Math.PI) / CIRCUITS_TOTAL;
    const a1 = -Math.PI / 2 + i * segAngle;
    const a2 = a1 + segAngle * 0.85;
    const c = RING_SIZE / 2;
    return {
      x1: c + radius * Math.cos(a1), y1: c + radius * Math.sin(a1),
      x2: c + radius * Math.cos(a2), y2: c + radius * Math.sin(a2),
    };
  };

  // ── Animate ring stroke when count changes ──
  useEffect(() => {
    if (!ringRef.current) return;

    const ctx = gsap.context(() => {
      if (prefersReduced) {
        gsap.set(ringRef.current, { strokeDashoffset: offset });
        if (numeralRef.current) {
          numeralRef.current.textContent = String(count);
        }
        return;
      }

      // Kill any in-progress ring tweens
      gsap.killTweensOf(ringRef.current);

      // Animate stroke to new offset
      gsap.to(ringRef.current, {
        strokeDashoffset: offset,
        duration: 0.4,
        ease: "power2.out",
      });

      // Count-up animation on numeral
      if (numeralRef.current) {
        const prevVal = parseInt(numeralRef.current.textContent, 10) || 0;

        // On mode switch, start from 0 so the count always counts upward
        const startVal = prevVal > count ? 0 : prevVal;
        numeralRef.current.textContent = String(startVal);

        const data = { val: startVal };
        gsap.killTweensOf(data);
        gsap.to(data, {
          val: count,
          duration: 0.35,
          ease: "power2.out",
          onUpdate: () => {
            if (numeralRef.current) {
              numeralRef.current.textContent = String(Math.round(data.val));
            }
          },
        });
      }
    });

    return () => ctx.revert();
  }, [count, offset, prefersReduced]);

  // ── Scale-punch animation (triggered on tap) ──
  const punchRef = useRef(null);

  const punch = useCallback(() => {
    if (!svgRef.current || prefersReduced) return;

    // Clean up any previous punch animation
    if (punchRef.current) {
      punchRef.current.revert();
      punchRef.current = null;
    }

    const ctx = gsap.context(() => {
      gsap.killTweensOf(svgRef.current);
      gsap.killTweensOf(numeralRef.current);

      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

      tl.to(svgRef.current, { scale: 1.08, duration: 0.1, ease: "power2.out" }, 0);
      tl.to(svgRef.current, { scale: 1, duration: 0.18, ease: "back.out(2.5)" }, 0.08);

      if (numeralRef.current) {
        tl.to(numeralRef.current, { scale: 1.12, duration: 0.08, ease: "power2.out" }, 0);
        tl.to(numeralRef.current, { scale: 1, duration: 0.15, ease: "back.out(3)" }, 0.07);
      }

      if (glowRef.current) {
        gsap.fromTo(
          glowRef.current,
          { opacity: 0.6, scale: 0.97 },
          { opacity: 0, scale: 1.04, duration: 0.35, ease: "power2.out" }
        );
      }
    });

    punchRef.current = ctx;

    // Auto-clean after animations complete
    setTimeout(() => {
      if (punchRef.current === ctx) {
        ctx.revert();
        punchRef.current = null;
      }
    }, 500);
  }, [prefersReduced]);

  // Cleanup punch context on unmount
  useEffect(() => {
    return () => {
      if (punchRef.current) {
        punchRef.current.revert();
        punchRef.current = null;
      }
    };
  }, []);

  // ── Completion glow (full ring gold glow, calm) ──
  useEffect(() => {
    if (!glowRef.current) return;

    const ctx = gsap.context(() => {
      if (completed && !prefersReduced) {
        gsap.to(glowRef.current, {
          opacity: 0.15,
          scale: 1.06,
          duration: 0.8,
          ease: "power2.out",
        });
      } else if (!prefersReduced) {
        gsap.to(glowRef.current, {
          opacity: 0,
          scale: 1,
          duration: 0.4,
          ease: "power2.out",
        });
      } else {
        gsap.set(glowRef.current, { opacity: 0, scale: 1 });
      }
    });

    return () => ctx.revert();
  }, [completed, prefersReduced]);

  return (
    <button
      onClick={(e) => {
        if (!loading && onTap) {
          punch();
          onTap(e);
        }
      }}
      disabled={loading}
      className="relative select-none touch-none outline-none focus-visible:outline-2 focus-visible:outline-emerald focus-visible:outline-offset-8 rounded-full"
      aria-label={t("tawaf.ariaTap", "Tap to count. Current: {{count}} of {{total}}", { count, total: CIRCUITS_TOTAL })}
    >
      {/* SVG ring container */}
      <div
        ref={svgRef}
        className="relative"
        style={{
          width: RING_SIZE,
          height: RING_SIZE,
          willChange: "transform",
        }}
      >
        {/* Frosted glass disc inside the ring */}
        <div
          className="absolute rounded-full bg-white border border-ink/10 shadow-[0_8px_30px_rgba(0,0,0,.12)]"
          style={{ inset: STROKE_W + 4 }}
          aria-hidden="true"
        />
        <svg
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="relative block transform -rotate-90"
          role="progressbar"
          aria-valuenow={count}
          aria-valuemin={0}
          aria-valuemax={CIRCUITS_TOTAL}
        >
          {/* Glow filter */}
          <defs>
            <filter id="ring-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Gold glow ring (behind main ring) */}
          {!prefersReduced && (
            <circle
              ref={glowRef}
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={radius}
              fill="none"
              stroke="var(--gold, #BF5B32)"
              strokeWidth={STROKE_W + 2}
              opacity={0}
              style={{ willChange: "opacity, transform" }}
            />
          )}

          {/* Background track */}
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            fill="none"
            stroke="rgba(79, 111, 82, 0.12)"
            strokeWidth={STROKE_W}
          />

          {/* Completed strokes (solid segments) */}
          {count > 0 && Array.from({ length: count }).map((_, i) => {
            const segAngle = (2 * Math.PI) / CIRCUITS_TOTAL;
            const startAngle = -Math.PI / 2 + i * segAngle;
            const endAngle = startAngle + segAngle * 0.85;
            const x1 = RING_SIZE / 2 + radius * Math.cos(startAngle);
            const y1 = RING_SIZE / 2 + radius * Math.sin(startAngle);
            const x2 = RING_SIZE / 2 + radius * Math.cos(endAngle);
            const y2 = RING_SIZE / 2 + radius * Math.sin(endAngle);
            // Only show separated strokes if not completed
            if (count < CIRCUITS_TOTAL) {
              return (
                <line
                  key={i}
                  x1={x1} y1={y1}
                  x2={x2} y2={y2}
                  stroke="var(--emerald, #4F6F52)"
                  strokeWidth={STROKE_W}
                  strokeLinecap="round"
                  opacity={0.35}
                />
              );
            }
            return null;
          })}

          {/* Foreground arc (continuous for 7/7 completion, otherwise incremental) */}
          <circle
            ref={ringRef}
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            fill="none"
            stroke={
              completed
                ? "var(--gold, #BF5B32)"
                : "var(--emerald, #4F6F52)"
            }
            strokeWidth={STROKE_W}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{
              willChange: "stroke-dashoffset",
              filter: completed ? "url(#ring-glow)" : "none",
            }}
          />

          {/* Completion: full gold arc */}
          {completed && (
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={radius}
              fill="none"
              stroke="var(--gold, #BF5B32)"
              strokeWidth={STROKE_W}
              strokeDasharray={circumference}
              strokeDashoffset={0}
              strokeLinecap="round"
              opacity={0.3}
              style={{ filter: "url(#ring-glow)" }}
            />
          )}

          {/* Circuit in progress: soft pulsing guide line */}
          {!completed && !prefersReduced && (() => {
            const g = segPoints(count);
            return (
              <line
                className="tawaf-seg-current"
                x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}
                stroke="var(--gold, #BF5B32)"
                strokeWidth={STROKE_W}
                strokeLinecap="round"
                opacity={0.5}
              />
            );
          })()}

          {/* Just-completed circuit: bright flash that fades to normal */}
          {flash && !completed && (() => {
            const g = segPoints(flash.idx);
            return (
              <line
                key={flash.key}
                className={prefersReduced ? "" : "tawaf-seg-flash"}
                x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}
                stroke="var(--gold, #BF5B32)"
                strokeWidth={STROKE_W + 4}
                strokeLinecap="round"
              />
            );
          })()}
        </svg>

        {/* Center content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span
            ref={numeralRef}
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: "clamp(2.5rem, 8vw, 4rem)",
              fontWeight: 600,
              lineHeight: 1,
              color: completed ? "var(--gold, #BF5B32)" : "var(--ink, #2A3528)",
              willChange: "transform",
            }}
          >
            {count}
          </span>
          <span
            ref={labelRef}
            className="font-mono text-[11px] uppercase tracking-widest mt-1"
            style={{ color: "rgba(42, 53, 40, 0.5)" }}
          >
            / {CIRCUITS_TOTAL}
          </span>
        </div>
      </div>
    </button>
  );
}

// ═══════════════════════════════════════════════════════════
//  CompletionMessage — calm devotional overlay
// ═══════════════════════════════════════════════════════════

function CompletionMessage({ mode, onContinue }) {
  const { t } = useTranslation();

  const isTawaf = mode === "tawaf";

  return (
    <div className="text-center max-w-sm mx-auto mt-2">
      {/* Gold separator line */}
      <div className="w-16 h-px bg-gold/60 mx-auto mb-6" />

      {/* Affirming message */}
      <RevealText
        as="p"
        mode="words"
        stagger={0.05}
        duration={0.6}
        threshold={0.5}
        className="font-display text-xl lg:text-2xl font-semibold text-ink leading-snug"
      >
        {isTawaf
          ? t("tawaf.completeTawaf", "Tawaf complete. May Allah accept your worship.")
          : t("tawaf.completeSai", "Sa'i complete. May Allah accept your worship.")}
      </RevealText>

      <RevealText
        as="p"
        mode="words"
        stagger={0.04}
        duration={0.5}
        threshold={0.5}
        className="text-sm text-ink/60 mt-3 font-mono"
      >
        {isTawaf
          ? t("tawaf.tawafHint", "Two rak'ahs at Maqam Ibrahim await you.")
          : t("tawaf.saiHint", "Your Sa'i is complete. You may now proceed.")}
      </RevealText>

      {/* Continue to guide button */}
      <button
        onClick={onContinue}
        className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald text-paper text-sm font-semibold hover:bg-emerald/90 transition-colors shadow-sm"
      >
        {t("tawaf.continueGuide", "Continue to Guide")}
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
        </svg>
      </button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  ConfirmReset — GSAP-animated confirm state
// ═══════════════════════════════════════════════════════════

function ConfirmReset({ mode, onConfirm, onCancel, visible }) {
  const { t } = useTranslation();
  const panelRef = useRef(null);
  const prefersReduced = useReducedMotion();


  useEffect(() => {
    if (!panelRef.current) return;

    const ctx = gsap.context(() => {
      if (visible) {
        if (prefersReduced) {
          gsap.set(panelRef.current, { opacity: 1, scale: 1 });
          return;
        }
        gsap.fromTo(
          panelRef.current,
          { opacity: 0, scale: 0.92 },
          { opacity: 1, scale: 1, duration: 0.3, ease: "power3.out" }
        );
      } else {
        gsap.set(panelRef.current, { opacity: 0, scale: 0.92 });
      }
    });

    return () => ctx.revert();
  }, [visible, prefersReduced]);

  if (!visible) return null;

  return (
    <div
      ref={panelRef}
      className="rounded-xl border border-clay-alert/20 bg-clay-alert/5 px-5 py-3 text-center"
      style={{ willChange: "transform, opacity" }}
    >
      <p className="text-sm font-medium text-clay-alert mb-2">
        {t("tawaf.resetConfirm", "Reset {{mode}} count to 0?", {
          mode: mode === "tawaf" ? t("tawaf.tawaf", "Tawaf") : t("tawaf.sai", "Sa'i"),
        })}
      </p>
      <div className="flex items-center justify-center gap-3">
        <button
          onClick={onConfirm}
          className="px-4 py-1.5 rounded-lg bg-clay-alert text-paper text-sm font-semibold hover:bg-clay-alert/90 transition-colors"
          aria-label={t("tawaf.ariaConfirmReset", "Confirm reset")}
        >
          Reset
        </button>
        <button
          onClick={onCancel}
          className="px-4 py-1.5 rounded-lg bg-ink/5 text-ink/60 text-sm font-medium hover:bg-ink/10 transition-colors"
          aria-label={t("tawaf.ariaCancelReset", "Cancel reset")}
        >
          {t("tawaf.cancel", "Cancel")}
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  ProgressDots — 7 small dots showing circuit progress
// ═══════════════════════════════════════════════════════════

function ProgressDots({ count, completed }) {
  return (
    <div className="flex items-center justify-center gap-2" aria-hidden="true">
      {Array.from({ length: CIRCUITS_TOTAL }, (_, i) => (
        <div
          key={i}
          className={`rounded-full transition-all duration-300 ${
            i < count
              ? completed
                ? "bg-gold w-3 h-3"
                : "bg-emerald w-3 h-3"
              : "bg-ink/15 w-2.5 h-2.5"
          }`}
        />
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  GuidanceCard — per-round tip + dua (dark green stage card)
// ═══════════════════════════════════════════════════════════

function GuidanceCard({ mode, count }) {
  const { t } = useTranslation();
  const idx = Math.min(count, CIRCUITS_TOTAL - 1);
  const tip = t(`tawaf.tip.${mode}.${idx + 1}`, TIPS[mode][idx]);

  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden rounded-2xl border border-gold/40 bg-forest p-5 shadow-xl shadow-forest/30">
      {/* Corner glow */}
      <div
        className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full opacity-60"
        style={{ background: "radial-gradient(circle, rgba(233,165,129,0.30) 0%, rgba(233,165,129,0) 70%)" }}
        aria-hidden="true"
      />

      {/* Number + label */}
      <div className="relative flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-gold-soft/70 font-mono text-sm text-gold-soft">
          {String(idx + 1).padStart(2, "0")}
        </span>
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-sand/80">
          {mode === "tawaf" ? t("tawaf.circuit", "Circuit") : t("tawaf.round", "Round")} {idx + 1} / {CIRCUITS_TOTAL}
        </p>
      </div>

      {/* Tip */}
      <p className="relative mt-3 font-display text-lg font-semibold leading-snug text-paper">
        {tip}
      </p>

      <div className="my-3 h-px w-full bg-gradient-to-r from-gold-soft/60 via-gold-soft/20 to-transparent" />

      {/* Dua */}
      <p
        dir="rtl"
        lang="ar"
        className="relative text-[1.35rem] leading-[1.9] text-gold-soft"
        style={{ fontFamily: "'Amiri', 'Scheherazade New', serif" }}
      >
        {DUA_AR}
      </p>
      {t("tawaf.duaMeaning", DUA_EN) && (
        <p className="relative mt-1 text-xs leading-relaxed text-paper/75">{t("tawaf.duaMeaning", DUA_EN)}</p>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  Main TawafCounter
// ═══════════════════════════════════════════════════════════

export default function TawafCounter() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { addAlert } = useAlert();
  const navigate = useNavigate();
  const userId = user?._id || user?.id;

  // ── State ──
  const [mode, setMode] = useState("tawaf");
  const [count, setCount] = useState(0);
  const [prevCount, setPrevCount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState("");
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const completed = count >= CIRCUITS_TOTAL;

  // Mode label for display
  const modeLabel = mode === "tawaf" ? t("tawaf.tawaf", "Tawaf") : t("tawaf.sai", "Sa'i");

  // ── Load count ──
  const loadCount = useCallback(
    async (modeOverride) => {
      if (!userId) return;
      const m = modeOverride || mode;
      try {
        const res = await api.get(`/api/tawaf/${userId}?type=${m}`);
        setCount(res.data.count);
        setPrevCount(null);
      } catch (err) {
        console.error("Failed to load count:", err);
        setCount(0);
      } finally {
        setInitialLoading(false);
      }
    },
    [userId, mode]
  );

  useEffect(() => {
    loadCount();
  }, [loadCount]);

  // ── Mode change ──
  const handleModeChange = useCallback(
    (newMode) => {
      if (newMode === mode) return;
      setMode(newMode);
      setShowResetConfirm(false);
      setError("");
      // Load count for the new mode
      setInitialLoading(true);
      // We pass newMode directly to avoid stale closure
      const m = newMode;
      (async () => {
        if (!userId) return;
        try {
          const res = await api.get(`/api/tawaf/${userId}?type=${m}`);
          // Count-up animation happens via the effect watching count
          setCount(res.data.count);
        } catch {
          setCount(0);
        } finally {
          setInitialLoading(false);
        }
      })();
    },
    [mode, userId]
  );

  // ── Keep screen awake while counting (Screen Wake Lock API, optional) ──
  useEffect(() => {
    let lock = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") {
          lock = await navigator.wakeLock.request("screen");
          if (cancelled) lock.release?.();
        }
      } catch {
        /* denied or unsupported: ignore */
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release?.();
    };
  }, []);

  // ── Tap handler ──
  const handleTap = useCallback(async () => {
    if (loading || !userId || completed) return;

    const newCount = count + 1;
    // Haptic feedback (Android/Chrome). Longer pattern on the final circuit.
    navigator.vibrate?.(newCount >= CIRCUITS_TOTAL ? [60, 40, 120] : 30);
    setPrevCount(count);
    setCount(newCount);
    setLoading(true);
    setError("");

    try {
      const res = await api.post(`/api/tawaf/${userId}/increment?type=${mode}`);
      setCount(res.data.count);

      if (res.data.count >= CIRCUITS_TOTAL) {
        addAlert(t("tawaf.alertComplete", "{{mode}} complete!", { mode: modeLabel }), "success");
      }
    } catch (err) {
      setCount(prevCount);
      setPrevCount(null);
      setError(t("tawaf.failedSave", "Failed to save count. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [loading, userId, completed, count, mode, prevCount, modeLabel, addAlert, t]);

  // ── Undo handler ──
  const handleUndo = useCallback(() => {
    if (count <= 0 || completed) return;
    setCount((c) => Math.max(c - 1, 0));
  }, [count, completed]);

  // ── Reset handlers ──
  const handleResetRequest = useCallback(() => {
    if (loading) return;
    setShowResetConfirm(true);
  }, [loading]);

  const handleConfirmReset = useCallback(async () => {
    if (!userId) return;
    setShowResetConfirm(false);
    setPrevCount(count);
    setCount(0);
    setLoading(true);
    setError("");

    try {
      const res = await api.patch(`/api/tawaf/${userId}/reset?type=${mode}`);
      setCount(res.data.count);
      setPrevCount(null);
      addAlert(t("tawaf.alertReset", "Counter reset."), "info");
    } catch (err) {
      setCount(prevCount);
      setPrevCount(null);
      setError(t("tawaf.failedReset", "Failed to reset. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [userId, mode, count, prevCount, addAlert, t]);

  const handleCancelReset = useCallback(() => {
    setShowResetConfirm(false);
  }, []);

  // ── Continue to guide ──
  const handleContinueGuide = useCallback(() => {
    navigate(`/guide/${mode === "tawaf" ? "hajj" : "umrah"}`);
  }, [mode, navigate]);

  // ── Loading state ──
  if (initialLoading) {
    return (
      <PageShell
        fit
        eyebrow={t("tawaf.eyebrow", "طواف · Tawaf")}
        title={t("tawaf.title", "Counter")}
      >
        <div className="flex flex-1 items-center justify-center">
          <svg width="48" height="48" viewBox="0 0 48 48" className="animate-spin" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(79, 111, 82, 0.12)" strokeWidth="3" />
            <circle cx="24" cy="24" r="20" fill="none" stroke="var(--emerald)" strokeWidth="3" strokeDasharray="126" strokeDashoffset="90" strokeLinecap="round" />
          </svg>
          <span className="sr-only">Loading counter…</span>
        </div>
      </PageShell>
    );
  }

  const canTap = !loading && !completed;
  const canUndo = count > 0 && !completed;

  return (
    <PageShell
      fit
      eyebrow={t("tawaf.eyebrow", "طواف · Tawaf")}
      title={t("tawaf.title", "Counter")}
      subtitle={
        mode === "tawaf"
          ? t("tawaf.tawafSubtitle", "Tap each circuit around the Kaaba")
          : t("tawaf.saiSubtitle", "Tap each round between Safa and Marwah")
      }
    >
    <div className="flex min-h-0 flex-1 flex-col">
      <style>{`
        @keyframes tawaf-seg-flash {
          0%   { opacity: 1;  filter: drop-shadow(0 0 8px #E8C46A) drop-shadow(0 0 16px #BF5B32); }
          100% { opacity: 0;  filter: drop-shadow(0 0 0 transparent); }
        }
        @keyframes tawaf-seg-current { 0%,100% { opacity: .15; } 50% { opacity: .7; } }
        .tawaf-seg-flash { animation: tawaf-seg-flash 1.1s ease-out forwards; }
        .tawaf-seg-current { animation: tawaf-seg-current 1.8s ease-in-out infinite; filter: drop-shadow(0 0 5px #BF5B32); }
        @media (prefers-reduced-motion: reduce) { .tawaf-seg-flash, .tawaf-seg-current { animation: none; } }
      `}</style>

      {/* ── Mode selector ── */}
      <div className="mb-3 shrink-0">
        <SlidingPill
          options={[
            { key: "tawaf", label: t("tawaf.tawaf", "Tawaf") },
            { key: "sai", label: t("tawaf.sai", "Sa'i") },
          ]}
          value={mode}
          onChange={handleModeChange}
          className="w-full max-w-xs mx-auto"
        />
      </div>

      {/* ── Error ── */}
      {error && (
        <div className="mb-3 shrink-0 rounded-xl border border-clay-alert/30 bg-clay-alert/10 px-5 py-2 text-sm text-clay-alert text-center flex items-center justify-center gap-2">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {/* ── Two balanced halves (fill the rest of the container) ── */}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">

        {/* LEFT — the counter */}
        <div className="flex min-h-0 flex-col items-center justify-center rounded-2xl border border-gold/40 bg-[#FFFCF5] px-4 py-4 shadow-md sm:px-8">
          <TactileRing
            count={count}
            onTap={handleTap}
            loading={loading}
            completed={completed}
          />

          {/* Hint text below ring */}
          {!completed && (
            <p className="mt-3 text-center font-mono text-xs text-ink/50">
              {canTap
                ? t("tawaf.tapHint", "Tap the ring to count")
                : t("tawaf.loadingHint", "Saving…")}
            </p>
          )}

          {/* Progress dots */}
          <div className="mt-4">
            <ProgressDots count={count} completed={completed} />
          </div>

          {/* Action buttons */}
          <div className="mt-4 flex items-center justify-center gap-4">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-white px-5 py-1.5 text-sm font-medium text-forest hover:border-forest disabled:cursor-not-allowed disabled:opacity-30 transition-all duration-200"
              aria-label={t("tawaf.ariaUndo", "Undo last count")}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
              </svg>
              {t("tawaf.undo", "Undo")}
            </button>

            <button
              onClick={handleResetRequest}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-clay-alert/40 bg-white px-5 py-1.5 text-sm font-medium text-clay-alert hover:border-clay-alert disabled:cursor-not-allowed disabled:opacity-30 transition-all duration-200"
              aria-label={t("tawaf.ariaReset", "Reset counter")}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182" />
              </svg>
              {t("tawaf.reset", "Reset")}
            </button>
          </div>

          {/* Confirm reset (GSAP-animated, not browser confirm) */}
          <div className="mt-3 w-full max-w-xs">
            <ConfirmReset
              mode={mode}
              visible={showResetConfirm}
              onConfirm={handleConfirmReset}
              onCancel={handleCancelReset}
            />
          </div>
        </div>

        {/* RIGHT — guidance + stats */}
        <div className="flex min-h-0 flex-col gap-4">
          <div className="min-h-0 flex-1">
            {completed ? (
              <div className="flex h-full items-center justify-center rounded-2xl border border-gold/40 bg-[#FFFCF5] px-6 py-4 shadow-md">
                <CompletionMessage mode={mode} onContinue={handleContinueGuide} />
              </div>
            ) : (
              <GuidanceCard mode={mode} count={count} />
            )}
          </div>

          {/* Stats */}
          <div className="shrink-0 rounded-2xl border border-gold/40 bg-[#FFFCF5] px-6 py-3 shadow-md">
            <div className="grid grid-cols-2 divide-x divide-forest/15 text-center">
              <div>
                <p className="font-display text-3xl font-semibold leading-none text-forest">{count}</p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-ink/55">
                  {mode === "tawaf" ? t("tawaf.circuitsDone", "Circuits done") : t("tawaf.roundsDone", "Rounds done")}
                </p>
              </div>
              <div>
                <p className="font-display text-3xl font-semibold leading-none text-gold">
                  {Math.max(CIRCUITS_TOTAL - count, 0)}
                </p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-ink/55">
                  {t("tawaf.remaining", "Remaining")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </PageShell>
  );
}