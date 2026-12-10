import { childrenOf, entryNode, getNode } from './encounter';
import type { CheckResult, Ruleset } from './ruleset';
import type { CheckInput, Encounter, LogEntry, LogKind, NetNode, NodeState, Session } from './types';

export const SESSION_FORMAT_VERSION = 1;

function clone(session: Session): Session {
  return {
    ...session,
    nodes: Object.fromEntries(Object.entries(session.nodes).map(([k, v]) => [k, { ...v }])),
    hackers: Object.fromEntries(Object.entries(session.hackers).map(([k, v]) => [k, { ...v }])),
    log: [...session.log],
  };
}

function pushLog(
  session: Session,
  kind: LogKind,
  event: string,
  text: string,
  extra: Partial<Pick<LogEntry, 'nodeId' | 'gmOnly'>> = {},
): void {
  session.log.push({ id: session.nextLogId++, at: new Date().toISOString(), kind, event, text, ...extra });
}

export function nodeState(session: Session, id: string): NodeState {
  return session.nodes[id] ?? { discovered: false, unlocked: false };
}

/**
 * Discovers the non-hidden children of an unlocked node, continuing through
 * children that are already unlocked. Returns the newly discovered nodes.
 */
function cascadeDiscover(enc: Encounter, session: Session, fromId: string): NetNode[] {
  const found: NetNode[] = [];
  const queue = [fromId];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const child of childrenOf(enc, id)) {
      if (child.hidden) continue;
      const st = (session.nodes[child.id] ??= { discovered: false, unlocked: !child.locked });
      if (!st.discovered) {
        st.discovered = true;
        found.push(child);
      }
      if (st.unlocked) queue.push(child.id);
    }
  }
  return found;
}

export function startSession(enc: Encounter, ruleset: Ruleset, now = new Date()): Session {
  if (enc.ruleset.id !== ruleset.id) {
    throw new Error(`Encounter uses ruleset ${enc.ruleset.id}, not ${ruleset.id}`);
  }
  const session: Session = {
    formatVersion: SESSION_FORMAT_VERSION,
    encounterId: enc.id,
    ruleset: { ...enc.ruleset },
    startedAt: now.toISOString(),
    nodes: {},
    failures: 0,
    hackers: {},
    log: [],
    nextLogId: 1,
  };
  for (const n of enc.nodes) {
    session.nodes[n.id] = {
      discovered: n.type === 'entry' || (n.visibleAtStart && !n.hidden),
      unlocked: n.type === 'entry' || !n.locked,
    };
  }
  pushLog(session, 'info', 'session-start', ruleset.messages.sessionStart(enc));
  // Everything reachable through unlocked nodes is visible from the start.
  for (const n of enc.nodes) {
    const st = session.nodes[n.id]!;
    if (st.discovered && st.unlocked) cascadeDiscover(enc, session, n.id);
  }
  return session;
}

/** True if every ancestor of the node is unlocked, so the hacker can reach it. */
export function pathOpen(enc: Encounter, session: Session, nodeId: string): boolean {
  let cur = getNode(enc, nodeId)?.parentId ?? null;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (!nodeState(session, cur).unlocked) return false;
    cur = getNode(enc, cur)?.parentId ?? null;
  }
  return true;
}

export type AttemptBlock = 'unknown-node' | 'not-discovered' | 'already-open' | 'parent-locked';

/** Why a node can't be hacked right now, or null if it can. */
export function attemptBlock(enc: Encounter, session: Session, nodeId: string): AttemptBlock | null {
  const node = getNode(enc, nodeId);
  if (!node) return 'unknown-node';
  const st = nodeState(session, nodeId);
  if (!st.discovered) return 'not-discovered';
  if (st.unlocked) return 'already-open';
  if (!pathOpen(enc, session, nodeId)) return 'parent-locked';
  return null;
}

export interface HackOutcome {
  session: Session;
  result: CheckResult;
  discovered: NetNode[];
  thresholdReached: boolean;
}

