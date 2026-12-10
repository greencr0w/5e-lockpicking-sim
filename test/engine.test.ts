import { describe, expect, it } from 'vitest';
import {
  addNode,
  attemptBlock,
  attemptHack,
  createEncounter,
  deleteNode,
  gmSetDiscovered,
  gmSetUnlocked,
  nodeState,
  playerView,
  reconcileSession,
  setParent,
  startSession,
  updateNode,
  validateGraph,
} from '../src/engine';
import { eg, sampleNetwork, total } from './helpers';

describe('encounter editing', () => {
  it('starts with one entry node and is valid', () => {
    const enc = createEncounter(eg);
    expect(enc.nodes).toHaveLength(1);
    expect(enc.nodes[0]!.type).toBe('entry');
    expect(enc.ruleset).toEqual({ id: 'esper-genesis', version: 1 });
    expect(validateGraph(enc, eg)).toEqual([]);
  });

  it('hangs new nodes off Entry by default', () => {
    const enc = createEncounter(eg);
    const { node } = addNode(enc, 'data');
    expect(node.parentId).toBe(enc.nodes[0]!.id);
  });

  it('refuses a second entry', () => {
    expect(() => addNode(createEncounter(eg), 'entry')).toThrow();
  });

  it('refuses a parent link that would make a loop', () => {
    const { enc, ids } = sampleNetwork();
    expect(() => setParent(enc, ids.dir!, ids.file!)).toThrow(/loop/);
    expect(() => setParent(enc, ids.dir!, ids.dir!)).toThrow(/loop/);
    expect(setParent(enc, ids.file!, ids.fw!).nodes.find((n) => n.id === ids.file)!.parentId).toBe(ids.fw);
  });

  it('moves children to Entry when a node is deleted', () => {
    const { enc, ids } = sampleNetwork();
    const after = deleteNode(enc, ids.dir!);
    expect(after.nodes.find((n) => n.id === ids.dir)).toBeUndefined();
    expect(after.nodes.find((n) => n.id === ids.file)!.parentId).toBe(ids.entry);
    expect(after.nodes.find((n) => n.id === ids.secret)!.parentId).toBe(ids.entry);
    expect(validateGraph(after, eg)).toEqual([]);
  });

  it('cannot delete Entry', () => {
    const { enc, ids } = sampleNetwork();
    expect(() => deleteNode(enc, ids.entry!)).toThrow();
  });

  it('rejects tiers outside 0 to 10', () => {
    const { enc, ids } = sampleNetwork();
    expect(() => updateNode(enc, ids.dir!, { tier: 11 })).toThrow();
    expect(() => updateNode(enc, ids.dir!, { tier: 2.5 })).toThrow();
  });

  it('flags node types the ruleset does not support yet', () => {
    const { enc } = sampleNetwork();
    const bad = addNode(enc, 'trace').encounter;
    expect(validateGraph(bad, { ...eg, nodeTypes: ['entry', 'directory', 'data', 'firewall'] }).join()).toMatch(/does not support/);
    expect(validateGraph(bad, eg)).toEqual([]);
  });
});

