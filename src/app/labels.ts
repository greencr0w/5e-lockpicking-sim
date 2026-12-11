/**
 * Display names for part types. The engine keeps the hacking sim's type ids
 * (directory, firewall, root...) so fixes port across; players and GMs only see these.
 */
export const TYPE_LABEL: Record<string, string> = {
  entry: 'Lock face',
  directory: 'Pin',
  data: 'Contents',
  firewall: 'Ward',
  root: 'Bolt',
  control: 'Mechanism',
  security: 'Arcane Lock',
  threat: 'Guardian',
  skill: 'Other approach',
  alarm: 'Alarm',
  feedback: 'Poison needle',
  shockgrid: 'Blade or dart trap',
  lockout: 'Jamming plate',
  wipe: 'Acid vial',
  'fake-shell': 'False set',
  trace: 'Patrol',
  reveal: 'Inspect',
  diagnose: 'Feel the pins',
  search: 'Detect Magic',
};

/** Part categories for the editor's type picker. */
export const CATEGORY_LABEL: Record<string, string> = {
  network: 'Lock parts',
  module: 'Behind the lock',
  countermeasure: 'Traps',
  special: 'Aids',
};
