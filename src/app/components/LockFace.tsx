import type { View } from '../../engine';
import { isCountermeasure } from '../../engine';
import { Icon, iconFor } from '../icons';
import { TYPE_LABEL } from '../labels';

/**
 * The lock as the picker sees it: a cut-away of the cylinder with one chamber per
 * pin or ward, the shear line, and the bolt at the end. Pins in order left to right
 * (by their place on the map). A false set looks set to players; only the GM sees
 * it marked. Everything else the party has found is listed below as small plates.
 */
export function LockFace({
  view,
  gm,
  selectedId,
  onSelect,
  flash,
}: {
  view: View;
  gm: boolean;
  selectedId: string | null;
  onSelect(id: string | null): void;
  /** The last pick result, briefly: sparks at the shear line on a set, the pick slipping on a miss. */
  flash?: { id: string; kind: 'success' | 'failure' | 'near' } | null;
}) {
  const visible = view.nodes.filter((n) => !n.erased);
  const pins = visible.filter((n) => n.type === 'directory' || n.type === 'firewall').sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
  const bolts = visible.filter((n) => n.type === 'root');
  const others = visible.filter((n) => !pins.includes(n) && !bolts.includes(n) && n.type !== 'entry');
  const entry = visible.find((n) => n.type === 'entry');
  const boltOpen = view.root || bolts.some((b) => b.unlocked);

  const CH = 84; // chamber pitch
  const left = 110;
  const width = left + Math.max(1, pins.length) * CH + 170;
  const H = 290;
  const shear = 128; // y of the shear line
  const plugTop = shear;
  const plugBottom = 200;

  return (
    <div className={`lockface lockface--maker-${view.maker ?? 'none'} lockface--cond-${view.condition ?? 'sound'} ${view.needsTreatment ? 'is-untreated' : ''}`}>
      <svg className="lockface__svg" viewBox={`0 0 ${width} ${H}`} role="group" aria-label="Lock face">
        <defs>
          <linearGradient id="lf-brass" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#c89b5c" />
            <stop offset="1" stopColor="#7d5528" />
          </linearGradient>
          <linearGradient id="lf-iron" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#3a3027" />
            <stop offset="1" stopColor="#1a1410" />
          </linearGradient>
          <linearGradient id="lf-plug" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2a221b" />
            <stop offset="1" stopColor="#120e0b" />
          </linearGradient>
        </defs>

        {/* Housing, with a rivet in each corner */}
        <rect x={20} y={30} width={width - 40} height={200} className="lf-housing" />
        {[
          [32, 42],
          [width - 32, 42],
          [32, 218],
          [width - 32, 218],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={5} className="lf-rivet" />
        ))}
        {view.daemonActive && <rect x={14} y={24} width={width - 28} height={212} className="lf-arcane" />}
        <MakerMark maker={view.maker ?? "none"} x={56} y={70} />
        <Condition condition={view.condition ?? 'sound'} untreated={!!view.needsTreatment} width={width} />
        {/* Plug (turns when every pin is set) */}
        <rect x={left - 30} y={plugTop} width={pins.length * CH + 40} height={plugBottom - plugTop} fill="url(#lf-plug)" className="lf-plug" />
        <line x1={left - 30} x2={left + pins.length * CH + 10} y1={shear} y2={shear} className="lf-shear" />
        {/* Keyway */}
        <g className="lf-keyway" onClick={() => entry && onSelect(entry.id)}>
          <circle cx={56} cy={150} r={14} />
          <path d="M49 156 L63 156 L60 186 L52 186 Z" />
        </g>

        {/* Bolt (drawn under the pins so a drawn bolt never covers one) */}
        {bolts.length > 0 || pins.length > 0 ? (
          <g className={`lf-bolt ${boltOpen ? 'is-open' : ''}`} onClick={() => bolts[0] && onSelect(bolts[0].id)} role="button" aria-label={boltOpen ? 'Bolt drawn' : 'Bolt shot'}>
            <rect x={width - 150} y={140} width={110} height={34} fill="url(#lf-brass)" className="lf-bolt__bar" />
            <rect x={width - 40} y={130} width={18} height={54} className="lf-strike" />
            <text x={width - 95} y={256} className="lf-label">
              {bolts[0]?.name ?? 'Bolt'}
            </text>
          </g>
        ) : null}
        {pins.map((p, i) => {
          const x = left + i * CH;
          const set = p.unlocked;
          const ward = p.type === 'firewall';
          const falseSet = gm && !!p.gm?.decoyOf;
          // A set pin sits with its split exactly on the shear line; an unset one blocks it.
          const split = set ? shear : shear + 22;
          const keyTop = split;
          const driverBottom = split;
          const cls = ['lf-pin', flash?.id === p.id && flash.kind === 'near' ? 'is-near' : '', set ? 'is-set' : 'is-unset', p.hackable ? 'is-ready' : '', selectedId === p.id ? 'is-selected' : '', falseSet ? 'is-false' : ''].join(' ');
          return (
            <g key={p.id} className={cls} onClick={() => onSelect(p.id)} role="button" aria-label={`${p.name}: ${set ? 'set' : 'not set'}`}>
              <rect x={x + 8} y={40} width={CH - 16} height={plugBottom - 40 - 6} className="lf-chamber" />
              {/* Spring */}
              <path d={springPath(x + CH / 2, 46, driverBottom - 46 - 44)} className="lf-spring" />
              {/* Driver pin */}
              {ward ? (
                <path d={spoolPath(x + CH / 2, driverBottom - 44, 44)} className="lf-driver" />
              ) : (
                <rect x={x + CH / 2 - 9} y={driverBottom - 44} width={18} height={44} rx={3} className="lf-driver" />
              )}
              {/* Key pin */}
              <path d={`M${x + CH / 2 - 9} ${keyTop} h18 v${plugBottom - 14 - keyTop} l-9 10 l-9 -10 z`} className="lf-keypin" />
              <text x={x + CH / 2} y={256} className="lf-label">
                {p.name.length > 12 ? `${p.name.slice(0, 11)}…` : p.name}
              </text>
              {p.dc !== undefined && (
                <text x={x + CH / 2} y={278} className="lf-dc">
                  DC {p.dc}
                </text>
              )}
              {flash?.id === p.id && flash.kind === 'success' && (
                <g key={`spark-${flash.id}`} className="lf-sparks" pointerEvents="none">
                  {[-60, -25, 0, 25, 60, 150, 205].map((a, k) => (
                    <line
                      key={k}
                      x1={x + CH / 2}
                      y1={shear}
                      x2={x + CH / 2 + Math.cos(((a - 90) * Math.PI) / 180) * (14 + (k % 3) * 5)}
                      y2={shear + Math.sin(((a - 90) * Math.PI) / 180) * (14 + (k % 3) * 5)}
                    />
                  ))}
                </g>
              )}
              {falseSet && (
                <text x={x + CH / 2} y={36} className="lf-false">
                  FALSE
                </text>
              )}
            </g>
          );
        })}

        {/* Tension wrench in the bottom of the keyway, and a hook pick reaching the chosen pin */}
        {(() => {
          const i = pins.findIndex((p) => p.id === selectedId);
          if (i < 0 || pins[i]!.unlocked) return null;
          const px = left + i * CH + CH / 2;
          return (
            <g className={`lf-tools ${flash?.kind === 'failure' && flash.id === pins[i]!.id ? 'is-slip' : ''}`} pointerEvents="none">
              <path d={`M18 ${plugBottom - 8} H64 V${plugBottom - 22}`} className="lf-wrench" />
              <path d={`M8 ${plugBottom - 30} L${px - 14} ${plugBottom - 30} Q${px - 4} ${plugBottom - 30} ${px - 2} ${plugBottom - 44}`} className="lf-pick" />
            </g>
          );
        })()}

        {view.mimicAwake && <MimicMouth cx={56} cy={158} />}
        {view.lockout && (
          <text x={width / 2} y={24} className="lf-jammed">
            JAMMED
          </text>
        )}
      </svg>
      <p className="lockface__caption">
        {boltOpen ? 'The bolt is drawn. The lock is open.' : pins.length ? 'Choose a pin to work it. Set every pin and the bolt draws back.' : ''}
      </p>
      {view.loot && (boltOpen || gm) && (
        <div className={`lockface__loot ${boltOpen ? 'is-open' : 'is-gm'}`}>
          <p className="lockface__loot-title">{boltOpen ? 'Behind the lock' : 'Behind the lock (only you can see this until it opens)'}</p>
          <p>{view.loot}</p>
        </div>
      )}
      {others.length > 0 && (
        <div className="lockface__others">
          {[...others.filter((n) => !isCountermeasure(n.type)), ...others.filter((n) => isCountermeasure(n.type))].map((n) => (
            <button
              key={n.id}
              className={`lf-chip ${n.unlocked ? 'is-open' : ''} ${isCountermeasure(n.type) ? 'is-trap' : ''} ${selectedId === n.id ? 'is-selected' : ''} ${n.puzzle && !n.puzzle.solved && !n.unlocked ? 'has-puzzle' : ''}`}
              onClick={() => onSelect(n.id)}
              title={TYPE_LABEL[n.type]}
            >
              <Icon name={iconFor(n)} /> {n.name}
            </button>
          ))}
        </div>
      )}
      {pins.length === 0 && <p className="hint lockface__empty">No pins found yet. Start at the keyhole.</p>}
    </div>
  );
}

