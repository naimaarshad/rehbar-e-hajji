"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import api from "../services/api";
import PageShell from "../components/PageShell";

// ═══════════════════════════════════════════════════════════════
//  Constants
// ═══════════════════════════════════════════════════════════════

const STORAGE_KEY = "emergency_contacts_cache";

// These two always come first, in red
const CRITICAL_PHONES = ["911", "997"];

// Order of the other cards: helplines, then medical, then embassies
const PRIORITY = { helpline: 0, medical: 1, embassy: 2 };

const CATEGORY_LABEL = {
  helpline: "Helpline",
  medical: "Medical",
  embassy: "Embassy / Consulate",
};

// Short explanation shown on each card (keyed by phone number)
const NOTES = {
  "911": "Police, Makkah & Madinah. Report crime or danger",
  "997": "Saudi Red Crescent. Ambulance, 24/7",
  "999": "Traffic police and road accidents",
  "998": "Civil Defence. Fire and rescue",
  "993": "Highway and road emergencies",
  "1966": "Hajj & Umrah pilgrim services helpline",
  "937": "Ministry of Health. Medical advice, 24/7",
  "+966920002814": "Ministry of Hajj & Umrah helpline",
  "+966126691046": "Pakistan Consulate, Jeddah",
  "+966114887272": "Pakistan Embassy, Riyadh",
  "+966114884111": "Pakistan Embassy, Riyadh",
};

// +966126691046 → +966 12 669 1046
function formatPhone(p = "") {
  const m = /^\+966(\d{2})(\d{3})(\d{4})$/.exec(p);
  return m ? `+966 ${m[1]} ${m[2]} ${m[3]}` : p;
}

function sortContacts(list) {
  return [...list].sort((a, b) => {
    const ca = CRITICAL_PHONES.indexOf(a.phoneNumber);
    const cb = CRITICAL_PHONES.indexOf(b.phoneNumber);
    if (ca !== -1 || cb !== -1) {
      if (ca === -1) return 1;
      if (cb === -1) return -1;
      return ca - cb;
    }
    const pa = PRIORITY[a.category] ?? 9;
    const pb = PRIORITY[b.category] ?? 9;
    return pa !== pb ? pa - pb : a.name.localeCompare(b.name);
  });
}

/**
 * Split n cards into rows of at most 4, as even as possible, and return the
 * column span (out of 12) of every card. No row ends up half empty.
 */
function rowSpans(n) {
  if (n <= 0) return [];
  const rows = Math.ceil(n / 4);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  const spans = [];
  for (let r = 0; r < rows; r++) {
    const inRow = base + (r < extra ? 1 : 0);
    for (let i = 0; i < inRow; i++) spans.push(12 / inRow);
  }
  return spans;
}

// ═══════════════════════════════════════════════════════════════
//  Cards (plain boxes — no call buttons)
// ═══════════════════════════════════════════════════════════════

// "+966126691046" -> "966126691046" (used in translation keys)
const keyOf = (p = "") => p.replace("+", "");

function CriticalCard({ contact, span }) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-col justify-center min-h-0 rounded-2xl border-2 border-gold bg-clay-alert px-5 py-2 shadow-lg lg:[grid-column:span_var(--s)]"
      style={{ "--s": span }}
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/80">
        {t("emergency.badge", "Emergency · 24/7")}
      </p>
      <p dir="ltr" className="mt-0.5 text-start font-display text-3xl font-bold leading-none text-paper tabular-nums">
        {formatPhone(contact.phoneNumber)}
      </p>
      <p className="mt-1 text-sm font-semibold leading-tight text-paper">
        {t(`emergency.name.n${keyOf(contact.phoneNumber)}`, contact.name)}
      </p>
      {NOTES[contact.phoneNumber] && (
        <p className="text-xs leading-snug text-paper/80 [@media(max-height:760px)]:hidden">
          {t(`emergency.note.n${keyOf(contact.phoneNumber)}`, NOTES[contact.phoneNumber])}
        </p>
      )}
    </div>
  );
}

