import { describe, expect, it } from 'vitest';
import { ImportError, exportEncounter, exportLibrary, importFile } from '../src/engine';
import { sampleNetwork } from './helpers';

describe('export and import', () => {
  it('round-trips a single encounter', () => {
    const { enc } = sampleNetwork();
    expect(importFile(exportEncounter(enc))).toEqual([enc]);
  });

  it('round-trips a library', () => {
    const a = sampleNetwork().enc;
    const b = sampleNetwork().enc;
    expect(importFile(exportLibrary([a, b]))).toEqual([a, b]);
  });

  it('rejects files that are not JSON or not ours', () => {
    expect(() => importFile('nope')).toThrow(ImportError);
    expect(() => importFile('{"hello":1}')).toThrow(/not an encounter/);
  });

  it('rejects broken networks with a readable reason', () => {
    const { enc } = sampleNetwork();
    const broken = { ...enc, nodes: enc.nodes.filter((n) => n.type !== 'entry') };
    expect(() => importFile(JSON.stringify({ kind: 'eghs-encounter', encounter: broken }))).toThrow(/entry/);
  });

  it('rejects unknown node types', () => {
    const { enc } = sampleNetwork();
    const bad = { ...enc, nodes: [...enc.nodes, { ...enc.nodes[1], id: 'x', type: 'banana' }] };
    expect(() => importFile(JSON.stringify(bad))).toThrow(/banana/);
  });

  it('refuses files from a newer format', () => {
    const { enc } = sampleNetwork();
    expect(() => importFile(JSON.stringify({ ...enc, formatVersion: 99 }))).toThrow(/newer version/);
  });

  it('fills defaults for missing optional fields', () => {
    const { enc } = sampleNetwork();
    const slim = {
      ...enc,
      nodes: enc.nodes.map(({ id, type, parentId, tier }) => ({ id, type, parentId, tier })),
    };
    const [out] = importFile(JSON.stringify(slim));
    expect(out!.nodes[1]!.locked).toBe(true);
    expect(out!.nodes[0]!.visibleAtStart).toBe(true);
    expect(out!.nodes[1]!.guards).toEqual([]);
  });
});
