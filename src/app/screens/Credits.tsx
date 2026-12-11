import { RULESETS } from '../../rulesets';
import credits from '../icons/CREDITS.txt?raw';
import { APP_NAME } from '../meta';

export function Credits() {
  return (
    <div className="screen screen--library">
      <div className="library prose">
        <h1 className="glow">Credits and licence</h1>
        <p>
          {APP_NAME} is released under{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)
          </a>
          .
        </p>
        <h2>Original simulator</h2>
        <p>
          Based on the <strong>Starfinder Hacking Simulator</strong> by Liam Harland (liam027), released by its creator under CC BY-SA 4.0. This is a new build
          that adapts its design, node types and behaviour; it has been changed. Original code:{' '}
          <a href="https://github.com/liam027/sfhs-public" target="_blank" rel="noreferrer">
            github.com/liam027/sfhs-public
          </a>
          . This version:{' '}
          <a href="https://github.com/greencr0w/sfhs-public" target="_blank" rel="noreferrer">
            github.com/greencr0w/sfhs-public
          </a>
          .
        </p>
        <h2>Game systems</h2>
        {RULESETS.map((r) => (
          <p key={r.id}>
            <strong>{r.name}:</strong> {r.disclaimer}
          </p>
        ))}
        <p>
          The node set and Dynamic Hacking ideas come from Starfinder material. Starfinder is a trademark of Paizo Inc. This app is not published, endorsed or
          approved by Paizo. The CC licence covers only this project's own work.
        </p>
        <h2>Icons</h2>
        <p>
          Icons from{' '}
          <a href="https://game-icons.net" target="_blank" rel="noreferrer">
            game-icons.net
          </a>
          , CC BY 3.0 unless marked CC0. Recoloured and renamed.
        </p>
        <pre className="file">{credits}</pre>
        <h2>Fonts</h2>
        <p>Cinzel by Natanael Gama, IM Fell English by Igino Marini, and Alegreya by Juan Pablo del Peral (Huerta Tipográfica), all SIL Open Font License 1.1.</p>
      </div>
    </div>
  );
}
