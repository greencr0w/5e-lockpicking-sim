import { describe, expect, it } from 'vitest';
import {
  addNode,
  attemptBlock,
  attemptHack,
  buildView,
  canRootOpen,
  cleanseFeedback,
  createEncounter,
  disconnect,
  enterPassword,
  gmAddHacker,
  gmFireTrap,
  gmReconnect,
  gmRestoreData,
  gmSetThreat,
  gmUpdateHacker,
  lockoutBypass,
  nextRound,
  nodeState,
  playerView,
  purgeCopy,
  rootOpen,
  search,
  seededRng,
  setPaused,
  spotDecoy,
  startSession,
  threatAction,
  tick,
  traceAction,
  useControl,
} from '../src/engine';
import type { CheckInput, Encounter, NetNode, Session } from '../src/engine';
import { eg } from './helpers';

const T = (total: number, extra: Partial<CheckInput> = {}): CheckInput => ({ total, mode: 'normal', ...extra });
const rng = () => seededRng(7);

/** Builds a network from a list of [key, type, partial] with parent given by key. */
function net(spec: [string, NetNode['type'], Partial<NetNode> & { parent?: string }][], settings: Encounter['settings'] = {}) {
  let enc: Encounter = { ...createEncounter(eg, 'S2'), settings };
  const ids: Record<string, string> = { entry: enc.nodes[0]!.id };
  for (const [key, type, { parent, ...partial }] of spec) {
    const p = { ...partial } as Partial<NetNode>;
    if (p.guards) p.guards = p.guards.map((g) => ids[g] ?? g);
    const r = addNode(enc, type, { ...p, parentId: ids[parent ?? 'entry'] });
    enc = r.encounter;
    ids[key] = r.node.id;
  }
  return { enc, ids, s: startSession(enc, eg) };
}

const hack = (enc: Encounter, s: Session, id: string, total: number, extra: Partial<CheckInput> = {}) =>
  attemptHack(enc, s, eg, id, T(total, extra), { rng: rng(), now: 0 }).session;

describe('root access', () => {
  it('root node DC is tier DC + root threshold and grants root', () => {
    const { enc, ids, s } = net([['root', 'root', { tier: 3 }], ['data', 'data', { tier: 5 }]]);
    expect(eg.nodeDc(enc.nodes.find((n) => n.id === ids.root)!, { encounter: enc, session: s })).toBe(20);
    expect(hack(enc, s, ids.root!, 19).root).toBe(false);
    const s2 = hack(enc, s, ids.root!, 20);
    expect(s2.root).toBe(true);
    expect(canRootOpen(enc, s2, ids.data!)).toBe(true);
    const s3 = rootOpen(enc, s2, eg, ids.data!);
    expect(nodeState(s3, ids.data!).unlocked).toBe(true);
  });

  it('root does not open network nodes such as directories', () => {
    const { enc, ids, s } = net([['root', 'root', {}], ['dir', 'directory', {}]]);
    const s2 = hack(enc, s, ids.root!, 30);
    expect(canRootOpen(enc, s2, ids.dir!)).toBe(false);
    expect(() => rootOpen(enc, s2, eg, ids.dir!)).toThrow();
  });

  it('beating a DC by the root threshold grants root (overkill), but not at tier 0', () => {
    const { enc, ids, s } = net([['a', 'directory', { tier: 3 }], ['b', 'directory', { tier: 0 }]]);
    expect(hack(enc, s, ids.a!, 19).root).toBe(false);
    expect(hack(enc, s, ids.a!, 20).root).toBe(true);
    expect(hack(enc, s, ids.b!, 30).root).toBe(false);
  });

  it('overkill can be switched off', () => {
    const { enc, ids, s } = net([['a', 'directory', { tier: 3 }]], { rootByOverkill: false });
    expect(hack(enc, s, ids.a!, 40).root).toBe(false);
  });

  it('with root, countermeasures stop firing', () => {
    const { enc, ids, s } = net([['root', 'root', {}], ['dir', 'directory', { tier: 1 }], ['al', 'alarm', { parent: 'dir', variant: 'siren', guards: ['dir'] }]]);
    const s2 = hack(enc, hack(enc, s, ids.root!, 30), ids.dir!, 1);
    expect(nodeState(s2, ids.al!).fired).toBeFalsy();
  });
});

