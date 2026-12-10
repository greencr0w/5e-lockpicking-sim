import type { Ruleset, SkillDef, TierDef } from '../../engine/ruleset';
import { getSetting, tierDef } from '../../engine/ruleset';
import type { CheckInput } from '../../engine/types';

/**
 * Esper Genesis (5e sci-fi) ruleset. Numbers follow Green's "Esper hacking notes"
 * as captured in the build plan v2.1. Rules are described in our own words; no
 * book text is copied. Unofficial fan content.
 */

const TIERS: TierDef[] = [
  { tier: 0, label: 'Tier 0', example: 'Public kiosk, basic terminal', dc: 10, rootThreshold: 0 },
  { tier: 1, label: 'Tier 1', example: 'Personal datapad', dc: 12, rootThreshold: 5 },
  { tier: 2, label: 'Tier 2', example: 'Standard ship door', dc: 13, rootThreshold: 5 },
  { tier: 3, label: 'Tier 3', example: 'Corporate workstation', dc: 15, rootThreshold: 5 },
  { tier: 4, label: 'Tier 4', example: 'Local security hub', dc: 15, rootThreshold: 5 },
  { tier: 5, label: 'Tier 5', example: 'Starship mainframe', dc: 18, rootThreshold: 8 },
  { tier: 6, label: 'Tier 6', example: 'Military facility', dc: 18, rootThreshold: 8 },
  { tier: 7, label: 'Tier 7', example: 'Planetary defence network', dc: 21, rootThreshold: 10 },
  { tier: 8, label: 'Tier 8', example: 'Megacorp server', dc: 21, rootThreshold: 10 },
  { tier: 9, label: 'Tier 9', example: 'Crucible-linked AI', dc: 25, rootThreshold: 10 },
  { tier: 10, label: 'Tier 10', example: 'Orbital station core', dc: 25, rootThreshold: 10 },
];

/** The 18 Esper Genesis skills, mapped to the spare Starfinder icons. */
const SKILLS: SkillDef[] = [
  { id: 'athletics', name: 'Athletics', ability: 'Str', icon: 'skill/athletics' },
  { id: 'acrobatics', name: 'Acrobatics', ability: 'Dex', icon: 'skill/acrobatics' },
  { id: 'sleight-of-hand', name: 'Sleight of Hand', ability: 'Dex', icon: 'skill/sleight-of-hand' },
  { id: 'stealth', name: 'Stealth', ability: 'Dex', icon: 'skill/stealth' },
  { id: 'astrophysics', name: 'Astrophysics', ability: 'Int', icon: 'skill/astrophysics' },
  { id: 'computers', name: 'Computers', ability: 'Int', icon: 'skill/computers' },
  { id: 'investigation', name: 'Investigation', ability: 'Int', icon: 'skill/investigation' },
  { id: 'lore', name: 'Lore', ability: 'Int', icon: 'skill/lore' },
  { id: 'xenobiology', name: 'Xenobiology', ability: 'Int', icon: 'skill/xenobiology' },
  { id: 'insight', name: 'Insight', ability: 'Wis', icon: 'skill/insight' },
  { id: 'mechanics', name: 'Mechanics', ability: 'Wis', icon: 'skill/mechanics' },
  { id: 'medicine', name: 'Medicine', ability: 'Wis', icon: 'skill/medicine' },
  { id: 'perception', name: 'Perception', ability: 'Wis', icon: 'skill/perception' },
  { id: 'survival', name: 'Survival', ability: 'Wis', icon: 'skill/survival' },
  { id: 'deception', name: 'Deception', ability: 'Cha', icon: 'skill/deception' },
  { id: 'intimidation', name: 'Intimidation', ability: 'Cha', icon: 'skill/intimidation' },
  { id: 'performance', name: 'Performance', ability: 'Cha', icon: 'skill/performance' },
  { id: 'persuasion', name: 'Persuasion', ability: 'Cha', icon: 'skill/persuasion' },
];

const dcText = (dc: number) => `DC ${dc}`;

export const esperGenesis: Ruleset = {
  id: 'esper-genesis',
  version: 1,
  name: 'Esper Genesis',
  disclaimer:
    'Unofficial fan tool. Not affiliated with or endorsed by the publisher of Esper Genesis. Rules are paraphrased and include homebrew.',
  minTier: 0,
  maxTier: 10,
  tiers: TIERS,
  defaultCheck: 'Intelligence (Computers)',
  defaultSkill: 'computers',
  skills: SKILLS,
  tools: [
    { id: 'hackers-kit', name: "Hacker's Kit", icon: 'skill/computers' },
    { id: 'infiltration-tools', name: 'Infiltration Tools', icon: 'trap/lockout' },
    { id: 'digital-technicians-tools', name: "Digital Technician's Tools", icon: 'skill/mechanics' },
  ],
  nodeTypes: ['entry', 'directory', 'data', 'firewall'],
  settings: [
    {
      key: 'firewallBonus',
      label: 'Firewall DC bonus',
      type: 'number',
      default: 2,
      help: 'Added to the tier DC of Firewall nodes. Not added to a custom DC.',
    },
  ],
  defaultFailureThreshold: 3,
  terminology: {
    network: 'network',
    node: 'node',
    countermeasure: 'countermeasure',
    persona: 'persona',
    hacker: 'hacker',
    relay: 'SIM relay',
  },
  messages: {
    sessionStart: (enc) => `SIM link established. Connected to ${enc.name}.`,
    hackSuccess: (node, r) =>
      `ACCESS GRANTED: ${node.name}. ${r.total} vs ${dcText(r.dc)}${r.margin > 0 ? `, beat by ${r.margin}` : ''}.`,
    hackFailure: (node, r) => `ACCESS DENIED: ${node.name}. ${r.total} vs ${dcText(r.dc)}, failed by ${-r.margin}.`,
    discovered: (node) => `Node found: ${node.name}.`,
    failureThreshold: (f, t) => `WARNING: ${f} of ${t} failed attempts. Countermeasures may respond.`,
    gmUnlock: (node) => `${node.name} is open.`,
    gmLock: (node) => `${node.name} has been locked.`,
    gmReveal: (node) => `Node found: ${node.name}.`,
    gmHide: (node) => `GM hid ${node.name} from players.`,
  },
  nodeDc(node, { encounter }) {
    if (node.customDc != null) return node.customDc;
    let dc = tierDef(esperGenesis, node.tier).dc;
    if (node.type === 'firewall') dc += getSetting<number>(esperGenesis, encounter, 'firewallBonus');
    return dc;
  },
  resolveCheck(check: CheckInput, dc: number) {
    const margin = check.total - dc;
    return { dc, total: check.total, success: margin >= 0, margin };
  },
  totalFromDice(dice, bonus, mode) {
    if (dice.length === 0) throw new Error('No dice rolled');
    const kept = mode === 'advantage' ? Math.max(...dice) : mode === 'disadvantage' ? Math.min(...dice) : dice[0]!;
    return kept + bonus;
  },
  diceForMode(mode) {
    return mode === 'normal' ? 1 : 2;
  },
};

/** Root DC for a tier: node DC plus root threshold (used from stage 2). */
export function rootDc(tier: number): number {
  const t = TIERS.find((d) => d.tier === tier);
  if (!t) throw new Error(`No tier ${tier}`);
  return t.dc + t.rootThreshold;
}
