import type { Ruleset, SkillDef, TierDef } from '../../engine/ruleset';
import { getSetting, tierDef } from '../../engine/ruleset';
import { daemonActive } from '../../engine/session';
import { wardDc } from '../../engine/arcana';
import { NODE_CATEGORY, NODE_TYPES } from '../../engine/types';
import type { CheckInput, Encounter, RollMode } from '../../engine/types';

/**
 * D&D 5th edition (2014) locks and traps. Lock DCs follow the usual 5e ladder
 * (very easy 5 to nearly impossible 30); trap save DCs and damage follow the
 * SRD 5.1 trap severity tables; Arcane Lock adds 10 while it is active.
 * Rules are described in our own words; anything beyond the SRD is marked
 * homebrew. Unofficial fan content.
 *
 * Phase 1 keeps the hacking engine's node types and maps them to lock parts
 * (see docs/lockpicking-plan.md): directory = pin, firewall = ward or spool pin,
 * root = bolt, security = Arcane Lock, feedback = poison needle,
 * shockgrid = dart or blade trap, lockout = jammed lock, wipe = acid vial,
 * fake-shell = false set, trace = approaching patrol, threat = guardian.
 */

const TIERS: TierDef[] = [
  { tier: 0, label: 'Crude (DC 5)', example: 'Latch, rope tie, rusted hasp', dc: 5, rootThreshold: 0 },
  { tier: 1, label: 'Simple (DC 10)', example: 'Cheap padlock, tavern room door', dc: 10, rootThreshold: 10 },
  { tier: 2, label: 'Average (DC 15)', example: 'Merchant strongbox, town house door', dc: 15, rootThreshold: 10 },
  { tier: 3, label: 'Good (DC 20)', example: 'Noble manor, guild vault door', dc: 20, rootThreshold: 10 },
  { tier: 4, label: 'Masterwork (DC 25)', example: 'Dwarven vault, royal treasury', dc: 25, rootThreshold: 10 },
  { tier: 5, label: 'Legendary (DC 30)', example: 'Artefact reliquary, a god-forged door', dc: 30, rootThreshold: 10 },
];

/** The 18 5e skills, each with its own icon. */
const SKILLS: SkillDef[] = [
  { id: 'athletics', name: 'Athletics', ability: 'Str', icon: 'skill/athletics' },
  { id: 'acrobatics', name: 'Acrobatics', ability: 'Dex', icon: 'skill/acrobatics' },
  { id: 'sleight-of-hand', name: 'Sleight of Hand', ability: 'Dex', icon: 'skill/sleight-of-hand' },
  { id: 'stealth', name: 'Stealth', ability: 'Dex', icon: 'skill/stealth' },
  { id: 'arcana', name: 'Arcana', ability: 'Int', icon: 'skill/arcana' },
  { id: 'history', name: 'History', ability: 'Int', icon: 'skill/history' },
  { id: 'investigation', name: 'Investigation', ability: 'Int', icon: 'skill/investigation' },
  { id: 'nature', name: 'Nature', ability: 'Int', icon: 'skill/nature' },
  { id: 'religion', name: 'Religion', ability: 'Int', icon: 'skill/religion' },
  { id: 'animal-handling', name: 'Animal Handling', ability: 'Wis', icon: 'skill/animal-handling' },
  { id: 'insight', name: 'Insight', ability: 'Wis', icon: 'skill/insight' },
  { id: 'medicine', name: 'Medicine', ability: 'Wis', icon: 'skill/medicine' },
  { id: 'perception', name: 'Perception', ability: 'Wis', icon: 'skill/perception' },
  { id: 'survival', name: 'Survival', ability: 'Wis', icon: 'skill/survival' },
  { id: 'deception', name: 'Deception', ability: 'Cha', icon: 'skill/deception' },
  { id: 'intimidation', name: 'Intimidation', ability: 'Cha', icon: 'skill/intimidation' },
  { id: 'performance', name: 'Performance', ability: 'Cha', icon: 'skill/performance' },
  { id: 'persuasion', name: 'Persuasion', ability: 'Cha', icon: 'skill/persuasion' },
];

const ABILITY: Record<string, string> = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };

export type TrapSeverity = 'setback' | 'dangerous' | 'deadly';

/** SRD 5.1 trap tables: save DC and number of d10 by character level band (1-4, 5-10, 11-16, 17-20). */
export const TRAP_SEVERITY: Record<TrapSeverity, { label: string; saveDc: number; attack: number; d10: [number, number, number, number] }> = {
  setback: { label: 'Setback', saveDc: 11, attack: 4, d10: [1, 2, 4, 10] },
  dangerous: { label: 'Dangerous', saveDc: 13, attack: 7, d10: [2, 4, 10, 18] },
  deadly: { label: 'Deadly', saveDc: 17, attack: 10, d10: [4, 10, 18, 24] },
};

