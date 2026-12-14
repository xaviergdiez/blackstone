import assert from 'node:assert/strict'
import { TILES as RAW_TILES, ENCOUNTER_CARDS } from '../data/mapdata.js'
import { TERRAIN, withTerrain } from '../data/mapterrain.js'
import { pythonRandom, buildEncounter, capOwned, OWNED, shareOwned, hostileTotals } from './mapgen.js'
import { TILE_GEOMETRY } from '../data/mapgeom.js'
import { SPLIT_PIECES } from '../data/mappieces.js'
import { HEX_DIRS, cellKey, rotateCell, pieceCatalogue, outlinePath } from './mapassemble.js'

const TILES = RAW_TILES.map(withTerrain)

let passed = 0
const check = (name, fn) => { fn(); passed++ }

// --- RNG parity with CPython random.Random -------------------------------
check('pythonRandom matches random.Random(7)', () => {
  const r = pythonRandom(7)
  assert.deepEqual([r.random(), r.random(), r.random()],
    [0.32383276483316237, 0.15084917392450192, 0.6509344730398537])
  const r2 = pythonRandom(7)
  assert.equal(r2.choice([...Array(58).keys()]), 20)
  assert.deepEqual(pythonRandom(7).shuffle([...Array(10).keys()]),
    [8, 3, 1, 4, 7, 0, 9, 6, 2, 5])
})

// --- data integrity -------------------------------------------------------
check('tile ids are unique and images are web paths', () => {
  assert.equal(new Set(TILES.map((t) => t.id)).size, TILES.length)
  for (const t of TILES) assert.match(t.image, /^map\/tiles\/.+\.webp$/, t.id)
})
check('paired tiles exist', () => {
  const ids = new Set(TILES.map((t) => t.id))
  for (const t of TILES) if (t.paired_with) assert.ok(ids.has(t.paired_with), t.id)
})
check('encounter cards carry stage rows', () => {
  assert.ok(ENCOUNTER_CARDS.length > 0)
  for (const c of ENCOUNTER_CARDS) {
    assert.ok(c.hostiles.length > 0, c.id)
    for (const row of c.hostiles) assert.ok(['1', '2', '3', '4'].includes(row.stage), c.id)
  }
})
check('core game tiles and cards are present', () => {
  assert.ok(TILES.some((t) => t.expansion === 'core-game'))
  assert.ok(ENCOUNTER_CARDS.some((c) => c.expansion === 'core-game'))
})

// --- generation -----------------------------------------------------------
check('same seed, same encounter', () => {
  const a = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, owned: true })
  const b = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, owned: true })
  assert.deepEqual(a, b)
})
check('a map is assembled from the recut core tiles', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed })
    assert.ok(e.map, `seed ${seed}`)
    assert.equal(e.map.placements.filter((p) => p.kind === 'room').length, 5, `seed ${seed}`)
    assert.ok(e.tiles.every((t) => TILE_GEOMETRY[t.id]), `seed ${seed}`)
  }
})
check('owned mode never fields unowned or over-cap hostiles', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed, owned: true })
    for (const groups of Object.values(e.hostilesByStage)) {
      for (const g of groups) {
        assert.ok(capOwned(g), `seed ${seed}: ${g}`)
        assert.equal(capOwned(g), g, `seed ${seed}: ${g} over cap`)
      }
    }
  }
})
check('owned miniatures are one pool for the whole map', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed, owned: true })
    for (const [type, n] of Object.entries(hostileTotals(e.hostilesByStage))) {
      assert.ok(n <= OWNED[type], `seed ${seed}: ${n} ${type}, own ${OWNED[type]}`)
    }
    // the rows shown are the markers on the map
    assert.deepEqual(Object.keys(e.hostilesByStage).sort(), e.map.markers.map((m) => String(m.n)).sort(), `seed ${seed}`)
  }
  // the case from the table: 4 + 3 + 4 Beastmen, and only 4 in the box
  const rows = shareOwned({ 1: ['4 Chaos Beastmen'], 2: ['3 Chaos Beastmen'], 3: ['4 Chaos Beastmen'] })
  assert.deepEqual(rows, { 1: ['2 Chaos Beastmen'], 2: ['1 Chaos Beastman'], 3: ['1 Chaos Beastman'] })
  // fewer miniatures than markers: marker 1 first, the rest go without
  assert.deepEqual(shareOwned({ 1: ['1 Obsidius Mallex', '2 Chaos Space Marines'], 2: ['1 Obsidius Mallex'] }),
    { 1: ['1 Obsidius Mallex', '2 Chaos Space Marines'], 2: [] })
  // within the cap, nothing changes
  assert.deepEqual(shareOwned({ 1: ['2 Ur-Ghuls'], 2: ['2 Ur-Ghuls'] }), { 1: ['2 Ur-Ghuls'], 2: ['2 Ur-Ghuls'] })
  // Everything mode leaves the card's numbers alone
  const all = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 5, owned: false })
  assert.ok(all.hostilesByStage)
})
check('capOwned rejects the gaps', () => {
  assert.equal(capOwned('4 Cultists of the Abyss'), null)
  assert.equal(capOwned('1 Ambull'), null)
  assert.equal(capOwned('3 Plague Marines'), null)
  assert.equal(capOwned('2 Guardian Drones'), null)
  assert.equal(capOwned('7 Ur-Ghuls'), '4 Ur-Ghuls')
  assert.equal(OWNED['traitor guardsman'], 14)
})
check('picked tiles replace the drawn layout', () => {
  // tiles without hex geometry: listed as picked, for laying out by hand
  const picked = [TILES[0].id, TILES[1].id]
  assert.ok(!TILE_GEOMETRY[picked[0]])
  const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, pickedTileIds: picked })
  assert.equal(e.map, null)
  assert.deepEqual(e.tiles.map((t) => t.id), picked)
  // recut tiles: joined into a map of exactly those faces
  const core = ['core-game-01', 'core-game-05', 'core-game-16', 'core-game-19']
  const m = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, pickedTileIds: core })
  assert.ok(m.map)
  assert.deepEqual([...new Set(m.map.placements.map((p) => p.tileId))].sort(), core)
})

