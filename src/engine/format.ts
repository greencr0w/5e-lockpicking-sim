import { ENCOUNTER_FORMAT_VERSION, validateGraph } from './encounter';
import { readPuzzle } from './puzzle';
import { COMPLICATIONS } from './complications';
import { readWard } from './arcana';
import { CONTROL_EFFECT_KINDS, NODE_TYPES, TRAP_TRIGGERS, isCountermeasure } from './types';
import type { ControlEffect, Encounter, KeyDef, NetNode, NodeType, Objective, Reward, TrapTrigger } from './types';

export const EXPORT_KIND_ENCOUNTER = 'eghs-encounter';
export const EXPORT_KIND_LIBRARY = 'eghs-library';

export interface EncounterFile {
  kind: typeof EXPORT_KIND_ENCOUNTER;
  formatVersion: number;
  exportedAt: string;
  app: string;
  encounter: Encounter;
}

export interface LibraryFile {
  kind: typeof EXPORT_KIND_LIBRARY;
  formatVersion: number;
  exportedAt: string;
  app: string;
  encounters: Encounter[];
}

export const APP_ID = 'eg-hacking-sim';

export function exportEncounter(enc: Encounter, now = new Date()): string {
  const file: EncounterFile = {
    kind: EXPORT_KIND_ENCOUNTER,
    formatVersion: ENCOUNTER_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    app: APP_ID,
    encounter: enc,
  };
  return JSON.stringify(file, null, 2);
}

export function exportLibrary(encs: Encounter[], now = new Date()): string {
  const file: LibraryFile = {
    kind: EXPORT_KIND_LIBRARY,
    formatVersion: ENCOUNTER_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    app: APP_ID,
    encounters: encs,
  };
  return JSON.stringify(file, null, 2);
}

export class ImportError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, field: string): string => {
  if (typeof v !== 'string') throw new ImportError(`${field} should be text`);
  return v;
};
const num = (v: unknown, field: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ImportError(`${field} should be a number`);
  return v;
};
const bool = (v: unknown, field: string, fallback: boolean): boolean => {
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') throw new ImportError(`${field} should be true or false`);
  return v;
};

function readTrigger(v: unknown, at: string): TrapTrigger | null {
  if (v == null) return null;
  if (typeof v !== 'string' || !(TRAP_TRIGGERS as string[]).includes(v)) throw new ImportError(`${at} has an unknown trigger`);
  return v as TrapTrigger;
}

function readRewards(v: unknown): Reward[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .slice(0, 20)
    .map((r) => ({
      kind: (['loot', 'lore', 'intel', 'note'].includes(r.kind as string) ? r.kind : 'note') as Reward['kind'],
      ...(typeof r.title === 'string' && r.title ? { title: r.title.slice(0, 120) } : {}),
      text: typeof r.text === 'string' ? r.text.slice(0, 4000) : '',
    }))
    .filter((r) => r.title || r.text);
}

function readObjectives(v: unknown): Objective[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .slice(0, 50)
    .filter((o) => typeof o.id === 'string' && ['root', 'open', 'control', 'gm', 'quiet', 'untouched', 'relocked'].includes(o.kind as string))
    .map((o) => {
      const rewards = readRewards(o.rewards);
      return {
        id: o.id as string,
        kind: o.kind as Objective['kind'],
        ...(typeof o.nodeId === 'string' ? { nodeId: o.nodeId } : {}),
        ...(typeof o.label === 'string' && o.label ? { label: o.label.slice(0, 120) } : {}),
        ...(o.hidden === true ? { hidden: true } : {}),
        ...(rewards.length ? { rewards } : {}),
      };
    });
}

