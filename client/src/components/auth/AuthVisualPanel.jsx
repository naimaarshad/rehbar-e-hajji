"use client";

import { useRef, useEffect } from "react";
import gsap from "gsap";
import { AUTH_IMAGES } from "../../utils/ritualImages";

const COMPOSITIONS = {
  login: { glowColor: "rgba(79, 111, 82, 0.18)", label: "Welcome back" },
  register: { glowColor: "rgba(191, 91, 50, 0.18)", label: "Begin your journey" },
  verify: { glowColor: "rgba(79, 111, 82, 0.18)", label: "Confirm your identity" },
};

export default function AuthVisualPanel({ step = "login", activeField }) {
  const glowRef = useRef(null);
  const comp = COMPOSITIONS[step] || COMPOSITIONS.login;

  useEffect(() => {
    if (!activeField || !glowRef.current) return;
    const ctx = gsap.context(() => {
      const offsets = {
        email: { x: 10, y: -5 },
        password: { x: -8, y: 5 },
        fullName: { x: 5, y: -10 },
        phone: { x: -5, y: 8 },
        country: { x: 8, y: 5 },
        confirmPassword: { x: -10, y: -3 },
      };
      const off = offsets[activeField] || { x: 0, y: 0 };
      gsap.to(glowRef.current, { x: off.x, y: off.y, duration: 0.6, ease: "power2.out" });
    });
    return () => ctx.revert();
  }, [activeField]);

  const photo = AUTH_IMAGES[step] || AUTH_IMAGES.login;

  return (
    <div
      className="relative h-full min-h-[calc(100vh-64px)] w-full overflow-hidden bg-ink"
      aria-hidden="true"
    >
      {/* Full-bleed photo */}
      <div
        key={photo}
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: `url('${photo}')` }}
      />
      {/* Dark gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(34, 45, 33,0.25) 0%, rgba(34, 45, 33,0.15) 40%, rgba(34, 45, 33,0.80) 100%)",
        }}
      />
      {/* Glow that reacts to focused field */}
      <div
        ref={glowRef}
        className="absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `radial-gradient(circle, ${comp.glowColor} 0%, transparent 70%)`,
          willChange: "transform",
        }}
      />
      {/* Caption */}
      <div className="absolute bottom-0 left-0 right-0 p-10 lg:p-14">
        <span className="block h-px w-12 mb-5" style={{ backgroundColor: "#BF5B32" }} />
        <p
          className="font-display text-3xl lg:text-5xl font-semibold text-white leading-tight"
          style={{ textShadow: "0 2px 20px rgba(0,0,0,0.4)" }}
        >
          {comp.label}
        </p>
      </div>
    </div>
  );
}