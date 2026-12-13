import { useAuth } from '../session-store';

/** A plain-language guide for first-time GMs and players. Modelled on Genesis Terminal's help page. */
export function Help() {
  const auth = useAuth();
  return (
    <div className="screen screen--library">
      <div className="library prose">
        <h1 className="glow">How to play</h1>
        <p>
          The GM builds a lock out of <strong>parts</strong>: pins, wards, the bolt, puzzles, traps and whatever lies behind it. The players' lockpickers work
          it one part at a time with Dexterity checks using thieves' tools (D&amp;D 5e, 2014 rules). Failed picks add up, make noise and set off{' '}
          <strong>traps</strong>, and a patrol may be walking its round while they work.
        </p>

        <h2>Try it in five minutes (GM)</h2>
        <p>
          On the <a href="#/">Locks</a> page, press <strong>Start tutorial</strong>. A practice door opens on the GM screen with step-by-step help: set up a
          lockpicker, distract a patrol, pick a pin, read a note, work a dial, search for a trap, deal with a magical ward, draw the bolt and open the Player window.
        </p>
        <p>Then try a sample lock. Each one opens in the editor so you can change anything, then press <strong>Run ▶</strong>.</p>
        <ul>
          <li>
            <strong>The Watchhouse Postern</strong>: a patrol from the start, distractions, the noise meter, an alarm and a frozen lock.
          </li>
          <li>
            <strong>The Clockmaker's Cabinet</strong>: the mechanical puzzles (combination dial, warded keyway, lever tumblers) and a gnomish maker.
          </li>
          <li>
            <strong>The Reliquary of Saint Aldra</strong>: an Arcane Lock and every arcane puzzle (runes, rings, a riddle, a sigil, elemental keys), wards (a Glyph of Warding, a Magic Mouth, an illusion) and a curse.
          </li>
          <li>
            <strong>The Smuggler's Strongbox</strong>: every kind of trap, searching, passive Perception and an acid vial over the prize.
          </li>
          <li>
            <strong>The Guild Entrance Exam</strong>: one lock at every DC from 5 to 30, for seeing what Dex, proficiency, expertise and Reliable Talent do.
          </li>
          <li>
            <strong>Demo lock</strong>: the big showcase, with a bit of everything. <strong>Warded demo</strong>: a wizard's coffer of wards and techno-arcana. <strong>Demo heist</strong>: casing the place, complications, tells, the timing bar and puzzles that give an edge.
          </li>
        </ul>

        <h2>At the table</h2>
        <ol>
          <li>
            Press <strong>Run</strong> on a lock. The GM screen shows everything; dim parts with the crossed eye are hidden from players.
          </li>
          <li>
            Open <strong>Lockpickers</strong> and set each picker's Dex, proficiency bonus and thieves' tools (proficient or expertise). Pick checks then fill in
            the bonus. Add passive Perception to spot traps for free, Reliable Talent for rogues of level 11 and up, and the quality of their picks.
          </li>
          <li>
            Select a part and press <strong>Roll 1d20</strong>, or type a total the player rolled at the table. Tick a situation (an ally helps, darkness,
            rushing) for advantage, disadvantage or a harder DC.
          </li>
          <li>
            Press <strong>Player window</strong> and put it on a second screen: players see only what they have found.
          </li>
          <li>
            Press <strong>Next round</strong> to move round-based timers on. By default each attempt also takes a round.
          </li>
          <li>
            Optional <strong>Table extras</strong> (in the lock's settings): a planning phase where the party cases the place for intel before
            you press <strong>Start the attempt</strong>, a complications deck, a timing bar on picks, listening for tells, and puzzles that give
            advantage. Minigames only ever give an edge; the d20 still decides.
          </li>
          <li>
            <strong>Install it.</strong> In Chrome or Edge use "Install app" in the address bar; on an iPhone or iPad use Share, then "Add to Home Screen".
            Table mode then works without an internet connection.
          </li>
        </ol>

        {auth.server ? (
          <>
            <h2>Playing online</h2>
            <p>Everyone uses their own device. The GM hosts; players join with a room code.</p>
            <ol>
              <li>
                <strong>Sign in</strong> (top right). Make a player account for each player on your account page, or send them an invite link.
              </li>
              <li>
                On the Run screen press <strong>Play online</strong> to get a room code. Players choose <a href="#/join">Join</a> and type it.
              </li>
              <li>
                Give each player a lockpicker in the <strong>Room</strong> panel. Until then they only watch. Tick <strong>Secret rolls</strong> if you want the
                server to roll and players to see only whether a pin set.
              </li>
            </ol>
          </>
        ) : (
          <>
            <h2>Playing online</h2>
            <p>
              Online play needs this app's server (see the README on GitHub for Docker setup). This copy is running without one, so only table mode works: one
              device, with an optional Player window.
            </p>
          </>
        )}

        <h2>Ways in</h2>
        <ul>
          <li>
            <strong>Pick it.</strong> Dexterity with thieves' tools against the part's DC. Beat a pin by 10 or more and you may rake the whole lock open (a lock
            setting).
          </li>
          <li>
            <strong>Search for traps</strong> (Investigation) before you pick. Found traps can be disarmed. A high passive Perception spots them without a search.
          </li>
          <li>
            <strong>Force it</strong> (Athletics). Loud: every alarm hears it and any patrol sets out.
          </li>
          <li>
            <strong>A key or command word</strong> opens a part with no roll. Hide one in a note behind another part.
          </li>
          <li>
            <strong>Spells.</strong> Knock opens a part outright (or suppresses an Arcane Lock), but it's heard 300 feet away. Dispel Magic ends an Arcane Lock
            or a magical trap. Detect Magic shows magical parts, even hidden ones.
          </li>
          <li>
            <strong>Wards</strong> are spells laid on a part: a seal makes it harder or bars it, a glyph goes off when it opens, and a veil hides it. Under{' '}
            <em>Arcane</em> on a part you can study for wards, identify one, unravel it by hand, speak its command word, or dispel it.
          </li>
        </ul>

        <h2>Building a lock</h2>
        <ul>
          <li>
            <strong>New lock</strong> starts with the lock face. Select a part, then use the toolbar to add a part behind it. Drag parts to move them; drag from a
            part's bottom dot to another's top dot to change what it sits behind.
          </li>
          <li>Each part's tier sets its DC: Crude 5, Simple 10, Average 15, Good 20, Masterwork 25, Legendary 30.</li>
          <li>
            A <strong>Bolt</strong> can require other parts first (all its pins, say). Contents behind a part show up when it opens.
          </li>
          <li>
            <strong>Puzzles.</strong> Tick "Add a puzzle" on a part. Mechanical: combination dial, warded keyway, lever tumblers. Arcane: rune sequence, rotating
            rings, command word riddle, sigil tracing, elemental keys. Choose whether the check and the puzzle are both needed, either one will do, or only the
            puzzle opens it and good checks earn hints. Players never receive the answer; you see it on the run screen.
          </li>
          <li>
            <strong>Traps</strong> (poison needle, blade or dart, acid vial, jamming plate, false set, alarm) guard parts. Choose what they guard and what sets
            them off: any failure, a failure by 5 or more, too many failures, or only when you fire them. Damage follows the SRD trap tables for the party's level.
          </li>
          <li>
            <strong>Patrols.</strong> Add a Patrol part and it walks its round from the start. Before anyone starts on the lock the picker can distract it; once they're
            busy, the others can slip away once enough parts are open. Each distraction makes the patrol more suspicious.
          </li>
          <li>
            <strong>Victory goals.</strong> Select a part and tick <em>Victory goal</em>, then add loot, lore, intel or notes that players see when it's done.
            Goals can be hidden until done. With no goals, drawing the bolt wins.
          </li>
          <li>
            <strong>Lock settings</strong> (click empty space on the map): the maker's mark (dwarven, elven, gnomish, guild), its condition (rusted, oiled, frozen,
            flooded), a curse (mimic, soulbound), the noise limit, picks breaking, and how long patrols and distractions take.
          </li>
          <li>
            <strong>Keys.</strong> Add keys under Lock settings, then tick <em>Keys that fit</em> on a part. The party can start with a key, or find it in a part
            as it opens. Players can also take a wax impression of a keyhole and cut their own copy.
          </li>
          <li>
            <strong>Parts with their own make.</strong> Any part can have its own maker's mark, condition and curse, and can be made smashable (AC, HP,
            threshold). A concealed part has a search DC; players find it by searching the part it sits in.
          </li>
          <li>
            <strong>Leave no trace.</strong> In Victory goals, add <em>the watch never hears</em> or <em>no trap goes off</em>. On a part, tick
            <em> Lock it again behind you</em> to make locking up a goal.
          </li>
          <li>
            <strong>Two ways in.</strong> Hold Shift while you drag a link to give a part a second way in, or use <em>Ways in</em> on its panel. Any one open
            way reaches it. Tick <em>Secret</em> for a hidden way that only Inspect, a search of the part it starts from, a mechanism or you can reveal. Tick{' '}
            <em>Latch from this side</em> for a door that opens by hand from inside.
          </li>
          <li>
            <strong>Gates and helpers.</strong> <em>Needs open first</em> can ask for all the ticked parts or any number of them (two seals of three).{' '}
            <em>Takes two pairs of hands</em> means someone must Help before it can be worked. A jamming plate can jam just its own section of the lock.
          </li>
          <li>
            <strong>Mechanisms</strong> can open, disarm, reveal or lock other parts when worked. With <em>Re-secure on alarm</em> under Lock settings,
            someone locks the last part the party opened when the watch comes. A command word that worked once is offered again on other parts.
          </li>
          <li>Your work saves by itself. Use Export now and then to keep a backup file.</li>
        </ul>

        <h2>Words you'll see</h2>
        <dl>
          <dt>DC</dt>
          <dd>The number a check must meet or beat. It comes from the part's tier.</dd>
          <dt>Failures</dt>
          <dd>Failed attempts. Reaching the limit (3 by default) sets off traps that wait for it, such as a jamming plate or an acid vial.</dd>
          <dt>Noise</dt>
          <dd>Failed and snapped picks, forcing and Knock make noise. At the limit every alarm rings and the watch comes.</dd>
          <dt>Arcane Lock</dt>
          <dd>While active, every other part is DC +10. Suppress it (Knock, or opening it) or end it (Dispel Magic).</dd>
          <dt>Patrol</dt>
          <dd>A countdown to the watch arriving. Distract it, keep quiet, or be gone before it ends.</dd>
          <dt>Help</dt>
          <dd>Another character steadies the wrench: the next pick on that part has advantage.</dd>
          <dt>Take your time</dt>
          <dd>With no pressure, a part you could open on a 20 opens after 10 rounds. Patrols keep walking, and traps that fire on a failure still go off once.</dd>
          <dt>Smash</dt>
          <dd>Attack a part against its AC. At 0 HP it breaks open for good. Loud, and it can ruin what is inside.</dd>
          <dt>Expertise</dt>
          <dd>Doubles the proficiency bonus on thieves' tools checks. Rogues get it at level 1.</dd>
        </dl>

        <h2>If something goes wrong</h2>
        <ul>
          <li>
            <strong>Made a mistake as GM?</strong> Undo steps back. Reset starts the attempt over without changing the lock.
          </li>
          <li>
            <strong>Lost a lock?</strong> In the editor, Versions keeps the last saved versions.
          </li>
          <li>
            <strong>Locks live in this browser</strong> unless you're signed in to a server. Clearing site data deletes them, so export a backup.
          </li>
        </ul>
      </div>
    </div>
  );
}