function readNode(raw: unknown, i: number): NetNode {
  if (!isObj(raw)) throw new ImportError(`Node ${i + 1} is not an object`);
  const at = `Node ${i + 1}`;
  const type = str(raw.type, `${at} type`);
  if (!(NODE_TYPES as readonly string[]).includes(type)) throw new ImportError(`${at} has unknown type "${type}"`);
  const pos = isObj(raw.position) ? raw.position : { x: 0, y: 0 };
  return {
    id: str(raw.id, `${at} id`),
    type: type as NodeType,
    name: typeof raw.name === 'string' ? raw.name : type,
    tier: num(raw.tier ?? 0, `${at} tier`),
    customDc: raw.customDc == null ? null : num(raw.customDc, `${at} customDc`),
    skill: raw.skill == null ? null : str(raw.skill, `${at} skill`),
    content: typeof raw.content === 'string' ? raw.content : '',
    password: raw.password == null ? null : str(raw.password, `${at} password`),
    locked: bool(raw.locked, `${at} locked`, type !== 'entry'),
    visibleAtStart: bool(raw.visibleAtStart, `${at} visibleAtStart`, type === 'entry'),
    hidden: bool(raw.hidden, `${at} hidden`, false),
    armed: bool(raw.armed, `${at} armed`, isCountermeasure(type as NodeType)),
    guards: Array.isArray(raw.guards) ? raw.guards.map((g, j) => str(g, `${at} guard ${j + 1}`)) : [],
    trigger: readTrigger(raw.trigger, at),
    variant: raw.variant == null ? null : str(raw.variant, `${at} variant`),
    membersOnly: bool(raw.membersOnly, `${at} membersOnly`, false),
    ...(Array.isArray(raw.requires) ? { requires: raw.requires.map((g, j) => str(g, `${at} requires ${j + 1}`)) } : {}),
    ...(raw.magical === true ? { magical: true } : {}),
    ...(readPuzzle(raw.puzzle) ? { puzzle: readPuzzle(raw.puzzle) } : {}),
    ...(readWard(raw.ward) ? { ward: readWard(raw.ward) } : {}),
    ...readLockExtras(raw),
    ...(Array.isArray(raw.extraParentIds) && raw.extraParentIds.length
      ? { extraParentIds: raw.extraParentIds.map((g, j) => str(g, `${at} route ${j + 2}`)) }
      : {}),
    ...(Array.isArray(raw.hiddenRoutes) && raw.hiddenRoutes.length ? { hiddenRoutes: raw.hiddenRoutes.map((g, j) => str(g, `${at} secret route ${j + 1}`)) } : {}),
    ...(Array.isArray(raw.freeFrom) && raw.freeFrom.length ? { freeFrom: raw.freeFrom.map((g, j) => str(g, `${at} latch ${j + 1}`)) } : {}),
    ...(typeof raw.requiresCount === 'number' && raw.requiresCount >= 1 ? { requiresCount: Math.floor(raw.requiresCount) } : {}),
    ...(raw.partner === true ? { partner: true } : {}),
    ...(raw.lockoutScope === 'section' ? { lockoutScope: 'section' as const } : {}),
    ...readEffects(raw.effects, at),
    position: { x: num(pos.x ?? 0, `${at} x`), y: num(pos.y ?? 0, `${at} y`) },
    parentId: raw.parentId == null ? null : str(raw.parentId, `${at} parentId`),
  };
}

function readEffects(raw: unknown, at: string): { effects?: ControlEffect[] } {
  if (!Array.isArray(raw)) return {};
  const list: ControlEffect[] = [];
  raw.forEach((e, j) => {
    if (!isObj(e)) throw new ImportError(`${at} effect ${j + 1} is not an object`);
    const kind = str(e.kind, `${at} effect ${j + 1} kind`);
    if (!(CONTROL_EFFECT_KINDS as readonly string[]).includes(kind)) throw new ImportError(`${at} effect ${j + 1} has unknown kind "${kind}"`);
    list.push({ kind: kind as ControlEffect['kind'], nodeId: str(e.nodeId, `${at} effect ${j + 1} part`) });
  });
  return list.length ? { effects: list } : {};
}

const TRAITS: Record<'maker' | 'condition' | 'curse', string[]> = {
  maker: ['none', 'dwarven', 'elven', 'gnomish', 'guild'],
  condition: ['sound', 'rusted', 'oiled', 'frozen', 'flooded'],
  curse: ['none', 'mimic', 'soulbound', 'spiteful'],
};

/** Lock games: a part's own traits, search DC, object stats, timer length and the contents a vial ruins. */
function readLockExtras(raw: Record<string, unknown>): Partial<NetNode> {
  const out: Partial<NetNode> = {};
  const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : undefined);
  for (const k of ['maker', 'condition', 'curse'] as const) if (typeof raw[k] === 'string' && TRAITS[k].includes(raw[k] as string)) out[k] = raw[k] as string;
  const sdc = int(raw.searchDc, 1, 40);
  if (sdc !== undefined) out.searchDc = sdc;
  const rounds = int(raw.rounds, 1, 600);
  if (rounds !== undefined) out.rounds = rounds;
  if (Array.isArray(raw.ruins)) out.ruins = raw.ruins.filter((x): x is string => typeof x === 'string').slice(0, 50);
  if (isObj(raw.object)) {
    const ac = int(raw.object.ac, 1, 40);
    const hp = int(raw.object.hp, 1, 999);
    if (ac !== undefined && hp !== undefined) {
      const th = int(raw.object.threshold, 1, 100);
      out.object = { ac, hp, ...(th ? { threshold: th } : {}), ...(raw.object.fragile === true ? { fragile: true } : {}) };
    }
  }
  return out;
}

/** Lock games: keys. Each must fit at least one part that exists. */
function readKeys(v: unknown, nodeIds: Set<string>): KeyDef[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .slice(0, 50)
    .filter((k) => typeof k.id === 'string' && k.id)
    .map((k) => ({
      id: k.id as string,
      name: typeof k.name === 'string' && k.name ? k.name.slice(0, 80) : 'Key',
      fits: Array.isArray(k.fits) ? k.fits.filter((id): id is string => typeof id === 'string' && nodeIds.has(id)) : [],
      ...(typeof k.foundIn === 'string' && nodeIds.has(k.foundIn) ? { foundIn: k.foundIn } : {}),
      ...(k.held === true ? { held: true } : {}),
      ...(typeof k.note === 'string' && k.note ? { note: k.note.slice(0, 500) } : {}),
    }));
}