describe('Security Daemon', () => {
  const spec: Parameters<typeof net>[0] = [
    ['sec', 'security', { tier: 3 }],
    ['dir', 'directory', { tier: 3 }],
    ['vip', 'data', { parent: 'dir', membersOnly: true, locked: false, content: 'members' }],
    ['al', 'alarm', { variant: 'siren', hidden: true, guards: ['dir'] }],
  ];

  it('adds +2 to other DCs while active, and hacking it removes the bonus', () => {
    const { enc, ids, s } = net(spec);
    const dir = enc.nodes.find((n) => n.id === ids.dir)!;
    expect(eg.nodeDc(dir, { encounter: enc, session: s })).toBe(17);
    expect(eg.nodeDc(enc.nodes.find((n) => n.id === ids.sec)!, { encounter: enc, session: s })).toBe(15);
    const s2 = hack(enc, s, ids.sec!, 15);
    expect(eg.nodeDc(dir, { encounter: enc, session: s2 })).toBe(15);
    expect(s2.rank).toBe('member');
  });

  it('member rank reveals members-only nodes', () => {
    const { enc, ids, s } = net(spec);
    let s2 = hack(enc, s, ids.dir!, 30);
    expect(nodeState(s2, ids.vip!).discovered).toBe(false);
    s2 = hack(enc, s2, ids.sec!, 30);
    expect(nodeState(s2, ids.vip!).discovered).toBe(true);
  });

  it('failing against it by 5 or more sets off every alarm', () => {
    const { enc, ids, s } = net(spec);
    expect(nodeState(hack(enc, s, ids.sec!, 11), ids.al!).fired).toBeFalsy();
    const s2 = hack(enc, s, ids.sec!, 10);
    expect(nodeState(s2, ids.al!).fired).toBe(true);
    expect(s2.log.some((l) => l.event === 'alarmSiren')).toBe(true);
  });
});

describe('passwords', () => {
  it('opens on the right password, case-insensitive, and never leaks to players', () => {
    const { enc, ids, s } = net([['d', 'data', { password: 'Swordfish', content: 'x' }]]);
    expect(JSON.stringify(playerView(enc, s, eg))).not.toContain('Swordfish');
    const bad = enterPassword(enc, s, eg, ids.d!, 'trout');
    expect(nodeState(bad, ids.d!).unlocked).toBe(false);
    expect(bad.failures).toBe(0);
    expect(nodeState(enterPassword(enc, s, eg, ids.d!, ' swordfish '), ids.d!).unlocked).toBe(true);
  });

  it('a node with no password rejects every password', () => {
    const { enc, ids, s } = net([['d', 'data', {}]]);
    expect(nodeState(enterPassword(enc, s, eg, ids.d!, ''), ids.d!).unlocked).toBe(false);
  });
});

