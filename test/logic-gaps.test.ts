import { describe, expect, it } from 'vitest';
import { addNode, applyAction, buildView, createEncounter, nodeState, readEncounter, seededRng, startSession } from '../src/engine';
import type { Action, Encounter, NetNode, Session } from '../src/engine';
import { dnd5eLocks as rs } from '../src/rulesets/dnd5e-locks';

const T = (n: number) => ({ total: n, mode: 'normal' as const, actor: 'h1' });

/** Lock face -> pin -> bolt -> strongbox (contents). Extra parts can be added. */
function lock(extra: (add: (key: string, type: NetNode['type'], p: Partial<NetNode>) => void, ids: Record<string, string>) => void = () => {}, patch: Partial<Encounter> = {}) {
  let enc = createEncounter(rs, 'Gap test');
  const ids: Record<string, string> = { face: enc.nodes[0]!.id };
  const add = (key: string, type: NetNode['type'], p: Partial<NetNode>) => {
    const r = addNode(enc, type, { name: key, ...p });
    enc = r.encounter;
    ids[key] = r.node.id;
  };
  add('pin', 'directory', { tier: 1 });
  add('bolt', 'root', { tier: 1, parentId: ids.pin });
  add('box', 'data', { tier: 1, parentId: ids.bolt, content: 'gold' });
  extra(add, ids);
  enc = { ...enc, ...patch, settings: { ...enc.settings, ...(patch.settings ?? {}) } };
  return { enc, ids };
}

const run = (enc: Encounter, s: Session, a: Action) => applyAction(enc, s, rs, a, { role: 'gm', actor: 'h1', rng: seededRng(7), now: 0 });

describe('keys', () => {
  it('a held key opens the bolt and sets the pins in front of it; a wrong key will not turn', () => {
    const { enc: base, ids } = lock();
    const enc = { ...base, keys: [{ id: 'k1', name: 'Iron key', fits: [ids.bolt!], held: true }, { id: 'k2', name: 'Brass key', fits: [], held: true }] };
    let s = startSession(enc, rs);
    expect(s.keyring?.map((k) => k.id)).toEqual(['k1', 'k2']);
    s = { ...s, nodes: { ...s.nodes, [ids.bolt!]: { ...s.nodes[ids.bolt!]!, discovered: true } } };
    const wrong = run(enc, s, { type: 'useKey', nodeId: ids.bolt!, keyId: 'k2' });
    expect(nodeState(wrong, ids.bolt!).unlocked).toBe(false);
    expect(wrong.log.at(-1)!.event).toBe('key-wrong');
    const ok = run(enc, s, { type: 'useKey', nodeId: ids.bolt!, keyId: 'k1' });
    expect(nodeState(ok, ids.pin!).unlocked).toBe(true);
    expect(ok.root).toBe(true);
    expect(ok.noise ?? 0).toBe(0);
  });

  it('a key found in the contents goes on the ring as they open', () => {
    const { enc: base, ids } = lock((add, ids) => add('cellar', 'directory', { tier: 3 , parentId: ids.face}));
    const enc = { ...base, keys: [{ id: 'k', name: 'Cellar key', fits: [ids.cellar!], foundIn: ids.box! }] };
    let s = startSession(enc, rs);
    s = run(enc, s, { type: 'gmUnlock', nodeId: ids.bolt!, unlocked: true });
    s = run(enc, s, { type: 'hack', nodeId: ids.box!, check: T(30) });
    expect(s.keyring?.map((k) => k.name)).toEqual(['Cellar key']);
    s = run(enc, s, { type: 'useKey', nodeId: ids.cellar!, keyId: 'k' });
    expect(nodeState(s, ids.cellar!).unlocked).toBe(true);
  });

  it('a wax impression lets the party cut a copy that fits that part only', () => {
    const { enc, ids } = lock();
    let s = startSession(enc, rs);
    s = run(enc, s, { type: 'impression', nodeId: ids.pin!, check: T(9) });
    expect(s.impressions ?? []).toEqual([]);
    s = run(enc, s, { type: 'impression', nodeId: ids.pin!, check: T(10) });
    expect(s.impressions).toEqual([ids.pin]);
    s = run(enc, s, { type: 'cutKey', nodeId: ids.pin!, check: T(15) });
    expect(s.keyring?.[0]).toMatchObject({ fits: [ids.pin, ids.bolt], copy: true });
    s = run(enc, s, { type: 'useKey', nodeId: ids.pin!, keyId: s.keyring![0]!.id });
    expect(nodeState(s, ids.pin!).unlocked).toBe(true);
    expect(s.root).toBe(true);
  });

  it("a copied door key stops at the door's bolt, not the strongbox behind it", () => {
    const { enc, ids } = lock((add, ids) => add('chest', 'directory', { tier: 1, parentId: ids.bolt! }));
    let s = run(enc, startSession(enc, rs), { type: 'impression', nodeId: ids.pin!, check: T(30) });
    s = run(enc, s, { type: 'cutKey', nodeId: ids.pin!, check: T(30) });
    expect(s.keyring![0]!.fits).toEqual([ids.pin, ids.bolt]);
    s = run(enc, s, { type: 'useKey', nodeId: ids.pin!, keyId: s.keyring![0]!.id });
    expect(nodeState(s, ids.bolt!).unlocked).toBe(true);
    expect(nodeState(s, ids.chest!).unlocked).toBe(false);
  });

  it('a key for the bolt is tried at the first pin of its keyhole', () => {
    const { enc: base, ids } = lock();
    const enc = { ...base, keys: [{ id: 'k1', name: 'Iron key', fits: [ids.bolt!], held: true }] };
    const s = run(enc, startSession(enc, rs), { type: 'useKey', nodeId: ids.pin!, keyId: 'k1' });
    expect(nodeState(s, ids.bolt!).unlocked).toBe(true);
    expect(s.root).toBe(true);
  });

  it('players never see which parts a key fits', () => {
    const { enc: base, ids } = lock();
    const enc = { ...base, keys: [{ id: 'k1', name: 'Iron key', fits: [ids.bolt!], held: true }] };
    const s = startSession(enc, rs);
    expect(buildView(enc, s, rs).keyring![0]!.fits).toEqual([]);
    expect(buildView(enc, s, rs).keys).toBeUndefined();
    expect(buildView(enc, s, rs, { gm: true }).keyring![0]!.fits).toEqual([ids.bolt]);
  });
});

