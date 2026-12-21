import { useState } from 'react'
import type { ReactNode } from 'react'
import { PIECE_BY_ID } from './pieces/data'
import { inPromotionZone } from './game/rules'
import { DIFFICULTY_NAME } from './game/opponent'
import type { Shogi } from './game/useShogi'
import { useMusicMuted } from './music'

/** Opens the other way of showing the game: the 3D battlefield or the flat board of tiles. */
export function switchView(view: '3d' | 'tiles') {
  const url = new URL(location.href)
  url.searchParams.set('view', view)
  location.assign(url)
}

/** Title, whose turn it is, and the game's buttons. `other` is the view the last button switches to; children are extra buttons before it. */
export function TopBar({ shogi, other, children }: { shogi: Shogi; other: '3d' | 'tiles'; children?: ReactNode }) {
  const [musicMuted, toggleMusic] = useMusicMuted()
  // On a phone held sideways the buttons fold away behind this one: see the landscape rules in index.css.
  const [menu, setMenu] = useState(false)
  const { game } = shogi
  return (
    <header className={menu ? 'hud top menu-open' : 'hud top'}>
      <div>
        <h1>Shogi</h1>
        <p className={`status ${game.winner ?? game.turn}`} role="status">{shogi.status}</p>
      </div>
      <button type="button" className="menu-toggle" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>{menu ? 'Close' : 'Menu'}</button>
      <div className="actions">
        <button type="button" aria-pressed={shogi.vsComputer} onClick={shogi.toggleComputer}>
          {shogi.vsComputer ? 'Playing the computer' : 'Two players'}
        </button>
        <button type="button" className="level" disabled={!shogi.vsComputer} onClick={shogi.cycleDifficulty}>
          Level: {DIFFICULTY_NAME[shogi.difficulty]}
        </button>
        <button type="button" onClick={shogi.restart}>New battle</button>
        <button type="button" aria-pressed={!musicMuted} onClick={toggleMusic}>
          {musicMuted ? 'Music off' : 'Music on'}
        </button>
        {children}
        <button type="button" onClick={() => switchView(other)}>{other === '3d' ? '3D battlefield' : 'Tile board'}</button>
      </div>
    </header>
  )
}

/** The panel under the board: the promotion question, the selected piece's rule, or how to play. */
export function Detail({ shogi }: { shogi: Shogi }) {
  const { selection, selectedUnit, pending, pendingUnit, info } = shogi
  return (
    <section className="hud bottom">
      {pending && pendingUnit ? (
        <div className="detail prompt" role="dialog" aria-label="Promotion">
          <div className="detail-text">
            <h2>Promote to {PIECE_BY_ID[pendingUnit.id].pro!.name}?</h2>
            <p>{PIECE_BY_ID[pendingUnit.id].pro!.rule} Promotion lasts until the piece is captured.</p>
          </div>
          <div className="actions">
            <button type="button" onClick={() => shogi.promote(true)}>Promote</button>
            <button type="button" onClick={() => shogi.promote(false)}>Stay as {PIECE_BY_ID[pendingUnit.id].name}</button>
            <button type="button" onClick={shogi.cancelPending}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className={info ? 'detail' : 'detail help'}>
          {info ? (
            <div className="detail-text">
              <h2>{info.name} <span className="romaji">{info.romaji}</span></h2>
              <p>{selection?.kind === 'drop' ? 'Captured piece: pick a lit square to send it back into the fight on your side. ' : ''}{info.rule}</p>
              {selectedUnit && !selectedUnit.promoted && PIECE_BY_ID[selectedUnit.id].pro && (
                <p className="figure">
                  {inPromotionZone(selectedUnit.side, selectedUnit.row) ? 'Inside the enemy camp: its next move can promote it' : 'Reach the enemy camp (gold squares) to promote'} to {PIECE_BY_ID[selectedUnit.id].pro!.name}.
                </p>
              )}
            </div>
          ) : (
            <div className="detail-text">
              <h2>How to play</h2>
              <p>Pick one of your soldiers to see where it can go. White squares are moves, red squares strike an enemy, gold squares let it promote. Captured enemies join your reserves. Trap the enemy king to win.</p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
