import { describe, expect, it } from 'vitest';
import { addNode, createEncounter } from '../src/engine';
import { rootDc } from '../src/rulesets/esper-genesis';
import { eg } from './helpers';

describe('Esper Genesis ruleset', () => {
  it('maps tiers 0 to 10 to the DCs in the plan', () => {
    expect(eg.tiers.map((t) => t.dc)).toEqual([10, 12, 13, 15, 15, 18, 18, 21, 21, 25, 25]);
  });

  it('has the root DCs from the plan', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(rootDc)).toEqual([10, 17, 18, 20, 20, 26, 26, 31, 31, 35, 35]);
  });

  it('uses the tier DC for ordinary nodes', () => {
    const enc = createEncounter(eg);
    const { node } = addNode(enc, 'directory', { tier: 5 });
    expect(eg.nodeDc(node, { encounter: enc })).toBe(18);
  });

  it('adds the firewall bonus (+2 by default) to firewall nodes', () => {
    const enc = createEncounter(eg);
    const { node } = addNode(enc, 'firewall', { tier: 3 });
    expect(eg.nodeDc(node, { encounter: enc })).toBe(17);
  });

  it('lets the GM change the firewall bonus per encounter', () => {
    const enc = { ...createEncounter(eg), settings: { firewallBonus: 5 } };
    const { node } = addNode(enc, 'firewall', { tier: 0 });
    expect(eg.nodeDc(node, { encounter: enc })).toBe(15);
  });

  it('uses a custom DC exactly as entered, even on a firewall', () => {
    const enc = createEncounter(eg);
    const { node } = addNode(enc, 'firewall', { tier: 3, customDc: 22 });
    expect(eg.nodeDc(node, { encounter: enc })).toBe(22);
  });

  it('meets the DC on a tie', () => {
    expect(eg.resolveCheck({ total: 15, mode: 'normal' }, 15)).toEqual({ dc: 15, total: 15, success: true, margin: 0 });
    expect(eg.resolveCheck({ total: 9, mode: 'normal' }, 15).margin).toBe(-6);
  });

  it('keeps the higher die with advantage and the lower with disadvantage', () => {
    expect(eg.totalFromDice([4, 17], 5, 'advantage')).toBe(22);
    expect(eg.totalFromDice([4, 17], 5, 'disadvantage')).toBe(9);
    expect(eg.totalFromDice([11], 3, 'normal')).toBe(14);
    expect(eg.diceForMode('normal')).toBe(1);
    expect(eg.diceForMode('advantage')).toBe(2);
    expect(eg.diceForMode('disadvantage')).toBe(2);
  });

  it('lists the 18 Esper Genesis skills with icons', () => {
    expect(eg.skills).toHaveLength(18);
    expect(new Set(eg.skills.map((s) => s.icon)).size).toBe(18);
    expect(eg.skills.map((s) => s.name)).toContain('Xenobiology');
  });
});
