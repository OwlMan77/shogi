import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import { PALETTE, PIECE_BY_ID, pieceInfo } from './pieces/data'
import type { PieceId, Side } from './pieces/data'
import { Detail, TopBar } from './Hud'
import { SIZE, ZONE, canPromote, hand, unitAt } from './game/rules'
import { SIDE_NAME, useShogi } from './game/useShogi'
import type { Shogi } from './game/useShogi'

// The board is drawn as the Red player sees it, the same way round as the 3D battlefield:
// Red's camp at the bottom with its rook on the right.
const screenX = (col: number) => SIZE - 1 - col
const screenY = (row: number) => SIZE - 1 - row
const at = (col: number, row: number): CSSProperties => ({ transform: `translate(${screenX(col) * 100}%, ${screenY(row) * 100}%)` })

/** Real sets cut the pieces in ranks: the king is the largest tile and the pawn the smallest. */
const TILE_SCALE: Record<PieceId, number> = { K: 1, R: 0.97, B: 0.97, G: 0.93, S: 0.93, N: 0.89, L: 0.89, P: 0.84 }

// A tile slides to its square in the time the CSS transition takes; there is no fight to wait for.
const SLIDE = { hit: 0.1, total: 0.28 }
const timing = () => SLIDE

/** One shogi tile: the five-sided wooden piece with its character, pointing at the enemy. */
function Koma({ id, promoted, side }: { id: PieceId; promoted: boolean; side: Side }) {
  const s = TILE_SCALE[id]
  return (
    <svg className={`koma-face ${side}`} viewBox="0 0 100 100" aria-hidden="true">
      <g transform={`translate(50 52) scale(${s}) translate(-50 -52)`}>
        <polygon points="50,8 80,19 90,98 10,98 20,19" fill="rgba(0, 0, 0, 0.38)" />
        <polygon points="50,5 80,16 90,95 10,95 20,16" fill="#ecd092" stroke="#8a672f" strokeWidth="2.5" strokeLinejoin="round" />
        <polygon points="50,10 77,20 80,44 20,44 23,20" fill="#f6e2b0" opacity="0.55" />
        <polygon points="10.9,88 89.1,88 90,95 10,95" fill={PALETTE[side].accent} />
        <text x="50" y="55" textAnchor="middle" dominantBaseline="central" fontSize="46" fontWeight="700" fill={promoted ? '#b3201a' : '#1d1a18'} lang="ja">
          {pieceInfo(id, promoted).kanji}
        </text>
      </g>
    </svg>
  )
}

/** The lines of the board, its four star points, and a wash of each army's colour over its camp. */
function Lines() {
  const marks = Array.from({ length: SIZE + 1 }, (_, i) => i)
  return (
    <svg className="board-lines" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <rect x="0" y="0" width={SIZE} height={ZONE} fill={PALETTE.gote.accent} opacity="0.16" />
      <rect x="0" y={SIZE - ZONE} width={SIZE} height={ZONE} fill={PALETTE.sente.accent} opacity="0.14" />
      {marks.map((i) => (
        <g key={i} stroke="#4a3413" strokeWidth={i === 0 || i === SIZE ? 0.06 : 0.025}>
          <line x1={i} y1="0" x2={i} y2={SIZE} />
          <line x1="0" y1={i} x2={SIZE} y2={i} />
        </g>
      ))}
      {[ZONE, SIZE - ZONE].flatMap((x) => [ZONE, SIZE - ZONE].map((y) => <circle key={`${x},${y}`} cx={x} cy={y} r="0.07" fill="#4a3413" />))}
    </svg>
  )
}

/** A side's captured tiles, ready to be dropped back onto the board. */
function Komadai({ shogi, side }: { shogi: Shogi; side: Side }) {
  const { game, selection, humanTurn } = shogi
  const held = hand(game, side)
  const enabled = humanTurn && game.turn === side
  return (
    <aside className={`komadai ${side}`} aria-label={`${SIDE_NAME[side]} captured pieces`}>
      <h2>{SIDE_NAME[side]}</h2>
      {held.length === 0 && <p className="empty">No captured pieces yet</p>}
      {held.map((h) => (
        <button
          key={h.id}
          type="button"
          className="held"
          disabled={!enabled}
          aria-pressed={enabled && selection?.kind === 'drop' && selection.id === h.id}
          aria-label={`${PIECE_BY_ID[h.id].name}, ${h.count} captured`}
          onClick={() => shogi.selectDrop(h.id)}
        >
          <Koma id={h.id} promoted={false} side={side} />
          {h.count > 1 && <span className="count">{h.count}</span>}
        </button>
      ))}
    </aside>
  )
}

/** The game on a flat board of shogi tiles: made for phones, with nothing to download but the page. */
export default function TileGame({ onReady }: { onReady?: () => void }) {
  const shogi = useShogi(timing, SLIDE.total)
  const { game, selection, selectedUnit, last, targets } = shogi
  useEffect(() => { onReady?.() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const lastUnit = last ? game.units.find((u) => u.uid === last.uid && !u.inHand) : null

  return (
    <div className="app tiles">
      <TopBar shogi={shogi} other="3d" />
      <Komadai shogi={shogi} side="gote" />
      <div className="board-wrap">
        <div className="board" onClick={shogi.clear}>
          <Lines />
          {lastUnit && <div className="cell last" style={at(lastUnit.col, lastUnit.row)} />}
          {game.units.filter((u) => !u.inHand).map((u) => (
            <button
              key={u.uid}
              type="button"
              className="cell koma"
              style={at(u.col, u.row)}
              disabled={!shogi.canSelect(u)}
              aria-pressed={selection?.kind === 'unit' && selection.uid === u.uid}
              aria-label={`${SIDE_NAME[u.side]} ${pieceInfo(u.id, u.promoted).name}`}
              onClick={(e) => { e.stopPropagation(); shogi.select(u.uid) }}
            >
              <Koma id={u.id} promoted={u.promoted} side={u.side} />
            </button>
          ))}
          {targets.map(([c, r]) => {
            const enemy = unitAt(game.units, c, r)
            const kind = enemy ? 'strike' : selectedUnit && canPromote(selectedUnit, r) ? 'promote' : 'move'
            return (
              <button
                key={`${c},${r}`}
                type="button"
                className={`cell target ${kind}`}
                style={at(c, r)}
                aria-label={enemy ? `Capture the ${pieceInfo(enemy.id, enemy.promoted).name}` : `Move to file ${c + 1}, rank ${SIZE - r}`}
                onClick={(e) => { e.stopPropagation(); shogi.pickSquare(c, r) }}
              />
            )
          })}
        </div>
      </div>
      <Komadai shogi={shogi} side="sente" />
      <Detail shogi={shogi} />
    </div>
  )
}
