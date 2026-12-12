/**
 * Lock and dungeon sounds, made on the fly with Web Audio (no sound files, so
 * nothing to license). Metal is built from short noise bursts plus a few
 * inharmonic partials, which is what makes a click sound like iron rather than
 * a beep. Browsers only allow sound after the person has clicked or pressed a
 * key, so the audio context is only created after that; sounds asked for
 * before then (such as an ambient drip) are skipped silently.
 */

export type Cue =
  | 'pinSet'
  | 'victory'
  | 'slip'
  | 'bolt'
  | 'snap'
  | 'trap'
  | 'needle'
  | 'bell'
  | 'footsteps'
  | 'grind'
  | 'acid'
  | 'growl'
  | 'impact'
  | 'magic'
  | 'found'
  | 'splinter'
  | 'keyring'
  | 'toll'
  | 'quill'
  | 'click'
  | 'drip'
  | 'wind'
  | 'creak'
  | 'distantBell'
  | 'runeTouch'
  | 'ringTurn'
  | 'fizzle'
  | 'backlash'
  | 'bite'
  | 'whisper'
  | 'thaw'
  | 'horn'
  | 'dialClick'
  | 'keyCut'
  | 'leverLift'
  | 'detector';

export const CUES: Cue[] = [
  'pinSet',
  'slip',
  'bolt',
  'snap',
  'trap',
  'needle',
  'bell',
  'footsteps',
  'grind',
  'acid',
  'growl',
  'impact',
  'magic',
  'found',
  'splinter',
  'keyring',
  'toll',
  'quill',
  'click',
  'drip',
  'wind',
  'creak',
  'distantBell',
  'runeTouch',
  'ringTurn',
  'fizzle',
  'backlash',
  'bite',
  'whisper',
  'thaw',
  'horn',
  'dialClick',
  'keyCut',
  'leverLift',
  'detector',
];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let volume = 0.5;
let unlocked = false;

/** Master volume, 0 to 1. Applies to sounds already playing too. */
export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  if (ctx && master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
}

export function getVolume() {
  return volume;
}

