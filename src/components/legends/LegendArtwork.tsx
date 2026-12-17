"use client";

import React from "react";
import type { LegendId } from "@/types/meetflow";

/**
 * Original geometric artwork celebrating the three creative inspiration themes.
 * No third-party photos, likenesses, or trademarked logos are used.
 */
export function LegendArtwork({
  legendId,
  className = "h-full w-full",
}: {
  legendId: LegendId;
  className?: string;
}) {
  if (legendId === "tribal_chief") {
    return (
      <svg
        viewBox="0 0 400 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`pointer-events-none select-none ${className}`}
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="romanSpot" cx="50%" cy="10%" r="80%">
            <stop offset="0%" stopColor="#dc2626" stopOpacity="0.42" />
            <stop offset="55%" stopColor="#7f1d1d" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#09070a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="romanGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f7df8b" />
            <stop offset="50%" stopColor="#d4af37" />
            <stop offset="100%" stopColor="#926f1b" />
          </linearGradient>
        </defs>

        <rect width="400" height="220" fill="url(#romanSpot)" />

        {/* Tribal-inspired symmetrical geometric chevrons */}
        <g stroke="url(#romanGold)" strokeOpacity="0.22" strokeWidth="1.2">
          <path d="M0 190 L50 140 L100 190 L150 140 L200 190 L250 140 L300 190 L350 140 L400 190" />
          <path d="M0 165 L50 115 L100 165 L150 115 L200 165 L250 115 L300 165 L350 115 L400 165" />
          <path d="M25 210 L50 185 L75 210 M125 210 L150 185 L175 210 M225 210 L250 185 L275 210 M325 210 L350 185 L375 210" />
        </g>

        {/* Left & Right Tribal Spear Motifs */}
        <g stroke="#dc2626" strokeOpacity="0.34" strokeWidth="1.4">
          <path d="M24 36 L68 80 L24 124" />
          <path d="M40 52 L68 80 L40 108" />
          <path d="M376 36 L332 80 L376 124" />
          <path d="M360 52 L332 80 L360 108" />
        </g>

        {/* Commanding Center Shield & Crown Crest */}
        <g transform="translate(200, 96)">
          <polygon
            points="0,-58 50,-32 50,24 0,56 -50,24 -50,-32"
            fill="#130a0e"
            fillOpacity="0.88"
            stroke="url(#romanGold)"
            strokeWidth="2"
          />
          <polygon
            points="0,-48 41,-26 41,19 0,46 -41,19 -41,-26"
            fill="none"
            stroke="#dc2626"
            strokeOpacity="0.65"
            strokeWidth="1.2"
          />
          {/* Geometric Crown / Head of the Table */}
          <path
            d="M-24 12 L-19 -14 L-8 -3 L0 -22 L8 -3 L19 -14 L24 12 Z"
            fill="url(#romanGold)"
            fillOpacity="0.24"
            stroke="url(#romanGold)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line
            x1="-22"
            y1="20"
            x2="22"
            y2="20"
            stroke="url(#romanGold)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="0" cy="-29" r="2.6" fill="#f7df8b" />
        </g>
      </svg>
    );
  }

  if (legendId === "chase_master") {
    return (
      <svg
        viewBox="0 0 400 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`pointer-events-none select-none ${className}`}
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="viratSpot" cx="50%" cy="0%" r="85%">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.34" />
            <stop offset="60%" stopColor="#15803d" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#07110b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="viratBeam" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="400" height="220" fill="url(#viratSpot)" />

        {/* Stadium Floodlight Beams */}
        <polygon points="48,0 132,220 26,220" fill="url(#viratBeam)" />
        <polygon points="352,0 374,220 268,220" fill="url(#viratBeam)" />

        {/* Stadium Oval Rings */}
        <ellipse
          cx="200"
          cy="195"
          rx="185"
          ry="68"
          stroke="#22c55e"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <ellipse
          cx="200"
          cy="195"
          rx="132"
          ry="44"
          stroke="#f8fafc"
          strokeOpacity="0.16"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* Dynamic Pitch Perspective Lines */}
        <line x1="176" y1="220" x2="190" y2="132" stroke="#f8fafc" strokeOpacity="0.22" strokeWidth="1.2" />
        <line x1="224" y1="220" x2="210" y2="132" stroke="#f8fafc" strokeOpacity="0.22" strokeWidth="1.2" />
        <line x1="184" y1="158" x2="216" y2="158" stroke="#f8fafc" strokeOpacity="0.28" strokeWidth="1.5" />

        {/* Center Momentum / Chase Crest */}
        <g transform="translate(200, 92)">
          <circle
            cx="0"
            cy="0"
            r="48"
            fill="#091810"
            fillOpacity="0.86"
            stroke="#22c55e"
            strokeWidth="2"
          />
          <circle
            cx="0"
            cy="0"
            r="38"
            fill="none"
            stroke="#f8fafc"
            strokeOpacity="0.25"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          {/* Ascending Chase Trajectory */}
          <path
            d="M-24 18 L-7 2 L4 10 L23 -16"
            stroke="#4ade80"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 -16 H23 V-5"
            stroke="#f8fafc"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* 3 Minimal Speed Bars */}
          <line x1="-22" y1="26" x2="22" y2="26" stroke="#22c55e" strokeOpacity="0.5" strokeWidth="1.6" />
        </g>
      </svg>
    );
  }

  // MS Dhoni — The Captain
  return (
    <svg
      viewBox="0 0 400 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id="dhoniSpot" cx="50%" cy="20%" r="80%">
          <stop offset="0%" stopColor="#c8a962" stopOpacity="0.24" />
          <stop offset="60%" stopColor="#2d6a4f" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#0d1015" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="400" height="220" fill="url(#dhoniSpot)" />

      {/* Calm Tactical Cricket Field Placement Concentric Geometry */}
      <g transform="translate(200, 108)">
        <circle cx="0" cy="0" r="96" stroke="#c8a962" strokeOpacity="0.14" strokeWidth="1" />
        <circle
          cx="0"
          cy="0"
          r="70"
          stroke="#34d399"
          strokeOpacity="0.18"
          strokeWidth="1"
          strokeDasharray="5 5"
        />
        <line x1="-120" y1="0" x2="120" y2="0" stroke="#c8a962" strokeOpacity="0.12" strokeWidth="1" />
        <line x1="0" y1="-96" x2="0" y2="96" stroke="#c8a962" strokeOpacity="0.12" strokeWidth="1" />

        {/* Strategic Field Position Markers */}
        <circle cx="-54" cy="-42" r="3" fill="#c8a962" fillOpacity="0.55" />
        <circle cx="58" cy="-34" r="3" fill="#c8a962" fillOpacity="0.55" />
        <circle cx="-68" cy="24" r="3" fill="#34d399" fillOpacity="0.55" />
        <circle cx="66" cy="30" r="3" fill="#34d399" fillOpacity="0.55" />
        <circle cx="0" cy="-70" r="3" fill="#c8a962" fillOpacity="0.7" />

        {/* Center Captain's Compass + Minimal Stumps/Bails Emblem */}
        <circle
          cx="0"
          cy="-12"
          r="46"
          fill="#10151c"
          fillOpacity="0.92"
          stroke="#c8a962"
          strokeWidth="1.8"
        />
        <circle
          cx="0"
          cy="-12"
          r="36"
          fill="none"
          stroke="#2d6a4f"
          strokeWidth="1.2"
        />
        {/* Clean Minimalist 3 Stumps & 2 Bails */}
        <line x1="-11" y1="-28" x2="-11" y2="10" stroke="#e2c987" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="0" y1="-28" x2="0" y2="10" stroke="#e2c987" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="11" y1="-28" x2="11" y2="10" stroke="#e2c987" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="-13" y1="-31" x2="-2" y2="-31" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="2" y1="-31" x2="13" y2="-31" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
