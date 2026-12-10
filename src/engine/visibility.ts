import { nodeState, pathOpen } from './session';
import type { Ruleset } from './ruleset';
import type { Encounter, LogEntry, NodeType, Position, Session } from './types';

/** What a player may know about one node. Built only from discovered nodes. */
export interface PublicNode {
  id: string;
  type: NodeType;
  name: string;
  tier: number;
  /** Only when the encounter shows DCs to players. */
  dc?: number;
  /** Only once the node is unlocked. */
  content?: string;
  unlocked: boolean;
  /** Parent, only if the parent is also discovered. */
  parentId: string | null;
  position: Position;
  /** True if the hacker could attempt it now. */
  hackable: boolean;
}

export interface PlayerView {
  encounterName: string;
  rulesetId: string;
  nodes: PublicNode[];
  log: LogEntry[];
  failures: number;
  failureThreshold: number;
  showDcs: boolean;
}

/**
 * The player's copy of the game. Passwords, undiscovered nodes, hidden DCs,
 * locked content and GM-only log entries never appear here. In online play
 * (stage 3) the server sends only this object to players.
 */
export function playerView(enc: Encounter, session: Session, ruleset: Ruleset): PlayerView {
  const discovered = new Set(enc.nodes.filter((n) => nodeState(session, n.id).discovered).map((n) => n.id));
  const nodes: PublicNode[] = enc.nodes
    .filter((n) => discovered.has(n.id))
    .map((n) => {
      const st = nodeState(session, n.id);
      const pub: PublicNode = {
        id: n.id,
        type: n.type,
        name: n.name,
        tier: n.tier,
        unlocked: st.unlocked,
        parentId: n.parentId && discovered.has(n.parentId) ? n.parentId : null,
        position: { ...n.position },
        hackable: !st.unlocked && pathOpen(enc, session, n.id),
      };
      if (enc.showDcsToPlayers) pub.dc = ruleset.nodeDc(n, { encounter: enc, session });
      if (st.unlocked && n.content) pub.content = n.content;
      return pub;
    });
  return {
    encounterName: enc.name,
    rulesetId: enc.ruleset.id,
    nodes,
    log: session.log.filter((l) => !l.gmOnly).map((l) => ({ ...l })),
    failures: session.failures,
    failureThreshold: enc.failureThreshold,
    showDcs: enc.showDcsToPlayers,
  };
}
