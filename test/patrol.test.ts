import { describe, expect, it } from 'vitest';
import { addNode, applyAction, buildView, createEncounter, seededRng, startSession } from '../src/engine';
import type { CheckInput, Encounter, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const t = (n: number, actor?: string): CheckInput => ({ total: n, mode: 'normal', ...(actor ? { actor } : {}) });

/** Keyhole, three pins in a row, and a patrol (DC 15) on its own beside the lock. */
function lock(settings: Record<string, number | string | boolean> = {}) {
  let enc: Encounter = { ...createEncounter(rs), settings: { traceRounds: 10, roundsPerAttempt: 0, ...settings } };
  const ids: Record<string, string> = {};
  let parent = enc.nodes[0]!.id;
  for (const k of ['p1', 'p2', 'p3', 'p4']) {
    const r = addNode(enc, 'directory', { name: k, tier: 1, parentId: parent });
    enc = r.encounter;
    ids[k] = parent = r.node.id;
  }
  const patrol = addNode(enc, 'trace', { name: 'Watch', tier: 2, variant: 'located', parentId: enc.nodes[0]!.id });
  enc = patrol.encounter;
  ids.patrol = patrol.node.id;
  let s = startSession(enc, rs);
  s = applyAction(enc, s, rs, { type: 'gmAddHacker', name: 'Friend' }, { role: 'gm' });
  return { enc, ids, s };
}

const gm = { role: 'gm' as const };
const pick = (enc: Encounter, s: Session, id: string, actor = 'h1') => applyAction(enc, s, rs, { type: 'hack', nodeId: id, check: t(15, actor) }, gm);
const distract = (enc: Encounter, s: Session, total: number, actor?: string, by?: string) =>
  applyAction(enc, s, rs, { type: 'distractPatrol', check: t(total, actor), ...(by ? { by } : {}) }, gm);

describe('patrols', () => {
  it('walk their rounds from the start, apart from the lock', () => {
    const { s, ids } = lock();
    expect(s.trace?.nodeId).toBe(ids.patrol);
    expect(s.trace?.remaining).toBe(10);
    expect(s.nodes[ids.patrol!]?.discovered).toBe(true);
  });

  it('cannot be picked', () => {
    const { enc, s, ids } = lock();
    expect(() => pick(enc, s, ids.patrol!)).toThrow(/cannot be picked/);
    expect(buildView(enc, s, rs, { gm: true }).nodes.find((n) => n.id === ids.patrol)?.hackable).toBe(false);
  });

  it('the lockpicker can distract them before starting: +2 rounds, then DC +1', () => {
    const { enc, s } = lock();
    const once = distract(enc, s, 15, 'h1');
    expect(once.trace?.remaining).toBe(12);
    expect(once.distractions).toBe(1);
    expect(buildView(enc, once, rs, { gm: true }).patrol?.dc).toBe(16);
    const miss = distract(enc, once, 15, 'h1');
    expect(miss.trace?.remaining).toBe(12);
    const twice = distract(enc, once, 16, 'h1');
    expect(twice.trace?.remaining).toBe(14);
    expect(buildView(enc, twice, rs, { gm: true }).patrol?.dc).toBe(17);
  });

  it('failing by 5 or more hurries them on', () => {
    const { enc, s } = lock();
    expect(distract(enc, s, 10, 'h1').trace?.remaining).toBe(9);
  });

  it('once picking starts the lockpicker is busy, and others wait until more than 2 parts are open', () => {
    const { enc, s, ids } = lock();
    let s2 = pick(enc, s, ids.p1!);
    expect(() => distract(enc, s2, 30, 'h1')).toThrow(/busy/);
    expect(() => distract(enc, s2, 30, 'h2')).toThrow(/more than 2 parts/);
    s2 = pick(enc, s2, ids.p2!);
    expect(() => distract(enc, s2, 30, 'h2')).toThrow(/more than 2 parts/);
    s2 = pick(enc, s2, ids.p3!);
    expect(distract(enc, s2, 30, 'h2').trace?.remaining).toBe(12);
    expect(() => distract(enc, s2, 30, 'h1')).toThrow(/busy/);
    expect(distract(enc, s2, 30, undefined, 'Hireling').log.at(-1)?.text).toMatch(/Hireling draws Watch away/);
  });

  it('watchers (spectators) may distract, under their own name, but may do nothing else', () => {
    const { enc, s, ids } = lock();
    const w = { role: 'spectator' as const, name: 'Sam' };
    const out = applyAction(enc, s, rs, { type: 'distractPatrol', check: t(20) }, w);
    expect(out.log.at(-1)?.text).toMatch(/Sam draws Watch away/);
    expect(() => applyAction(enc, s, rs, { type: 'hack', nodeId: ids.p1!, check: t(20) }, w)).toThrow(/Spectators/);
    const started = pick(enc, s, ids.p1!);
    expect(() => applyAction(enc, started, rs, { type: 'distractPatrol', check: t(20) }, w)).toThrow(/more than 2 parts/);
  });

  it('uses the distractRounds and distractAfter settings', () => {
    const { enc, s, ids } = lock({ distractRounds: 3, distractAfter: 0 });
    const s2 = pick(enc, s, ids.p1!);
    expect(distract(enc, s2, 30, 'h2').trace?.remaining).toBe(13);
  });

  it('a patrol already on its way hurries 2 rounds when the noise limit is reached', () => {
    const { enc, s, ids } = lock({ noiseLimit: 2 });
    const out = applyAction(enc, s, rs, { type: 'force', nodeId: ids.p1!, check: t(1) }, { role: 'gm', rng: seededRng(1) });
    expect(out.trace?.remaining).toBe(8);
  });

  it('the old "keep quiet" check is replaced by distraction', () => {
    const { enc, s } = lock();
    expect(() => applyAction(enc, s, rs, { type: 'traceFight', check: t(20) }, gm)).toThrow(/Distract/);
  });
});

describe('Arcane Lock', () => {
  it('raises lock DCs but not traps, patrols or guardians', () => {
    let enc = createEncounter(rs);
    const arc = addNode(enc, 'security', { tier: 1 });
    enc = arc.encounter;
    const pin = addNode(enc, 'directory', { tier: 1 });
    enc = pin.encounter;
    const needle = addNode(enc, 'feedback', { tier: 1, guards: [pin.node.id] });
    enc = needle.encounter;
    const s = startSession(enc, rs);
    const ctx = { encounter: enc, session: s };
    expect(rs.nodeDc(pin.node, ctx)).toBe(20);
    expect(rs.nodeDc(needle.node, ctx)).toBe(10);
  });
});

describe('an open lock is open', () => {
  it('raking the lock open sets every pin and draws the bolt, so what lies behind can be reached', () => {
    const { enc, s, ids } = lock();
    let e2 = enc;
    const bolt = addNode(e2, 'root', { name: 'Bolt', tier: 1, parentId: ids.p4 });
    e2 = bolt.encounter;
    const box = addNode(e2, 'data', { name: 'Box', tier: 1, parentId: bolt.node.id, content: 'gold' });
    e2 = box.encounter;
    const s0 = startSession(e2, rs);
    const raked = applyAction(e2, s0, rs, { type: 'hack', nodeId: ids.p1!, check: t(30) }, gm);
    expect(raked.root).toBe(true);
    for (const k of ['p2', 'p3', 'p4']) expect(raked.nodes[ids[k]!]?.unlocked).toBe(true);
    expect(raked.nodes[bolt.node.id]?.unlocked).toBe(true);
    expect(raked.nodes[box.node.id]?.discovered).toBe(true);
    expect(buildView(e2, raked, rs).nodes.find((n) => n.id === box.node.id)).toBeTruthy();
    void s;
  });

  it('a patrol says why it cannot be picked', () => {
    const { enc, s, ids } = lock();
    expect(buildView(enc, s, rs).nodes.find((n) => n.id === ids.patrol)?.block).toBe('patrol');
  });
});

describe('Dex and thieves\' tools proficiency', () => {
  it('works out the pick bonus from the sheet', async () => {
    const { pickBonus } = await import('../src/engine');
    const { enc, s } = lock();
    expect(pickBonus(s.hackers.h1)).toBeNull();
    const set = (patch: object) => applyAction(enc, s, rs, { type: 'gmUpdateHacker', hackerId: 'h1', patch }, gm).hackers.h1;
    expect(pickBonus(set({ dexMod: 3 }))?.value).toBe(5);
    expect(pickBonus(set({ dexMod: 3, toolProf: 'expertise', proficiency: 3 }))).toEqual({ value: 9, note: 'Dex +3, expertise +6' });
    expect(pickBonus(set({ dexMod: 2, toolProf: 'none' }))?.value).toBe(2);
    expect(pickBonus(set({ dexMod: null }))).toBeNull();
  });
});

describe('traps behind an open lock', () => {
  function opened() {
    const { enc: e0, ids } = lock();
    let enc = e0;
    const box = addNode(enc, 'data', { name: 'Box', tier: 1, parentId: ids.p4, content: 'gold' });
    enc = box.encounter;
    const acid = addNode(enc, 'wipe', { name: 'Acid', tier: 1, parentId: ids.p4, guards: [box.node.id] });
    enc = acid.encounter;
    const needle = addNode(enc, 'feedback', { name: 'Needle', tier: 1, parentId: ids.p4, guards: [acid.node.id] });
    enc = needle.encounter;
    let s = startSession(enc, rs);
    s = applyAction(enc, s, rs, { type: 'gmSetRoot', root: true }, gm);
    s = applyAction(enc, s, rs, { type: 'gmDiscover', nodeId: acid.node.id, discovered: true }, gm);
    return { enc, s, acid: acid.node, needle: needle.node };
  }

  it('still need disarming once the bolt is drawn', () => {
    const { enc, s, acid } = opened();
    expect(s.nodes[acid.id]?.discovered).toBe(true);
    const v = buildView(enc, s, rs).nodes.find((n) => n.id === acid.id)!;
    expect(v.rootOpenable).toBe(false);
    expect(v.hackable).toBe(true);
    expect(() => applyAction(enc, s, rs, { type: 'rootOpen', nodeId: acid.id }, gm)).toThrow(/does not disarm/);
    expect(applyAction(enc, s, rs, { type: 'hack', nodeId: acid.id, check: t(15) }, gm).nodes[acid.id]?.disarmed).toBe(true);
  });

  it('a botched disarm (fail by 5+) sets the trap off, and failures still spring guarding traps', () => {
    const { enc, s, acid, needle } = opened();
    const out = applyAction(enc, s, rs, { type: 'hack', nodeId: acid.id, check: t(4) }, { role: 'gm', rng: seededRng(2) });
    expect(out.purge?.nodeId).toBe(acid.id);
    expect(out.nodes[needle.id]?.fired).toBe(true);
    const close = applyAction(enc, s, rs, { type: 'hack', nodeId: acid.id, check: t(8) }, { role: 'gm', rng: seededRng(2) });
    expect(close.purge).toBeNull();
  });
});

describe('victory', () => {
  it('logs a victory line once, when the lock opens', () => {
    const { enc, s, ids } = lock();
    const open = applyAction(enc, s, rs, { type: 'hack', nodeId: ids.p1!, check: t(30) }, gm);
    const wins = open.log.filter((l) => l.event === 'victory');
    expect(wins).toHaveLength(1);
    expect(wins[0]!.text).toMatch(/^VICTORY: .* is open\. \d+ rounds?, 0 failed attempts/);
    const after = applyAction(enc, open, rs, { type: 'nextRound' }, gm);
    expect(after.log.filter((l) => l.event === 'victory')).toHaveLength(1);
  });
});

describe('victory goals', () => {
  async function withGoals(make: (ids: Record<string, string>) => Encounter['objectives'], mode?: 'any') {
    const { enc: e0, ids } = lock();
    const enc: Encounter = { ...e0, objectives: make(ids), ...(mode ? { objectiveMode: mode } : {}), loot: 'A chest' };
    return { enc, ids, s: startSession(enc, rs) };
  }

  it('wins when the goal part opens, and keeps rewards from players until then', async () => {
    const { enc, s, ids } = await withGoals((ids) => [{ id: 'g1', kind: 'open', nodeId: ids.p2!, rewards: [{ kind: 'lore', title: 'Diary', text: 'zq-diary' }] }]);
    const v0 = buildView(enc, s, rs);
    expect(v0.objectives?.[0]).toMatchObject({ label: 'Open p2', done: false });
    expect(v0.objectives?.[0]?.rewards).toBeUndefined();
    expect(v0.loot).toBeUndefined();
    expect(JSON.stringify(v0)).not.toContain('zq-diary');
    let s2 = pick(enc, s, ids.p1!);
    expect(s2.complete).toBeFalsy();
    s2 = pick(enc, s2, ids.p2!);
    expect(s2.complete).toBeTruthy();
    expect(s2.log.filter((l) => l.event === 'victory')).toHaveLength(1);
    const v = buildView(enc, s2, rs);
    expect(v.objectives?.[0]?.rewards?.[0]?.text).toBe('zq-diary');
    expect(v.loot).toBe('A chest');
  });

  it('all goals by default, any one when set; secret goals stay hidden until done', async () => {
    const goals = (ids: Record<string, string>) => [
      { id: 'a', kind: 'open' as const, nodeId: ids.p1! },
      { id: 'b', kind: 'gm' as const, label: 'Escape unseen', hidden: true },
    ];
    const all = await withGoals(goals);
    const ids = all.ids;
    expect(buildView(all.enc, all.s, rs).objectives?.map((o) => o.id)).toEqual(['a']);
    let s = pick(all.enc, all.s, ids.p1!);
    expect(s.complete).toBeFalsy();
    s = applyAction(all.enc, s, rs, { type: 'gmObjective', objectiveId: 'b', done: true }, gm);
    expect(s.complete).toBeTruthy();
    expect(buildView(all.enc, s, rs).objectives?.map((o) => o.id)).toEqual(['a', 'b']);
    const any = await withGoals(goals, 'any');
    expect(pick(any.enc, any.s, any.ids.p1!).complete).toBeTruthy();
  });

  it('players cannot tick GM goals', async () => {
    const { enc, s } = await withGoals(() => [{ id: 'b', kind: 'gm' }]);
    expect(() => applyAction(enc, s, rs, { type: 'gmObjective', objectiveId: 'b', done: true }, { role: 'hacker', actor: 'h1' })).toThrow();
  });

  it('survive export and import, and go when their part is deleted', async () => {
    const { readEncounter, deleteNode } = await import('../src/engine');
    const { enc, ids } = await withGoals((ids) => [{ id: 'g', kind: 'open', nodeId: ids.p3!, label: 'Get in', rewards: [{ kind: 'loot', text: '50 gp' }] }], 'any');
    const back = readEncounter(JSON.parse(JSON.stringify(enc)));
    expect(back.objectives).toEqual(enc.objectives);
    expect(back.objectiveMode).toBe('any');
    expect(deleteNode(enc, ids.p3!).objectives).toEqual([]);
  });
});
