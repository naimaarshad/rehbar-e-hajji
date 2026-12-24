import { createContext, useContext, useState, useCallback, useRef, useEffect } from "react";

const AlertContext = createContext(null);

let alertId = 0;

export function useAlert() {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error("useAlert must be used within AlertProvider");
  return ctx;
}

// Each alert type: box colour (from the site theme), text colour, icon
const STYLES = {
  success: {
    box: "bg-emerald text-white border-white/25",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
      </svg>
    ),
  },
  error: {
    box: "bg-clay-alert text-white border-white/25",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
      </svg>
    ),
  },
  info: {
    box: "bg-ink text-paper border-white/20",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
};

export function AlertProvider({ children }) {
  const [alerts, setAlerts] = useState([]);
  const timers = useRef({});

  const removeAlert = useCallback((id) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const addAlert = useCallback((message, type = "info", duration = 800) => {
    const id = ++alertId;
    setAlerts((prev) => [...prev, { id, message, type, duration }]);
    timers.current[id] = setTimeout(() => removeAlert(id), duration);
    return id;
  }, [removeAlert]);

  useEffect(() => {
    return () => {
      Object.values(timers.current).forEach(clearTimeout);
    };
  }, []);

  return (
    <AlertContext.Provider value={{ addAlert, removeAlert }}>
      {children}

      {/* Animations used by the alert boxes */}
      <style>{`
        @keyframes alertPop {
          from { opacity: 0; transform: translateY(-14px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes alertBar {
          from { width: 100%; }
          to   { width: 0%; }
        }
      `}</style>

      <div
        className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-3 w-full max-w-md px-4 pointer-events-none"
        role="status"
        aria-live="polite"
      >
        {alerts.map((alert) => {
          const style = STYLES[alert.type] || STYLES.info;
          return (
            <div
              key={alert.id}
              style={{ animation: "alertPop 0.28s ease-out" }}
              className={`pointer-events-auto relative overflow-hidden flex items-center gap-3 rounded-2xl border px-5 py-4 shadow-[0_18px_50px_rgba(0,0,0,0.35)] ring-1 ring-black/10 ${style.box}`}
            >
              <span className="flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-white/20">
                {style.icon}
              </span>
              <span className="flex-1 text-sm font-semibold leading-snug">{alert.message}</span>
              <button
                onClick={() => removeAlert(alert.id)}
                className="flex-shrink-0 p-1 rounded-lg hover:bg-white/20 transition-colors"
                aria-label="Dismiss"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Time bar: shrinks until the box closes by itself */}
              <span
                className="absolute bottom-0 left-0 h-1 bg-white/40"
                style={{ animation: `alertBar ${alert.duration}ms linear forwards` }}
              />
            </div>
          );
        })}
      </div>
    </AlertContext.Provider>
  );
}