describe('countermeasures', () => {
  it('silent alarm is GM-only and stays hidden; siren is public', () => {
    const { enc, ids, s } = net([
      ['d', 'data', { tier: 1 }],
      ['silent', 'alarm', { variant: 'silent', hidden: true, guards: ['d'] }],
      ['siren', 'alarm', { variant: 'siren', hidden: true, guards: ['d'] }],
    ]);
    const s2 = hack(enc, s, ids.d!, 1);
    const pv = playerView(enc, s2, eg);
    expect(pv.log.some((l) => l.event === 'alarmSilent')).toBe(false);
    expect(pv.log.some((l) => l.event === 'alarmSiren')).toBe(true);
    expect(pv.nodes.some((n) => n.id === ids.silent)).toBe(false);
    expect(pv.nodes.some((n) => n.id === ids.siren)).toBe(true);
    expect(buildView(enc, s2, eg, { gm: true }).log.some((l) => l.event === 'alarmSilent')).toBe(true);
  });

  it('with no guard list, a trap guards its parent and the nodes beside it', () => {
    const { enc, ids, s } = net([
      ['dir', 'directory', { locked: false }],
      ['a', 'data', { parent: 'dir', tier: 1 }],
      ['al', 'alarm', { parent: 'dir', variant: 'siren' }],
      ['b', 'data', { tier: 1 }],
    ]);
    expect(nodeState(hack(enc, s, ids.b!, 1), ids.al!).fired).toBeFalsy();
    expect(nodeState(hack(enc, s, ids.a!, 1), ids.al!).fired).toBe(true);
  });

  it('hacking a countermeasure disarms it', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 1 }], ['al', 'alarm', { variant: 'siren', hidden: false, guards: ['d'] }]]);
    const s2 = hack(enc, s, ids.al!, 30);
    expect(nodeState(s2, ids.al!).disarmed).toBe(true);
    expect(nodeState(hack(enc, s2, ids.d!, 1), ids.al!).fired).toBeFalsy();
  });

  it('feedback fires on a failure by 5 or more and is cleansed against the base DC', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 3 }], ['fb', 'feedback', { tier: 3, guards: ['d'] }]]);
    expect(hack(enc, s, ids.d!, 11).hackers.h1!.feedback).toBe(false);
    const s2 = hack(enc, s, ids.d!, 10);
    expect(s2.hackers.h1!.feedback).toBe(true);
    expect(s2.hackers.h1!.feedbackDc).toBe(15);
    expect(cleanseFeedback(s2, eg, T(14)).session.hackers.h1!.feedback).toBe(true);
    expect(cleanseFeedback(s2, eg, T(15)).session.hackers.h1!.feedback).toBe(false);
  });

  it('shockgrid announces saves at the node DC and rolls 1d6 per tier', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 1 }], ['sg', 'shockgrid', { tier: 4, guards: ['d'] }]]);
    const line = hack(enc, s, ids.d!, 1).log.find((l) => l.event === 'shockgrid')!;
    expect(line.text).toMatch(/DC 15 Constitution/);
    expect(line.text).toMatch(/\(4d6\)/);
  });

  it('lockout fires at the failure threshold, blocks hacking, and can be bypassed by hand', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 1 }], ['lk', 'lockout', { tier: 2, hidden: true }]]);
    let s2 = hack(enc, hack(enc, s, ids.d!, 1), ids.d!, 1);
    expect(s2.lockout).toBeNull();
    s2 = hack(enc, s2, ids.d!, 1);
    expect(s2.lockout).not.toBeNull();
    expect(attemptBlock(enc, s2, ids.d!)).toBe('locked-out');
    expect(lockoutBypass(enc, s2, eg, T(12)).session.lockout).not.toBeNull();
    expect(lockoutBypass(enc, s2, eg, T(13)).session.lockout).toBeNull();
  });

  it('Purge Protocol warns, allows one copy, then erases every data file after a round', () => {
    const { enc, ids, s } = net([
      ['a', 'data', { locked: false, content: 'alpha' }],
      ['b', 'data', { locked: false, content: 'bravo' }],
      ['c', 'data', { tier: 1, content: 'charlie' }],
      ['pp', 'wipe', { tier: 2, trigger: 'fail', guards: ['c'] }],
    ]);
    let s2 = hack(enc, s, ids.c!, 1);
    expect(s2.purge).not.toBeNull();
    const copy = purgeCopy(enc, s2, eg, [ids.a!, ids.b!], T(13));
    expect(copy.copied).toEqual([ids.a]);
    expect(() => purgeCopy(enc, copy.session, eg, [ids.b!], T(30))).toThrow(/used/);
    s2 = nextRound(enc, copy.session, eg);
    expect(s2.purge).toBeNull();
    for (const k of ['a', 'b', 'c']) expect(nodeState(s2, ids[k]!).erased).toBe(true);
    const pv = playerView(enc, s2, eg);
    expect(pv.nodes.find((n) => n.id === ids.a)!.content).toBeUndefined();
    expect(pv.copied.map((c) => c.content)).toEqual(['alpha']);
    expect(nodeState(gmRestoreData(s2, eg), ids.a!).erased).toBeFalsy();
  });

  it('a purge copy that beats the DC by 5 saves two files', () => {
    const { enc, ids, s } = net([
      ['a', 'data', { locked: false }],
      ['b', 'data', { locked: false }],
      ['pp', 'wipe', { tier: 2 }],
    ]);
    const s2 = gmFireTrap(enc, s, eg, ids.pp!, { now: 0 });
    expect(purgeCopy(enc, s2, eg, [ids.a!, ids.b!], T(18)).copied).toHaveLength(2);
  });

  it('Trace counts down by rounds and fires its final effect', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 1 }], ['tr', 'trace', { tier: 2, guards: ['d'], variant: 'located' }]], { traceRounds: 2 });
    let s2 = hack(enc, s, ids.d!, 1);
    expect(s2.trace?.remaining).toBe(2);
    s2 = nextRound(enc, s2, eg);
    expect(s2.trace?.remaining).toBe(1);
    s2 = nextRound(enc, s2, eg);
    expect(s2.trace).toBeNull();
    expect(s2.log.some((l) => l.event === 'traceLocated')).toBe(true);
  });

  it('fighting the trace adds 1 round, 2 on a big success, and loses one on a bad failure', () => {
    const { enc, ids, s } = net([['tr', 'trace', { tier: 2 }]]);
    const s2 = gmFireTrap(enc, s, eg, ids.tr!, { now: 0 });
    expect(traceAction(enc, s2, eg, T(13)).session.trace!.remaining).toBe(6);
    expect(traceAction(enc, s2, eg, T(18)).session.trace!.remaining).toBe(7);
    expect(traceAction(enc, s2, eg, T(9)).session.trace!.remaining).toBe(5);
    expect(traceAction(enc, s2, eg, T(8)).session.trace!.remaining).toBe(4);
  });

  it('disconnecting stops the trace but locks the hacker out', () => {
    const { enc, ids, s } = net([['tr', 'trace', {}], ['d', 'data', {}]]);
    const s2 = disconnect(gmFireTrap(enc, s, eg, ids.tr!, { now: 0 }), eg);
    expect(s2.trace).toBeNull();
    expect(s2.hackers.h1!.status).toBe('locked-out');
    expect(attemptBlock(enc, s2, ids.d!)).toBe('disconnected');
    expect(gmReconnect(s2, eg, 'h1').hackers.h1!.status).toBe('connected');
  });

  it('real-time trace fires when its time is up, and pausing stops the clock', () => {
    const { enc, ids, s } = net([['tr', 'trace', { variant: 'lockout' }]], { timeMode: 'seconds', traceSeconds: 60 });
    const s2 = gmFireTrap(enc, s, eg, ids.tr!, { now: 1000 });
    expect(s2.trace).toMatchObject({ unit: 'seconds', endsAt: 61000 });
    expect(tick(enc, s2, eg, { now: 60000 })).toBe(s2);
    const paused = setPaused(s2, 'trace', true, 31000);
    expect(paused.trace).toMatchObject({ remaining: 30, endsAt: null });
    expect(tick(enc, paused, eg, { now: 999999 })).toBe(paused);
    const resumed = setPaused(paused, 'trace', false, 100000);
    expect(resumed.trace!.endsAt).toBe(130000);
    const done = tick(enc, resumed, eg, { now: 130000 });
    expect(done.trace).toBeNull();
    expect(done.hackers.h1!.status).toBe('locked-out');
  });

  it('Fake Shell turns a narrow success into a decoy that players cannot tell apart', () => {
    const { enc, ids, s } = net([
      ['dir', 'directory', { tier: 1 }],
      ['inner', 'data', { parent: 'dir', locked: false, content: 'real' }],
      ['fs', 'fake-shell', { guards: ['dir'], content: 'fake records' }],
    ]);
    const s2 = hack(enc, s, ids.dir!, 13);
    expect(nodeState(s2, ids.dir!).decoy).toBe(ids.fs);
    expect(nodeState(s2, ids.inner!).discovered).toBe(false);
    const pv = playerView(enc, s2, eg);
    const dirV = pv.nodes.find((n) => n.id === ids.dir)!;
    expect(dirV.unlocked).toBe(true);
    expect(dirV.content).toBe('fake records');
    expect(JSON.stringify(pv)).not.toMatch(/decoy|Fake Shell/i);
    // A big success is never fooled
    expect(nodeState(hack(enc, s, ids.dir!, 17), ids.dir!).decoy).toBeUndefined();
    // Spotting it: Investigation at DC + 3
    expect(nodeState(spotDecoy(enc, s2, eg, ids.dir!, T(14)).session, ids.dir!).decoy).toBe(ids.fs);
    const spotted = spotDecoy(enc, s2, eg, ids.dir!, T(15)).session;
    expect(nodeState(spotted, ids.dir!)).toMatchObject({ unlocked: false });
    expect(spotted.log.at(-1)!.event).toBe('decoySpotted');
  });
});