// --- terrain: pink edges are walls ----------------------------------------
check('terrain entries name real tiles with a known role', () => {
  const ids = new Set(RAW_TILES.map((t) => t.id))
  for (const [id, t] of Object.entries(TERRAIN)) {
    assert.ok(ids.has(id), id)
    assert.ok(['obstruction', 'corridor', 'walls'].includes(t.role), id)
    if (t.role === 'corridor') assert.ok(t.exits >= 2, `${id} exits`)
  }
})
check('the S-bend corridor is a passage with two exits', () => {
  const t = TILES.find((x) => x.id === 'core-game-35')
  assert.equal(t.role, 'corridor')
  assert.equal(t.exits, 2)
})
check('fallback layouts give every corridor exit open floor to join', () => {
  // expansions not yet recut onto the hex grid still draw a list of tiles
  const expansions = [...new Set(TILES.filter((t) => !TILE_GEOMETRY[t.id]).map((t) => t.expansion))]
  let corridors = 0
  for (const owned of [true, false]) {
    for (let seed = 1; seed <= 300; seed++) {
      const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed, owned, expansions })
      assert.equal(e.map, null, `seed ${seed}`)
      assert.deepEqual(e.warnings, [], `seed ${seed}`)
      assert.notEqual(e.tiles[0].role, 'obstruction', `seed ${seed}`)
      assert.notEqual(e.tiles[0].role, 'corridor', `seed ${seed}`)
      const open = e.tiles.filter((t) => /chamber/.test(t.shape_class) || t.role === 'floor' || t.role === 'walls').length
      for (const t of e.tiles.filter((x) => x.role === 'corridor')) {
        corridors++
        assert.ok(open >= t.exits, `seed ${seed}: ${t.id} has ${t.exits} exits, ${open} open pieces`)
      }
    }
  }
  // all the corridors are core pieces, which assemble; none are left over here
  assert.equal(corridors, 0)
})
check('a hand-picked corridor with nothing to join is flagged', () => {
  const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, pickedTileIds: ['core-game-35'] })
  assert.equal(e.warnings.length, 2)
})

// --- assembled maps: the board rules hold on the hex grid ---------------------
check('hex turns: six sixths is a full turn', () => {
  for (const c of [[0, 0], [1, 0], [2, -1], [-3, 2]]) assert.deepEqual(rotateCell(c, 6), c)
  assert.deepEqual(rotateCell([1, 0], 1), [0, 1]) // east turns to south-east
  assert.equal(outlinePath([[0, 0]]).split('M').length - 1, 6)
  assert.equal(outlinePath([[0, 0], [1, 0]]).split('M').length - 1, 10)
})
check('every core face has geometry, and split faces partition their cells', () => {
  for (const t of TILES.filter((x) => x.expansion === 'core-game')) {
    const g = TILE_GEOMETRY[t.id]
    assert.ok(g, t.id)
    if (!g.pieces) continue
    assert.equal(g.pieces.length, SPLIT_PIECES[t.id].length, t.id)
    const all = g.pieces.flat().map((c) => c.join()).sort()
    assert.deepEqual(all, g.cells.map((c) => c.join()).sort(), t.id)
  }
  // both faces of a piece have the same number of hexes
  const cat = pieceCatalogue(TILES)
  const byPhys = new Map()
  for (const p of cat) {
    if (!byPhys.has(p.physical)) byPhys.set(p.physical, [])
    byPhys.get(p.physical).push(p.cells.length)
  }
  for (const [phys, sizes] of byPhys) assert.ok(sizes.every((n) => n === sizes[0]), phys)
  assert.equal(cat.filter((p) => p.kind === 'maglev').length, 4)
})

