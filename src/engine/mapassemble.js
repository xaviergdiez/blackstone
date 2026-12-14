// Combat map assembler: joins punchboard pieces edge to edge on one hex grid,
// in the manner of the printed combat cards. Several rooms, joined directly
// (often into a ring with a hole in it) or linked by corridors and single
// hexes; the maglev transport chamber at one end, where the explorers start;
// a discovery marker in some of the rooms; portals on the outer edge, where
// reinforcements arrive.
//
// Grid: pointy-top hexes in axial (q, r), y down. Sides are numbered
// clockwise from the lower right, matching src/data/mapterrain.js:
//   0 SE, 1 SW, 2 W, 3 NW, 4 NE, 5 E
// A piece is placed by turning it k sixths clockwise about its face's cell
// (0, 0) and moving that cell to `at`.
//
// Board rules (from the board and BSF rules): pink sides are walls. A
// corridor is walled along its sides and opens only at its exits, and every
// exit must meet open floor. Obstructions block everything. Each physical
// piece is double-sided, so a map never uses both faces of one piece.

import { TILE_GEOMETRY } from '../data/mapgeom.js'
import { SPLIT_PIECES } from '../data/mappieces.js'

export const HEX_DIRS = [[0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [1, 0]]
const SQ3 = Math.sqrt(3)
const OPEN = new Set(['room', 'maglev', 'floor', 'strip'])

export const cellKey = (q, r) => `${q},${r}`
export function rotateCell([q, r], k) {
  let a = q
  let b = r
  for (let i = 0; i < ((k % 6) + 6) % 6; i++) [a, b] = [-b, a + b]
  return [a + 0, b + 0] // no -0
}
export const toXY = ([q, r]) => [q + r / 2, (r * SQ3) / 2]
const add = ([a, b], [c, d]) => [a + c, b + d]
const hexDist = ([q1, r1], [q2, r2]) => {
  const dq = q1 - q2
  const dr = r1 - r2
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2
}

// --- catalogue --------------------------------------------------------------

const LETTERS = 'abcdef'

function faceKind(tile) {
  if ((tile.shape_class || '').includes('chamber')) return 'room'
  if (tile.role === 'corridor') return 'corridor'
  if (tile.role === 'obstruction') return 'obstruction'
  const cells = TILE_GEOMETRY[tile.id]?.cells.length || 1
  return cells > 1 ? 'strip' : 'floor'
}

// "Large multi-hex chamber board, ornate gold floor" -> "ornate gold floor"
function shortName(description = '') {
  const m = description.match(/^([^,]*),\s*(.+)$/)
  return m && /board|tile|piece|hex/i.test(m[1]) ? m[2] : description
}

// Every piece face the assembler can use: tiles with geometry, split into
// their punchboard pieces. `physical` is shared by the two faces of one
// piece. Tiles need role/exitEdges from withTerrain().
export function pieceCatalogue(tiles) {
  const byId = new Map(tiles.map((t) => [t.id, t]))
  const out = []
  for (const tile of tiles) {
    const geom = TILE_GEOMETRY[tile.id]
    if (!geom) continue
    const pairKey = [tile.id, tile.paired_with].filter(Boolean).sort().join('|')
    const split = SPLIT_PIECES[tile.id]
    const groups = geom.pieces || [geom.cells]
    groups.forEach((cells, i) => {
      const info = split?.[i]
      const kind = info?.kind || faceKind(tile)
      out.push({
        id: groups.length > 1 ? `${tile.id}${LETTERS[i]}` : tile.id,
        tileId: tile.id,
        label: tile.id.replace(/^.*-(\d+)$/, '$1') + (groups.length > 1 ? LETTERS[i] : ''),
        name: info?.name || shortName(tile.description),
        kind,
        cells,
        split: groups.length > 1,
        exits: kind === 'corridor' ? (tile.exitEdges || []) : [],
        physical: groups.length > 1 ? `${pairKey}#${i}` : pairKey,
        image: tile.image,
        geom,
        paired: byId.has(tile.paired_with),
      })
    })
  }
  return out
}

// --- board ------------------------------------------------------------------

class Board {
  constructor() {
    this.cells = new Map() // key -> { p, kind, exits: Set of absolute sides }
    this.placed = []
  }

  absolute(piece, rot, at) {
    const exitsAt = new Map()
    for (const [q, r, e] of piece.exits) {
      const k = cellKey(...add(rotateCell([q, r], rot), at))
      if (!exitsAt.has(k)) exitsAt.set(k, new Set())
      exitsAt.get(k).add((e + rot) % 6)
    }
    return piece.cells.map((c) => {
      const abs = add(rotateCell(c, rot), at)
      const k = cellKey(...abs)
      return { abs, k, exits: exitsAt.get(k) || null }
    })
  }

  // null if the piece can't go there; else what it would touch
  test(piece, rot, at) {
    const cells = this.absolute(piece, rot, at)
    const mine = new Set(cells.map((c) => c.k))
    const open = OPEN.has(piece.kind)
    const res = { cells, openEdges: 0, exitsMet: 0, covers: 0, pending: [], touches: new Set(), adjacent: 0 }
    for (const c of cells) if (this.cells.has(c.k)) return null
    for (const c of cells) {
      for (let e = 0; e < 6; e++) {
        const n = add(c.abs, HEX_DIRS[e])
        const nk = cellKey(...n)
        if (mine.has(nk)) continue
        const o = this.cells.get(nk)
        const myExit = c.exits?.has(e)
        if (!o) {
          if (myExit) res.pending.push(n)
          continue
        }
        res.adjacent++
        const theirExit = o.exits?.has((e + 3) % 6)
        if (myExit) {
          if (!OPEN.has(o.kind)) return null
          res.exitsMet++
          res.touches.add(o.p)
        }
        if (theirExit) {
          if (!open) return null
          res.covers++
          res.touches.add(o.p)
        }
        if (!myExit && !theirExit && open && OPEN.has(o.kind)) {
          res.openEdges++
          res.touches.add(o.p)
        }
      }
    }
    return res
  }

  place(piece, rot, at, test) {
    const p = this.placed.length
    this.placed.push({ piece, rot, at, cells: test.cells.map((c) => c.abs) })
    for (const c of test.cells) this.cells.set(c.k, { p, kind: piece.kind, exits: c.exits })
    return p
  }

  undo() {
    const last = this.placed.pop()
    for (const c of last.cells) this.cells.delete(cellKey(...c))
  }

  // corridor exits that still face an empty hex
  pending() {
    const out = []
    this.placed.forEach((pl) => {
      if (pl.piece.kind !== 'corridor') return
      for (const [q, r, e] of pl.piece.exits) {
        const abs = add(rotateCell([q, r], pl.rot), pl.at)
        const n = add(abs, HEX_DIRS[(e + pl.rot) % 6])
        if (!this.cells.has(cellKey(...n))) out.push(n)
      }
    })
    return out
  }

  // empty hexes next to the given placements' open cells
  frontier(placements) {
    const seen = new Set()
    const out = []
    for (const p of placements) {
      const pl = this.placed[p]
      if (!OPEN.has(pl.piece.kind)) continue
      for (const c of pl.cells) {
        for (const d of HEX_DIRS) {
          const n = add(c, d)
          const k = cellKey(...n)
          if (!this.cells.has(k) && !seen.has(k)) { seen.add(k); out.push(n) }
        }
      }
    }
    return out
  }

  centroid() {
    if (this._c && this._c.n === this.placed.length) return this._c.xy
    let x = 0
    let y = 0
    let n = 0
    for (const pl of this.placed) for (const c of pl.cells) { const [a, b] = toXY(c); x += a; y += b; n++ }
    const xy = n ? [x / n, y / n] : [0, 0]
    this._c = { n: this.placed.length, xy }
    return xy
  }
}

// Every way to put `piece` with one of its cells on one of `targets`.
function placementsOnto(board, piece, targets) {
  const seen = new Set()
  const out = []
  for (const t of targets) {
    for (let rot = 0; rot < 6; rot++) {
      for (const c of piece.cells) {
        const rc = rotateCell(c, rot)
        const at = [t[0] - rc[0], t[1] - rc[1]]
        const k = `${rot}:${at[0]},${at[1]}`
        if (seen.has(k)) continue
        seen.add(k)
        const test = board.test(piece, rot, at)
        if (test) out.push({ rot, at, test })
      }
    }
  }
  return out
}

// A corridor with one exit opening onto `targets` (empty hexes next to open floor).
function corridorOnto(board, piece, targets) {
  const out = []
  for (const t of targets) {
    for (const [q, r, e] of piece.exits) {
      for (let rot = 0; rot < 6; rot++) {
        const side = (e + rot) % 6
        const floor = add(t, HEX_DIRS[side])
        const f = board.cells.get(cellKey(...floor))
        if (!f || !OPEN.has(f.kind)) continue
        const rc = rotateCell([q, r], rot)
        const at = [t[0] - rc[0], t[1] - rc[1]]
        const test = board.test(piece, rot, at)
        if (test && test.exitsMet > 0) out.push({ rot, at, test })
      }
    }
  }
  return out
}

const xyDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
function cellsCentre(cells) {
  const xy = cells.map(toXY)
  return [xy.reduce((s, p) => s + p[0], 0) / xy.length, xy.reduce((s, p) => s + p[1], 0) / xy.length]
}

// Pick among the best few by score, so the map varies but stays sensible.
function pickTop(rng, options, score, top = 4) {
  if (!options.length) return null
  const ranked = options.map((o) => ({ o, s: score(o) })).sort((a, b) => b.s - a.s)
  return ranked[Math.floor(rng.random() * Math.min(top, ranked.length))].o
}

// --- one attempt ------------------------------------------------------------

function attempt(rng, cat, opts) {
  const board = new Board()
  const used = new Set()
  const take = (piece) => used.add(piece.physical)
  const free = (list) => list.filter((p) => !used.has(p.physical))
  const facesOf = (kinds) => cat.filter((p) => kinds.includes(p.kind))
  const choosePhysical = (kinds) => {
    const faces = free(facesOf(kinds))
    if (!faces.length) return null
    const physicals = [...new Set(faces.map((p) => p.physical))]
    const phys = rng.choice(physicals)
    return rng.choice(faces.filter((p) => p.physical === phys))
  }

  const rooms = []
  for (let i = 0; i < opts.rooms; i++) {
    const r = choosePhysical(['room'])
    if (!r) break
    take(r)
    rooms.push(r)
  }
  if (!rooms.length) return null
  let corridorsLeft = opts.corridors

  // first room; the whole map is turned at the end, so it can sit square
  const first = rooms[0]
  const roomIdx = [board.place(first, 0, [0, 0], board.test(first, 0, [0, 0]))]

  const extend = (o) => xyDist(cellsCentre(o.test.cells.map((c) => c.abs)), board.centroid())

  // Placement indices come back from these; -1 when nothing fits.
  const joinDirect = (anchor, room) => {
    const opts2 = placementsOnto(board, room, board.frontier([anchor]))
      .filter((o) => o.test.openEdges >= 2 && o.test.touches.has(anchor))
    // a ring forms when a room touches two others; keep it to a few edges so rooms stay distinct
    const pick = pickTop(rng, opts2, (o) => extend(o) * 0.5 + (o.test.touches.size >= 2 ? 1.2 : 0) -
      Math.abs(o.test.openEdges - 3) * 0.6 + rng.random() * 1.5)
    if (!pick) return -1
    return board.place(room, pick.rot, pick.at, pick.test)
  }

  const viaLink = (anchor, room, linkKinds) => {
    const link = choosePhysical(linkKinds)
    if (!link) return -1
    const targets = board.frontier([anchor])
    const linkOpts = link.kind === 'corridor'
      ? corridorOnto(board, link, targets).filter((o) => o.test.pending.length >= 1)
      : placementsOnto(board, link, targets).filter((o) => o.test.openEdges >= 1 && o.test.covers === 0)
    const ranked = linkOpts.map((o) => ({ o, s: extend(o) + rng.random() })).sort((a, b) => b.s - a.s).slice(0, 6)
    for (const { o } of ranked) {
      const li = board.place(link, o.rot, o.at, o.test)
      let roomOpts
      if (link.kind === 'corridor') {
        const ends = board.pending()
        roomOpts = placementsOnto(board, room, ends).filter((r) => r.test.covers >= 1)
      } else {
        roomOpts = placementsOnto(board, room, board.frontier([li]))
          .filter((r) => r.test.touches.has(li) && r.test.openEdges >= 1 && r.test.covers === 0)
      }
      const pick = pickTop(rng, roomOpts, (r) => extend(r) - (r.test.touches.has(anchor) ? 2 : 0) + rng.random())
      if (pick) {
        take(link)
        return board.place(room, pick.rot, pick.at, pick.test)
      }
      board.undo()
    }
    return -1
  }

  const ontoPending = (piece) => {
    const ends = board.pending()
    if (!ends.length) return null
    const o = pickTop(rng, placementsOnto(board, piece, ends).filter((r) => r.test.covers >= 1), (r) => extend(r) + rng.random())
    return o
  }

  for (let i = 1; i < rooms.length; i++) {
    const room = rooms[i]
    const pend = ontoPending(room)
    if (pend) { roomIdx.push(board.place(room, pend.rot, pend.at, pend.test)); continue }
    const modes = []
    const roll = rng.random()
    if (corridorsLeft > 0 && roll < 0.55) modes.push('corridor', 'join', 'bridge')
    else if (roll < 0.8) modes.push('join', 'bridge', 'corridor')
    else modes.push('bridge', 'join', 'corridor')
    const anchors = rng.shuffle(roomIdx)
    let got = -1
    for (const mode of modes) {
      for (const anchor of anchors.slice(0, 3)) {
        if (mode === 'join') got = joinDirect(anchor, room)
        else if (mode === 'corridor' && corridorsLeft > 0) {
          got = viaLink(anchor, room, ['corridor'])
          if (got >= 0) corridorsLeft--
        } else if (mode === 'bridge') got = viaLink(anchor, room, rng.random() < 0.3 ? ['strip', 'floor'] : ['floor'])
        if (got >= 0) break
      }
      if (got >= 0) break
    }
    if (got < 0) return null
    roomIdx.push(got)
  }

  // the maglev transport chamber, out at one end
  let start = null
  if (opts.maglev) {
    const mag = choosePhysical(['maglev'])
    if (mag) {
      take(mag)
      const far = (o) => extend(o) * 1.5 + rng.random()
      const pend = ontoPending(mag)
      if (pend) start = board.place(mag, pend.rot, pend.at, pend.test)
      if (start == null && corridorsLeft > 0 && rng.random() < 0.5) {
        const anchor = pickTop(rng, roomIdx, (p) => xyDist(cellsCentre(board.placed[p].cells), board.centroid()), 2)
        const got = viaLink(anchor, mag, ['corridor'])
        if (got >= 0) { start = got; corridorsLeft-- }
      }
      if (start == null) {
        const o = pickTop(rng, placementsOnto(board, mag, board.frontier(roomIdx))
          .filter((m) => m.test.openEdges >= 1 && m.test.openEdges <= 3 && m.test.covers === 0), far, 3)
        if (o) start = board.place(mag, o.rot, o.at, o.test)
      }
      if (start == null) return null
    }
  }

  // close any corridor exit still facing nothing with a single floor hex
  for (let guard = 0; guard < 4 && board.pending().length; guard++) {
    const end = board.pending()[0]
    const hex = choosePhysical(['floor'])
    if (!hex) return null
    const rot = Math.floor(rng.random() * 6)
    const t = board.test(hex, rot, end)
    if (!t) return null
    take(hex)
    board.place(hex, rot, end, t)
  }
  if (board.pending().length) return null

  // location hexes: crystals and odd floor tiles in the notches and at the ends
  const nLoc = opts.locations
  for (let i = 0; i < nLoc; i++) {
    const kind = rng.random() < 0.55 ? 'obstruction' : 'floor'
    const hex = choosePhysical([kind])
    if (!hex) continue
    const rot = Math.floor(rng.random() * 6)
    const near = board.frontier(roomIdx)
    const o = pickTop(rng, near.map((n) => ({ n, t: board.test(hex, rot, n) })).filter((x) => x.t && (kind === 'floor' ? x.t.openEdges >= 1 : x.t.adjacent >= 1)),
      (x) => x.t.adjacent * 0.5 + rng.random() * 2, 6)
    if (!o) continue
    take(hex)
    board.place(hex, rot, o.n, o.t)
  }

  return { board, roomIdx, start }
}

// --- markers ----------------------------------------------------------------

function placeMarkers(rng, board, roomIdx, start, nMarkers) {
  const startCells = start != null ? board.placed[start].cells : []
  const fromStart = (c) => (startCells.length ? Math.min(...startCells.map((s) => hexDist(s, c))) : 0)
  const roomsByDist = roomIdx
    .map((p) => ({ p, d: Math.min(...board.placed[p].cells.map(fromStart)) + board.placed[p].cells.length * 0.15 + rng.random() * 2 }))
    .sort((a, b) => b.d - a.d)
  const chosen = roomsByDist.slice(0, Math.min(nMarkers, roomsByDist.length))
  const numbers = rng.shuffle(chosen.map((_, i) => i + 1))
  return chosen.map(({ p }, i) => {
    const cells = board.placed[p].cells
    const inRoom = new Set(cells.map((c) => cellKey(...c)))
    const scored = cells.map((c) => ({
      c,
      s: HEX_DIRS.filter((d) => inRoom.has(cellKey(...add(c, d)))).length + rng.random() * 1.5 - (fromStart(c) <= 1 ? 5 : 0),
    })).sort((a, b) => b.s - a.s)
    return { n: numbers[i], cell: scored[0].c, piece: p }
  }).sort((a, b) => a.n - b.n)
}

function placePortals(rng, board, roomIdx, start, nPortals) {
  const startCells = start != null ? board.placed[start].cells : []
  const fromStart = (c) => (startCells.length ? Math.min(...startCells.map((s) => hexDist(s, c))) : 0)
  const roomCells = new Set(roomIdx.flatMap((p) => board.placed[p].cells.map((c) => cellKey(...c))))
  const cands = board.frontier(roomIdx).filter((n) => {
    let rooms = 0
    for (const d of HEX_DIRS) {
      const k = cellKey(...add(n, d))
      if (roomCells.has(k)) rooms++
      const o = board.cells.get(k)
      if (o && (o.kind === 'maglev' || o.exits)) return false
    }
    // on the outside of the map, not wedged into a notch
    return rooms >= 1 && rooms <= 2 && fromStart(n) >= 3
  })
  const chosen = []
  for (let i = 0; i < nPortals && cands.length; i++) {
    const pick = pickTop(rng, cands.filter((c) => !chosen.some((p) => hexDist(p, c) < 4)),
      (c) => fromStart(c) * 0.6 + (chosen.length ? Math.min(...chosen.map((p) => hexDist(p, c))) : 0) + rng.random() * 2, 3)
    if (!pick) break
    chosen.push(pick)
  }
  return chosen
}

// --- whole map ----------------------------------------------------------------

export function bounds(board, extra) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const all = board.placed.flatMap((p) => p.cells).concat(extra)
  for (const c of all) {
    const [x, y] = toXY(c)
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  // out to the hex corners
  return { minX: minX - 0.5, minY: minY - 1 / SQ3, maxX: maxX + 0.5, maxY: maxY + 1 / SQ3 }
}

// Card-like: about 1.4 to 1 in its best turn, with holes and branches but
// not a straggling line, and not too big for the table.
function scoreLayout(board, portals) {
  const all = board.placed.flatMap((p) => p.cells).concat(portals)
  const cells = board.placed.reduce((s, p) => s + p.cells.length, 0)
  let best = -Infinity
  for (let k = 0; k < 6; k++) {
    const xy = all.map((c) => toXY(rotateCell(c, k)))
    const w = Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0])) + 1
    const h = Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1])) + 2 / SQ3
    const fill = cells / ((w * h) / (SQ3 / 2))
    const s = -Math.abs(w / h - 1.45) * 2 - Math.abs(fill - 0.52) * 5 - Math.max(0, w - 15) * 0.6 - Math.max(0, h - 11) * 0.6
    best = Math.max(best, s)
  }
  return best
}