function ContactCard({ contact, span }) {
  const { t } = useTranslation();
  const k = keyOf(contact.phoneNumber);
  const note = NOTES[contact.phoneNumber]
    ? t(`emergency.note.n${k}`, NOTES[contact.phoneNumber])
    : contact.region;
  return (
    <div
      className="relative flex flex-col justify-center min-h-0 overflow-hidden rounded-2xl border border-gold/40 bg-forest px-5 py-2 shadow-lg shadow-forest/30 lg:[grid-column:span_var(--s)]"
      style={{ "--s": span }}
    >
      <div
        className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full opacity-60"
        style={{ background: "radial-gradient(circle, rgba(233,165,129,0.30) 0%, rgba(233,165,129,0) 70%)" }}
        aria-hidden="true"
      />
      <p className="relative font-mono text-[10px] uppercase tracking-[0.2em] text-sand/80">
        {CATEGORY_LABEL[contact.category]
          ? t(`emergency.cat.${contact.category}`, CATEGORY_LABEL[contact.category])
          : t("emergency.cat.contact", "Contact")}
      </p>
      <p dir="ltr" className="relative mt-0.5 text-start font-display text-2xl font-semibold leading-none text-gold-soft tabular-nums">
        {formatPhone(contact.phoneNumber)}
      </p>
      <p className="relative mt-1 text-sm font-semibold leading-tight text-paper">
        {t(`emergency.name.n${k}`, contact.name)}
      </p>
      {note && <p className="relative text-xs leading-snug text-paper/70 [@media(max-height:760px)]:hidden">{note}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  Main page
// ═══════════════════════════════════════════════════════════════

export default function EmergencyContacts() {
  const { t } = useTranslation();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/emergency-contacts");
      const data = Array.isArray(res.data) ? res.data : res.data?.contacts || [];
      setContacts(data);
      setOffline(false);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* storage full or blocked: ignore */
      }
    } catch {
      try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached) setContacts(JSON.parse(cached));
      } catch {
        /* ignore */
      }
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sorted = sortContacts(contacts);
  const critical = sorted.filter((c) => CRITICAL_PHONES.includes(c.phoneNumber));
  const others = sorted.filter((c) => !CRITICAL_PHONES.includes(c.phoneNumber));
  const critSpans = critical.length ? rowSpans(critical.length) : [];
  const otherSpans = rowSpans(others.length);

  return (
    <PageShell
      fit
      eyebrow={t("emergency.eyebrow", "طوارئ · Emergency")}
      title={t("emergency.title", "Emergency Contacts")}
      subtitle={t("emergency.subtitle", "Important numbers for your pilgrimage")}
    >
      {/* Offline notice */}
      {offline && (
        <p className="mb-3 rounded-xl border border-gold/40 bg-[#FFFCF5] px-4 py-2 text-center text-xs text-ink/70">
          {t("emergency.offlineNote", "Showing saved contacts. Data may not be current. Refresh when online.")}
        </p>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <svg width="40" height="40" viewBox="0 0 48 48" className="animate-spin" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(79,111,82,0.15)" strokeWidth="3" />
            <circle cx="24" cy="24" r="20" fill="none" stroke="var(--emerald)" strokeWidth="3" strokeDasharray="126" strokeDashoffset="90" strokeLinecap="round" />
          </svg>
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-gold/40 bg-[#FFFCF5] p-6 text-center text-sm text-ink/60">
          {t("emergency.empty", "No contacts available.")}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:auto-rows-fr lg:grid-cols-12">
          {critical.map((c, i) => (
            <CriticalCard key={c._id || c.phoneNumber} contact={c} span={critSpans[i]} />
          ))}
          {others.map((c, i) => (
            <ContactCard key={c._id || c.phoneNumber} contact={c} span={otherSpans[i]} />
          ))}
        </div>
      )}

      {/* Footer line */}
      <div className="mt-2 flex shrink-0 items-center justify-between gap-3 text-xs text-ink/60">
        <p className="truncate">
          {t("emergency.footerLine", "Numbers are for Saudi Arabia. In real danger, dial 911 or 997 first.")}
        </p>
      </div>
    </PageShell>
  );
}