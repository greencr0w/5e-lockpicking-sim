import { addNode, createEncounter } from '../src/engine';
import type { CheckInput, Encounter, NetNode, Ruleset } from '../src/engine';
import { esperGenesis } from './fixtures/esper-genesis';

/** Engine tests run against the Esper Genesis fixture; dnd5e-locks has its own tests. */
export const eg = esperGenesis;

export const total = (n: number): CheckInput => ({ total: n, mode: 'normal' });

/**
 * Entry
 *  ├─ dir (tier 1, locked)
 *  │   ├─ file (tier 1 data, locked)
 *  │   └─ secret (data, hidden)
 *  └─ fw (tier 3 firewall)
 *      └─ open (data, unlocked)
 *          └─ deep (data, locked)
 */
export function sampleNetwork(ruleset: Ruleset = eg): { enc: Encounter; ids: Record<string, string> } {
  let enc = createEncounter(ruleset, 'Test net');
  const ids: Record<string, string> = { entry: enc.nodes[0]!.id };
  const add = (key: string, type: NetNode['type'], partial: Partial<NetNode>) => {
    const r = addNode(enc, type, partial);
    enc = r.encounter;
    ids[key] = r.node.id;
  };
  add('dir', 'directory', { name: 'dir', tier: 1 });
  add('file', 'data', { name: 'file', tier: 1, parentId: ids.dir, content: 'The codes are 1234' });
  add('secret', 'data', { name: 'secret', tier: 1, parentId: ids.dir, hidden: true, content: 'hidden' });
  add('fw', 'firewall', { name: 'fw', tier: 3 });
  add('open', 'data', { name: 'open', parentId: ids.fw, locked: false, content: 'open text' });
  add('deep', 'data', { name: 'deep', tier: 2, parentId: ids.open, content: 'deep text' });
  return { enc, ids };
}