function springPath(cx: number, top: number, len: number): string {
  const coils = 6;
  const h = Math.max(8, len) / coils;
  let d = `M${cx - 7} ${top}`;
  for (let i = 0; i < coils; i++) d += ` l${i % 2 ? -14 : 14} ${h / 2} l${i % 2 ? 14 : -14} ${h / 2}`;
  return d;
}

/** A spool pin: wide ends, narrow waist, so it catches and false-sets. */
function spoolPath(cx: number, top: number, h: number): string {
  return `M${cx - 9} ${top} h18 v8 l-5 6 v${h - 28} l5 6 v8 h-18 v-8 l5 -6 v${-(h - 28)} l-5 -6 z`;
}


/** The maker's mark stamped above the keyhole. */
function MakerMark({ maker, x, y }: { maker: string; x: number; y: number }) {
  if (maker === 'none') return null;
  const marks: Record<string, React.ReactNode> = {
    // Hammer over anvil.
    dwarven: <path d="M-12 8h24l-4 6h-16zM-8 8v-4h16v4M-2 4v-14M-8 -14h12v6h-12z" />,
    // A leaf with its vein.
    elven: <path d="M0 14C-14 2 -10 -10 0 -16C10 -10 14 2 0 14ZM0 14V-12M0 -2L-5 -7M0 4L5 -1" />,
    // A gear.
    gnomish: (
      <>
        <circle r={8} />
        <circle r={3} />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M-2 -8v-5h4v5" transform={`rotate(${i * 45})`} />
        ))}
      </>
    ),
    // A thieves' cant scratch: a circle crossed with marks.
    guild: <path d="M-10 -10L10 10M-10 10l4 -4M0 -12v6M10 -2h-6M-12 2h6M0 12v-6" />,
  };
  return (
    <g className={`lf-mark lf-mark--${maker}`} transform={`translate(${x} ${y})`} aria-label={`${maker} maker's mark`}>
      <title>{`${maker[0]!.toUpperCase()}${maker.slice(1)} work`}</title>
      {marks[maker]}
    </g>
  );
}