describe('help and taking your time', () => {
  it('the Help action gives advantage on the next pick, once', () => {
    const { enc, ids } = lock();
    let s = startSession(enc, rs);
    s = run(enc, s, { type: 'helpPick', nodeId: ids.pin! });
    expect(nodeState(s, ids.pin!).edge?.advantage).toBe(true);
    expect(() => run(enc, s, { type: 'helpPick', nodeId: ids.pin! })).toThrow(/already helping/);
    s = run(enc, s, { type: 'hack', nodeId: ids.pin!, check: { total: 0, bonus: 0, mode: 'normal', actor: 'h1', request: true } });
    expect(nodeState(s, ids.pin!).edge).toBeUndefined();
  });

  it('a patient pick opens after the set rounds, but slips still spring failure traps', () => {
    const { enc, ids } = lock((add, ids) => add('needle', 'shockgrid', { tier: 1, guards: [ids.pin!], trigger: 'fail' }));
    let s = startSession(enc, rs);
    const round = s.round;
    s = run(enc, s, { type: 'takeTime', nodeId: ids.pin!, bonus: 0 });
    expect(nodeState(s, ids.pin!).unlocked).toBe(true);
    expect(nodeState(s, ids.needle!).fired).toBe(true);
    expect(s.round).toBe(round + 10);
  });

  it('refuses when the DC is out of reach even on a 20', () => {
    const { enc, ids } = lock();
    const hard = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids.pin ? { ...n, tier: 5 } : n)) };
    const s = run(hard, startSession(hard, rs), { type: 'takeTime', nodeId: ids.pin!, bonus: 5 });
    expect(nodeState(s, ids.pin!).unlocked).toBe(false);
    expect(s.log.at(-1)!.event).toBe('beyond-you');
  });

  it('a patrol arriving during the work interrupts it', () => {
    const { enc, ids } = lock((add) => add('watch', 'trace', { tier: 1, rounds: 3 }));
    const s = run(enc, startSession(enc, rs), { type: 'takeTime', nodeId: ids.pin!, bonus: 5 });
    expect(nodeState(s, ids.pin!).unlocked).toBe(false);
    expect(s.log.some((l) => l.event === 'take-time-interrupted')).toBe(true);
  });
});

