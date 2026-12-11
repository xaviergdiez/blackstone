import assert from 'node:assert/strict'
import { TILES as RAW_TILES, ENCOUNTER_CARDS } from '../data/mapdata.js'
import { TERRAIN, withTerrain } from '../data/mapterrain.js'
import { pythonRandom, buildEncounter, capOwned, OWNED } from './mapgen.js'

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
check('layout leads with a chamber board', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed })
    assert.match(e.tiles[0].shape_class, /chamber/, `seed ${seed}`)
    assert.equal(e.tiles.length, 5, `seed ${seed}`)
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
check('capOwned rejects the gaps', () => {
  assert.equal(capOwned('4 Cultists of the Abyss'), null)
  assert.equal(capOwned('1 Ambull'), null)
  assert.equal(capOwned('3 Plague Marines'), null)
  assert.equal(capOwned('2 Guardian Drones'), null)
  assert.equal(capOwned('7 Ur-Ghuls'), '4 Ur-Ghuls')
  assert.equal(OWNED['traitor guardsman'], 14)
})
check('picked tiles replace the drawn layout', () => {
  const picked = [TILES[0].id, TILES[1].id]
  const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, pickedTileIds: picked })
  assert.deepEqual(e.tiles.map((t) => t.id), picked)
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
check('drawn layouts give every corridor exit open floor to join', () => {
  let corridors = 0
  for (const owned of [true, false]) {
    for (let seed = 1; seed <= 300; seed++) {
      const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed, owned })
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
  assert.ok(corridors > 0, 'corridors should still appear in some layouts')
})
check('a hand-picked corridor with nothing to join is flagged', () => {
  const e = buildEncounter(TILES, ENCOUNTER_CARDS, { seed: 7, pickedTileIds: ['core-game-35'] })
  assert.equal(e.warnings.length, 2)
})

console.log(`mapgen: ${passed} checks passed`)