/** Rust blooms, oil sheen, rime and icicles, or standing water. */
function Condition({ condition, untreated, width }: { condition: string; untreated: boolean; width: number }) {
  if (condition === 'rusted') {
    const spots = [
      [90, 60, 14],
      [width - 120, 80, 18],
      [width * 0.45, 214, 12],
      [width * 0.7, 46, 9],
      [40, 200, 11],
      [width - 60, 200, 13],
    ];
    return (
      <g className="lf-rust" pointerEvents="none">
        {spots.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} />
        ))}
      </g>
    );
  }
  if (condition === 'oiled') return <rect className="lf-oil" x={20} y={30} width={width - 40} height={200} pointerEvents="none" />;
  if (condition === 'frozen' && untreated) {
    return (
      <g className="lf-frost" pointerEvents="none">
        <rect x={20} y={30} width={width - 40} height={200} />
        {Array.from({ length: Math.floor((width - 60) / 40) }, (_, i) => (
          <path key={i} d={`M${40 + i * 40} 230 l4 ${10 + ((i * 7) % 12)} l4 ${-(10 + ((i * 7) % 12))}`} />
        ))}
      </g>
    );
  }
  if (condition === 'flooded' && untreated) {
    return (
      <g className="lf-water" pointerEvents="none">
        <rect x={20} y={150} width={width - 40} height={80} />
        <path d={`M20 150 q20 -5 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0`} />
      </g>
    );
  }
  return null;
}

/** Once a mimic wakes, the keyhole is a mouth. */
function MimicMouth({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g className="lf-mimic" pointerEvents="none" transform={`translate(${cx} ${cy})`}>
      <ellipse rx={26} ry={34} className="lf-mimic__maw" />
      {Array.from({ length: 6 }, (_, i) => (
        <path key={`t${i}`} d={`M${-20 + i * 8} -24 l4 10 l4 -10`} className="lf-mimic__tooth" />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <path key={`b${i}`} d={`M${-20 + i * 8} 26 l4 -10 l4 10`} className="lf-mimic__tooth" />
      ))}
      <circle cx={0} cy={-50} r={7} className="lf-mimic__eye" />
      <circle cx={0} cy={-50} r={2.5} className="lf-mimic__pupil" />
    </g>
  );
}
