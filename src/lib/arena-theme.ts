import type { ArenaMode, ManagerPersonality } from "@/types/meetflow";

export interface ArenaModeConfig {
  id: ArenaMode;
  name: string;
  shortName: string;
  pillar: string;
  inspiration: string;
  philosophy: string;
  tagline: string;
  description: string;
  defaultPersonality: ManagerPersonality;
  swatches: [string, string, string];
  accentHex: string;
  secondaryHex: string;
  orbGradient: string;
  orbGlow: string;
  badgeStyle: string;
}

export const DEFAULT_ARENA_MODE: ArenaMode = "champions_arena";
export const DEFAULT_MANAGER_PERSONALITY: ManagerPersonality = "the_manager";

export const ARENA_MODE_LIST: ArenaModeConfig[] = [
  {
    id: "champions_arena",
    name: "Champions' Arena",
    shortName: "Champions' Arena",
    pillar: "Unified Command",
    inspiration: "All Four Pillars",
    philosophy: "Plan like a captain. Execute like a champion.",
    tagline: "Balanced championship gold, stadium green & restrained arena crimson.",
    description:
      "The complete MeetFlow experience uniting accountability, daily discipline, calm strategy, and Main Event execution.",
    defaultPersonality: "the_manager",
    swatches: ["#d4af37", "#22c55e", "#dc2626"],
    accentHex: "#d4af37",
    secondaryHex: "#22c55e",
    orbGradient: "linear-gradient(135deg, #d4af37 0%, #16a34a 100%)",
    orbGlow: "rgba(212, 175, 55, 0.45)",
    badgeStyle: "border-amber-400/35 bg-amber-500/12 text-amber-300",
  },
  {
    id: "tribal_chief",
    name: "Tribal Chief Mode",
    shortName: "Tribal Chief",
    pillar: "Own Your Responsibilities",
    inspiration: "Authority & Accountability",
    philosophy: "Own your responsibilities. Acknowledge what matters.",
    tagline: "Obsidian black, dark crimson & metallic championship gold.",
    description:
      "High-authority command mode emphasizing critical priorities, overdue ownership, and Head of the Table focus.",
    defaultPersonality: "tribal_chief",
    swatches: ["#0b090c", "#b91c1c", "#d4af37"],
    accentHex: "#d4af37",
    secondaryHex: "#dc2626",
    orbGradient: "linear-gradient(135deg, #181216 0%, #991b1b 55%, #d4af37 100%)",
    orbGlow: "rgba(220, 38, 38, 0.45)",
    badgeStyle: "border-red-500/40 bg-red-950/50 text-amber-300",
  },
  {
    id: "the_chase",
    name: "The Chase Mode",
    shortName: "The Chase",
    pillar: "Discipline Over Excuses",
    inspiration: "Consistency & Momentum",
    philosophy: "Discipline over excuses. Chase sustainable consistency.",
    tagline: "Deep charcoal, stadium green & crisp performance white.",
    description:
      "Performance-driven scorecard mode focused on daily targets, momentum streaks, and on-time completion.",
    defaultPersonality: "the_chase",
    swatches: ["#0a110e", "#16a34a", "#f8fafc"],
    accentHex: "#22c55e",
    secondaryHex: "#10b981",
    orbGradient: "linear-gradient(135deg, #15803d 0%, #22c55e 100%)",
    orbGlow: "rgba(34, 197, 94, 0.45)",
    badgeStyle: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
  },
  {
    id: "captains_room",
    name: "Captain's Room Mode",
    shortName: "Captain's Room",
    pillar: "Calm Strategy",
    inspiration: "Composure & Decisions",
    philosophy: "Stay calm. Think clearly. Execute with precision.",
    tagline: "Deep charcoal, muted gold & subtle forest green.",
    description:
      "Composed strategic workspace highlighting meeting decisions, blockers, and calm prioritization.",
    defaultPersonality: "the_captain",
    swatches: ["#0d0f14", "#c8a962", "#2d6a4f"],
    accentHex: "#c8a962",
    secondaryHex: "#34d399",
    orbGradient: "linear-gradient(135deg, #27272a 0%, #c8a962 100%)",
    orbGlow: "rgba(200, 169, 98, 0.4)",
    badgeStyle: "border-yellow-600/35 bg-yellow-900/20 text-yellow-200",
  },
];

export const ARENA_MODES: Record<ArenaMode, ArenaModeConfig> = {
  champions_arena: ARENA_MODE_LIST[0],
  tribal_chief: ARENA_MODE_LIST[1],
  the_chase: ARENA_MODE_LIST[2],
  captains_room: ARENA_MODE_LIST[3],
};

export interface ManagerPersonalityConfig {
  id: ManagerPersonality;
  name: string;
  subtitle: string;
  traits: string[];
  sampleQuote: string;
  accentClass: string;
}

export const MANAGER_PERSONALITIES: ManagerPersonalityConfig[] = [
  {
    id: "tribal_chief",
    name: "The Tribal Chief",
    subtitle: "Confident · Authoritative · Accountable",
    traits: ["Direct", "Ownership-first", "Strategic"],
    sampleQuote:
      "You have three outstanding commitments. One is overdue. Let's take ownership and close it.",
    accentClass: "border-red-500/35 bg-red-950/35 text-amber-300",
  },
  {
    id: "the_chase",
    name: "The Chase",
    subtitle: "Energetic · Disciplined · Performance-Driven",
    traits: ["Consistent", "Motivational", "Focused"],
    sampleQuote:
      "You completed four tasks today. Two more remain. Let's maintain momentum without compromising quality.",
    accentClass: "border-emerald-500/35 bg-emerald-950/35 text-emerald-300",
  },
  {
    id: "the_captain",
    name: "The Captain",
    subtitle: "Calm · Analytical · Composed",
    traits: ["Practical", "Decisive", "Unflappable"],
    sampleQuote:
      "You have two important tasks competing for attention. Finish the one blocking your teammate first.",
    accentClass: "border-yellow-600/35 bg-yellow-950/30 text-yellow-200",
  },
  {
    id: "the_manager",
    name: "The Manager",
    subtitle: "Professional · Friendly · Balanced",
    traits: ["Concise", "Supportive", "Clear"],
    sampleQuote:
      "Your afternoon is relatively free. I recommend scheduling the pending task after your 3 PM meeting.",
    accentClass: "border-amber-400/35 bg-amber-950/25 text-amber-200",
  },
];

export function getArenaModeConfig(mode?: ArenaMode | null): ArenaModeConfig {
  if (mode && mode in ARENA_MODES) {
    return ARENA_MODES[mode];
  }
  return ARENA_MODES.champions_arena;
}

export function getManagerPersonalityConfig(
  id?: ManagerPersonality | null
): ManagerPersonalityConfig {
  return (
    MANAGER_PERSONALITIES.find((p) => p.id === id) ?? MANAGER_PERSONALITIES[3]
  );
}
