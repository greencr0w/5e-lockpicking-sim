import { addNode, createEncounter } from '../engine';
import type { Encounter, NetNode, Ruleset } from '../engine';

type Spec = [key: string, type: NetNode['type'], parent: string, x: number, y: number, partial?: Partial<NetNode> & { guardKeys?: string[] }];

/** A ready-made network that uses every node type, for trying the app out. */
export function demoEncounter(ruleset: Ruleset): Encounter {
  let enc = createEncounter(ruleset, 'Demo: Kessler Freight Hub');
  enc = { ...enc, nodes: enc.nodes.map((n) => ({ ...n, position: { x: 680, y: 0 } })) };
  const ids: Record<string, string> = { entry: enc.nodes[0]!.id };
  const specs: Spec[] = [
    ['lobby', 'directory', 'entry', 160, 160, { name: 'Lobby Kiosk', tier: 0, content: 'Welcome to Kessler Freight. Have a productive shift.' }],
    ['visitors', 'data', 'lobby', 0, 320, { name: 'Visitor Log', tier: 0, content: 'Day 41: inspector Vahn, 09:40. Escorted to Ops.\nDay 42: no visitors. Captain says the password is still "aurora". Change it, Captain.' }],
    ['door', 'control', 'lobby', 170, 320, { name: 'Cargo Bay Door', tier: 1, variant: 'door', content: 'The cargo bay door grinds open.' }],
    ['reveal', 'reveal', 'lobby', 320, 320, { name: 'Diagnostic Port', tier: 1 }],
    ['fw', 'firewall', 'entry', 680, 160, { name: 'Perimeter Firewall', tier: 2 }],
    ['lock', 'lockout', 'entry', 1180, 160, { name: 'Terminal Lockout', tier: 2 }],
    ['sec', 'security', 'fw', 480, 320, { name: 'SysOp Daemon', tier: 3 }],
    ['crew', 'directory', 'fw', 660, 320, { name: 'Crew Records', tier: 2 }],
    ['ops', 'directory', 'fw', 900, 320, { name: 'Operations', tier: 3 }],
    ['core', 'directory', 'fw', 1240, 320, { name: 'Core Systems', tier: 4 }],
    ['search', 'search', 'fw', 1420, 320, { name: 'Index Search', tier: 1 }],
    ['log', 'data', 'crew', 480, 480, { name: "Captain's Log", tier: 2, password: 'aurora', content: 'The shipment in bay 3 is not machine parts. Do not let the inspector see the manifest.' }],
    ['payroll', 'data', 'crew', 640, 480, { name: 'Payroll', tier: 1, membersOnly: true, content: 'Bonus to dock crew for "discretion": 4,000 credits each.' }],
    ['alarm', 'alarm', 'crew', 800, 480, { name: 'Records Alarm', tier: 2, variant: 'siren' }],
    ['camera', 'control', 'ops', 900, 640, { name: 'Camera Grid', tier: 3, variant: 'camera', content: 'Cameras on decks 1 to 3 loop the last ten minutes.' }],
    ['hatch', 'skill', 'ops', 960, 480, { name: 'Maintenance Hatch', tier: 2, skill: 'mechanics', locked: true, content: 'The hatch opens onto a crawlspace to the core.' }],
    ['turret', 'control', 'ops', 1080, 640, { name: 'Bay Turret', tier: 4, variant: 'turret', content: 'The bay turret powers down.' }],
    ['feedback', 'feedback', 'ops', 1120, 480, { name: 'Ops Feedback', tier: 3, guardKeys: ['camera', 'turret'] }],
    ['diag', 'diagnose', 'ops', 760, 640, { name: 'Diagnostics', tier: 2 }],
    ['root', 'root', 'core', 1240, 480, { name: 'Root Shell', tier: 4 }],
    ['manifest', 'data', 'core', 1420, 480, { name: 'Cargo Manifest', tier: 4, content: 'Bay 3: 12 crates, Crucible-grade esper resonators. Destination: unlisted.' }],
    ['shell', 'fake-shell', 'core', 1600, 480, { name: 'Decoy Shell', tier: 4, guardKeys: ['manifest'], content: 'Bay 3: 12 crates, agricultural machine parts. Destination: Tarsis Colony.' }],
    ['purge', 'wipe', 'core', 1420, 640, { name: 'Purge Protocol', tier: 3, trigger: 'fail', guardKeys: ['manifest'] }],
    ['trace', 'trace', 'core', 1600, 640, { name: 'Intrusion Trace', tier: 3, variant: 'located', guardKeys: ['core'] }],
    ['watchdog', 'threat', 'core', 1240, 640, { name: 'Watchdog ICE', tier: 4, guardKeys: ['root'] }],
    ['shock', 'shockgrid', 'core', 1060, 800, { name: 'Core Shockgrid', tier: 3, guardKeys: ['root'], trigger: 'fail5' }],
  ];
  for (const [key, type, parent, x, y, partial = {}] of specs) {
    const { guardKeys, ...rest } = partial;
    const r = addNode(enc, type, { ...rest, parentId: ids[parent], position: { x, y }, guards: (guardKeys ?? []).map((k) => ids[k]!) });
    enc = r.encounter;
    ids[key] = r.node.id;
  }
  return enc;
}