describe('traps on opening, hidden places, smashing', () => {
  it('a needle in the lid fires when the box opens, however it opens', () => {
    const { enc, ids } = lock((add, ids) => add('needle', 'feedback', { tier: 1, guards: [ids.box!], trigger: 'open' }));
    let s = run(enc, startSession(enc, rs), { type: 'gmUnlock', nodeId: ids.bolt!, unlocked: true });
    expect(nodeState(s, ids.needle!).fired).toBeFalsy();
    s = run(enc, s, { type: 'hack', nodeId: ids.box!, check: T(30) });
    expect(nodeState(s, ids.needle!).fired).toBe(true);
    expect(s.log.some((l) => l.event === 'trap-on-open')).toBe(true);
  });

  it('a key in a hidden, never-locked compartment is picked up when it is found', () => {
    const { enc: base, ids } = lock((add, ids) => add('false', 'data', { parentId: ids.box!, hidden: true, locked: false }));
    const enc = { ...base, keys: [{ id: 'k', name: 'Small key', fits: [ids.pin!], foundIn: ids.false! }] };
    let s = run(enc, startSession(enc, rs), { type: 'gmUnlock', nodeId: ids.box!, unlocked: true });
    s = run(enc, s, { type: 'searchTraps', nodeId: ids.box!, check: T(20) });
    expect(s.keyring?.map((k) => k.id)).toEqual(['k']);
  });

  it('searching an open part finds a hidden compartment at its search DC', () => {
    const { enc, ids } = lock((add, ids) => add('false', 'data', { parentId: ids.box!, hidden: true, locked: false, searchDc: 14, content: 'the real ledger' }));
    let s = run(enc, startSession(enc, rs), { type: 'gmUnlock', nodeId: ids.box!, unlocked: true });
    expect(nodeState(s, ids.false!).discovered).toBe(false);
    expect(nodeState(run(enc, s, { type: 'searchTraps', nodeId: ids.box!, check: T(13) }), ids.false!).discovered).toBe(false);
    s = run(enc, s, { type: 'searchTraps', nodeId: ids.box!, check: T(14) });
    expect(nodeState(s, ids.false!).discovered).toBe(true);
  });

  it('smashing uses AC, HP and threshold; a fragile box ruins its contents', () => {
    const { enc, ids } = lock((add, ids) => {
      add('chest', 'directory', { tier: 2, parentId: ids.face, object: { ac: 15, hp: 10, threshold: 3, fragile: true } });
      add('vial', 'data', { parentId: ids.chest!, locked: false, content: 'potion' });
    });
    let s = startSession(enc, rs);
    s = run(enc, s, { type: 'strike', nodeId: ids.chest!, check: T(14), damage: 20 });
    expect(nodeState(s, ids.chest!).damage ?? 0).toBe(0);
    s = run(enc, s, { type: 'strike', nodeId: ids.chest!, check: T(15), damage: 2 });
    expect(nodeState(s, ids.chest!).damage ?? 0).toBe(0);
    s = run(enc, s, { type: 'strike', nodeId: ids.chest!, check: T(15), damage: 6 });
    expect(nodeState(s, ids.chest!).damage).toBe(6);
    s = run(enc, s, { type: 'strike', nodeId: ids.chest!, check: T(15), damage: '1d4+3' });
    expect(nodeState(s, ids.chest!).broken).toBe(true);
    expect(nodeState(s, ids.chest!).unlocked).toBe(true);
    expect(nodeState(s, ids.vial!).erased).toBe(true);
    expect(s.noise).toBeGreaterThan(0);
  });

  it('players with secret rolls must send damage as dice', () => {
    const { enc, ids } = lock((add, ids) => add('chest', 'directory', { tier: 2, parentId: ids.face, object: { ac: 15, hp: 10 } }));
    const s = startSession(enc, rs);
    expect(() => applyAction(enc, s, rs, { type: 'strike', nodeId: ids.chest!, check: { total: 0, bonus: 5, mode: 'normal', request: true }, damage: 99 }, { role: 'hacker', actor: 'h1', secretRolls: true })).toThrow(/dice/);
  });
});