// Turn the finished map so its long side runs across the screen.
function turnLandscape(layout) {
  let best = null
  for (let k = 0; k < 6; k++) {
    const turn = (c) => rotateCell(c, k)
    const cells = layout.placements.flatMap((p) => p.cells.map(turn)).concat(layout.portals.map(turn))
    const xy = cells.map(toXY)
    const w = Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0]))
    const h = Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1]))
    const s = Math.abs(w / Math.max(h, 0.1) - 1.5)
    if (!best || s < best.s - 1e-9) best = { k, s }
  }
  const k = best.k
  const turn = (c) => rotateCell(c, k)
  return {
    ...layout,
    placements: layout.placements.map((p) => ({ ...p, rot: (p.rot + k) % 6, at: turn(p.at), cells: p.cells.map(turn) })),
    markers: layout.markers.map((m) => ({ ...m, cell: turn(m.cell) })),
    portals: layout.portals.map(turn),
  }
}

// pieces: pieceCatalogue(tiles). rng: pythonRandom. options:
// { rooms: 2-6, corridors, maglev: bool, markers, portals, attempts }
// Returns null when the pieces can't make a map (no rooms in the pool).
export function assembleMap(pieces, rng, options = {}) {
  const rooms = Math.max(1, Math.min(6, options.rooms ?? 4))
  const attempts = options.attempts ?? 24
  // how many maglev corridors this map wants; the cards range from none to three
  const wantCorridors = options.corridors ?? rng.choice([0, 1, 1, 1, 2, 2, 3])
  let best = null
  for (let a = 0; a < attempts; a++) {
    const opts = {
      rooms,
      corridors: wantCorridors,
      maglev: options.maglev ?? true,
      locations: options.locations ?? rng.choice([2, 3, 3, 4, 5]),
    }
    const got = attempt(rng, pieces, opts)
    if (!got) continue
    const { board, roomIdx, start } = got
    const nMarkers = Math.min(roomIdx.length, options.maxMarkers ?? 4, options.markers ?? rng.choice([2, 3, 3, 3, 4]))
    const markers = placeMarkers(rng, board, roomIdx, start, nMarkers)
    const portals = placePortals(rng, board, roomIdx, start, options.portals ?? rng.choice([2, 3, 3, 4]))
    const corridors = board.placed.filter((pl) => pl.piece.kind === 'corridor').length
    const score = scoreLayout(board, portals) - Math.abs(corridors - wantCorridors) * 1.5 +
      (roomIdx.length === rooms ? 0 : -10)
    if (!best || score > best.score) best = { score, board, markers, portals, start }
  }
  if (!best) return null
  const layout = {
    placements: best.board.placed.map((p) => ({
      id: p.piece.id,
      tileId: p.piece.tileId,
      label: p.piece.label,
      name: p.piece.name,
      kind: p.piece.kind,
      image: p.piece.image,
      geom: p.piece.geom,
      local: p.piece.cells,
      split: p.piece.split,
      exits: p.piece.exits,
      physical: p.piece.physical,
      rot: p.rot,
      at: p.at,
      cells: p.cells,
    })),
    start: best.start,
    markers: best.markers,
    portals: best.portals,
  }
  const turned = turnLandscape(layout)
  return { ...turned, bounds: boundsOf(turned) }
}

