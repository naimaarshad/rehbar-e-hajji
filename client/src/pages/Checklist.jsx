"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import gsap from "gsap";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useAlert } from "../components/Alert";
import SlidingPill from "../components/SlidingPill";
import useReducedMotion from "../hooks/useReducedMotion";
import PageShell from "../components/PageShell";

// Background photo per tab (blur: px, pos: CSS background-position)
const BACKGROUNDS = {
  preparation: { src: "/images/nabawi-umbrellas.jpg", blur: 2, pos: "center" }, // Preparation tab
  ritual:      { src: "/images/nabawi-umbrellas.jpg", blur: 2, pos: "center" }, // Ritual Progress tab
};

const GLASS =
  "border border-ink/10 bg-white shadow-sm";

const FILTERS = ["all", "todo", "done"];

function progressMessage(pct, total) {
  if (total === 0) return "Add your first item to begin.";
  if (pct === 100) return "Ma sha Allah, everything is complete.";
  if (pct >= 75) return "Almost there. Just a few left.";
  if (pct >= 40) return "Good progress. Keep going.";
  if (pct > 0) return "A good start. Take it step by step.";
  return "Bismillah. Start with the first item.";
}

// ═══════════════════════════════════════════════════════════════
//  Checkbox — SVG checkmark draw-on animation
// ═══════════════════════════════════════════════════════════════

