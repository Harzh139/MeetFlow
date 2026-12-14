"use client";

import React from "react";

export function ArenaCrestIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 2.5L27 7V15.5C27 22.3 22.3 27.6 16 29.5C9.7 27.6 5 22.3 5 15.5V7L16 2.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M16 7.5L18.4 12.7L24 13.4L19.9 17.2L21 22.7L16 19.9L11 22.7L12.1 17.2L8 13.4L13.6 12.7L16 7.5Z"
        fill="currentColor"
        fillOpacity="0.9"
      />
    </svg>
  );
}

export function HeadOfTableEmblem({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 22L7 10L13 15L16 7L19 15L25 10L28 22H4Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M5 25.5H27" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="5.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function TribalPatternOverlay({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path
        d="M0 100L40 60L80 100L120 60L160 100L200 60L240 100L280 60L320 100"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeOpacity="0.14"
      />
      <path
        d="M0 78L40 38L80 78L120 38L160 78L200 38L240 78L280 38L320 78"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeOpacity="0.09"
      />
      <path
        d="M20 20L40 4L60 20M140 20L160 4L180 20M260 20L280 4L300 20"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.12"
      />
    </svg>
  );
}

export function ChampionshipEmblem({
  variant,
  unlocked,
  className = "h-12 w-12",
}: {
  variant:
    | "tribal_chief"
    | "finisher"
    | "chase"
    | "captain"
    | "main_event"
    | "commitment"
    | "meeting"
    | "streak";
  unlocked: boolean;
  className?: string;
}) {
  const stroke = unlocked ? "currentColor" : "rgba(161,161,181,0.45)";
  const fillOpacity = unlocked ? 0.22 : 0.06;

  return (
    <svg
      viewBox="0 0 56 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Outer Championship Medallion */}
      <polygon
        points="28,3 48,14 48,42 28,53 8,42 8,14"
        stroke={stroke}
        strokeWidth="2"
        fill="currentColor"
        fillOpacity={fillOpacity}
      />
      <polygon
        points="28,8 43,16.5 43,39.5 28,48 13,39.5 13,16.5"
        stroke={stroke}
        strokeWidth="1"
        strokeOpacity="0.55"
      />

      {variant === "tribal_chief" && (
        <>
          <path
            d="M17 34L20 21L25 26L28 18L31 26L36 21L39 34H17Z"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            fill="currentColor"
            fillOpacity={unlocked ? 0.35 : 0.08}
          />
          <path d="M18 38H38" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {variant === "finisher" && (
        <>
          <path
            d="M28 16L31.5 24.5L40.5 25.5L33.8 31.5L35.6 40.5L28 35.8L20.4 40.5L22.2 31.5L15.5 25.5L24.5 24.5L28 16Z"
            stroke={stroke}
            strokeWidth="1.8"
            fill="currentColor"
            fillOpacity={unlocked ? 0.35 : 0.08}
          />
        </>
      )}

      {variant === "chase" && (
        <>
          <path
            d="M17 36L24 27L29 31L39 18"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M33 18H39V24"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M16 40H40" stroke={stroke} strokeWidth="1.5" strokeOpacity="0.6" />
        </>
      )}

      {variant === "captain" && (
        <>
          <circle cx="28" cy="28" r="10" stroke={stroke} strokeWidth="2" />
          <path d="M28 18V22M28 34V38M18 28H22M34 28H38" stroke={stroke} strokeWidth="2" />
          <circle cx="28" cy="28" r="3" fill={stroke} />
        </>
      )}

      {variant === "main_event" && (
        <>
          <rect
            x="16"
            y="21"
            width="24"
            height="14"
            rx="4"
            stroke={stroke}
            strokeWidth="2"
            fill="currentColor"
            fillOpacity={unlocked ? 0.3 : 0.08}
          />
          <circle cx="28" cy="28" r="4" stroke={stroke} strokeWidth="1.8" />
          <path d="M11 28H16M40 28H45" stroke={stroke} strokeWidth="2.2" />
        </>
      )}

      {variant === "commitment" && (
        <>
          <path
            d="M19 29L25 35L38 21"
            stroke={stroke}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {variant === "meeting" && (
        <>
          <circle cx="22" cy="25" r="3.5" stroke={stroke} strokeWidth="1.8" />
          <circle cx="34" cy="25" r="3.5" stroke={stroke} strokeWidth="1.8" />
          <path
            d="M16 36C16 32.5 19 31 22 31C25 31 28 32.5 28 36M28 36C28 32.5 31 31 34 31C37 31 40 32.5 40 36"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}

      {variant === "streak" && (
        <>
          <path
            d="M29 16C29 16 36 22 36 29.5C36 34.5 32.5 38 28 38C23.5 38 20 34.5 20 29.5C20 26 22 23 24 21C24 24 26 25.5 27 25.5C26.5 22 27.5 18.5 29 16Z"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            fill="currentColor"
            fillOpacity={unlocked ? 0.35 : 0.08}
          />
        </>
      )}
    </svg>
  );
}