/** Upgrades an older encounter object to the current format. Add a step per version. */
export function migrateEncounter(raw: Record<string, unknown>): Record<string, unknown> {
  const v = typeof raw.formatVersion === 'number' ? raw.formatVersion : 1;
  if (v > ENCOUNTER_FORMAT_VERSION) {
    throw new ImportError(`This file is from a newer version of the app (format ${v}). Update the app to open it.`);
  }
  const out = { ...raw };
  // v1 is the first format; future migrations go here, e.g. if (v < 2) { ... }
  out.formatVersion = ENCOUNTER_FORMAT_VERSION;
  return out;
}

/** Timing bar, heist planning, complications deck and tells: all optional, all off unless set. Same layout as Genesis Terminal. */
function readExtras(m: Record<string, unknown>): Partial<Encounter> {
  const out: Partial<Encounter> = {};
  const int = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : dflt);
  if (m.timingBar === true) out.timingBar = true;
  if (m.tells === true) out.tells = true;
  if (isObj(m.planning) && int(m.planning.rolls, 0, 10, 0) > 0) out.planning = { rolls: int(m.planning.rolls, 1, 10, 3), dc: int(m.planning.dc, 1, 40, 12) };
  if (isObj(m.complications)) {
    const ids = new Set(COMPLICATIONS.map((c) => c.id));
    const cards = Array.isArray(m.complications.cards) ? m.complications.cards.filter((c): c is string => typeof c === 'string' && ids.has(c)) : [];
    out.complications = { every: int(m.complications.every, 0, 20, 0), ...(cards.length ? { cards: [...new Set(cards)] } : {}) };
  }
  return out;
}

export function readEncounter(raw: unknown): Encounter {
  if (!isObj(raw)) throw new ImportError('Encounter is not an object');
  const m = migrateEncounter(raw);
  if (!Array.isArray(m.nodes)) throw new ImportError('Encounter has no node list');
  if (!isObj(m.ruleset)) throw new ImportError('Encounter has no ruleset');
  const now = new Date().toISOString();
  const settings: Encounter['settings'] = {};
  if (isObj(m.settings)) {
    for (const [k, v] of Object.entries(m.settings)) {
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') settings[k] = v;
    }
  }
  const enc: Encounter = {
    formatVersion: ENCOUNTER_FORMAT_VERSION,
    id: str(m.id, 'Encounter id'),
    name: typeof m.name === 'string' ? m.name : 'Imported network',
    ruleset: { id: str(m.ruleset.id, 'Ruleset id'), version: num(m.ruleset.version, 'Ruleset version') },
    nodes: m.nodes.map(readNode),
    settings,
    failureThreshold: num(m.failureThreshold ?? 3, 'Failure threshold'),
    showDcsToPlayers: bool(m.showDcsToPlayers, 'showDcsToPlayers', false),
    ...(typeof m.loot === 'string' && m.loot ? { loot: m.loot.slice(0, 4000) } : {}),
    ...(readObjectives(m.objectives).length ? { objectives: readObjectives(m.objectives).filter((o) => !o.nodeId || (m.nodes as { id?: unknown }[]).some((n) => isObj(n) && n.id === o.nodeId)) } : {}),
    ...(m.objectiveMode === 'any' ? { objectiveMode: 'any' as const } : {}),
    ...readExtras(m),
    ...(m.tutorial === true ? { tutorial: true } : {}),
    ...(m.resecure === true ? { resecure: true } : {}),
    ...(() => {
      const ids = new Set((m.nodes as unknown[]).filter(isObj).map((n) => n.id).filter((id): id is string => typeof id === 'string'));
      const keys = readKeys(m.keys, ids);
      return keys.length ? { keys } : {};
    })(),
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : now,
    updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : now,
  };
  const problems = validateGraph(enc);
  if (problems.length) throw new ImportError(`"${enc.name}" is not a valid network: ${problems.join('; ')}`);
  return enc;
}

/** Parses an exported file (single encounter or library). Throws ImportError with a readable message. */
export function importFile(text: string): Encounter[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('The file is not valid JSON');
  }
  if (!isObj(data)) throw new ImportError('The file is not an encounter export');
  if (data.kind === EXPORT_KIND_ENCOUNTER) return [readEncounter(data.encounter)];
  if (data.kind === EXPORT_KIND_LIBRARY) {
    if (!Array.isArray(data.encounters)) throw new ImportError('The library file has no encounters');
    return data.encounters.map(readEncounter);
  }
  // A bare encounter object is accepted too.
  if (Array.isArray(data.nodes)) return [readEncounter(data)];
  throw new ImportError('The file is not an encounter export');
}