const OPEN = new Set(['room', 'maglev', 'floor', 'strip'])
function checkMap(map, rowsCount, tag) {
  const at = new Map()
  for (const [i, p] of map.placements.entries()) {
    for (const c of p.cells) {
      const k = cellKey(...c)
      assert.ok(!at.has(k), `${tag}: ${p.id} overlaps at ${k}`)
      at.set(k, i)
    }
  }
  // one face per physical piece
  const phys = map.placements.map((p) => p.physical)
  assert.equal(new Set(phys).size, phys.length, `${tag}: a piece is used twice`)
  // corridor exits meet open floor; a corridor is entered only by its exits
  const exitSides = new Map()
  for (const [i, p] of map.placements.entries()) {
    for (const [q, r, e] of p.exits) {
      const c = rotateCell([q, r], p.rot).map((v, j) => v + p.at[j])
      const side = (e + p.rot) % 6
      const n = c.map((v, j) => v + HEX_DIRS[side][j])
      const o = at.get(cellKey(...n))
      assert.ok(o != null && OPEN.has(map.placements[o].kind), `${tag}: ${p.id} exit opens onto nothing`)
      exitSides.set(`${cellKey(...c)}:${side}`, true)
      exitSides.set(`${cellKey(...n)}:${(side + 3) % 6}`, true)
    }
  }
  // everything open is connected
  const kindAt = (k) => map.placements[at.get(k)].kind
  const opens = [...at.keys()].filter((k) => kindAt(k) !== 'obstruction')
  const seen = new Set([opens[0]])
  const queue = [opens[0]]
  while (queue.length) {
    const k = queue.pop()
    const [q, r] = k.split(',').map(Number)
    HEX_DIRS.forEach((d, side) => {
      const nk = cellKey(q + d[0], r + d[1])
      if (!at.has(nk) || seen.has(nk) || kindAt(nk) === 'obstruction') return
      const same = at.get(nk) === at.get(k)
      const a = kindAt(k)
      const b = kindAt(nk)
      const pass = same || exitSides.has(`${k}:${side}`) || (a !== 'corridor' && b !== 'corridor')
      if (pass) { seen.add(nk); queue.push(nk) }
    })
  }
  assert.equal(seen.size, opens.length, `${tag}: part of the map is cut off`)
  // the explorers' chamber, the markers and the portals
  assert.equal(map.placements[map.start].kind, 'maglev', `${tag}: start`)
  const nums = map.markers.map((m) => m.n)
  assert.equal(new Set(nums).size, nums.length, `${tag}: a marker number twice`)
  assert.ok(nums.length >= 1 && nums.length <= rowsCount, `${tag}: marker count`)
  for (const m of map.markers) assert.equal(kindAt(cellKey(...m.cell)), 'room', `${tag}: marker off a room`)
  for (const c of map.portals) {
    assert.ok(!at.has(cellKey(...c)), `${tag}: portal on a piece`)
    assert.ok(HEX_DIRS.some((d) => { const k = cellKey(c[0] + d[0], c[1] + d[1]); return at.has(k) && kindAt(k) === 'room' }),
      `${tag}: portal not beside a room`)
  }
}
check('assembled maps keep the board rules', () => {
  let corridors = 0
  for (const rooms of [2, 5, 6]) {
    for (let seed = 1; seed <= 60; seed++) {
      const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed, rooms, owned: seed % 2 === 0 })
      checkMap(e.map, Object.keys(e.hostilesByStage).length, `rooms ${rooms} seed ${seed}`)
      assert.deepEqual(e.map.markers.map((m) => String(m.n)).sort(), Object.keys(e.hostilesByStage).sort())
      assert.equal(e.map.placements.filter((p) => p.kind === 'room').length, rooms)
      corridors += e.map.placements.filter((p) => p.kind === 'corridor').length
    }
  }
  assert.ok(corridors > 60, 'maglev corridors link rooms in many maps')
})
check('a hand-picked map keeps the board rules too', () => {
  const picked = ['core-game-07', 'core-game-03', 'core-game-26', 'core-game-33', 'core-game-37', 'core-game-44']
  const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 3, pickedTileIds: picked })
  checkMap(e.map, Object.keys(e.hostilesByStage).length, 'picked')
})

console.log(`mapgen: ${passed} checks passed`)
