import type { Ruleset, SkillDef, TierDef } from '../../src/engine/ruleset';
import { getSetting, tierDef } from '../../src/engine/ruleset';
import { daemonActive } from '../../src/engine/session';
import { NODE_TYPES } from '../../src/engine/types';
import type { CheckInput, RollMode } from '../../src/engine/types';

/**
 * TEST FIXTURE: the Esper Genesis ruleset from the hacking sim, kept unchanged so the
 * engine tests stay identical to greencr0w/sfhs-public and fixes port across easily.
 * The app itself ships only dnd5e-locks.
 *
 *
 * Esper Genesis (5e sci-fi) ruleset. Numbers follow Green's "Esper hacking notes"
 * as captured in the build plan v2.1, plus the plan's homebrew for Security
 * Daemon, Purge Protocol, Trace and Threats. Rules are described in our own
 * words; no book text is copied. Unofficial fan content.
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

const ABILITY: Record<string, string> = { Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };

const dcText = (dc: number) => `DC ${dc}`;

/** Modifier settings: "dc" applies the DC change, "roll" applies advantage or disadvantage. */
const modChoice = (enc: Parameters<Ruleset['modifiers']>[0], key: string) =>
  getSetting<string>(esperGenesis, enc, key) === 'roll' ? 'roll' : 'dc';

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
  nodeTypes: [...NODE_TYPES],
  settings: [
    { key: 'firewallBonus', label: 'Firewall DC bonus', type: 'number', default: 2, help: 'Added to the tier DC of Firewall nodes. Not added to a custom DC.' },
    { key: 'securityBonus', label: 'Security Daemon DC bonus', type: 'number', default: 2, help: 'Added to every other DC while a Security Daemon is active. Daemons do not stack.' },
    { key: 'rootByOverkill', label: 'Root by overkill', type: 'boolean', default: true, help: "Beating a node's DC by its tier's root threshold grants root access (tier 1 and up)." },
    { key: 'timeMode', label: 'Timers count', type: 'string', default: 'rounds', options: ['rounds', 'seconds'], help: '"rounds" (the GM advances rounds) or "seconds" (real time).' },
    { key: 'realtimeRoundSeconds', label: 'Seconds per round in real-time mode', type: 'number', default: 10 },
    { key: 'purgeWarningRounds', label: 'Purge Protocol warning (rounds)', type: 'number', default: 1 },
    { key: 'traceRounds', label: 'Trace countdown (rounds)', type: 'number', default: 5 },
    { key: 'traceSeconds', label: 'Trace countdown (seconds, real-time mode)', type: 'number', default: 60 },
    { key: 'fakeShellSpotBonus', label: 'Fake Shell: DC bonus to spot the decoy', type: 'number', default: 3 },
    { key: 'connection', label: 'Default connection', type: 'string', default: 'basic', options: ['basic', 'shallow', 'deep'], help: 'basic, shallow or deep. Only changes how harsh a dive crash is.' },
    { key: 'deepDiveDamage', label: 'Deep-dive damage at 0 CP', type: 'boolean', default: false, help: 'Deep dive only: DC 15 Wisdom save or 2d10 psychic damage.' },
    { key: 'threatsAtTable', label: 'Run threats at the table', type: 'boolean', default: false, help: 'The app only shows Threats and tracks the HP you type in, for full matrix combat.' },
    { key: 'modCredentials', label: 'Valid credentials give', type: 'string', default: 'roll', options: ['roll', 'dc'], help: '"roll" = advantage, "dc" = DC −5.' },
    { key: 'modPort', label: 'Direct physical port gives', type: 'string', default: 'dc', options: ['dc', 'roll'], help: '"dc" = DC −2, "roll" = advantage.' },
    { key: 'modRushing', label: 'Rushing gives', type: 'string', default: 'dc', options: ['dc', 'roll'], help: '"dc" = DC +5, "roll" = disadvantage.' },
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
  checks: {
    hack: 'Intelligence (Computers)',
    spotDecoy: 'Intelligence (Investigation or Computers)',
    traceEvade: 'Charisma (Deception) or Intelligence (Computers)',
    threatAttack: 'Intelligence (Computers)',
    threatEvade: 'Charisma (Deception)',
    threatProcess: 'Wisdom (Perception) or Intelligence (Investigation)',
    lockoutBypass: 'Dexterity with Infiltration Tools, or Wisdom (Mechanics)',
    cleanse: 'Intelligence (Computers)',
    purgeCopy: 'Intelligence (Computers)',
  },
  phrases: {
    rootAccess: 'ROOT ACCESS via {name}. Modules and countermeasures no longer need checks.',
    rootOverkill: 'Overkill on {name} (beat by {margin}): ROOT ACCESS granted.',
    rootOpen: 'Root override: {name} opened.',
    memberRank: '{name} subverted. Security bonus removed; you now have member rank.',
    passwordOk: 'Password accepted: {name}.',
    passwordBad: 'Password rejected: {name}.',
    disarmed: '{name} disabled.',
    alarmSilent: 'Silent alarm tripped: {name}. Security has been notified.',
    alarmSiren: 'ALARM: {name}. Sirens are sounding.',
    alarmDrone: 'ALARM: {name}. An automated security drone is on its way.',
    feedback: 'FEEDBACK: {name} infects your rig. {hacker} has disadvantage on Computers checks until cleansed (DC {dc}).',
    feedbackCleansed: '{hacker} purges the feedback from their rig.',
    feedbackStill: '{hacker} fails to clear the feedback.',
    shockgrid:
      'SHOCKGRID: {name} discharges in a 10-foot radius. DC {dc} Constitution save or stunned for 1 round; DC {dc} Dexterity save or {damage} lightning damage ({dice}).',
    lockout: 'LOCKOUT: {name} freezes the terminal for 24 hours. Bypassing it needs physical tampering.',
    lockoutBypassed: 'Lockout bypassed by hand ({check}).',
    lockoutHeld: 'The lockout holds.',
    lockoutCleared: 'Lockout lifted.',
    purgeWarning: 'PURGE PROTOCOL: {name} will erase every data file in {time}. One attempt to copy files out.',
    purgeCopy: 'Copied to your device: {files}.',
    purgeCopyFail: 'The copy fails.',
    purgeExecuted: 'PURGE COMPLETE: {count} data files erased. {copied} copied file(s) survive on your device.',
    purgeCancelled: 'Purge cancelled.',
    dataRestored: 'Erased data restored.',
    traceStart: 'TRACE: {name} is locating you. {time} left.',
    traceGain: 'You bounce the trace. {time} left.',
    traceSlip: 'The trace gains ground. {time} left.',
    traceHold: 'The trace continues. {time} left.',
    traceTick: 'Trace: {time} left.',
    traceStopped: 'Trace stopped.',
    traceLocated: 'TRACE COMPLETE: your physical location is revealed. Security is on its way.',
    traceLockout: 'TRACE COMPLETE: you are locked out of this network for 1 hour.',
    disconnect: '{hacker} disconnects. The trace stops, but {hacker} is locked out of this network for 1 hour.',
    fakeShellGm: 'Fake Shell: {name} is a decoy fed by {shell}.',
    decoySpotted: 'DECOY DETECTED: {name} was a fake shell feeding false data. It is still locked.',
    decoyMissed: 'Scan complete: no anomalies found in {name}.',
    threatHostile: 'THREAT: {name} goes hostile (integrity {integrity}, DC {dc}).',
    threatHit: '{name} hits {hacker} for {damage} CP ({cp}/{maxCp} left).',
    threatMiss: 'Strike lands on {name}: integrity {integrity}/{max}.',
    threatDeleted: '{name} deleted.',
    threatEvaded: '{hacker} keeps away from {name}.',
    threatProcess: '{hacker} restores {amount} CP ({cp}/{maxCp}).',
    threatHelp: '{hacker} helps against {name}: the next attack has advantage.',
    cpZero: "{hacker}'s persona is out of CP.",
    diveCrashBasic: 'DIVE CRASH: {hacker} is unharmed, but the device is dead for 1 minute and {hacker} is locked out of this network for 1 hour. No reconnecting for {wait}.',
    diveCrashShallow: 'DIVE CRASH: {hacker} makes a DC 15 Wisdom save or is stunned until the end of their next turn. No reconnecting for {wait}.',
    diveCrashDeep:
      'DIVE CRASH: {hacker} makes a DC 15 Wisdom save or is stunned until the end of their next turn and gains one level of exhaustion. No reconnecting for {wait}.',
    deepDiveDamage: '{hacker} makes a DC 15 Wisdom save or takes {damage} psychic damage, and is stunned on a failure by 5 or more.',
    reconnect: '{hacker} reconnects.',
    controlUsed: '{hacker} operates {name}: {effect}',
    reveal: 'Reveal: {count} hidden node(s) exposed.',
    diagnose: 'Diagnose: security ratings of every node are now visible.',
    searchFound: 'Search "{term}": found {names}.',
    searchNothing: 'Search "{term}": no matches.',
    newRound: '— Round {round} —',
    triggeredByGm: 'GM fired {name}.',
    secretSuccess: 'ACCESS GRANTED: {name}.',
    secretFailure: 'ACCESS DENIED: {name}.',
  },
  modifiers(enc) {
    const cred = modChoice(enc, 'modCredentials');
    const port = modChoice(enc, 'modPort');
    const rush = modChoice(enc, 'modRushing');
    return [
      { id: 'credentials', label: 'Valid credentials or badge', dc: cred === 'dc' ? -5 : 0, mode: cred === 'roll' ? 'advantage' : null },
      { id: 'port', label: 'Direct physical port', dc: port === 'dc' ? -2 : 0, mode: port === 'roll' ? 'advantage' : null },
      { id: 'dual', label: "Proficient in Computers and Hacker's Kit", dc: 0, mode: 'advantage' },
      { id: 'master', label: 'Master Hacker feat', dc: 0, mode: 'advantage' },
      { id: 'rushing', label: 'Rushing (inside one combat round)', dc: rush === 'dc' ? 5 : 0, mode: rush === 'roll' ? 'disadvantage' : null },
      { id: 'relay', label: 'Poor SIM relay coverage (remote)', dc: 0, mode: 'disadvantage' },
      { id: 'feedback', label: 'Feedback active', dc: 0, mode: 'disadvantage' },
    ];
  },
  defaultTrigger: {
    alarm: 'fail',
    feedback: 'fail5',
    shockgrid: 'fail',
    lockout: 'threshold',
    wipe: 'threshold',
    trace: 'fail',
    threat: 'fail',
    'fake-shell': 'manual',
  },
  tierDc: (tier) => tierDef(esperGenesis, tier).dc,
  overkillThreshold: (tier) => tierDef(esperGenesis, tier).rootThreshold,
  threatStats: (tier) => ({
    integrity: Math.ceil(1 + tier / 3),
    dc: tierDef(esperGenesis, tier).dc,
    damageDice: Math.max(1, Math.floor(tier / 2)),
  }),
  shockgridDice: (tier) => Math.max(1, tier),
  maxCp: (intMod, prof) => Math.max(1, 10 + 2 * intMod + prof),
  connections: {
    basic: { label: 'Basic (screen and keypad)', crash: 'Device dead 1 minute; locked out of the network 1 hour.' },
    shallow: { label: 'Shallow dive (augmented reality)', crash: 'DC 15 Wisdom save or stunned until the end of next turn.' },
    deep: { label: 'Deep dive (full immersion)', crash: 'As shallow, and a failed save also gives 1 level of exhaustion.' },
  },
  nodeDc(node, { encounter, session }) {
    if (node.customDc != null) return node.customDc + securityBonus(node, encounter, session);
    const t = tierDef(esperGenesis, node.tier);
    let dc = t.dc;
    if (node.type === 'firewall') dc += getSetting<number>(esperGenesis, encounter, 'firewallBonus');
    if (node.type === 'root') dc += t.rootThreshold;
    return dc + securityBonus(node, encounter, session);
  },
  resolveCheck(check: CheckInput, dc: number) {
    const margin = check.total - dc;
    return { dc, total: check.total, success: margin >= 0, margin };
  },
  totalFromDice(dice, bonus, mode: RollMode) {
    if (dice.length === 0) throw new Error('No dice rolled');
    const kept = mode === 'advantage' ? Math.max(...dice) : mode === 'disadvantage' ? Math.min(...dice) : dice[0]!;
    return kept + bonus;
  },
  diceForMode(mode) {
    return mode === 'normal' ? 1 : 2;
  },
};

function securityBonus(
  node: Parameters<Ruleset['nodeDc']>[0],
  encounter: Parameters<Ruleset['nodeDc']>[1]['encounter'],
  session: Parameters<Ruleset['nodeDc']>[1]['session'],
): number {
  if (node.type === 'security') return 0;
  const active = session ? daemonActive(encounter, session) : encounter.nodes.some((n) => n.type === 'security');
  return active ? getSetting<number>(esperGenesis, encounter, 'securityBonus') : 0;
}

/** Root DC for a tier: node DC plus root threshold. */
export function rootDc(tier: number): number {
  const t = TIERS.find((d) => d.tier === tier);
  if (!t) throw new Error(`No tier ${tier}`);
  return t.dc + t.rootThreshold;
}

export const abilityName = (abbr: string) => ABILITY[abbr] ?? abbr;