export function boundsOf(layout) {
  const pts = layout.placements.flatMap((p) => p.cells).concat(layout.portals).map(toXY)
  const pad = 0.15
  return {
    minX: Math.min(...pts.map((p) => p[0])) - 0.5 - pad,
    minY: Math.min(...pts.map((p) => p[1])) - 1 / SQ3 - pad,
    maxX: Math.max(...pts.map((p) => p[0])) + 0.5 + pad,
    maxY: Math.max(...pts.map((p) => p[1])) + 1 / SQ3 + pad,
  }
}

// The outline of a set of cells (a piece, in its own coordinates) as an SVG
// path: every hex side that doesn't face another cell of the set.
export function outlinePath(cells) {
  const inSet = new Set(cells.map((c) => cellKey(...c)))
  const R = 1 / SQ3
  const corner = ([x, y], i) => {
    const a = (Math.PI / 180) * (60 * i + 30)
    return [x + R * Math.cos(a), y + R * Math.sin(a)]
  }
  let d = ''
  for (const c of cells) {
    const xy = toXY(c)
    for (let e = 0; e < 6; e++) {
      if (inSet.has(cellKey(...add(c, HEX_DIRS[e])))) continue
      const [x1, y1] = corner(xy, e)
      const [x2, y2] = corner(xy, e + 1)
      d += `M${x1.toFixed(3)} ${y1.toFixed(3)}L${x2.toFixed(3)} ${y2.toFixed(3)}`
    }
  }
  return d
}

export function hexPoints([q, r], shrink = 0) {
  const [x, y] = toXY([q, r])
  const R = 1 / SQ3 - shrink
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i + 30)
    return `${(x + R * Math.cos(a)).toFixed(3)},${(y + R * Math.sin(a)).toFixed(3)}`
  }).join(' ')
}