/** Lock tier to trap severity: crude and simple locks get setback traps, masterwork and up get deadly ones. */
export function severityForTier(tier: number): TrapSeverity {
  return tier <= 1 ? 'setback' : tier <= 3 ? 'dangerous' : 'deadly';
}

/** Index into the trap damage columns for a character level. */
export function levelBand(level: number): 0 | 1 | 2 | 3 {
  return level <= 4 ? 0 : level <= 10 ? 1 : level <= 16 ? 2 : 3;
}

/** The lock, or any part of it with a condition of its own, is in this condition. */
const hasCondition = (enc: Encounter, c: string) => getSetting<string>(dnd5eLocks, enc, 'condition') === c || enc.nodes.some((n) => n.condition === c);
const modChoice = (enc: Encounter, key: string) => (getSetting<string>(dnd5eLocks, enc, key) === 'roll' ? 'roll' : 'dc');

export const dnd5eLocks: Ruleset = {
  id: 'dnd5e-locks',
  version: 1,
  name: 'D&D 5e (2014) locks and traps',
  disclaimer:
    'Unofficial fan tool. Not affiliated with or endorsed by Wizards of the Coast. Uses rules from the SRD 5.1 (CC BY 4.0), described in our own words, plus marked homebrew.',
  minTier: 0,
  maxTier: 5,
  tiers: TIERS,
  defaultCheck: "Dexterity with thieves' tools",
  defaultSkill: 'sleight-of-hand',
  skills: SKILLS,
  tools: [
    { id: 'thieves-tools', name: "Thieves' Tools", icon: 'tool/thieves-tools' },
    { id: 'tinkers-tools', name: "Tinker's Tools", icon: 'tool/tinkers-tools' },
    { id: 'smiths-tools', name: "Smith's Tools", icon: 'tool/smiths-tools' },
  ],
  /** Every engine part type except the name Search (Detect Magic is an action instead). */
  nodeTypes: NODE_TYPES.filter((t) => t !== 'search'),
  settings: [
    { key: 'partyLevel', label: 'Character level (for trap damage)', type: 'number', default: 1, help: 'Trap damage follows the SRD tables for levels 1-4, 5-10, 11-16 and 17-20.' },
    { key: 'firewallBonus', label: 'Ward or spool pin DC bonus', type: 'number', default: 2, help: 'Added to the lock DC of ward and spool pin parts. Not added to a custom DC.' },
    { key: 'securityBonus', label: 'Arcane Lock DC bonus', type: 'number', default: 10, help: 'Added to every other DC while an Arcane Lock is active (the spell gives +10). Locks do not stack.' },
    { key: 'rootByOverkill', label: 'Rake it open', type: 'boolean', default: true, help: 'Beat any pin by 10 or more and the whole lock opens (Simple locks and up). Homebrew.' },
    { key: 'pickBreakage', label: 'Picks can break', type: 'boolean', default: false, help: 'Homebrew. Failing a thieves\' tools check by 5 or more snaps a pick. With none left, that picker cannot pick until they get more.' },
    { key: 'roundsPerAttempt', label: 'Rounds each attempt takes', type: 'number', default: 1, help: 'Picking, searching for traps or forcing takes an action. Each try moves round-based timers (patrols, acid) on by this many rounds. 0 = only the GM moves time.' },
    { key: 'timeMode', label: 'Timers count', type: 'string', default: 'rounds', options: ['rounds', 'seconds'], help: '"rounds" (the GM advances rounds) or "seconds" (real time).' },
    { key: 'realtimeRoundSeconds', label: 'Seconds per round in real-time mode', type: 'number', default: 6, help: 'A 5e round is 6 seconds.' },
    { key: 'purgeWarningRounds', label: 'Acid vial: rounds before the contents are ruined', type: 'number', default: 1 },
    { key: 'traceRounds', label: 'Patrol arrives in (rounds)', type: 'number', default: 10, help: '10 rounds is one minute. A patrol walks its rounds from the moment the party reaches the lock, unless you set it to start on a failure instead.' },
    { key: 'traceSeconds', label: 'Patrol arrives in (seconds, real-time mode)', type: 'number', default: 60 },
    { key: 'distractRounds', label: 'Rounds a distraction buys', type: 'number', default: 2, help: 'Homebrew. A successful distraction holds the patrol off this many rounds. Each one makes them more suspicious: the next distraction is DC +1.' },
    { key: 'distractAfter', label: 'Others can distract after (parts open)', type: 'number', default: 2, help: 'Homebrew. The lockpicker can distract the patrol before starting. Once they start they are busy, and the others can slip away to distract it only once more than this many parts are open.' },
    { key: 'fakeShellSpotBonus', label: 'False set: DC bonus to notice it', type: 'number', default: 3 },
    { key: 'connection', label: 'How the lock is worked', type: 'string', default: 'basic', options: ['basic', 'shallow', 'deep'], help: 'basic = thieves\' tools by hand, shallow = Mage Hand at range, deep = improvised tools. Only changes what happens when you run out of picks.' },
    { key: 'deepDiveDamage', label: 'Improvised tools: cut hands at 0 picks', type: 'boolean', default: false, help: 'Improvised tools only: a guardian that ruins your last pick also deals 2d10 slashing damage (DC 15 Dexterity save negates). Homebrew.' },
    { key: 'threatsAtTable', label: 'Run guardians at the table', type: 'boolean', default: true, help: 'The app only shows guardians and tracks the HP you type in, for full combat.' },
    { key: 'maker', label: "Maker's mark", type: 'string', default: 'none', options: ['none', 'dwarven', 'elven', 'gnomish', 'guild'], help: 'dwarven: heavy iron, DC +5 to force. elven: whisper-quiet (failures make no noise) and you feel the pins from further off. gnomish: a hidden spring jabs the first time a pick fails by 5 or more (1d4 piercing). guild: a thieves\' cant mark hints at the traps.' },
    { key: 'condition', label: 'Condition', type: 'string', default: 'sound', options: ['sound', 'rusted', 'oiled', 'frozen', 'flooded'], help: 'rusted: disadvantage to pick, DC -5 to force. oiled: advantage to pick. frozen or flooded: it must be thawed or drained (3 rounds) before it can be picked.' },
    { key: 'curse', label: 'Curse', type: 'string', default: 'none', options: ['none', 'mimic', 'soulbound', 'spiteful'], help: 'mimic: the lock is a mimic and bites on failed picks. soulbound: the lock whispers on every failed pick (Wisdom save or frightened). spiteful: the lock fights back; a pick failed by 5 or more springs the last part you opened shut again. Anyone may study the lock first (Wisdom (Insight), DC 15) to spot a curse and take away its surprise.' },
    { key: 'takeTimeRounds', label: 'Taking your time (rounds)', type: 'number', default: 10, help: 'With no pressure, a picker who could make the DC at all can work a part slowly until it gives: this many rounds pass (patrols keep walking), traps that fire on a failure still go off once, and then it opens. 0 turns it off.' },
    { key: 'noiseLimit', label: 'Noise before the watch comes', type: 'number', default: 10, help: 'Failed picks, snapped picks, forcing and Knock all make noise. At this much, every alarm rings, patrols set out, and a patrol already on its way hurries 2 rounds. 0 turns the noise meter off.' },
    { key: 'modRushing', label: 'Rushing (in combat) gives', type: 'string', default: 'dc', options: ['dc', 'roll'], help: '"dc" = DC +5, "roll" = disadvantage. Homebrew.' },
  ],
  defaultFailureThreshold: 3,
  terminology: {
    network: 'lock',
    node: 'part',
    countermeasure: 'trap',
    persona: 'picks',
    hacker: 'lockpicker',
    relay: 'line of sight',
  },
  messages: {
    sessionStart: (enc) => `You kneel at ${enc.name} and take out your tools.`,
    hackSuccess: (node, r) => `CLICK: ${node.name} sets. ${r.total} vs DC ${r.dc}${r.margin > 0 ? `, beat by ${r.margin}` : ''}.`,
    hackFailure: (node, r) => `${node.name} won't give. ${r.total} vs DC ${r.dc}, failed by ${-r.margin}.`,
    discovered: (node) => `You feel ${node.name}.`,
    failureThreshold: (f, t) => `Careful: ${f} of ${t} failed attempts. The lock's traps may go off.`,
    gmUnlock: (node) => `${node.name} is open.`,
    gmLock: (node) => `${node.name} is locked again.`,
    gmReveal: (node) => `You notice ${node.name}.`,
    gmHide: (node) => `GM hid ${node.name} from players.`,
  },
  checks: {
    hack: "Dexterity with thieves' tools",
    spotDecoy: 'Intelligence (Investigation)',
    traceEvade: 'Charisma (Deception or Performance) or Dexterity (Stealth)',
    threatAttack: 'Attack roll (weapon or spell)',
    threatEvade: 'Dexterity (Acrobatics)',
    threatProcess: 'Dexterity (Sleight of Hand)',
    lockoutBypass: "Strength (Athletics), or Dexterity with thieves' tools",
    cleanse: 'Wisdom (Medicine)',
    purgeCopy: 'Dexterity (Sleight of Hand)',
  },
  phrases: {
    rootAccess: 'THE BOLT SLIDES via {name}. The lock is open. Any traps still on it must be disarmed.',
    rootOverkill: 'You rake {name} (beat by {margin}) and every pin jumps: the lock is open.',
    rootOpen: 'Lock open: {name} gives without a check.',
    memberRank: '{name} is suppressed. Its +10 no longer applies.',
    passwordOk: 'The key turns in {name}.',
    passwordBad: 'The key does not fit {name}.',
    disarmed: '{name} disarmed.',
    alarmSilent: 'Silent alarm: {name}. Someone has been warned (an Alarm spell pings its caster).',
    alarmSiren: 'ALARM: {name}. A bell rings loud enough to hear 60 feet away.',
    alarmDrone: 'ALARM: {name}. Guards are on their way.',
    feedback:
      'POISON NEEDLE: {name} pricks {hacker} for 1 piercing and 2d10 poison damage. DC 15 Constitution save or poisoned for 1 hour (disadvantage on ability checks). A DC {dc} Wisdom (Medicine) check or lesser restoration ends it.',
    feedbackCleansed: '{hacker} is no longer poisoned.',
    feedbackStill: '{hacker} is still poisoned.',
    shockgrid: 'TRAP: {name} springs. DC {dc} Dexterity save or {damage} damage ({dice}), half on a success.',
    lockout: 'JAMMED: {name} seizes. Nothing more can be picked until the jam is cleared.',
    lockoutBypassed: 'The jam is cleared ({check}).',
    lockoutHeld: 'The lock stays jammed.',
    lockoutCleared: 'The jam is cleared.',
    purgeWarning: 'ACID: {name} cracks a vial over the contents. They are ruined in {time}. One grab to save something.',
    purgeCopy: 'You snatch: {files}.',
    purgeCopyFail: 'You fumble the grab.',
    purgeExecuted: 'The acid ruins {count} item(s). {copied} item(s) you grabbed survive.',
    purgeCancelled: 'The acid vial is stopped.',
    dataRestored: 'The ruined contents are restored.',
    traceStart: 'FOOTSTEPS: {name}. A patrol will be here in {time}.',
    traceGain: 'You keep quiet and the patrol slows. {time} left.',
    traceSlip: 'A noise carries; the patrol hurries. {time} left.',
    traceHold: 'The patrol keeps coming. {time} left.',
    traceTick: 'Patrol: {time} left.',
    traceStopped: 'The patrol turns away.',
    traceLocated: 'THE PATROL ARRIVES and finds you at the lock.',
    traceLockout: 'THE PATROL ARRIVES. You have to slip away and come back later.',
    disconnect: '{hacker} steps back from the lock. The patrol is no longer a worry, but {hacker} must wait before trying again.',
    fakeShellGm: 'False set: {name} only feels set, because of {shell}.',
    decoySpotted: 'FALSE SET: {name} only felt set. It is still locked.',
    decoyMissed: 'You check {name} and it feels fine.',
    threatHostile: 'GUARDIAN: {name} stirs (HP {integrity}, AC/DC {dc}).',
    threatHit: '{name} strikes {hacker}: {damage} pick(s) ruined ({cp}/{maxCp} left).',
    threatMiss: 'You hit {name}: HP {integrity}/{max}.',
    threatDeleted: '{name} is destroyed.',
    threatEvaded: '{hacker} keeps clear of {name}.',
    threatProcess: '{hacker} straightens {amount} pick(s) ({cp}/{maxCp}).',
    threatHelp: '{hacker} distracts {name}: the next attack has advantage.',
    cpZero: '{hacker} has no usable picks left.',
    diveCrashBasic: '{hacker} needs new thieves\' tools before trying again. No more attempts for {wait}.',
    diveCrashShallow: 'The Mage Hand is batted away and vanishes. {hacker} can recast it in {wait}.',
    diveCrashDeep: '{hacker}\'s improvised tools are useless. No more attempts for {wait}.',
    deepDiveDamage: '{hacker} makes a DC 15 Dexterity save or takes {damage} slashing damage from the mechanism.',
    reconnect: '{hacker} returns to the lock.',
    controlUsed: '{hacker} works {name}: {effect}',
    reveal: 'Inspect: {count} hidden part(s) found.',
    diagnose: 'You feel every pin: all DCs are now visible.',
    searchFound: 'Detect Magic "{term}": you sense {names}.',
    searchNothing: 'Detect Magic "{term}": nothing.',
    newRound: '— Round {round} —',
    triggeredByGm: 'GM sprang {name}.',
    secretSuccess: 'CLICK: {name} sets.',
    secretFailure: '{name} won\'t give.',
  },
  modifiers(enc) {
    const rush = modChoice(enc, 'modRushing');
    return [
      { id: 'help', label: 'An ally helps (Help action)', dc: 0, mode: 'advantage' },
      { id: 'xgte', label: "Proficient in Sleight of Hand too (Xanathar's option)", dc: 0, mode: 'advantage' },
      { id: 'improvised', label: "No thieves' tools (improvised)", dc: 0, mode: 'disadvantage' },
      { id: 'dark', label: "Can't see the lock (darkness, blinded)", dc: 0, mode: 'disadvantage' },
      { id: 'mage-hand', label: 'Working it with Mage Hand at range', dc: 0, mode: 'disadvantage', help: 'Homebrew; Arcane Trickster Mage Hand Legerdemain ignores this.' },
      { id: 'rushing', label: 'Rushing (in combat)', dc: rush === 'dc' ? 5 : 0, mode: rush === 'roll' ? 'disadvantage' : null },
      { id: 'feedback', label: 'Poisoned', dc: 0, mode: 'disadvantage' },
      ...(hasCondition(enc, 'rusted') ? [{ id: 'rusted', label: 'Rusted lock', dc: 0, mode: 'disadvantage' as const }] : []),
      ...(hasCondition(enc, 'oiled') ? [{ id: 'oiled', label: 'Oiled lock', dc: 0, mode: 'advantage' as const }] : []),
    ];
  },
  defaultTrigger: {
    alarm: 'fail',
    feedback: 'fail5',
    shockgrid: 'fail5',
    lockout: 'threshold',
    wipe: 'threshold',
    trace: 'start',
    threat: 'fail',
    'fake-shell': 'manual',
  },
  tierDc: (tier) => tierDef(dnd5eLocks, tier).dc,
  overkillThreshold: (tier) => tierDef(dnd5eLocks, tier).rootThreshold,
  threatStats: (tier) => ({
    integrity: Math.ceil(1 + tier / 2),
    dc: 10 + 2 * tier,
    damageDice: 1,
  }),
  shockgridDice: (tier) => TRAP_SEVERITY[severityForTier(tier)].d10[0],
  trapDamage(tier, encounter) {
    const sev = TRAP_SEVERITY[severityForTier(tier)];
    const level = getSetting<number>(dnd5eLocks, encounter, 'partyLevel');
    return { count: sev.d10[levelBand(level)], die: 10, saveDc: sev.saveDc };
  },
  /** Picks carried when pick breakage is on. Homebrew: a set of thieves' tools holds 5; the GM can change it per picker. */
  maxCp: () => 5,
  connections: {
    basic: { label: "Thieves' tools, by hand", crash: "Out of picks: new thieves' tools needed." },
    shallow: { label: 'Mage Hand at range', crash: 'The hand vanishes; recast it to continue.' },
    deep: { label: 'Improvised tools', crash: 'Tools useless; optional slashing damage.' },
  },
  nodeDc(node, { encounter, session }) {
    if (node.customDc != null) return wardDc(node, session, node.customDc + arcaneLockBonus(node, encounter, session));
    let dc = tierDef(dnd5eLocks, node.tier).dc;
    if (node.type === 'firewall') dc += getSetting<number>(dnd5eLocks, encounter, 'firewallBonus');
    return wardDc(node, session, dc + arcaneLockBonus(node, encounter, session));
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

function arcaneLockBonus(
  node: Parameters<Ruleset['nodeDc']>[0],
  encounter: Parameters<Ruleset['nodeDc']>[1]['encounter'],
  session: Parameters<Ruleset['nodeDc']>[1]['session'],
): number {
  // Arcane Lock makes the lock harder to pick or force. Traps, patrols and guardians are not part of the lock.
  if (node.type === 'security' || NODE_CATEGORY[node.type] === 'countermeasure') return 0;
  const active = session ? daemonActive(encounter, session) : encounter.nodes.some((n) => n.type === 'security');
  return active ? getSetting<number>(dnd5eLocks, encounter, 'securityBonus') : 0;
}

export const abilityName = (abbr: string) => ABILITY[abbr] ?? abbr;
