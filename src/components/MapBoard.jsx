import { useId } from 'react'
import { toXY, outlinePath, hexPoints } from '../engine/mapassemble.js'

const img = (path) => `${import.meta.env.BASE_URL}${path}`

// The assembled battlefield as one SVG, in hex units (centre spacing 1).
// Each piece is its tile face's image, turned and moved onto the grid, and
// clipped to its own hexes when the face holds several punchboard pieces.
export function MapBoard({ map, highlight, labels = false, title = 'Combat map' }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const b = map.bounds
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  return (
    <svg className="map-board" viewBox={`${b.minX} ${b.minY} ${w} ${h}`} role="img" aria-label={title}
      style={{ aspectRatio: `${w} / ${h}` }}>
      <defs>
        <filter id={`${uid}-lift`} x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="0.04" stdDeviation="0.05" floodColor="#000" floodOpacity="0.55" />
        </filter>
      </defs>
      <g filter={`url(#${uid}-lift)`}>
        {map.placements.map((p, i) => {
          const [x, y] = toXY(p.at)
          const g = p.geom.image
          const clip = `${uid}-c${i}`
          return (
            <g key={`${p.id}-${i}`} transform={`translate(${x} ${y}) rotate(${60 * p.rot})`}>
              {p.split && (
                <clipPath id={clip}>
                  {p.local.map((c) => <polygon key={c.join()} points={hexPoints(c)} />)}
                </clipPath>
              )}
              <image href={img(p.image)} x={g.x} y={g.y} width={g.w} height={g.h}
                preserveAspectRatio="none" clipPath={p.split ? `url(#${clip})` : undefined} />
            </g>
          )
        })}
      </g>
      {/* piece outlines on top, like the gold lines on the printed cards */}
      {map.placements.map((p, i) => {
        const [x, y] = toXY(p.at)
        return (
          <path key={`o${i}`} transform={`translate(${x} ${y}) rotate(${60 * p.rot})`} d={outlinePath(p.local)}
            className={p.kind === 'maglev' ? 'map-edge map-edge-start' : 'map-edge'} />
        )
      })}
      {map.portals.map((c) => <Portal key={`p${c.join()}`} cell={c} />)}
      {map.markers.map((m) => (
        <Marker key={`m${m.n}`} cell={m.cell} n={m.n} on={String(highlight) === String(m.n)} />
      ))}
      {labels && map.placements.map((p, i) => {
        const xy = p.cells.map(toXY)
        const cx = xy.reduce((s, q) => s + q[0], 0) / xy.length
        const cy = xy.reduce((s, q) => s + q[1], 0) / xy.length
        return <text key={`l${i}`} x={cx} y={cy + 0.3} className="map-piece-label">{p.label}</text>
      })}
    </svg>
  )
}

function Marker({ cell, n, on }) {
  const [x, y] = toXY(cell)
  return (
    <g className={on ? 'map-marker on' : 'map-marker'} aria-label={`Discovery marker ${n}`}>
      <polygon points={`${x},${y - 0.27} ${x + 0.26},${y + 0.18} ${x - 0.26},${y + 0.18}`} />
      <text x={x} y={y + 0.12}>{n}</text>
    </g>
  )
}

// A pale crystal, as the cards draw portals
function Portal({ cell }) {
  const [x, y] = toXY(cell)
  const s = 0.3
  const pts = [[0, -1], [0.82, -0.42], [0.7, 0.5], [0, 1], [-0.72, 0.46], [-0.84, -0.38]]
  const p = (i) => `${x + pts[i][0] * s},${y + pts[i][1] * s}`
  return (
    <g className="map-portal" aria-label="Portal">
      <polygon points={pts.map((_, i) => p(i)).join(' ')} />
      <polygon className="facet" points={`${x},${y} ${p(1)} ${p(2)} ${p(3)}`} />
      <polyline className="cut" points={`${p(0)} ${x},${y} ${p(3)}`} />
      <polyline className="cut" points={`${p(5)} ${x},${y} ${p(2)}`} />
    </g>
  )
}
