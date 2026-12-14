import { useMemo, useState } from 'react'
import { TILES as RAW_TILES, ENCOUNTER_CARDS, MAP_EXPANSIONS } from '../data/mapdata.js'
import { withTerrain, ROLE_LABEL } from '../data/mapterrain.js'
import { buildEncounter } from '../engine/mapgen.js'
import { MapBoard } from './MapBoard.jsx'
import { Icon, Seg, Sheet, Stepper } from './ui.jsx'

const img = (path) => `${import.meta.env.BASE_URL}${path}`
const label = (slug) => MAP_EXPANSIONS[slug]?.label || slug
const TILES = RAW_TILES.map(withTerrain)

function RoleBadge({ tile }) {
  if (tile.role === 'floor') return null
  const text = tile.role === 'corridor' ? `${ROLE_LABEL.corridor} · ${tile.exits} exits` : ROLE_LABEL[tile.role]
  return <span className={`badge map-role map-role-${tile.role}`}>{text}</span>
}

// Shareable state lives in the hash after the tab: #map:<seed>:<owned 0/1>:<marker>
function fromHash() {
  const parts = window.location.hash.replace('#', '').split(':')
  if (parts[0] !== 'map') return {}
  const seed = parseInt(parts[1], 10)
  return {
    seed: Number.isFinite(seed) ? seed : undefined,
    owned: parts[2] === '1' ? true : parts[2] === '0' ? false : undefined,
    marker: [1, 2, 3, 4].includes(parseInt(parts[3], 10)) ? parseInt(parts[3], 10) : undefined,
  }
}