describe('several patrols and vials', () => {
  it('each patrol walks its own rounds; the nearest is the one to distract', () => {
    const { enc, ids } = lock((add) => {
      add('far', 'trace', { tier: 1, rounds: 5 });
      add('near', 'trace', { tier: 1, rounds: 2 });
    });
    let s = startSession(enc, rs);
    expect(s.trace?.nodeId).toBe(ids.near);
    expect(s.patrolsBehind?.map((c) => c.nodeId)).toEqual([ids.far]);
    s = run(enc, s, { type: 'nextRound' });
    s = run(enc, s, { type: 'nextRound' });
    expect(s.log.some((l) => l.event === 'traceLockout' || l.event === 'traceLocated')).toBe(true);
    expect(s.trace?.nodeId).toBe(ids.far);
    expect(s.trace?.remaining).toBe(3);
    expect(s.patrolsBehind).toBeUndefined();
  });

  it('a vial aimed at chosen contents ruins only those', () => {
    const { enc, ids } = lock((add, ids) => {
      add('letters', 'data', { parentId: ids.face, locked: false, content: 'letters' });
      add('acid', 'wipe', { tier: 1, trigger: 'manual', ruins: [ids.box!], rounds: 1 });
    });
    let s = run(enc, startSession(enc, rs), { type: 'gmFire', nodeId: ids.acid! });
    s = run(enc, s, { type: 'nextRound' });
    expect(nodeState(s, ids.box!).erased).toBe(true);
    expect(nodeState(s, ids.letters!).erased).toBeFalsy();
  });
});

describe('leave no trace', () => {
  it('a broken condition stops the win; relocking counts as a goal', () => {
    const { enc: base, ids } = lock((add, ids) => add('bell', 'alarm', { tier: 1, guards: [ids.pin!], trigger: 'fail', variant: 'siren' }));
    const enc: Encounter = {
      ...base,
      objectives: [
        { id: 'o1', kind: 'open', nodeId: ids.box },
        { id: 'o2', kind: 'relocked', nodeId: ids.bolt },
        { id: 'o3', kind: 'untouched' },
      ],
    };
    let s = startSession(enc, rs);
    s = run(enc, s, { type: 'gmUnlock', nodeId: ids.bolt!, unlocked: true });
    s = run(enc, s, { type: 'hack', nodeId: ids.box!, check: T(30) });
    expect(s.complete ?? null).toBeNull();
    s = run(enc, s, { type: 'relock', nodeId: ids.bolt!, check: T(30) });
    expect(nodeState(s, ids.bolt!).unlocked).toBe(false);
    expect(nodeState(s, ids.pin!).unlocked).toBe(false);
    expect(s.complete).toBeTruthy();

    // The same run, but a failed pick rings the bell first.
    let t = startSession(enc, rs);
    t = run(enc, t, { type: 'hack', nodeId: ids.pin!, check: T(1) });
    expect(t.objectivesBroken).toEqual(['o3']);
    t = run(enc, t, { type: 'gmUnlock', nodeId: ids.bolt!, unlocked: true });
    t = run(enc, t, { type: 'hack', nodeId: ids.box!, check: T(30) });
    t = run(enc, t, { type: 'relock', nodeId: ids.bolt!, check: T(30) });
    expect(t.complete ?? null).toBeNull();
    expect(buildView(enc, t, rs).objectives!.find((o) => o.id === 'o3')).toMatchObject({ keep: true, broken: true, done: false });
  });

  it("locking the door's bolt locks the door, not the open strongbox behind it", () => {
    const { enc, ids } = lock((add, ids) => add('chest', 'directory', { tier: 1, parentId: ids.bolt! }));
    let s = run(enc, startSession(enc, rs), { type: 'gmUnlock', nodeId: ids.bolt!, unlocked: true });
    s = run(enc, s, { type: 'hack', nodeId: ids.chest!, check: T(30) });
    s = run(enc, s, { type: 'relock', nodeId: ids.bolt!, check: T(30) });
    expect(nodeState(s, ids.pin!).unlocked).toBe(false);
    expect(nodeState(s, ids.chest!).unlocked).toBe(true);
  });

  it('a smashed part will not lock again', () => {
    const { enc, ids } = lock((add, ids) => add('chest', 'directory', { tier: 2, parentId: ids.face, object: { ac: 10, hp: 1 } }));
    const s = run(enc, startSession(enc, rs), { type: 'strike', nodeId: ids.chest!, check: T(15), damage: 5 });
    expect(() => run(enc, s, { type: 'relock', nodeId: ids.chest!, check: T(30) })).toThrow(/smashed/);
  });
});