describe('sessions and hacking', () => {
  it('starts with Entry open and its children discovered', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    expect(nodeState(s, ids.entry!)).toEqual({ discovered: true, unlocked: true });
    expect(nodeState(s, ids.dir!).discovered).toBe(true);
    expect(nodeState(s, ids.fw!).discovered).toBe(true);
    expect(nodeState(s, ids.file!).discovered).toBe(false);
    expect(s.log[0]!.event).toBe('session-start');
  });

  it('does not touch the encounter when playing', () => {
    const { enc, ids } = sampleNetwork();
    const before = JSON.stringify(enc);
    const s = startSession(enc, eg);
    attemptHack(enc, s, eg, ids.dir!, total(30));
    expect(JSON.stringify(enc)).toBe(before);
  });

  it('unlocks on success and reveals non-hidden children', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const out = attemptHack(enc, s, eg, ids.dir!, total(12));
    expect(out.result.success).toBe(true);
    expect(nodeState(out.session, ids.dir!).unlocked).toBe(true);
    expect(nodeState(out.session, ids.file!).discovered).toBe(true);
    expect(nodeState(out.session, ids.secret!).discovered).toBe(false);
    expect(out.discovered.map((n) => n.id)).toEqual([ids.file]);
    expect(nodeState(s, ids.dir!).unlocked).toBe(false); // original session untouched
  });

  it('continues discovery through children that are already unlocked', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const out = attemptHack(enc, s, eg, ids.fw!, total(17));
    expect(nodeState(out.session, ids.open!)).toEqual({ discovered: true, unlocked: true });
    expect(nodeState(out.session, ids.deep!).discovered).toBe(true);
  });

  it('uses firewall DC = tier DC + 2', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    expect(attemptHack(enc, s, eg, ids.fw!, total(16)).result.success).toBe(false);
    expect(attemptHack(enc, s, eg, ids.fw!, total(17)).result.success).toBe(true);
  });

  it('counts failures and warns once at the threshold', () => {
    const { enc, ids } = sampleNetwork();
    let s = startSession(enc, eg);
    const outs = [1, 2, 3, 4].map(() => {
      const o = attemptHack(enc, s, eg, ids.dir!, { total: 1, mode: 'normal', actor: 'h1' });
      s = o.session;
      return o;
    });
    expect(s.failures).toBe(4);
    expect(s.hackers.h1!.failures).toBe(4);
    expect(outs.map((o) => o.thresholdReached)).toEqual([false, false, true, false]);
    expect(s.log.filter((l) => l.event === 'failure-threshold')).toHaveLength(1);
  });

  it('blocks hacking undiscovered, open, or unreachable nodes', () => {
    const { enc, ids } = sampleNetwork();
    let s = startSession(enc, eg);
    expect(attemptBlock(enc, s, ids.file!)).toBe('not-discovered');
    expect(attemptBlock(enc, s, ids.entry!)).toBe('already-open');
    expect(attemptBlock(enc, s, 'nope')).toBe('unknown-node');
    s = gmSetDiscovered(enc, s, eg, ids.deep!, true);
    expect(attemptBlock(enc, s, ids.deep!)).toBe('parent-locked');
    expect(() => attemptHack(enc, s, eg, ids.file!, total(30))).toThrow();
  });

  it('lets the visible-at-start option show a node early', () => {
    const { enc: base, ids } = sampleNetwork();
    const enc = updateNode(base, ids.file!, { visibleAtStart: true });
    const s = startSession(enc, eg);
    expect(nodeState(s, ids.file!).discovered).toBe(true);
    expect(attemptBlock(enc, s, ids.file!)).toBe('parent-locked');
  });

  it('lets the GM unlock, lock, reveal and hide', () => {
    const { enc, ids } = sampleNetwork();
    let s = startSession(enc, eg);
    s = gmSetUnlocked(enc, s, eg, ids.dir!, true);
    expect(nodeState(s, ids.file!).discovered).toBe(true);
    s = gmSetUnlocked(enc, s, eg, ids.dir!, false);
    expect(nodeState(s, ids.dir!).unlocked).toBe(false);
    s = gmSetDiscovered(enc, s, eg, ids.secret!, true);
    expect(nodeState(s, ids.secret!).discovered).toBe(true);
    s = gmSetDiscovered(enc, s, eg, ids.secret!, false);
    expect(nodeState(s, ids.secret!).discovered).toBe(false);
    expect(s.log.at(-1)!.gmOnly).toBe(true);
    expect(() => gmSetUnlocked(enc, s, eg, ids.entry!, false)).toThrow();
  });

  it('reconciles a session after the GM edits the network mid-game', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    const r = addNode(deleteNode(enc, ids.fw!), 'data', { name: 'late' });
    const s2 = reconcileSession(r.encounter, s);
    expect(s2.nodes[ids.fw!]).toBeUndefined();
    expect(nodeState(s2, r.node.id).discovered).toBe(true);
  });

  it('refuses to start with the wrong ruleset', () => {
    const { enc } = sampleNetwork();
    expect(() => startSession({ ...enc, ruleset: { id: 'starfinder-1e', version: 1 } }, eg)).toThrow();
  });
});

describe('player view keeps secrets', () => {
  it('only contains discovered nodes and no passwords', () => {
    const { enc: base, ids } = sampleNetwork();
    const enc = updateNode(base, ids.dir!, { password: 'swordfish' });
    const s = startSession(enc, eg);
    const v = playerView(enc, s, eg);
    expect(v.nodes.map((n) => n.id).sort()).toEqual([ids.entry, ids.dir, ids.fw].sort());
    const json = JSON.stringify(v);
    expect(json).not.toContain('swordfish');
    expect(json).not.toContain('The codes are 1234');
    expect(json).not.toContain('hidden');
    expect(json).not.toContain(ids.secret);
  });

  it('hides DCs unless the GM shows them', () => {
    const { enc, ids } = sampleNetwork();
    const s = startSession(enc, eg);
    expect(playerView(enc, s, eg).nodes.find((n) => n.id === ids.fw)!.dc).toBeUndefined();
    const shown = playerView({ ...enc, showDcsToPlayers: true }, s, eg);
    expect(shown.nodes.find((n) => n.id === ids.fw)!.dc).toBe(17);
  });

  it('shows content only once a node is unlocked', () => {
    const { enc, ids } = sampleNetwork();
    let s = startSession(enc, eg);
    s = attemptHack(enc, s, eg, ids.dir!, total(20)).session;
    let v = playerView(enc, s, eg);
    expect(v.nodes.find((n) => n.id === ids.file)!.content).toBeUndefined();
    s = attemptHack(enc, s, eg, ids.file!, total(20)).session;
    v = playerView(enc, s, eg);
    expect(v.nodes.find((n) => n.id === ids.file)!.content).toBe('The codes are 1234');
  });

  it('leaves out GM-only log lines', () => {
    const { enc, ids } = sampleNetwork();
    let s = startSession(enc, eg);
    s = gmSetDiscovered(enc, s, eg, ids.secret!, true);
    s = gmSetDiscovered(enc, s, eg, ids.secret!, false);
    expect(playerView(enc, s, eg).log.some((l) => l.gmOnly)).toBe(false);
  });

  it('marks which nodes can be hacked now', () => {
    const { enc, ids } = sampleNetwork();
    const v = playerView(enc, startSession(enc, eg), eg);
    expect(v.nodes.find((n) => n.id === ids.dir)!.hackable).toBe(true);
    expect(v.nodes.find((n) => n.id === ids.entry)!.hackable).toBe(false);
  });
});

describe('auto placement', () => {
  it('never stacks new nodes on top of each other', () => {
    let enc = createEncounter(eg);
    for (let i = 0; i < 8; i++) enc = addNode(enc, 'directory').encounter;
    const spots = new Set(enc.nodes.map((n) => `${n.position.x},${n.position.y}`));
    expect(spots.size).toBe(enc.nodes.length);
  });
});