export function MapView() {
  const initial = useMemo(fromHash, [])
  const [seed, setSeed] = useState(initial.seed ?? 7)
  const [seedText, setSeedText] = useState(String(initial.seed ?? 7))
  const [owned, setOwned] = useState(initial.owned ?? true)
  const [marker, setMarker] = useState(initial.marker ?? 1)
  const [rooms, setRooms] = useState(5)
  const [labels, setLabels] = useState(false)
  const [expFilter, setExpFilter] = useState([]) // generation pools; empty = all
  const [libExp, setLibExp] = useState('all')
  const [picked, setPicked] = useState([])
  const [usePicked, setUsePicked] = useState(false)
  const [detail, setDetail] = useState(null)
  const [copied, setCopied] = useState(false)

  // the marker only highlights, so changing it doesn't redraw the map
  const drawn = useMemo(
    () => buildEncounter(TILES, ENCOUNTER_CARDS, {
      seed, owned, rooms,
      expansions: expFilter.length ? expFilter : null,
      pickedTileIds: usePicked && picked.length ? picked : null,
    }),
    [seed, owned, rooms, expFilter, usePicked, picked],
  )
  const enc = drawn && { ...drawn, markerHighlight: marker }

  const library = TILES.filter((t) => libExp === 'all' || t.expansion === libExp)
  const expansionsPresent = Object.keys(MAP_EXPANSIONS).filter((slug) => TILES.some((t) => t.expansion === slug))
  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const toggleExp = (slug) => setExpFilter((f) => (f.includes(slug) ? f.filter((x) => x !== slug) : [...f, slug]))

  const applySeed = (value) => {
    const n = parseInt(value, 10)
    if (Number.isFinite(n)) { setSeed(n); setSeedText(String(n)) }
  }
  const randomSeed = () => applySeed(String(Math.floor(Math.random() * 1000000)))
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#map:${seed}:${owned ? 1 : 0}:${marker}`
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard unavailable */ }
  }

  return (
    <section aria-labelledby="map-title">
      <div className="page-head">
        <div>
          <h1 className="h1" id="map-title">Map</h1>
          <p>
            {TILES.length} tile faces and {ENCOUNTER_CARDS.length} reference encounter cards, digitized
            from the punchboard sheets. Generate a combat in the style of the printed combat cards:
            rooms joined edge to edge or by maglev corridors, the explorers' maglev transport chamber
            at one end, discovery markers and portals. The same seed always draws the same combat.
          </p>
        </div>
      </div>

      <div className="panel panel-pad stack map-controls">
        <div className="row">
          <label className="field map-seed">
            <span>Seed</span>
            <input
              className="input" inputMode="numeric" value={seedText}
              onChange={(e) => setSeedText(e.target.value)}
              onBlur={(e) => applySeed(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applySeed(e.target.value)}
              aria-label="Encounter seed"
            />
          </label>
          <button type="button" className="btn" onClick={randomSeed}><Icon name="play" /> Draw new</button>
          <button type="button" className="btn btn-ghost" onClick={share}>{copied ? 'Link copied' : 'Copy seed link'}</button>
        </div>
        <div className="row">
          <span className="eyebrow">Stage marker</span>
          <Seg label="Stage marker" value={marker} onChange={setMarker}
            options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} />
          <span className="eyebrow">Miniatures</span>
          <Seg label="Miniatures" value={owned} onChange={setOwned}
            options={[{ value: true, label: 'Owned only' }, { value: false, label: 'Everything' }]} />
          <span className="eyebrow">Rooms</span>
          <Stepper label="Rooms in the map" value={rooms} onChange={setRooms} min={2} max={6} />
        </div>
        <div className="row">
          <span className="eyebrow">Draw from</span>
          {expansionsPresent.map((slug) => (
            <button key={slug} type="button" className="chip" aria-pressed={expFilter.includes(slug)} onClick={() => toggleExp(slug)}>
              {label(slug)}
            </button>
          ))}
          {expFilter.length > 0 && (
            <button type="button" className="chip" onClick={() => setExpFilter([])}>All</button>
          )}
        </div>
        {picked.length > 0 && (
          <div className="row">
            <span className="eyebrow">{picked.length} tile{picked.length === 1 ? '' : 's'} picked</span>
            <Seg label="Layout source" value={usePicked} onChange={setUsePicked}
              options={[{ value: false, label: 'Drawn layout' }, { value: true, label: 'Picked tiles' }]} />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPicked([]); setUsePicked(false) }}>Clear picks</button>
          </div>
        )}
        {owned && (
          <p className="small muted" style={{ margin: 0 }}>
            Owned only caps hostiles to the core box and Traitor Command miniatures you have:
            no Cultists of the Abyss, Ambull, Death Guard or Guardian Drones yet.
          </p>
        )}
      </div>

      {enc ? (
        <div className="map-print">
          {enc.map ? (
            <>
              <div className="panel panel-pad stack map-board-panel">
                <div className="row-between">
                  <h2 className="h2">Combat map</h2>
                  <div className="row" style={{ gap: 8 }}>
                    <button type="button" className="chip" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>
                      Piece numbers
                    </button>
                    <span className="group-meta">seed {enc.seed}</span>
                  </div>
                </div>
                <MapBoard map={enc.map} highlight={enc.markerHighlight} labels={labels}
                  title={`Combat map for seed ${enc.seed}`} />
                <MapKey map={enc.map} />
              </div>
              <div className="grid-2 map-stage">
                <div className="panel panel-pad stack">
                  <h2 className="h2">Setup</h2>
                  <p className="small" style={{ margin: 0 }}>{enc.setup}</p>
                  <PieceList map={enc.map} />
                </div>
                <EncounterCard enc={enc} />
              </div>
            </>
          ) : (
            <div className="grid-2 map-stage">
              <div className="panel panel-pad stack">
                <div className="row-between">
                  <h2 className="h2">Combat map</h2>
                  <span className="group-meta">seed {enc.seed}</span>
                </div>
                <p className="small muted" style={{ margin: 0 }}>
                  These tiles aren't recut onto the hex grid yet, so they can't be joined into one map. Lay them out by hand.
                </p>
                <div className="map-layout">
                  {enc.tiles.map((t, i) => (
                    <figure key={t.id} className={i === 0 ? 'map-tile map-tile-main' : 'map-tile'}>
                      <img src={img(t.image)} alt={t.description || t.id} loading="lazy" />
                      <figcaption><span>{t.id} · {label(t.expansion)}</span><RoleBadge tile={t} /></figcaption>
                    </figure>
                  ))}
                </div>
                <p className="small muted" style={{ margin: 0 }}>{enc.setup}</p>
                {enc.warnings.map((w) => <p key={w} className="small map-warning" role="status">{w}</p>)}
              </div>
              <EncounterCard enc={enc} />
            </div>
          )}
        </div>
      ) : (
        <div className="empty"><span className="h2">No cards in that pool</span><p>Loosen the expansion filter or turn owned only off.</p></div>
      )}

      <div className="row" style={{ margin: '16px 0' }}>
        <button type="button" className="btn" onClick={() => window.print()}>Print encounter</button>
        <span className="small muted">Prints the layout and the card at 63 × 89 mm, the printed card size.</span>
      </div>

      <h2 className="h2" style={{ marginTop: 24 }}>Tile library</h2>
      <p className="small muted">Tap a tile to pick it for a hand-composed layout; the corner button opens it full size with its other face.</p>
      <div className="row chips-scroll" style={{ marginBottom: 16 }}>
        <button type="button" className="chip" aria-pressed={libExp === 'all'} onClick={() => setLibExp('all')}>All</button>
        {expansionsPresent.map((slug) => (
          <button key={slug} type="button" className="chip" aria-pressed={libExp === slug} onClick={() => setLibExp(slug)}>
            {label(slug)} ({TILES.filter((t) => t.expansion === slug).length})
          </button>
        ))}
      </div>
      <div className="map-library">
        {library.map((t) => (
          <figure key={t.id} className={`map-tile${picked.includes(t.id) ? ' picked' : ''}`}>
            <button type="button" className="map-tile-pick" onClick={() => togglePick(t.id)}
              aria-pressed={picked.includes(t.id)} aria-label={`Pick ${t.id} for the layout`}>
              <img src={img(t.image)} alt={t.description || t.id} loading="lazy" />
            </button>
            <figcaption>
              <span>{t.id}</span>
              <RoleBadge tile={t} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDetail(t.id)}>View</button>
            </figcaption>
          </figure>
        ))}
      </div>

      {detail && (
        <TileSheet id={detail} picked={picked} onTogglePick={togglePick}
          onFlip={(id) => setDetail(id)} onClose={() => setDetail(null)} />
      )}
    </section>
  )
}