function AnimatedCheckbox({ checked, onToggle, disabled }) {
  const boxRef = useRef(null);
  const pathRef = useRef(null);

  // Animate the checkmark path drawing
  useEffect(() => {
    if (!pathRef.current) return;

    const ctx = gsap.context(() => {
      if (checked) {
        // Draw the checkmark
        gsap.fromTo(
          pathRef.current,
          { strokeDashoffset: 24 },
          {
            strokeDashoffset: 0,
            duration: 0.25,
            ease: "power2.out",
          }
        );
      } else {
        // Erase it instantly
        gsap.set(pathRef.current, { strokeDashoffset: 24 });
      }
    });

    return () => ctx.revert();
  }, [checked]);

  // Scale bounce on the box when toggled
  useEffect(() => {
    if (!boxRef.current) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "back.out(2.5)" } });
      tl.to(boxRef.current, { scale: 1.15, duration: 0.08 }, 0);
      tl.to(boxRef.current, { scale: 1, duration: 0.15 }, 0.06);
    });

    return () => ctx.revert();
  }, [checked]);

  return (
    <div
      ref={boxRef}
      className={`relative w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-colors duration-200 ${
        checked
          ? "bg-emerald border-emerald"
          : "border-ink/30 bg-white"
      }`}
      style={{ willChange: "transform" }}
    >
      <svg
        className="w-3.5 h-3.5 text-paper"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path
          ref={pathRef}
          d="M5 13l4 4L19 7"
          strokeDasharray={24}
          strokeDashoffset={checked ? 0 : 24}
          style={{ willChange: "stroke-dashoffset" }}
        />
      </svg>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  ChecklistItem — one row with group-aware rendering
// ═══════════════════════════════════════════════════════════════

function ChecklistItem({ item, onToggle, toggling }) {
  const rowRef = useRef(null);

  return (
    <div ref={rowRef} data-item-id={item._id} className="mb-3">
      {/* Item row */}
      <label
        className={`flex items-start gap-3 rounded-xl p-3.5 transition-all duration-200 cursor-pointer border ${
          item.isChecked
            ? "bg-emerald/[0.07] border-emerald/30"
            : "bg-white border-ink/10 hover:border-emerald/40 shadow-sm"
        } ${toggling ? "opacity-50 pointer-events-none" : ""}`}
      >
        <input
          type="checkbox"
          checked={item.isChecked}
          onChange={() => {
            navigator.vibrate?.(item.isChecked ? 10 : 25);
            onToggle(item._id, !item.isChecked);
          }}
          disabled={toggling}
          className="sr-only"
          aria-label={item.label}
        />

        <AnimatedCheckbox
          checked={item.isChecked}
          onToggle={() => onToggle(item._id, !item.isChecked)}
          disabled={toggling}
        />

        <span
          className={`text-[15px] font-medium leading-relaxed transition-all duration-200 ${
            item.isChecked
              ? "text-ink/45 line-through decoration-emerald/60"
              : "text-ink"
          }`}
        >
          {item.label}
        </span>
      </label>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  GroupHeader — collapsible section label with mini progress
// ═══════════════════════════════════════════════════════════════

function GroupHeader({ label, done, total, collapsed, onToggle }) {
  const pct = total ? (done / total) * 100 : 0;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="w-full flex items-center gap-3 pt-5 pb-2 text-start"
    >
      <svg
        className={`w-3.5 h-3.5 text-emerald transition-transform duration-200 ${collapsed ? "-rotate-90" : ""}`}
        fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
      <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-emerald bg-white border border-emerald/20 rounded-full px-3 py-1">
        {label}
      </span>
      <span className="flex-1 h-px bg-ink/15" />
      <span className="font-mono text-[11px] text-ink/70 tabular-nums bg-white rounded-full px-2 py-0.5">
        {done}/{total}
      </span>
      <span className="w-10 h-1 rounded-full bg-ink/10 overflow-hidden" aria-hidden="true">
        <span className="block h-full bg-emerald transition-all duration-300" style={{ width: `${pct}%` }} />
      </span>
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════
//  FilterChips — All / To do / Done
// ═══════════════════════════════════════════════════════════════

function FilterChips({ value, onChange, counts }) {
  const labels = { all: "All", todo: "To do", done: "Done" };
  return (
    <div className="flex items-center justify-center gap-2" role="group" aria-label="Filter items">
      {FILTERS.map((f) => (
        <button
          key={f}
          type="button"
          onClick={() => onChange(f)}
          aria-pressed={value === f}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 border ${
            value === f
              ? "bg-emerald text-paper border-emerald shadow-md"
              : "bg-white text-ink/70 border-ink/15 hover:border-emerald/40"
          }`}
        >
          {labels[f]} <span className="opacity-70">{counts[f]}</span>
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  AddItemForm — animated new item entry
// ═══════════════════════════════════════════════════════════════

function AddItemForm({ onAdd, adding }) {
  const [label, setLabel] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setLabel("");
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Add a custom item…"
        disabled={adding}
        className="w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-emerald/30 focus:border-emerald transition-all duration-200 disabled:opacity-40"
      />
      <button
        type="submit"
        disabled={!label.trim() || adding}
        className="px-4 py-3 rounded-xl bg-emerald text-paper text-sm font-semibold hover:bg-emerald/90 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
      >
        {adding ? (
          <svg width="18" height="18" viewBox="0 0 18 18" className="animate-spin" aria-hidden="true">
            <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.3" />
            <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="44" strokeDashoffset="30" strokeLinecap="round" />
          </svg>
        ) : (
          "Add"
        )}
      </button>
    </form>
  );
}

// ═══════════════════════════════════════════════════════════════
//  ProgressHeader — ArcRing + bar + count
// ═══════════════════════════════════════════════════════════════

function ProgressHeader({ checkedCount, totalItems }) {
  const ringRef = useRef(null);
  const barRef = useRef(null);
  const prefersReduced = useReducedMotion();
  const isMountedRef = useRef(false);

  const pct = totalItems > 0 ? checkedCount / totalItems : 0;
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - pct);

  // GSAP tween when percentage changes
  useEffect(() => {
    if (!ringRef.current || !barRef.current) return;

    const ctx = gsap.context(() => {
      if (!isMountedRef.current) {
        // First render — set correct state instantly, no animation
        gsap.set(ringRef.current, { strokeDashoffset: targetOffset });
        gsap.set(barRef.current, { scaleX: pct });
        isMountedRef.current = true;
        return;
      }

      if (prefersReduced) {
        gsap.set(ringRef.current, { strokeDashoffset: targetOffset });
        gsap.set(barRef.current, { scaleX: pct });
        return;
      }

      // Quick GSAP tween on ring — feels immediate and satisfying
      gsap.to(ringRef.current, {
        strokeDashoffset: targetOffset,
        duration: 0.35,
        ease: "power3.out",
      });

      // Bar fill
      gsap.to(barRef.current, {
        scaleX: pct,
        duration: 0.3,
        ease: "power2.out",
      });
    });

    return () => ctx.revert();
  }, [pct, targetOffset, circumference, prefersReduced]);

  const displayPct = totalItems > 0 ? Math.round(pct * 100) : 0;

  return (
    <div className="flex items-center gap-4">
      {/* SVG ring */}
      <div className="relative flex-shrink-0" style={{ width: 52, height: 52 }}>
        <svg
          width={52}
          height={52}
          viewBox="0 0 52 52"
          className="transform -rotate-90"
          role="progressbar"
          aria-valuenow={displayPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Checklist progress: ${displayPct}%`}
        >
          <circle
            cx="26" cy="26" r={radius}
            fill="none"
            stroke="rgba(79, 111, 82, 0.12)"
            strokeWidth="3.5"
          />
          <circle
            ref={ringRef}
            cx="26" cy="26" r={radius}
            fill="none"
            stroke="var(--emerald, #4F6F52)"
            strokeWidth="3.5"
            strokeDasharray={circumference}
            strokeDashoffset={circumference}
            strokeLinecap="round"
            style={{ willChange: "stroke-dashoffset" }}
          />
        </svg>
        {/* Center percentage */}
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono text-xs font-semibold text-ink">
            {displayPct}
          </span>
        </div>
      </div>

      {/* Progress bar + count */}
      <div className="flex-1 min-w-0">
        <div className="h-1.5 bg-ink/10 rounded-full overflow-hidden">
          <div
            ref={barRef}
            className="h-full bg-emerald rounded-full"
            style={{
              transformOrigin: "left center",
              transform: `scaleX(${prefersReduced ? pct : 0})`,
              willChange: "transform",
            }}
          />
        </div>
        <p className="text-xs font-mono text-ink/60 mt-1">
          {checkedCount}/{totalItems} complete
        </p>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  Main ChecklistPage
// ═══════════════════════════════════════════════════════════════

export default function ChecklistPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { addAlert } = useAlert();
  const userId = user?._id || user?.id;

  const [mode, setMode] = useState("preparation");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [toggling, setToggling] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [collapsed, setCollapsed] = useState({});
  const celebrateRef = useRef(null);

  const toggleGroup = (g) => setCollapsed((c) => ({ ...c, [g]: !c[g] }));

  const listRef = useRef(null);

  // ── Load checklist ──
  const loadChecklist = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/api/checklist/${userId}?type=${mode}`);
      setItems(res.data.items);
      setInitialLoadDone(true);
    } catch (err) {
      const msg = err.response?.data?.error || "Failed to load checklist.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [userId, mode]);

  useEffect(() => {
    loadChecklist();
  }, [loadChecklist]);

  // ── Stagger items in on first load ──
  useEffect(() => {
    if (!initialLoadDone || !listRef.current || loading) return;

    const itemEls = listRef.current.querySelectorAll("[data-item-id]");
    if (itemEls.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        itemEls,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.4,
          stagger: 0.05,
          ease: "power3.out",
        }
      );
    });

    return () => ctx.revert();
  }, [initialLoadDone, loading, mode]);

  // ── Toggle item ──
  const handleToggle = async (itemId, isChecked) => {
    setToggling(itemId);
    setItems((prev) =>
      prev.map((item) =>
        item._id === itemId ? { ...item, isChecked } : item
      )
    );

    try {
      await api.patch(`/api/checklist/${userId}`, {
        type: mode,
        itemId,
        isChecked,
      });
      if (isChecked) addAlert("Item checked off!", "success");
    } catch {
      setItems((prev) =>
        prev.map((item) =>
          item._id === itemId
            ? { ...item, isChecked: !isChecked }
            : item
        )
      );
    } finally {
      setToggling(null);
    }
  };

  // ── Add custom item — animates new row in ──
  const handleAdd = async (label) => {
    const prevCount = items.length;
    setAdding(true);
    try {
      const res = await api.patch(`/api/checklist/${userId}`, {
        type: mode,
        newItemLabel: label,
      });
      setItems(res.data.items);
      addAlert("Item added!", "success");

      // Animate the new item row after render
      setTimeout(() => {
        const allItems = listRef.current?.querySelectorAll("[data-item-id]");
        if (allItems && allItems.length > prevCount) {
          // The new item is the last one
          const newEl = allItems[allItems.length - 1];
          gsap.fromTo(
            newEl,
            { opacity: 0, y: -12, scale: 0.97 },
            {
              opacity: 1,
              y: 0,
              scale: 1,
              duration: 0.4,
              ease: "power3.out",
            }
          );
          newEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 50);
    } catch (err) {
      const msg =
        err.response?.data?.error || "Failed to add item.";
      setError(msg);
    } finally {
      setAdding(false);
    }
  };

  // ── Group items for display ──
  const groupOrder =
    mode === "preparation"
      ? ["Documents", "Ihram & Clothing", "Health & Hygiene", "Essentials"]
      : ["Beginning", "Core Rites", "Completion"];

  const groupedItems = {};
  items.forEach((item) => {
    const g = item.group || "";
    if (!groupedItems[g]) groupedItems[g] = [];
    groupedItems[g].push(item);
  });

  // Sort groups by the defined order
  const sortedGroups = groupOrder.filter((g) => groupedItems[g]);

  // Items without a group or in an unrecognised group
  const otherItems = items.filter(
    (item) => !item.group || !groupOrder.includes(item.group)
  );

  const checkedCount = items.filter((i) => i.isChecked).length;
  const pctDone = items.length ? Math.round((checkedCount / items.length) * 100) : 0;
  const allDone = items.length > 0 && checkedCount === items.length;

  const counts = {
    all: items.length,
    todo: items.length - checkedCount,
    done: checkedCount,
  };
  const passesFilter = (item) =>
    filter === "all" || (filter === "done" ? item.isChecked : !item.isChecked);
  const groupStats = (list) => ({
    done: list.filter((i) => i.isChecked).length,
    total: list.length,
  });

  // Celebrate when everything is checked
  useEffect(() => {
    if (!allDone || !celebrateRef.current) return;
    navigator.vibrate?.([60, 40, 120]);
    const ctx = gsap.context(() => {
      gsap.fromTo(
        celebrateRef.current,
        { opacity: 0, y: 14, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: "back.out(1.6)" }
      );
    });
    return () => ctx.revert();
  }, [allDone, mode]);

  // ── Loading state ──
  if (loading && items.length === 0) {
    return (
      <PageShell
        backgrounds={BACKGROUNDS}
        active={mode}
        eyebrow="Hajj & Umrah"
        title={t("checklist.title", "Checklist")}
        panelClass="bg-[#d3d7d3] border-white/40"
      >
        <div className="flex items-center justify-center min-h-[30vh]">
          <svg width="48" height="48" viewBox="0 0 48 48" className="animate-spin" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(79, 111, 82, 0.12)" strokeWidth="3" />
            <circle cx="24" cy="24" r="20" fill="none" stroke="var(--emerald)" strokeWidth="3" strokeDasharray="126" strokeDashoffset="90" strokeLinecap="round" />
          </svg>
          <span className="sr-only">Loading checklist…</span>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell
      backgrounds={BACKGROUNDS}
      active={mode}
      eyebrow="Hajj & Umrah"
      title={t("checklist.title", "Checklist")}
      subtitle={
        mode === "preparation"
          ? t("checklist.prepSubtitle", "Pack and prepare before you depart")
          : t("checklist.ritualSubtitle", "Track your ritual progress step by step")
      }
      panelClass="bg-[#d3d7d3] border-white/40" // solid grey panel: change the colour here
    >
    <div>
      {/* ── Mode toggle ── */}
      <div className="mb-6 flex justify-center">
        <SlidingPill
          options={[
            { key: "preparation", label: t("checklist.preparation", "Preparation") },
            { key: "ritual", label: t("checklist.ritual", "Ritual Progress") },
          ]}
          value={mode}
          onChange={(m) => { setMode(m); setFilter("all"); }}
          className="w-full max-w-xs"
        />
      </div>

      {/* ── Progress header ── */}
      <div className={`mb-4 rounded-2xl p-4 lg:p-5 ${GLASS}`}>
        <ProgressHeader checkedCount={checkedCount} totalItems={items.length} />
        <p className="mt-3 text-xs font-semibold text-emerald font-mono">
          {progressMessage(pctDone, items.length)}
        </p>
      </div>

      {/* ── Filter chips ── */}
      {items.length > 0 && (
        <div className="mb-4">
          <FilterChips value={filter} onChange={setFilter} counts={counts} />
        </div>
      )}

      {/* ── Completion celebration ── */}
      {allDone && (
        <div
          ref={celebrateRef}
          className="mb-4 rounded-2xl border border-gold/50 bg-gold/15 px-5 py-4 text-center"
        >
          <p
            dir="rtl"
            lang="ar"
            className="text-2xl text-[#8a6320]"
            style={{ fontFamily: "'Amiri', 'Scheherazade New', serif" }}
          >
            ما شاء الله
          </p>
          <p className="text-sm text-ink/80 mt-1">
            {mode === "preparation"
              ? "You're fully prepared. May your journey be easy."
              : "Every step is complete. May Allah accept your worship."}
          </p>
        </div>
      )}

      {/* ── Error ── */}
      {error && (
        <div className="mb-6 rounded-xl border border-clay-alert/20 bg-clay-alert/5 px-5 py-3 text-sm text-clay-alert text-center flex items-center justify-center gap-2">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {/* ── List items ── */}
      <div ref={listRef} className="space-y-1 mb-6">
        {items.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-ink/5 flex items-center justify-center">
              <svg className="w-7 h-7 text-ink/25" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <p className="text-sm text-ink/50 font-mono">
              {t("checklist.empty", "No items yet. Add one below.")}
            </p>
          </div>
        ) : (
          <>
            {/* Render grouped items (collapsible, filtered) */}
            {sortedGroups.map((groupName) => {
              const groupItems = groupedItems[groupName];
              const { done, total } = groupStats(groupItems);
              const visible = groupItems.filter(passesFilter);
              if (visible.length === 0) return null;
              return (
                <section key={groupName}>
                  <GroupHeader
                    label={groupName}
                    done={done}
                    total={total}
                    collapsed={!!collapsed[groupName]}
                    onToggle={() => toggleGroup(groupName)}
                  />
                  {!collapsed[groupName] &&
                    visible.map((item) => (
                      <ChecklistItem
                        key={item._id}
                        item={item}
                        onToggle={handleToggle}
                        toggling={toggling === item._id}
                      />
                    ))}
                </section>
              );
            })}

            {/* Render ungrouped items */}
            {otherItems.filter(passesFilter).length > 0 && (
              <section>
                {sortedGroups.length > 0 && (
                  <GroupHeader
                    label="Other"
                    done={groupStats(otherItems).done}
                    total={groupStats(otherItems).total}
                    collapsed={!!collapsed.__other}
                    onToggle={() => toggleGroup("__other")}
                  />
                )}
                {!collapsed.__other &&
                  otherItems.filter(passesFilter).map((item) => (
                    <ChecklistItem
                      key={item._id}
                      item={item}
                      onToggle={handleToggle}
                      toggling={toggling === item._id}
                    />
                  ))}
              </section>
            )}

            {/* Nothing matches the current filter */}
            {items.filter(passesFilter).length === 0 && (
              <p className="text-center mx-auto max-w-xs my-6 py-3 px-4 text-sm text-ink/60 font-mono">
                {filter === "done" ? "Nothing checked off yet." : "All items are done. Ma sha Allah."}
              </p>
            )}
          </>
        )}
      </div>

      {/* ── Add custom item (Preparation only) ── */}
      {mode === "preparation" && (
        <div className={`rounded-2xl p-4 lg:p-5 ${GLASS}`}>
          <span className="font-mono text-[11px] uppercase tracking-widest text-emerald block mb-3">
            {t("checklist.addCustom", "Add Custom Item")}
          </span>
          <AddItemForm onAdd={handleAdd} adding={adding} />
        </div>
      )}
    </div>
    </PageShell>
  );
}