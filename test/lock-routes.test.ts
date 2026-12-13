import { describe, expect, it } from 'vitest';
import { addNode, addRoute, applyAction, buildView, createEncounter, deleteNode, nodeState, readEncounter, removeRoute, seededRng, setRouteFree, setRouteSecret, startSession, validateGraph } from '../src/engine';
import type { Action, Encounter, NetNode, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const T = (n: number) => ({ total: n, mode: 'normal' as const, actor: 'h1' });
const run = (enc: Encounter, s: Session, a: Action) => applyAction(enc, s, rs, a, { role: 'gm', actor: 'h1', rng: seededRng(3), now: 0 });

/** Door: face -> lock pin -> bolt -> room. Hinges: face -> hinge pins, also a route into the room. */
function door(extra: (add: (key: string, type: NetNode['type'], p: Partial<NetNode>) => void, ids: Record<string, string>) => void = () => {}) {
  let enc = createEncounter(rs, 'Door');
  const ids: Record<string, string> = { face: enc.nodes[0]!.id };
  const add = (key: string, type: NetNode['type'], p: Partial<NetNode>) => {
    const r = addNode(enc, type, { name: key, ...p });
    enc = r.encounter;
    ids[key] = r.node.id;
  };
  add('pin', 'directory', { tier: 3 });
  add('bolt', 'root', { tier: 3, parentId: ids.pin });
  add('room', 'directory', { tier: 0, parentId: ids.bolt, locked: false });
  add('hinges', 'directory', { tier: 1 });
  enc = addRoute(enc, ids.room!, ids.hinges!);
  extra(add, ids);
  return { enc: (fn: (e: Encounter) => Encounter = (e) => e) => fn(enc), ids };
}

describe('two ways in', () => {
  it('a part is reachable once any one route is open', () => {
    const { enc: mk, ids } = door((add, ids) => add('chest', 'directory', { tier: 1, parentId: ids.room }));
    const enc = mk();
    let s = startSession(enc, rs);
    expect(nodeState(s, ids.chest!).discovered).toBe(false);
    s = run(enc, s, { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    expect(nodeState(s, ids.chest!).discovered).toBe(true);
    s = run(enc, s, { type: 'hack', nodeId: ids.chest!, check: T(11) });
    expect(nodeState(s, ids.chest!).unlocked).toBe(true);
    expect(s.root).toBe(false);
  });

  it('a secret way in only counts once a search of its start finds it', () => {
    const { enc: mk, ids } = door();
    const enc = mk((e) => setRouteSecret(e, ids.room!, ids.hinges!, true));
    let s = run(enc, startSession(enc, rs), { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    expect(nodeState(s, ids.room!).discovered).toBe(false);
    expect(buildView(enc, s, rs).nodes.find((n) => n.id === ids.room)).toBeUndefined();
    s = run(enc, s, { type: 'searchTraps', nodeId: ids.hinges!, check: T(15) });
    expect(s.routesFound).toEqual([`${ids.hinges}>${ids.room}`]);
    expect(nodeState(s, ids.room!).discovered).toBe(true);
  });

  it('deleting one route keeps the other; validation catches loops', () => {
    const { enc: mk, ids } = door();
    const enc = mk();
    expect(deleteNode(enc, ids.hinges!).nodes.find((n) => n.id === ids.room)!.extraParentIds).toBeUndefined();
    expect(() => removeRoute(removeRoute(enc, ids.room!, ids.hinges!), ids.room!, ids.bolt!)).toThrow(/at least one/);
    expect(validateGraph(enc)).toEqual([]);
  });

  it('a one-way latch opens freely from the far side', () => {
    const { enc: mk, ids } = door((add, ids) => add('back', 'directory', { tier: 4, parentId: ids.room }));
    let enc = mk((e) => addRoute(e, ids.back!, ids.face!));
    enc = setRouteFree(enc, ids.back!, ids.room!, true);
    let s = startSession(enc, rs);
    expect(nodeState(s, ids.back!).unlocked).toBe(false);
    s = run(enc, s, { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    expect(nodeState(s, ids.back!).unlocked).toBe(true);
    expect(s.log.some((l) => l.event === 'latch-free')).toBe(true);
  });

  it('routes survive export and import', () => {
    const { enc: mk, ids } = door();
    const enc = setRouteFree(setRouteSecret(mk(), ids.room!, ids.hinges!, true), ids.room!, ids.hinges!, true);
    const back = readEncounter(JSON.parse(JSON.stringify(enc)));
    expect(back.nodes.find((n) => n.id === ids.room)).toMatchObject({ extraParentIds: [ids.hinges], hiddenRoutes: [ids.hinges], freeFrom: [ids.hinges] });
  });
});

describe('gates', () => {
  it('any 2 of 3 pins lets the bolt be tried', () => {
    let enc = createEncounter(rs, 'Gate');
    const add = (type: NetNode['type'], p: Partial<NetNode>) => {
      const r = addNode(enc, type, p);
      enc = r.encounter;
      return r.node.id;
    };
    const a = add('directory', { tier: 1 });
    const b = add('directory', { tier: 1 });
    const c = add('directory', { tier: 1 });
    const bolt = add('root', { tier: 1, requires: [a, b, c], requiresCount: 2, visibleAtStart: true });
    let s = run(enc, startSession(enc, rs), { type: 'hack', nodeId: a, check: T(12) });
    expect(() => run(enc, s, { type: 'hack', nodeId: bolt, check: T(12) })).toThrow(/requires-open/);
    s = run(enc, s, { type: 'hack', nodeId: b, check: T(12) });
    s = run(enc, s, { type: 'hack', nodeId: bolt, check: T(12) });
    expect(s.root).toBe(true);
    void c;
  });

  it('a two-person part needs someone to hold it each time', () => {
    const { enc: mk, ids } = door();
    const enc = mk((e) => ({ ...e, nodes: e.nodes.map((n) => (n.id === ids.hinges ? { ...n, partner: true } : n)) }));
    let s = startSession(enc, rs);
    expect(() => run(enc, s, { type: 'hack', nodeId: ids.hinges!, check: T(30) })).toThrow(/partner/);
    s = run(enc, s, { type: 'helpPick', nodeId: ids.hinges! });
    s = run(enc, s, { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    expect(nodeState(s, ids.hinges!).unlocked).toBe(true);
  });
});

describe('jams, mechanisms, re-securing, keywords', () => {
  it('a section jam only freezes the parts below it', () => {
    const { enc: mk, ids } = door((add, ids) => add('plate', 'lockout', { tier: 1, parentId: ids.pin, lockoutScope: 'section', trigger: 'manual' }));
    const enc = mk();
    let s = run(enc, startSession(enc, rs), { type: 'gmFire', nodeId: ids.plate! });
    expect(s.lockout).not.toBeNull();
    s = run(enc, s, { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    expect(nodeState(s, ids.hinges!).unlocked).toBe(true);
    expect(buildView(enc, s, rs, { gm: true }).lockout!.section).toContain(ids.bolt);
  });

  it('a lever can open, lock, reveal and disarm other parts', () => {
    const { enc: mk, ids } = door((add, ids) => {
      add('needle', 'feedback', { tier: 1, guards: [ids.pin!] });
      add('panel', 'data', { tier: 0, hidden: true, locked: false });
    });
    const enc = mk((e) => {
      const r = addNode(e, 'control', { name: 'Lever', locked: false, visibleAtStart: true, effects: [{ kind: 'open', nodeId: ids.pin! }, { kind: 'disarm', nodeId: ids.needle! }, { kind: 'reveal', nodeId: ids.panel! }, { kind: 'lock', nodeId: ids.hinges! }] });
      ids.lever = r.node.id;
      return r.encounter;
    });
    let s = run(enc, startSession(enc, rs), { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    s = run(enc, s, { type: 'useControl', nodeId: ids.lever! });
    expect(nodeState(s, ids.pin!).unlocked).toBe(true);
    expect(nodeState(s, ids.needle!).disarmed).toBe(true);
    expect(nodeState(s, ids.panel!).discovered).toBe(true);
    expect(nodeState(s, ids.hinges!).unlocked).toBe(false);
  });

  it('once the watch is roused, the owners re-secure the last part opened', () => {
    const { enc: mk, ids } = door();
    const enc = mk((e) => ({ ...e, resecure: true, settings: { ...e.settings, noiseLimit: 3 } }));
    let s = run(enc, startSession(enc, rs), { type: 'hack', nodeId: ids.hinges!, check: T(11) });
    s = run(enc, s, { type: 'force', nodeId: ids.pin!, check: T(1) });
    expect(s.noiseAlerted).toBe(true);
    expect(nodeState(s, ids.hinges!).unlocked).toBe(false);
    expect(s.log.some((l) => l.event === 'resecure')).toBe(true);
  });

  it('a keyword that worked is remembered for other parts', () => {
    const { enc: mk, ids } = door();
    const enc = mk((e) => ({ ...e, nodes: e.nodes.map((n) => (n.id === ids.hinges || n.id === ids.pin ? { ...n, password: 'Morrow' } : n)) }));
    let s = run(enc, startSession(enc, rs), { type: 'password', nodeId: ids.hinges!, text: 'morrow' });
    expect(buildView(enc, s, rs).knownPasswords).toEqual(['morrow']);
    s = run(enc, s, { type: 'password', nodeId: ids.pin!, text: 'morrow' });
    expect(nodeState(s, ids.pin!).unlocked).toBe(true);
  });
});