describe('threats and CP', () => {
  const spec: Parameters<typeof net>[0] = [
    ['d', 'data', { tier: 1 }],
    ['th', 'threat', { tier: 4, hidden: true, guards: ['d'] }],
  ];

  it('stats come from tier: integrity 1 + tier/3 rounded up, 1d6 per 2 tiers', () => {
    expect([0, 1, 3, 4, 10].map((t) => eg.threatStats(t).integrity)).toEqual([1, 2, 2, 3, 5]);
    expect([0, 2, 5, 10].map((t) => eg.threatStats(t).damageDice)).toEqual([1, 1, 2, 5]);
    expect(eg.maxCp(3, 2)).toBe(18);
  });

  it('goes hostile on a failed check, then attacks remove integrity until it is deleted', () => {
    const { enc, ids, s } = net(spec);
    let s2 = hack(enc, s, ids.d!, 1);
    expect(s2.threats[ids.th!]!.hostile).toBe(true);
    expect(nodeState(s2, ids.th!).discovered).toBe(true);
    s2 = threatAction(enc, s2, eg, ids.th!, 'attack', T(15)).session;
    expect(s2.threats[ids.th!]!.integrity).toBe(2);
    s2 = threatAction(enc, s2, eg, ids.th!, 'attack', T(20)).session;
    expect(nodeState(s2, ids.th!).destroyed).toBe(true);
    expect(s2.threats[ids.th!]!.hostile).toBe(false);
  });

  it('failed attacks cost CP and 0 CP causes a dive crash', () => {
    const { enc, ids, s } = net(spec);
    let s2 = gmUpdateHacker(hack(enc, s, ids.d!, 1), eg, 'h1', { cp: 1 });
    s2 = threatAction(enc, s2, eg, ids.th!, 'attack', T(1), { rng: rng() }).session;
    expect(s2.hackers.h1!.cp).toBe(0);
    expect(s2.hackers.h1!.status).toBe('crashed');
    expect(s2.log.some((l) => l.event === 'diveCrashBasic')).toBe(true);
    expect(() => threatAction(enc, s2, eg, ids.th!, 'attack', T(30))).toThrow(/not connected/);
  });

  it('evade avoids damage on success; process restores CP', () => {
    const { enc, ids, s } = net(spec);
    let s2 = gmUpdateHacker(hack(enc, s, ids.d!, 1), eg, 'h1', { cp: 5 });
    expect(threatAction(enc, s2, eg, ids.th!, 'evade', T(15)).session.hackers.h1!.cp).toBe(5);
    s2 = threatAction(enc, s2, eg, ids.th!, 'process', T(15), { rng: rng() }).session;
    expect(s2.hackers.h1!.cp).toBeGreaterThan(5);
  });

  it('deep dive with deep-dive damage rolls 2d10 psychic', () => {
    const { enc, ids, s } = net(spec, { connection: 'deep', deepDiveDamage: true });
    expect(s.connection).toBe('deep');
    let s2 = gmUpdateHacker(hack(enc, s, ids.d!, 1), eg, 'h1', { cp: 1 });
    s2 = threatAction(enc, s2, eg, ids.th!, 'attack', T(1), { rng: rng() }).session;
    expect(s2.log.some((l) => l.event === 'diveCrashDeep')).toBe(true);
    expect(s2.log.some((l) => l.event === 'deepDiveDamage')).toBe(true);
  });

  it('GM can make a threat hostile and track HP by hand', () => {
    const { enc, ids, s } = net(spec);
    const s2 = gmSetThreat(enc, s, eg, ids.th!, { hostile: true, gmHp: 22 });
    expect(s2.threats[ids.th!]).toMatchObject({ hostile: true, gmHp: 22 });
  });

  it('extra hackers get their own CP and failures', () => {
    const { enc, ids, s } = net(spec);
    let s2 = gmAddHacker(s, eg, 'Vex', 4, 3);
    expect(s2.hackers.h2!.maxCp).toBe(21);
    s2 = hack(enc, s2, ids.d!, 1, { actor: 'h2' });
    expect(s2.hackers.h2!.failures).toBe(1);
    expect(s2.hackers.h1!.failures).toBe(0);
  });
});