/** Marks that the person has interacted with the page, so audio may start. */
function unlock() {
  unlocked = true;
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('keydown', unlock, true);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

function ac(): AudioContext | null {
  if (typeof window === 'undefined' || !unlocked) return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    // A gentle limiter so stacked cues never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 6;
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(a: AudioContext): AudioBuffer {
  if (noise) return noise;
  const len = a.sampleRate * 2;
  noise = a.createBuffer(1, len, a.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

function env(a: AudioContext, start: number, dur: number, peak: number, attack = 0.004): GainNode {
  const g = a.createGain();
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

function tone(a: AudioContext, freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.1, slideTo?: number, attack?: number) {
  const o = a.createOscillator();
  const t = a.currentTime + start;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  o.connect(env(a, start, dur, gain, attack)).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Filtered noise: scrapes, hiss, wind, sizzle. A sweep moves the filter from freq to sweepTo. */
function hiss(
  a: AudioContext,
  start: number,
  dur: number,
  gain: number,
  filter: BiquadFilterType = 'bandpass',
  freq = 3000,
  q = 0.7,
  attack = 0.004,
  sweepTo?: number,
) {
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a);
  const f = a.createBiquadFilter();
  f.type = filter;
  const t = a.currentTime + start;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  f.Q.value = q;
  src.connect(f).connect(env(a, start, dur, gain, attack)).connect(master!);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

/** A struck piece of metal: a click of noise and a few inharmonic partials ringing off. */
function metal(a: AudioContext, start: number, base: number, ring: number, gain: number) {
  hiss(a, start, 0.015, gain * 1.2, 'highpass', 3000, 0.7, 0.001);
  [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(a, base * m, start, ring / (1 + i * 0.6), 'sine', gain / (1 + i * 1.4), undefined, 0.001));
}

/** A dull knock on wood or a body: a low thump with a little noise. */
function thud(a: AudioContext, start: number, freq: number, gain: number, dur = 0.18) {
  tone(a, freq, start, dur, 'sine', gain, freq * 0.5, 0.002);
  hiss(a, start, dur * 0.5, gain * 0.4, 'lowpass', 600, 0.7, 0.002);
}

/** A bronze bell: long-ringing partials at the ratios of a church bell. */
function bellStrike(a: AudioContext, start: number, base: number, gain: number, ring = 2.2) {
  [0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011].forEach((m, i) =>
    tone(a, base * m, start, ring / (1 + i * 0.25), 'sine', gain / (1 + i * 0.7), undefined, 0.002),
  );
  hiss(a, start, 0.03, gain * 0.6, 'bandpass', base * 4, 2, 0.001);
}

export function play(cue: Cue) {
  if (volume <= 0) return;
  const a = ac();
  if (!a || !master) return;
  const r = Math.random;
  switch (cue) {
    case 'pinSet':
      // A pin drops onto the shear line: a tiny scrape, then a bright click.
      hiss(a, 0, 0.06, 0.04, 'bandpass', 2500, 3, 0.01, 5000);
      metal(a, 0.06, 1900 + r() * 200, 0.12, 0.09);
      break;
    case 'slip':
      // The pick slides off: a scrape that drops in pitch, and a soft tick as the pin falls back.
      hiss(a, 0, 0.22, 0.08, 'bandpass', 4200, 4, 0.01, 1400);
      metal(a, 0.22, 900, 0.06, 0.05);
      break;
    case 'bolt':
      // The bolt draws back: iron sliding, then a heavy clank and a ringing tail.
      hiss(a, 0, 0.45, 0.07, 'bandpass', 500, 2, 0.05, 1600);
      tone(a, 70, 0, 0.45, 'sawtooth', 0.025, 90, 0.05);
      metal(a, 0.45, 240, 0.9, 0.14);
      thud(a, 0.45, 90, 0.18, 0.3);
      break;
    case 'snap':
      // A pick breaks: a sharp crack and a sliver of metal skittering away.
      hiss(a, 0, 0.03, 0.22, 'highpass', 4000, 0.7, 0.001);
      metal(a, 0, 3100, 0.08, 0.08);
      for (let i = 0; i < 3; i++) metal(a, 0.12 + i * 0.07 + r() * 0.03, 4200 + r() * 900, 0.04, 0.03 / (i + 1));
      break;
    case 'trap':
      // A blade or spring: a fast swish, then a thunk into wood.
      hiss(a, 0, 0.16, 0.14, 'bandpass', 900, 1.5, 0.01, 5200);
      thud(a, 0.15, 110, 0.22, 0.25);
      metal(a, 0.15, 520, 0.25, 0.05);
      break;
    case 'needle':
      // A poison needle: a thin spring twang and a little hiss.
      tone(a, 2600, 0, 0.25, 'triangle', 0.05, 2200, 0.001);
      hiss(a, 0.02, 0.2, 0.04, 'highpass', 6000);
      break;
    case 'bell':
      // The alarm bell: struck three times.
      for (let i = 0; i < 3; i++) bellStrike(a, i * 0.5, 620, 0.11, 1.4);
      break;
    case 'footsteps':
      // The patrol, two steps nearer.
      thud(a, 0, 85, 0.12, 0.14);
      hiss(a, 0, 0.05, 0.04, 'bandpass', 1800, 1.5);
      thud(a, 0.42, 80, 0.12, 0.14);
      hiss(a, 0.42, 0.05, 0.04, 'bandpass', 1600, 1.5);
      break;
    case 'grind':
      // Something jams: metal grinding on metal and a rattle.
      tone(a, 55, 0, 0.5, 'sawtooth', 0.05, 48, 0.03);
      hiss(a, 0, 0.5, 0.08, 'bandpass', 1300, 6, 0.03, 900);
      for (let i = 0; i < 5; i++) metal(a, 0.05 + i * 0.08, 600 + r() * 300, 0.04, 0.03);
      break;
    case 'acid':
      // A vial cracks and acid hisses.
      metal(a, 0, 2400, 0.1, 0.06);
      hiss(a, 0.05, 1.1, 0.06, 'highpass', 5000, 0.7, 0.08);
      for (let i = 0; i < 14; i++) hiss(a, 0.1 + r() * 0.9, 0.015, 0.05, 'highpass', 3000 + r() * 4000, 0.7, 0.001);
      break;
    case 'growl':
      // A guardian stirs: a low snarl.
      tone(a, 62, 0, 0.8, 'sawtooth', 0.06, 48, 0.12);
      tone(a, 93, 0, 0.8, 'square', 0.02, 75, 0.12);
      hiss(a, 0, 0.8, 0.05, 'lowpass', 400, 1, 0.12);
      break;
    case 'impact':
      // A blow lands.
      thud(a, 0, 70, 0.3, 0.3);
      hiss(a, 0, 0.12, 0.12, 'lowpass', 1200);
      break;
    case 'magic':
      // Arcane shimmer: a rising cluster with a slow beat.
      [523, 659, 784, 1046].forEach((f, i) => {
        tone(a, f, i * 0.06, 0.9, 'sine', 0.035, f * 1.5, 0.15);
        tone(a, f * 1.006, i * 0.06, 0.9, 'sine', 0.025, f * 1.51, 0.15);
      });
      hiss(a, 0, 0.9, 0.02, 'highpass', 7000, 0.7, 0.3);
      break;
    case 'found':
      // Fingers find something: a soft tap.
      metal(a, 0, 1300, 0.05, 0.035);
      break;
    case 'splinter':
      // A lock forced: wood cracking in bursts.
      for (let i = 0; i < 4; i++) hiss(a, i * 0.05 + r() * 0.03, 0.05, 0.18 / (i + 1), 'bandpass', 900 + r() * 1500, 1.2, 0.001);
      thud(a, 0, 100, 0.2, 0.2);
      break;
    case 'keyring':
      // Tools come out: a few keys and picks jingling.
      for (let i = 0; i < 6; i++) metal(a, i * 0.06 + r() * 0.04, 2200 + r() * 1800, 0.18, 0.025);
      break;
    case 'toll':
      // A new round: one low, distant toll.
      bellStrike(a, 0, 196, 0.05, 1.8);
      break;
    case 'quill':
      // A line written in the chronicle: a quill scratching.
      for (let i = 0; i < 3; i++) hiss(a, i * 0.07 + r() * 0.03, 0.05, 0.03, 'bandpass', 3800 + r() * 1800, 3, 0.01, 2500 + r() * 1000);
      break;
    case 'click':
      // A button: a small wooden tap.
      hiss(a, 0, 0.02, 0.06, 'bandpass', 1800, 4, 0.001);
      break;
    case 'drip':
      // Water dripping somewhere in the dark.
      tone(a, 1300 + r() * 500, 0, 0.12, 'sine', 0.04, 2600, 0.002);
      tone(a, 900, 0.18 + r() * 0.1, 0.08, 'sine', 0.015, 1800, 0.002);
      break;
    case 'wind':
      // A draught through the passage.
      hiss(a, 0, 2.4, 0.05, 'bandpass', 350, 3, 0.9, 700);
      hiss(a, 0.3, 2, 0.03, 'bandpass', 900, 5, 0.8, 500);
      break;
    case 'creak':
      // Old timber settling.
      tone(a, 140 + r() * 40, 0, 0.6, 'sawtooth', 0.025, 110, 0.1);
      hiss(a, 0, 0.6, 0.03, 'bandpass', 700, 8, 0.1, 500);
      break;
    case 'distantBell':
      bellStrike(a, 0, 150 + r() * 40, 0.025, 2.4);
      break;
    case 'runeTouch':
      // A rune wakes: a soft glassy chime.
      tone(a, 880 + r() * 220, 0, 0.6, 'sine', 0.05, undefined, 0.005);
      tone(a, 1760 + r() * 300, 0, 0.35, 'sine', 0.02, undefined, 0.005);
      break;
    case 'ringTurn':
      // A bronze ring clicks round one notch: stone grit and a detent.
      hiss(a, 0, 0.09, 0.05, 'bandpass', 700, 3, 0.01, 400);
      metal(a, 0.08, 700, 0.08, 0.04);
      break;
    case 'fizzle':
      // Wrong answer: the glow sputters out.
      tone(a, 660, 0, 0.5, 'triangle', 0.05, 220, 0.01);
      hiss(a, 0, 0.4, 0.04, 'highpass', 4000, 0.7, 0.01);
      break;
    case 'backlash':
      // The sigil lashes back: a crack of force.
      hiss(a, 0, 0.05, 0.25, 'bandpass', 1500, 0.8, 0.001);
      tone(a, 220, 0, 0.5, 'sawtooth', 0.08, 55, 0.002);
      thud(a, 0.02, 60, 0.25, 0.35);
      break;
    case 'bite':
      // A mimic's jaws: a wet snap and a growl.
      hiss(a, 0, 0.04, 0.25, 'bandpass', 2200, 1, 0.001);
      thud(a, 0.02, 120, 0.25, 0.15);
      tone(a, 70, 0.1, 0.6, 'sawtooth', 0.06, 50, 0.05);
      hiss(a, 0.1, 0.6, 0.05, 'lowpass', 500, 1, 0.05);
      break;
    case 'whisper':
      // Breath shaped like words, from inside the lock.
      for (let i = 0; i < 5; i++) hiss(a, i * 0.22 + r() * 0.08, 0.25, 0.05, 'bandpass', 1800 + r() * 2200, 6, 0.08, 1200 + r() * 1500);
      break;
    case 'thaw':
      // Ice cracking and melting.
      for (let i = 0; i < 4; i++) metal(a, i * 0.12 + r() * 0.05, 3000 + r() * 1500, 0.05, 0.03);
      hiss(a, 0.2, 1, 0.04, 'highpass', 5000, 0.7, 0.2);
      break;
    case 'victory':
      // The lock gives: the bolt draws back, then three bright bell notes rising.
      thud(a, 0, 90, 0.18, 0.15);
      metal(a, 0.05, 1600, 0.3, 0.05);
      [392, 494, 587, 784].forEach((f, i) => bellStrike(a, 0.35 + i * 0.22, f, 0.045, i === 3 ? 2.4 : 1.2));
      break;
    case 'horn':
      // The watch is roused: a distant horn.
      tone(a, 147, 0, 1.4, 'sawtooth', 0.04, 150, 0.25);
      tone(a, 220, 0, 1.4, 'sawtooth', 0.025, 224, 0.25);
      hiss(a, 0, 1.4, 0.01, 'lowpass', 600, 1, 0.3);
      break;
    case 'dialClick':
      // A brass dial turning past a few numbers, and a wheel dropping inside.
      for (let i = 0; i < 4; i++) metal(a, i * 0.05, 2600 + r() * 300, 0.03, 0.025);
      thud(a, 0.24, 260, 0.08, 0.06);
      metal(a, 0.24, 1200, 0.06, 0.04);
      break;
    case 'keyCut':
      // A file rasping a notch into a key blank.
      for (let i = 0; i < 3; i++) hiss(a, i * 0.13, 0.11, 0.06, 'bandpass', 3200 + r() * 800, 2, 0.01, 2400);
      break;
    case 'leverLift':
      // A lever rising on its spring until it meets its gate.
      tone(a, 520 + r() * 80, 0, 0.12, 'triangle', 0.03, 760, 0.01);
      metal(a, 0.1, 1900, 0.05, 0.04);
      break;
    case 'detector':
      // Wrong: a lever overlifts, the detector catches, everything drops back.
      metal(a, 0, 1400, 0.08, 0.06);
      for (let i = 0; i < 4; i++) metal(a, 0.12 + i * 0.035, 900 + r() * 400, 0.04, 0.03);
      thud(a, 0.3, 140, 0.12, 0.12);
      break;
  }
}

const PRIORITY: Cue[] = ['victory', 'bite', 'backlash', 'horn', 'snap', 'trap', 'impact', 'needle', 'acid', 'bell', 'grind', 'bolt', 'growl', 'magic', 'whisper', 'thaw', 'fizzle', 'detector', 'runeTouch', 'dialClick', 'leverLift', 'keyCut', 'splinter', 'slip', 'pinSet', 'keyring', 'footsteps', 'toll', 'found', 'quill'];

/** Plays the most important sound among new log events; a plain log line gets a quill scratch. */
export function playFor(events: string[], opts: { quill?: boolean } = {}) {
  const cues = events.map(cueFor).filter((c): c is Cue => !!c);
  const best = PRIORITY.find((c) => cues.includes(c)) ?? (events.length && opts.quill !== false ? 'quill' : undefined);
  if (best) play(best);
}

/** Which sound a log event makes, if any. */
export function cueFor(event: string): Cue | null {
  if (event === 'mimic-wakes' || event === 'mimic-bite') return 'bite';
  if (event === 'backlash') return 'backlash';
  if (event === 'victory') return 'victory';
  if (event === 'watch-alerted') return 'horn';
  if (event === 'whisper') return 'whisper';
  if (event === 'lock-treated') return 'thaw';
  if (event === 'puzzle-wrong' || event === 'puzzle-edge-miss') return 'fizzle';
  if (event === 'puzzle-edge') return 'magic';
  if (event === 'tell' || event === 'tell-miss') return 'dialClick';
  if (event === 'curse-spotted') return 'whisper';
  if (event === 'spite') return 'grind';
  if (event === 'mimic-miss') return 'splinter';
  if (event === 'complication') return 'toll';
  if (event === 'scout-noticed') return 'bell';
  if (event === 'scout-success' || event.startsWith('intel-')) return 'quill';
  if (event === 'run-start') return 'keyring';
  if (event === 'puzzle-wrong' || event === 'dispel-failed' || event === 'ward-unravel-failed') return 'fizzle';
  if (event === 'glyph') return 'trap';
  if (event === 'glyph-alarm') return 'bell';
  if (event === 'ward-ended' || event === 'ward-suppressed' || event === 'ward-word' || event === 'veil-seen') return 'magic';
  if (event === 'ward-found' || event === 'ward-identified') return 'runeTouch';
  if (event === 'puzzle-solved') return 'magic';
  if (event === 'puzzle-hint') return 'runeTouch';
  if (event === 'puzzle-check') return 'pinSet';
  if (event === 'mech-solved') return 'bolt';
  if (event === 'mech-wrong') return 'detector';
  if (event === 'dial-hint') return 'dialClick';
  if (event === 'wards-hint') return 'keyCut';
  if (event === 'levers-hint') return 'leverLift';
  if (event === 'gnome-spring') return 'needle';
  if (event === 'pick-broken' || event === 'picks-out' || event === 'cpZero') return 'snap';
  if (event === 'shockgrid' || event === 'deepDiveDamage') return 'trap';
  if (event === 'feedback' || event === 'feedbackStill') return 'needle';
  if (event === 'threatHit') return 'impact';
  if (event === 'purgeWarning' || event === 'purgeExecuted' || event === 'purgeCopyFail') return 'acid';
  if (event === 'lockout' || event === 'lockoutHeld') return 'grind';
  if (event === 'rootAccess' || event === 'rootOverkill' || event === 'rootOpen' || event === 'memberRank') return 'bolt';
  if (event === 'threatHostile') return 'growl';
  if (event === 'knock' || event === 'knock-arcane' || event === 'dispel' || event === 'reveal' || event === 'detect-magic') return 'magic';
  if (event === 'forced' || event === 'force-failed') return 'splinter';
  if (event === 'hack-failure' || event === 'failure-threshold' || event === 'passwordBad' || event === 'decoyMissed') return 'slip';
  if (event === 'alarmSilent') return 'toll';
  if (event.startsWith('alarm') || event === 'traceStart' || event === 'noise' || event === 'traceLocated' || event === 'traceLockout') return 'bell';
  if (event === 'traceTick' || event === 'traceSlip') return 'footsteps';
  if (
    event === 'hack-success' ||
    event === 'passwordOk' ||
    event === 'disarmed' ||
    event === 'decoySpotted' ||
    event === 'lockoutBypassed' ||
    event === 'controlUsed' ||
    event === 'threatDeleted' ||
    event === 'feedbackCleansed'
  )
    return 'pinSet';
  if (event === 'session-start') return 'keyring';
  if (event === 'newRound') return 'toll';
  if (event === 'discovered' || event === 'searchFound' || event === 'traps-found' || event === 'passive-spot' || event === 'gm-reveal') return 'found';
  return null;
}
