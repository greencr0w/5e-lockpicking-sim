import { puzzleProblems } from './puzzle';
import type { Ruleset } from './ruleset';
import { isCountermeasure } from './types';
import type { Encounter, NetNode, NodeType, Position } from './types';

export const ENCOUNTER_FORMAT_VERSION = 1;

export function newId(prefix = 'n'): string {
  const raw =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${raw.replace(/-/g, '').slice(0, 12)}`;
}

export const DEFAULT_NAMES: Record<NodeType, string> = {
  entry: 'Entry',
  directory: 'Directory',
  data: 'Data file',
  firewall: 'Firewall',
  root: 'Root',
  control: 'Control',
  security: 'Security Daemon',
  threat: 'Threat',
  skill: 'Skill lock',
  alarm: 'Alarm',
  feedback: 'Feedback',
  shockgrid: 'Shockgrid',
  lockout: 'Lockout',
  wipe: 'Purge Protocol',
  'fake-shell': 'Fake Shell',
  reveal: 'Reveal',
  diagnose: 'Diagnose',
  trace: 'Trace',
  search: 'Search',
};

const DEFAULT_VARIANT: Partial<Record<NodeType, string>> = {
  control: 'generic',
  alarm: 'siren',
  trace: 'located',
};

export function makeNode(type: NodeType, partial: Partial<NetNode> = {}): NetNode {
  return {
    id: newId('n'),
    type,
    name: DEFAULT_NAMES[type] ?? type,
    tier: 0,
    customDc: null,
    skill: null,
    content: '',
    password: null,
    locked: type !== 'entry',
    visibleAtStart: type === 'entry',
    // Countermeasures start concealed, as in the original simulator.
    hidden: isCountermeasure(type),
    armed: isCountermeasure(type),
    guards: [],
    trigger: null,
    variant: DEFAULT_VARIANT[type] ?? null,
    membersOnly: false,
    position: { x: 0, y: 0 },
    parentId: null,
    ...partial,
  };
}

/** A new encounter with a single Entry node. */
export function createEncounter(ruleset: Ruleset, name = 'New network', now = new Date()): Encounter {
  const entry = makeNode('entry', { name: 'Entry', position: { x: 0, y: 0 } });
  const ts = now.toISOString();
  return {
    formatVersion: ENCOUNTER_FORMAT_VERSION,
    id: newId('enc'),
    name,
    ruleset: { id: ruleset.id, version: ruleset.version },
    nodes: [entry],
    settings: {},
    failureThreshold: ruleset.defaultFailureThreshold,
    showDcsToPlayers: false,
    createdAt: ts,
    updatedAt: ts,
  };
}

export function getNode(enc: Encounter, id: string): NetNode | undefined {
  return enc.nodes.find((n) => n.id === id);
}

export function entryNode(enc: Encounter): NetNode {
  const e = enc.nodes.find((n) => n.type === 'entry');
  if (!e) throw new Error('Encounter has no entry node');
  return e;
}

/** Every parent of a node: the main one first, then any extra routes in. Same as Genesis Terminal. */
export function parentsOf(node: NetNode | undefined): string[] {
  if (!node?.parentId) return [];
  const extra = (node.extraParentIds ?? []).filter((p) => p !== node.parentId);
  return [node.parentId, ...new Set(extra)];
}

/** Key for one route, as kept in Session.routesFound. */
export const routeKey = (parentId: string, childId: string) => `${parentId}>${childId}`;

/** A secret way in: an extra route marked hidden. The main parent is never secret. */
export function isSecretRoute(node: NetNode, parentId: string): boolean {
  return parentId !== node.parentId && !!node.hiddenRoutes?.includes(parentId);
}

/** Parts that hang off this one, by their main parent or an extra route. */
export function childrenOf(enc: Encounter, id: string): NetNode[] {
  return enc.nodes.filter((n) => n.parentId === id || !!n.extraParentIds?.includes(id));
}

/** True if `ancestorId` is `id` or above it on any route. */
export function isAncestor(enc: Encounter, ancestorId: string, id: string): boolean {
  const stack = [id];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === ancestorId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...parentsOf(getNode(enc, cur)));
  }
  return false;
}

function touch(enc: Encounter, nodes: NetNode[]): Encounter {
  return { ...enc, nodes, updatedAt: new Date().toISOString() };
}

/** Adds a node. Without a parent it hangs off Entry. */
export function addNode(enc: Encounter, type: NodeType, partial: Partial<NetNode> = {}): { encounter: Encounter; node: NetNode } {
  if (type === 'entry' && enc.nodes.some((n) => n.type === 'entry')) {
    throw new Error('An encounter can only have one entry node');
  }
  const parentId = partial.parentId ?? (type === 'entry' ? null : entryNode(enc).id);
  const parent = parentId ? getNode(enc, parentId) : undefined;
  const position: Position = partial.position ?? freeSpot(enc, parent?.position ?? { x: 0, y: 0 });
  const node = makeNode(type, { tier: parent?.tier ?? 0, ...partial, parentId, position });
  return { encounter: touch(enc, [...enc.nodes, node]), node };
}

const SLOT_W = 170;
const SLOT_H = 140;

/** First spot below the parent that no other node is using, working outwards. */
export function freeSpot(enc: Encounter, near: Position): Position {
  const y = near.y + SLOT_H;
  const taken = (x: number, yy: number) =>
    enc.nodes.some((n) => Math.abs(n.position.x - x) < SLOT_W - 10 && Math.abs(n.position.y - yy) < SLOT_H - 30);
  for (let row = 0; row < 20; row++) {
    for (let i = 0; i < 12; i++) {
      const offset = i === 0 ? 0 : Math.ceil(i / 2) * SLOT_W * (i % 2 ? 1 : -1);
      const p = { x: near.x + offset, y: y + row * SLOT_H };
      if (!taken(p.x, p.y)) return p;
    }
  }
  return { x: near.x, y };
}

export type NodePatch = Partial<Omit<NetNode, 'id' | 'parentId' | 'extraParentIds'>>;

export function updateNode(enc: Encounter, id: string, patch: NodePatch): Encounter {
  if (!getNode(enc, id)) throw new Error(`No node ${id}`);
  if (patch.type === 'entry' && getNode(enc, id)?.type !== 'entry') {
    throw new Error('Cannot turn a node into a second entry');
  }
  if (patch.tier !== undefined && (!Number.isInteger(patch.tier) || patch.tier < 0 || patch.tier > 10)) {
    throw new Error('Tier must be a whole number from 0 to 10');
  }
  return touch(
    enc,
    enc.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
  );
}

function withParents(n: NetNode, parents: string[]): NetNode {
  const { extraParentIds: _old, hiddenRoutes: oldHidden, freeFrom: oldFree, ...rest } = n;
  const [main = null, ...extra] = parents;
  const hidden = (oldHidden ?? []).filter((p) => extra.includes(p));
  const free = (oldFree ?? []).filter((p) => parents.includes(p));
  return {
    ...rest,
    parentId: main,
    ...(extra.length ? { extraParentIds: extra } : {}),
    ...(hidden.length ? { hiddenRoutes: hidden } : {}),
    ...(free.length ? { freeFrom: free } : {}),
  };
}

/** Marks an extra route as a secret way in (or not). The main parent can't be secret. */
export function setRouteSecret(enc: Encounter, id: string, parentId: string, secret: boolean): Encounter {
  const node = getNode(enc, id);
  if (!node) throw new Error(`No node ${id}`);
  if (!parentsOf(node).slice(1).includes(parentId)) throw new Error('Only an extra route in can be secret');
  const cur = (node.hiddenRoutes ?? []).filter((p) => p !== parentId);
  const next = secret ? [...cur, parentId] : cur;
  return touch(
    enc,
    enc.nodes.map((n) => {
      if (n.id !== id) return n;
      const { hiddenRoutes: _h, ...rest } = n;
      return next.length ? { ...rest, hiddenRoutes: next } : rest;
    }),
  );
}

/** Lock games: a one-way latch. From this route the part opens freely; from the others it must be picked. */
export function setRouteFree(enc: Encounter, id: string, parentId: string, free: boolean): Encounter {
  const node = getNode(enc, id);
  if (!node) throw new Error(`No node ${id}`);
  if (!parentsOf(node).includes(parentId)) throw new Error('No such route in');
  const cur = (node.freeFrom ?? []).filter((p) => p !== parentId);
  const next = free ? [...cur, parentId] : cur;
  return touch(
    enc,
    enc.nodes.map((n) => {
      if (n.id !== id) return n;
      const { freeFrom: _f, ...rest } = n;
      return next.length ? { ...rest, freeFrom: next } : rest;
    }),
  );
}

function checkLink(enc: Encounter, id: string, parentId: string): NetNode {
  const node = getNode(enc, id);
  if (!node) throw new Error(`No node ${id}`);
  if (node.type === 'entry') throw new Error('Entry has no parent');
  if (!getNode(enc, parentId)) throw new Error(`No node ${parentId}`);
  if (isAncestor(enc, id, parentId)) throw new Error('That link would make a loop');
  return node;
}

/** Sets a node's main parent. Its extra routes stay. Refuses loops and re-parenting Entry. */
export function setParent(enc: Encounter, id: string, parentId: string): Encounter {
  const node = checkLink(enc, id, parentId);
  const extra = parentsOf(node).slice(1).filter((p) => p !== parentId);
  return touch(
    enc,
    enc.nodes.map((n) => (n.id === id ? withParents(n, [parentId, ...extra]) : n)),
  );
}

/** Adds another route into a node: it also hangs off `parentId`. */
export function addRoute(enc: Encounter, id: string, parentId: string): Encounter {
  const node = checkLink(enc, id, parentId);
  const parents = parentsOf(node);
  if (parents.includes(parentId)) throw new Error('That route is already there');
  return touch(
    enc,
    enc.nodes.map((n) => (n.id === id ? withParents(n, [...parents, parentId]) : n)),
  );
}

/** Removes one route into a node. If it was the main parent, the next route becomes main. Refuses the last route. */
export function removeRoute(enc: Encounter, id: string, parentId: string): Encounter {
  const node = getNode(enc, id);
  if (!node) throw new Error(`No node ${id}`);
  const parents = parentsOf(node);
  if (!parents.includes(parentId)) return enc;
  if (parents.length === 1) throw new Error('A node needs at least one route in');
  return touch(
    enc,
    enc.nodes.map((n) => (n.id === id ? withParents(n, parents.filter((p) => p !== parentId)) : n)),
  );
}

/** Makes one of a node's routes its main parent. */
export function makeMainRoute(enc: Encounter, id: string, parentId: string): Encounter {
  const node = getNode(enc, id);
  if (!node) throw new Error(`No node ${id}`);
  const parents = parentsOf(node);
  if (!parents.includes(parentId) || parents[0] === parentId) return enc;
  return touch(
    enc,
    enc.nodes.map((n) => (n.id === id ? withParents(n, [parentId, ...parents.filter((p) => p !== parentId)]) : n)),
  );
}

/** Deletes a node. Its children move to Entry. Entry cannot be deleted. */
export function deleteNode(enc: Encounter, id: string): Encounter {
  const node = getNode(enc, id);
  if (!node) return enc;
  if (node.type === 'entry') throw new Error('Entry cannot be deleted');
  const entryId = entryNode(enc).id;
  const objectives = enc.objectives?.filter((o) => o.nodeId !== id);
  // Keys stop fitting a part that is gone, and are no longer found in it.
  const keys = enc.keys?.map((k) => ({ ...k, fits: k.fits.filter((f) => f !== id), ...(k.foundIn === id ? { foundIn: null } : {}) }));
  return touch(
    { ...enc, ...(objectives ? { objectives } : {}), ...(keys ? { keys } : {}) },
    enc.nodes
      .filter((n) => n.id !== id)
      .map((n) => {
        const parents = parentsOf(n);
        const left = parents.filter((p) => p !== id);
        // A part keeps its other routes; one left with none hangs off the lock face.
        const next = parents.length && !left.length ? [entryId] : left;
        const out: NetNode = { ...withParents(n, next), guards: n.guards.filter((g) => g !== id) };
        if (n.requires) out.requires = n.requires.filter((g) => g !== id);
        if (n.ruins) out.ruins = n.ruins.filter((g) => g !== id);
        if (n.effects) out.effects = n.effects.filter((e) => e.nodeId !== id);
        return out;
      }),
  );
}

export function moveNode(enc: Encounter, id: string, position: Position): Encounter {
  return {
    ...enc,
    nodes: enc.nodes.map((n) => (n.id === id ? { ...n, position } : n)),
    updatedAt: new Date().toISOString(),
  };
}

/** Problems that make an encounter unplayable. Empty means valid. */
export function validateGraph(enc: Encounter, ruleset?: Ruleset): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const n of enc.nodes) {
    if (ids.has(n.id)) problems.push(`Duplicate node id ${n.id}`);
    ids.add(n.id);
  }
  const entries = enc.nodes.filter((n) => n.type === 'entry');
  if (entries.length !== 1) problems.push(`Needs exactly one entry node (found ${entries.length})`);
  for (const n of enc.nodes) {
    if (n.type === 'entry') {
      if (n.parentId !== null) problems.push(`Entry "${n.name}" must not have a parent`);
      continue;
    }
    if (n.parentId === null) problems.push(`"${n.name}" has no parent`);
    else if (parentsOf(n).some((p) => !ids.has(p))) problems.push(`"${n.name}" has a missing parent`);
    else if (parentsOf(n).includes(n.id) || parentsOf(n).some((p) => isAncestor(enc, n.id, p))) problems.push(`"${n.name}" is in a loop`);
    else if (entries[0] && !isAncestor(enc, entries[0].id, n.id)) problems.push(`"${n.name}" is not connected to Entry`);
    if (!Number.isInteger(n.tier) || n.tier < 0 || n.tier > 10) problems.push(`"${n.name}" has tier ${n.tier}; use 0 to 10`);
    for (const g of n.guards) if (!ids.has(g)) problems.push(`"${n.name}" guards a missing node`);
    for (const g of n.requires ?? []) {
      if (!ids.has(g)) problems.push(`"${n.name}" requires a missing node`);
      else if (g === n.id) problems.push(`"${n.name}" needs itself open`);
    }
    for (const e of n.effects ?? []) if (!ids.has(e.nodeId)) problems.push(`"${n.name}" has an effect on a missing part`);
    if (n.puzzle) for (const p of puzzleProblems(n.puzzle)) problems.push(`"${n.name}" puzzle: ${p}`);
    if (ruleset && !ruleset.nodeTypes.includes(n.type)) {
      problems.push(`"${n.name}" is a ${n.type} node, which ${ruleset.name} does not support yet`);
    }
  }
  return problems;
}
