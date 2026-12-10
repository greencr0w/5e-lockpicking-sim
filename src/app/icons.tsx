import type { NodeType } from '../engine';

// Local, checked SVGs (fill="currentColor"), so they can be inlined and coloured by CSS.
const raw = import.meta.glob('./icons/**/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const ICONS: Record<string, string> = Object.fromEntries(
  Object.entries(raw).map(([path, svg]) => [path.replace('./icons/', '').replace('.svg', ''), svg]),
);

export const NODE_ICON: Record<NodeType, string> = {
  entry: 'core/entry',
  directory: 'core/directory',
  firewall: 'core/firewall',
  root: 'core/root',
  data: 'module/data',
  control: 'module/control-generic',
  security: 'module/security',
  threat: 'module/control-robot',
  skill: 'skill/computers',
  alarm: 'trap/alarm',
  feedback: 'trap/feedback',
  shockgrid: 'trap/shockgrid',
  lockout: 'trap/lockout',
  wipe: 'trap/wipe',
  'fake-shell': 'trap/fake-shell',
  reveal: 'special/reveal',
  diagnose: 'special/diagnose',
  trace: 'special/trace',
  search: 'special/search',
};

export function Icon({ name, title, className }: { name: string; title?: string; className?: string }) {
  const svg = ICONS[name];
  if (!svg) return <span className={`icon icon-missing ${className ?? ''}`}>?</span>;
  return (
    <span
      className={`icon ${className ?? ''}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      title={title}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export const iconNames = () => Object.keys(ICONS).sort();