describe('modules, specials and modifiers', () => {
  it('control nodes log their effect when used, and decoys do nothing', () => {
    const { enc, ids, s } = net([['door', 'control', { variant: 'door', locked: false, content: 'The cargo door slides open.' }]]);
    expect(useControl(enc, s, eg, ids.door!).log.at(-1)!.text).toMatch(/cargo door/);
  });

  it('Reveal shows concealed nodes; Diagnose shows all DCs; Search finds by name', () => {
    const { enc, ids, s } = net([
      ['rev', 'reveal', { locked: false, hidden: true }],
      ['dia', 'diagnose', { tier: 1 }],
      ['srch', 'search', { tier: 1 }],
      ['secret', 'data', { hidden: true, name: 'Payroll' }],
      ['other', 'data', { hidden: true, name: 'Crew roster', parent: 'dia' }],
    ]);
    expect(playerView(enc, s, eg).nodes.find((n) => n.id === ids.dia)!.dc).toBeUndefined();
    const s2 = hack(enc, s, ids.dia!, 30);
    expect(s2.showAllDcs).toBe(true);
    expect(playerView(enc, s2, eg).nodes.find((n) => n.id === ids.srch)!.dc).toBe(12);

    const s3 = hack(enc, s, ids.srch!, 30);
    expect(() => search(enc, s, eg, 'pay')).toThrow();
    const found = search(enc, s3, eg, 'PAY');
    expect(found.found.map((n) => n.id)).toEqual([ids.secret]);

    const revealEnc = { ...enc, nodes: enc.nodes.map((n) => (n.id === ids.rev ? { ...n, hidden: false, locked: true } : n)) };
    const s4 = attemptHack(revealEnc, startSession(revealEnc, eg), eg, ids.rev!, T(30)).session;
    expect(nodeState(s4, ids.secret!).discovered).toBe(true);
  });

  it('situation modifiers change the DC', () => {
    const { enc, ids, s } = net([['d', 'data', { tier: 3 }]]);
    expect(attemptHack(enc, s, eg, ids.d!, T(13, { modifiers: ['port'] })).result.dc).toBe(13);
    expect(attemptHack(enc, s, eg, ids.d!, T(13, { modifiers: ['rushing'] })).result.dc).toBe(20);
    expect(attemptHack(enc, s, eg, ids.d!, T(13, { modifiers: ['credentials'] })).result.dc).toBe(15);
    const dcMode = { ...enc, settings: { modCredentials: 'dc' } };
    expect(attemptHack(dcMode, s, eg, ids.d!, T(13, { modifiers: ['credentials'] })).result.dc).toBe(10);
  });

  it('skill nodes use the tier DC', () => {
    const { enc, ids, s } = net([['sk', 'skill', { tier: 5, skill: 'mechanics' }]]);
    expect(attemptHack(enc, s, eg, ids.sk!, T(18)).result.success).toBe(true);
  });
});

describe('GM view vs player view', () => {
  it('the GM view shows everything, the player view does not', () => {
    const { enc, ids, s } = net([['d', 'data', { hidden: true, password: 'pw', content: 'secret' }]]);
    const gm = buildView(enc, s, eg, { gm: true });
    expect(gm.nodes.find((n) => n.id === ids.d)!.gm!.password).toBe('pw');
    const pv = playerView(enc, s, eg);
    expect(pv.nodes.find((n) => n.id === ids.d)).toBeUndefined();
    expect(JSON.stringify(pv)).not.toMatch(/"gm":\{/);
  });
});

describe('demo network', () => {
  it('is valid, uses every node type, and plays', async () => {
    const { demoEncounter } = await import('../src/app/sample');
    const { validateGraph, NODE_TYPES } = await import('../src/engine');
    const enc = demoEncounter(eg);
    expect(validateGraph(enc, eg)).toEqual([]);
    expect(new Set(enc.nodes.map((n) => n.type))).toEqual(new Set(NODE_TYPES));
    expect(() => startSession(enc, eg)).not.toThrow();
  });
});