const KIND_LABEL = {
  room: 'Rooms',
  maglev: 'Maglev transport chamber',
  corridor: 'Corridors',
  strip: 'Floor strips',
  floor: 'Location hexes',
  obstruction: 'Obstructions',
}
const KIND_ORDER = ['maglev', 'room', 'corridor', 'strip', 'floor', 'obstruction']

function MapKey({ map }) {
  return (
    <div className="map-key small">
      {map.start != null && <span><i className="map-key-start" /> Explorers start here</span>}
      {map.markers.length > 0 && <span><i className="map-key-marker" /> Discovery marker: hostile row</span>}
      {map.portals.length > 0 && <span><i className="map-key-portal" /> Portal</span>}
    </div>
  )
}

// Which physical pieces to take out of the box, by kind
function PieceList({ map }) {
  const groups = KIND_ORDER.map((kind) => ({
    kind, pieces: map.placements.filter((p) => p.kind === kind),
  })).filter((g) => g.pieces.length)
  return (
    <div className="map-pieces">
      {groups.map((g) => (
        <div key={g.kind}>
          <div className="eyebrow">{KIND_LABEL[g.kind]}</div>
          <ul>
            {g.pieces.map((p, i) => (
              <li key={`${p.id}-${i}`}><b>{p.label}</b> {p.name}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function EncounterCard({ enc }) {
  const based = ENCOUNTER_CARDS.find((c) => c.id === enc.basedOn.id)
  return (
    <article className="card map-card" aria-label={`Generated encounter: ${enc.title}`}>
      <div className="card-head">
        <div>
          <div className="eyebrow" style={{ color: 'var(--warp-lit)' }}>Encounter · seed {enc.seed}</div>
          <div className="card-title">{enc.title}</div>
        </div>
      </div>
      <div className="card-body">
        {['1', '2', '3', '4'].map((stage) => {
          const groups = enc.hostilesByStage[stage]
          if (!groups) return null
          const hl = String(enc.markerHighlight) === stage
          return (
            <div key={stage} className={`map-stage-row${hl ? ' on' : ''}`}>
              <span className="map-triangle" aria-label={`Stage ${stage}`}>{stage}</span>
              <span>{groups.length ? groups.join('; ') : <i className="muted">No hostiles left for this marker: you own none to spare.</i>}</span>
            </div>
          )
        })}
        <p className="rule-line"><b>{enc.complication.name}:</b> {enc.complication.text}</p>
        <p className="note">
          Based on {enc.basedOn.title} ({label(enc.basedOn.expansion)}).
          {enc.ownedOnly ? ' Owned miniatures only: all the markers together never use more than you have.' : ''}
        </p>
        {based?.image && (
          <figure className="map-ref-card">
            <img src={img(based.image)} alt={`Reference card ${based.title}`} loading="lazy" />
            <figcaption>Reference: {based.id}</figcaption>
          </figure>
        )}
      </div>
    </article>
  )
}

const ROLE_HELP = {
  floor: 'Open floor: move and see across any edge that is not pink.',
  walls: 'Open floor with pink wall segments: nothing crosses the pink, the rest is open.',
  corridor: 'Walled along its sides: enter and leave only by its exits, and join each exit to open floor.',
  obstruction: 'Pink all round: nothing can enter it or see through it.',
}

function TileSheet({ id, picked, onTogglePick, onFlip, onClose }) {
  const tile = TILES.find((t) => t.id === id)
  if (!tile) return null
  return (
    <Sheet title={tile.id} onClose={onClose} wide>
      <img className="map-detail-img" src={img(tile.image)} alt={tile.description || tile.id} />
      <p style={{ margin: 0 }}>{tile.description}</p>
      <p className="small muted" style={{ margin: 0 }}>
        {label(tile.expansion)} · {tile.shape_class}{tile.side ? ` · side ${tile.side}` : ''}
      </p>
      <p style={{ margin: 0 }}><RoleBadge tile={tile} /> {ROLE_HELP[tile.role]}</p>
      <div className="row">
        <button type="button" className="btn" aria-pressed={picked.includes(tile.id)} onClick={() => onTogglePick(tile.id)}>
          {picked.includes(tile.id) ? 'Picked for layout' : 'Pick for layout'}
        </button>
        {tile.paired_with && (
          <button type="button" className="btn btn-ghost" onClick={() => onFlip(tile.paired_with)}>Flip to other face</button>
        )}
      </div>
    </Sheet>
  )
}