describe('per-part traits', () => {
  it('a frozen part needs thawing on its own; the rest of the lock does not', () => {
    const { enc, ids } = lock((add, ids) => add('gate', 'directory', { tier: 1, parentId: ids.face, condition: 'frozen' }));
    let s = startSession(enc, rs);
    expect(() => run(enc, s, { type: 'hack', nodeId: ids.gate!, check: T(30) })).toThrow(/frozen/);
    s = run(enc, s, { type: 'hack', nodeId: ids.pin!, check: T(30) });
    expect(nodeState(s, ids.pin!).unlocked).toBe(true);
    s = run(enc, s, { type: 'treatLock', nodeId: ids.gate! });
    s = run(enc, s, { type: 'hack', nodeId: ids.gate!, check: T(30) });
    expect(nodeState(s, ids.gate!).unlocked).toBe(true);
  });

  it("a rusted part presets disadvantage on its own picks only, and a dwarven part is harder to force", () => {
    const { enc, ids } = lock((add, ids) => add('gate', 'directory', { tier: 1, parentId: ids.face, condition: 'rusted', maker: 'dwarven' }));
    const s = startSession(enc, rs);
    const v = buildView(enc, s, rs);
    expect(v.nodes.find((n) => n.id === ids.gate)!.autoModifiers).toEqual(['rusted']);
    expect(v.nodes.find((n) => n.id === ids.pin)!.autoModifiers).toBeUndefined();
    // Dwarven +5, rusted -5: DC 10 to force.
    expect(nodeState(run(enc, s, { type: 'force', nodeId: ids.gate!, check: T(10) }), ids.gate!).unlocked).toBe(true);
  });

  it('a curse on one part only bites there', () => {
    const { enc, ids } = lock((add, ids) => add('chest', 'directory', { tier: 1, parentId: ids.face, curse: 'mimic' }));
    let s = run(enc, startSession(enc, rs), { type: 'hack', nodeId: ids.pin!, check: T(1) });
    expect(s.mimicAwake).toBeFalsy();
    s = run(enc, s, { type: 'hack', nodeId: ids.chest!, check: T(1) });
    expect(s.mimicAwake).toBe(true);
  });
});

describe('import', () => {
  it('keeps the new fields and drops bad ones', () => {
    const { enc: base, ids } = lock((add, ids) => add('chest', 'directory', { tier: 1, parentId: ids.face, condition: 'rusted', curse: 'bogus', object: { ac: 15, hp: 10, fragile: true }, searchDc: 18 }));
    const enc = { ...base, keys: [{ id: 'k', name: 'Key', fits: [ids.chest!, 'nope'], foundIn: ids.box! }], objectives: [{ id: 'q', kind: 'quiet' as const }] };
    const back = readEncounter(JSON.parse(JSON.stringify(enc)));
    const chest = back.nodes.find((n) => n.id === ids.chest)!;
    expect(chest).toMatchObject({ condition: 'rusted', object: { ac: 15, hp: 10, fragile: true }, searchDc: 18 });
    expect(chest.curse).toBeUndefined();
    expect(back.keys).toEqual([{ id: 'k', name: 'Key', fits: [ids.chest], foundIn: ids.box }]);
    expect(back.objectives).toEqual([{ id: 'q', kind: 'quiet' }]);
  });
});