/** Resolves a hack attempt against one node. Pure: returns a new session. */
export function attemptHack(
  enc: Encounter,
  session: Session,
  ruleset: Ruleset,
  nodeId: string,
  check: CheckInput,
): HackOutcome {
  const block = attemptBlock(enc, session, nodeId);
  if (block) throw new Error(`Cannot hack ${nodeId}: ${block}`);
  const node = getNode(enc, nodeId)!;
  const next = clone(session);
  const dc = ruleset.nodeDc(node, { encounter: enc, session });
  const result = ruleset.resolveCheck(check, dc);
  let discovered: NetNode[] = [];
  let thresholdReached = false;

  if (result.success) {
    next.nodes[nodeId] = { discovered: true, unlocked: true };
    pushLog(next, 'success', 'hack-success', ruleset.messages.hackSuccess(node, result), { nodeId });
    discovered = cascadeDiscover(enc, next, nodeId);
    for (const d of discovered) pushLog(next, 'info', 'discovered', ruleset.messages.discovered(d), { nodeId: d.id });
  } else {
    next.failures += 1;
    if (check.actor) {
      const h = (next.hackers[check.actor] ??= { failures: 0 });
      h.failures += 1;
    }
    pushLog(next, 'failure', 'hack-failure', ruleset.messages.hackFailure(node, result), { nodeId });
    if (next.failures === enc.failureThreshold) {
      thresholdReached = true;
      pushLog(next, 'warning', 'failure-threshold', ruleset.messages.failureThreshold(next.failures, enc.failureThreshold));
    }
  }
  return { session: next, result, discovered, thresholdReached };
}

/** GM: open or close a node without a check. */
export function gmSetUnlocked(enc: Encounter, session: Session, ruleset: Ruleset, nodeId: string, unlocked: boolean): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (node.type === 'entry' && !unlocked) throw new Error('Entry cannot be locked');
  const next = clone(session);
  next.nodes[nodeId] = { discovered: true, unlocked };
  pushLog(next, 'gm', unlocked ? 'gm-unlock' : 'gm-lock', unlocked ? ruleset.messages.gmUnlock(node) : ruleset.messages.gmLock(node), { nodeId });
  if (unlocked) {
    for (const d of cascadeDiscover(enc, next, nodeId)) {
      pushLog(next, 'info', 'discovered', ruleset.messages.discovered(d), { nodeId: d.id });
    }
  }
  return next;
}

/** GM: show or hide a node from players. */
export function gmSetDiscovered(enc: Encounter, session: Session, ruleset: Ruleset, nodeId: string, discovered: boolean): Session {
  const node = getNode(enc, nodeId);
  if (!node) throw new Error(`No node ${nodeId}`);
  if (node.type === 'entry' && !discovered) throw new Error('Entry is always visible');
  const next = clone(session);
  const st = nodeState(next, nodeId);
  next.nodes[nodeId] = { ...st, discovered };
  pushLog(next, 'gm', discovered ? 'gm-reveal' : 'gm-hide', discovered ? ruleset.messages.gmReveal(node) : ruleset.messages.gmHide(node), {
    nodeId,
    gmOnly: !discovered,
  });
  if (discovered && st.unlocked) {
    for (const d of cascadeDiscover(enc, next, nodeId)) {
      pushLog(next, 'info', 'discovered', ruleset.messages.discovered(d), { nodeId: d.id });
    }
  }
  return next;
}

/** GM: add a free-text line to the log. */
export function gmNote(session: Session, text: string, gmOnly = false): Session {
  const next = clone(session);
  pushLog(next, 'gm', 'gm-note', text, { gmOnly });
  return next;
}

/**
 * Brings a session in line with an encounter that was edited after the session started:
 * new nodes get their start state, deleted nodes are dropped.
 */
export function reconcileSession(enc: Encounter, session: Session): Session {
  const next = clone(session);
  const ids = new Set(enc.nodes.map((n) => n.id));
  for (const id of Object.keys(next.nodes)) if (!ids.has(id)) delete next.nodes[id];
  for (const n of enc.nodes) {
    if (!next.nodes[n.id]) {
      const parentOpen = n.parentId ? nodeState(next, n.parentId).unlocked && nodeState(next, n.parentId).discovered : true;
      next.nodes[n.id] = {
        discovered: n.type === 'entry' || (!n.hidden && (n.visibleAtStart || parentOpen)),
        unlocked: n.type === 'entry' || !n.locked,
      };
    }
  }
  // Entry is always open.
  const e = entryNode(enc);
  next.nodes[e.id] = { discovered: true, unlocked: true };
  return next;
}
