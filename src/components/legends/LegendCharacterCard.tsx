"use client";

import React from "react";
import { ArrowRight, Check, Crown, Flame, Compass } from "lucide-react";
import type { LegendId } from "@/types/meetflow";
import { LEGEND_BY_ID } from "@/lib/legends";
import { LegendArtwork } from "@/components/legends/LegendArtwork";

export interface LegendCardStat {
  label: string;
  value: string | number;
  highlight?: boolean;
}

interface LegendCharacterCardProps {
  legendId: LegendId;
  active?: boolean;
  isPreferredCorner?: boolean;
  compact?: boolean;
  stats?: LegendCardStat[];
  ctaLabel?: string;
  onSelect: (legendId: LegendId) => void;
  className?: string;
}

const LEGEND_ICON: Record<LegendId, React.ComponentType<{ className?: string }>> = {
  tribal_chief: Crown,
  chase_master: Flame,
  captain: Compass,
};

export function LegendCharacterCard({
  legendId,
  active = false,
  isPreferredCorner = false,
  compact = false,
  stats = [],
  ctaLabel,
  onSelect,
  className = "",
}: LegendCharacterCardProps) {
  const theme = LEGEND_BY_ID[legendId];
  const Icon = LEGEND_ICON[legendId];

  return (
    <button
      type="button"
      onClick={() => onSelect(legendId)}
      style={{
        background: theme.palette.surface,
        borderColor: active ? theme.palette.primary : theme.palette.border,
        boxShadow: active ? theme.palette.glow : undefined,
      }}
      className={`group relative flex w-full flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mf-accent)] ${className}`}
    >
      {/* Top Cinematic Artwork Stage */}
      <div
        className={`relative w-full overflow-hidden border-b border-white/10 ${
          compact ? "h-32" : "h-44 sm:h-48"
        }`}
      >
        <LegendArtwork
          legendId={legendId}
          className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]"
        />

        {/* Top-left Inspiration Theme Pill */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] backdrop-blur-md"
            style={{
              backgroundColor: theme.palette.badgeBg,
              borderColor: theme.palette.border,
              color: theme.palette.badgeText,
            }}
          >
            <Icon className="h-3 w-3" />
            {theme.inspirationName} Theme
          </span>
        </div>

        {/* Top-right Corner / Active Indicator */}
        {(isPreferredCorner || active) && (
          <div className="absolute top-3 right-3">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-black shadow-sm"
              style={{ backgroundColor: theme.palette.primary }}
            >
              <Check className="h-3 w-3" />
              {active ? "Active Room" : "Your Corner"}
            </span>
          </div>
        )}

        {/* Bottom Gradient Fade into Card Content */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 to-transparent" />
      </div>

      {/* Card Body */}
      <div className={`flex flex-1 flex-col justify-between ${compact ? "p-4" : "p-5"}`}>
        <div>
          <div
            className="text-[11px] font-extrabold uppercase tracking-[0.2em]"
            style={{ color: theme.palette.primary }}
          >
            {theme.tagline}
          </div>
          <h3 className="mt-1 text-lg font-extrabold tracking-tight text-white sm:text-xl">
            {theme.label}
          </h3>
          <p className="mt-1 text-xs font-medium text-zinc-300/85">
            {theme.roomTitle}
          </p>
          {!compact && (
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              {theme.roomSubtitle}
            </p>
          )}
        </div>

        {/* Live Data Stats Row */}
        {stats.length > 0 && (
          <div
            className={`mt-4 grid gap-2 border-t border-white/10 pt-3.5 ${
              stats.length === 2 ? "grid-cols-2" : "grid-cols-3"
            }`}
          >
            {stats.map((s) => (
              <div key={s.label} className="min-w-0">
                <div
                  className="text-base font-bold tabular-nums leading-none"
                  style={{
                    color: s.highlight ? theme.palette.primary : "#f8fafc",
                  }}
                >
                  {s.value}
                </div>
                <div className="mt-1 truncate text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer CTA */}
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <span
            className="text-xs font-semibold tracking-wide"
            style={{ color: theme.palette.badgeText }}
          >
            {ctaLabel ?? `Enter ${theme.roomTitle.split("'s")[0]}`}
          </span>
          <ArrowRight
            className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
            style={{ color: theme.palette.primary }}
          />
        </div>
      </div>
    </button>
  );
}
