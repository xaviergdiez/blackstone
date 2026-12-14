// Map encounter generator: a port of generate_encounter.py from the digitized
// tile collection (~/workspace/bsf-tiles), so a seed draws the same encounter
// card here as in the script. That is why the RNG below is CPython's Mersenne
// Twister with random.Random(seed) semantics (choice / random / shuffle),
// not the app's mulberry32. The map has moved on from the script: pieces
// that have hex geometry are joined into one battlefield by assembleMap()
// (src/engine/mapassemble.js), in the manner of the printed combat cards;
// drawLayout() below is the fallback for expansions not yet recut.
//
// The real encounter cards are terse: a hostile-group title, numbered rows by
// stage / discovery marker (the printed triangles; Blackstone Fortress always
// fields four explorers), and a short complication. This recombines those
// structures from the transcribed reference cards and composes a layout from
// the tile library.

import { pieceCatalogue, assembleMap } from './mapassemble.js'

const N = 624
const M = 397
const MATRIX_A = 0x9908b0df
const UPPER_MASK = 0x80000000
const LOWER_MASK = 0x7fffffff

// random.Random(int seed): CPython seeds MT19937 by init_by_array over the
// little-endian 32-bit words of abs(seed).
export function pythonRandom(seed) {
  const mt = new Uint32Array(N)
  const initGenrand = (s) => {
    mt[0] = s >>> 0
    for (let i = 1; i < N; i++) {
      mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0
    }
  }
  let key = []
  let v = Math.abs(Math.trunc(seed))
  if (v === 0) key = [0]
  while (v > 0) { key.push(v >>> 0); v = Math.floor(v / 4294967296) }
  initGenrand(19650218)
  let i = 1
  let j = 0
  for (let k = Math.max(N, key.length); k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0
    i++; j++
    if (i >= N) { mt[0] = mt[N - 1]; i = 1 }
    if (j >= key.length) j = 0
  }
  for (let k = N - 1; k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0
    i++
    if (i >= N) { mt[0] = mt[N - 1]; i = 1 }
  }
  mt[0] = 0x80000000
  let index = N

  const genrandUint32 = () => {
    if (index >= N) {
      for (let kk = 0; kk < N - M; kk++) {
        const y = (mt[kk] & UPPER_MASK) | (mt[kk + 1] & LOWER_MASK)
        mt[kk] = (mt[kk + M] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0)) >>> 0
      }
      for (let kk = N - M; kk < N - 1; kk++) {
        const y = (mt[kk] & UPPER_MASK) | (mt[kk + 1] & LOWER_MASK)
        mt[kk] = (mt[kk + M - N] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0)) >>> 0
      }
      const y = (mt[N - 1] & UPPER_MASK) | (mt[0] & LOWER_MASK)
      mt[N - 1] = (mt[M - 1] ^ (y >>> 1) ^ (y & 1 ? MATRIX_A : 0)) >>> 0
      index = 0
    }
    let y = mt[index++]
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    y ^= y >>> 18
    return y >>> 0
  }

  const randbelow = (n) => {
    const k = n.toString(2).length
    let r = genrandUint32() >>> (32 - k)
    while (r >= n) r = genrandUint32() >>> (32 - k)
    return r
  }

  return {
    random: () => {
      const a = genrandUint32() >>> 5
      const b = genrandUint32() >>> 6
      return (a * 67108864 + b) / 9007199254740992
    },
    choice: (seq) => seq[randbelow(seq.length)],
    shuffle: (list) => {
      const a = list.slice()
      for (let i = a.length - 1; i > 0; i--) {
        const j = randbelow(i + 1)
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return a
    },
  }
}

// Complication templates in the voice of the printed cards, as in the script.
export const COMPLICATIONS = [
  ['Darkness Falls',
    'The lights in this chamber gutter and die. Explorers cannot make ' +
    'ranged attacks against hostiles more than 2 hexes away until the end ' +
    'of the combat.'],
  ['Unstable Flooring',
    'The deck plates shift underfoot. Whenever an explorer moves, roll a ' +
    'D6: on a 1, that explorer suffers 1 wound and their activation ends.'],
  ['Reinforcements',
    'At the end of each hostile activation, roll a D6. On a 5+, place ' +
    '1 hostile from the encounter group on the hex marked 1, if able.'],
  ['Toxic Vapours',
    'A sweet, chemical reek fills the air. At the start of each explorer ' +
    'activation, that explorer must pass a toughness test or suffer 1 wound.'],
  ['Ancient Machinery',
    'Something vast stirs in the walls. At the end of each round, each ' +
    'model within 1 hex of the central objective marker is pushed 1 hex ' +
    'directly away from it.'],
  ['Ambush!',
    'The hostiles were waiting. Hostiles are activated first in the first ' +
    'round of this combat, before any explorer.'],
  ['Sealed Doors',
    'Blast doors slam shut behind you. Explorers cannot leave this combat ' +
    'until all hostiles have been slain.'],
  ['Warp Flicker',
    'Reality stutters. Whenever a hostile is slain, roll a D6: on a 6, ' +
    'place that hostile back on the hex it was slain on with 1 wound ' +
    'remaining. This can only happen once per hostile.'],
]

const TITLE_ADJECTIVES = ['Silent', 'Rusted', 'Howling', 'Sunken', 'Burning',
  'Forgotten', 'Shattered', 'Weeping', 'Iron', 'Pale']
const TITLE_PLACES = ['Chamber', 'Vault', 'Crossing', 'Gallery', 'Hollow',
  'Threshold', 'Sanctum', 'Depths', 'Causeway', 'Reliquary']

// Miniatures Xavier actually owns: core game hostiles + Traitor Command.
// He does not yet own Cultists of the Abyss, the Ambull/Borewyrms,
// No Respite Death Guard or Guardian Drones (all on hold, Dec 2026).
export const OWNED = {
  'obsidius mallex': 1, 'chaos space marine': 2, 'chaos beastman': 4,
  'ur-ghul': 4, 'negavolt cultist': 4, 'rogue psyker': 2,
  'traitor guardsman': 14, 'spindle drone': 4,
  'traitor commissar': 1, 'chaos ogryn': 1,
}

function singular(name) {
  let n = name.trim().toLowerCase()
  for (const [a, b] of [['guardsmen', 'guardsman'], ['beastmen', 'beastman'],
    ['marines', 'marine'], ['cultists', 'cultist'], ['psykers', 'psyker'],
    ['drones', 'drone'], ['ghuls', 'ghul']]) {
    n = n.split(a).join(b)
  }
  return n.replace(/s+$/, '')
}

// Cap a group string to owned counts; null if that hostile is not owned.
export function capOwned(text) {
  const parts = text.split(/\s+and\s+|&/).map((p) => p.trim()).filter(Boolean)
  const out = []
  for (const part of parts) {
    const m = part.match(/^(\d+)\s+(.*)$/)
    const count = m ? parseInt(m[1], 10) : 1
    const name = m ? m[2] : part
    const cap = OWNED[singular(name)]
    if (cap == null) return null
    out.push(`${Math.min(count, cap)} ${name}`)
  }
  return out.join(' and ')
}

// One hostile in a group string: "4 Chaos Beastmen" -> { count: 4, name }
function parseGroup(text) {
  return text.split(/\s+and\s+|&/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^(\d+)\s+(.*)$/)
    const name = m ? m[2] : p
    return { count: m ? parseInt(m[1], 10) : 1, name, type: singular(name) }
  })
}

const SINGULAR_FORMS = [['Guardsmen', 'Guardsman'], ['Beastmen', 'Beastman'], ['Marines', 'Marine'],
  ['Cultists', 'Cultist'], ['Psykers', 'Psyker'], ['Drones', 'Drone'], ['Ghuls', 'Ghul'], ['Ogryns', 'Ogryn']]
function countName(n, name) {
  if (n !== 1) return `${n} ${name}`
  let one = name
  for (const [many, single] of SINGULAR_FORMS) one = one.replace(new RegExp(`${many}$`), single)
  return `1 ${one}`
}

// The miniatures you own are one pool for the whole map: the groups at all
// the markers together never ask for more of a hostile than you have. A
// hostile that runs short is shared out across the markers in proportion to
// what each asked for, at least one each while they last (marker 1 first).
// A marker can end up with no hostiles at all; it is still a discovery marker.
export function shareOwned(rows) {
  const keys = Object.keys(rows).sort()
  const parsed = Object.fromEntries(keys.map((k) => [k, rows[k].map(parseGroup)]))
  const byType = new Map()
  for (const k of keys) {
    for (const group of parsed[k]) {
      for (const part of group) {
        if (!byType.has(part.type)) byType.set(part.type, [])
        byType.get(part.type).push(part)
      }
    }
  }
  for (const [type, list] of byType) {
    const cap = OWNED[type]
    if (cap == null) continue
    const total = list.reduce((n, p) => n + p.count, 0)
    if (total <= cap) continue
    if (cap <= list.length) {
      list.forEach((p, i) => { p.count = i < cap ? 1 : 0 })
      continue
    }
    // one each, then the rest by largest remainder
    const extra = cap - list.length
    const want = list.map((p) => p.count - 1)
    const wantSum = want.reduce((n, w) => n + w, 0)
    const shares = want.map((w) => (w * extra) / wantSum)
    const got = shares.map(Math.floor)
    let left = extra - got.reduce((n, g) => n + g, 0)
    const order = shares.map((sh, i) => ({ i, f: sh - Math.floor(sh) })).sort((a, b) => b.f - a.f || a.i - b.i)
    for (const { i } of order) {
      if (left <= 0) break
      if (got[i] < want[i]) { got[i]++; left-- }
    }
    list.forEach((p, i) => { p.count = 1 + got[i] })
  }
  const out = {}
  for (const k of keys) {
    out[k] = parsed[k]
      .map((group) => group.filter((p) => p.count > 0).map((p) => countName(p.count, p.name)).join(' and '))
      .filter(Boolean)
  }
  return out
}

// How many of each hostile the rows ask for, all markers together
export function hostileTotals(rows) {
  const totals = {}
  for (const groups of Object.values(rows)) {
    for (const g of groups) for (const p of parseGroup(g)) totals[p.type] = (totals[p.type] || 0) + p.count
  }
  return totals
}

export function hostileRows(card) {
  const rows = {}
  for (const entry of card.hostiles || []) {
    if (!entry || typeof entry !== 'object') continue
    const key = String(entry.stage ?? entry.explorers ?? '').trim()
    let groups = entry.groups || entry.hostiles || []
    if (typeof groups === 'string') groups = [groups]
    if (key) rows[key] = groups.map((g) => String(g).trim()).filter(Boolean)
  }
  return rows
}

function scaleGroup(text, rng) {
  const m = text.match(/^(\d+)\s+(.*)$/)
  if (!m) return text
  const n = Math.max(1, parseInt(m[1], 10) + rng.choice([-1, 0, 0, 1]))
  return `${n} ${m[2]}`
}

export function pool(items, expansions) {
  if (!expansions || !expansions.length) return items
  const wanted = new Set(expansions)
  const picked = items.filter((i) => wanted.has(i.expansion))
  return picked.length ? picked : items
}

// tiles/cards: the mapdata records, with terrain (withTerrain). options:
// { seed, expansions: [slugs], marker: 1-4, owned: bool, rooms: 2-6,
//   nTiles, pickedTileIds: [ids] | null }
// rooms sets the size of an assembled map; nTiles the size of a fallback
// list. pickedTileIds, when given, builds the map from those tiles only
// (manual compose); the card generation still follows the seed.
export function buildEncounter(tiles, cards, options = {}) {
  const { seed = 1, expansions = null, marker = 1, owned = false,
    rooms = 5, nTiles = 5, pickedTileIds = null } = options
  const rng = pythonRandom(seed)
  const tilePool = pool(tiles, expansions)
  const cardPool = pool(cards, expansions)

  let usable = cardPool.filter((c) => Object.keys(hostileRows(c)).length)
  if (owned) {
    usable = usable.filter((c) =>
      Object.values(hostileRows(c)).every((groups) => groups.every((g) => capOwned(g))))
  }
  if (!usable.length) return null

  const base = rng.choice(usable)
  const rows = hostileRows(base)
  if (rng.random() < 0.5) {
    const donorRows = hostileRows(rng.choice(usable))
    for (const key of Object.keys(rows)) {
      if (key in donorRows && rng.random() < 0.4) rows[key] = donorRows[key]
    }
  }
  for (const key of Object.keys(rows)) {
    rows[key] = rows[key].map((g) => scaleGroup(g, rng))
    if (owned) rows[key] = rows[key].map((g) => capOwned(g))
  }

  let title = base.title || 'Encounter'
  if (rng.random() < 0.5) {
    title = `${title} — The ${rng.choice(TITLE_ADJECTIVES)} ${rng.choice(TITLE_PLACES)}`
  }

  let [compName, compText] = rng.choice(COMPLICATIONS)
  if (base.complication && rng.random() < 0.35) {
    compName = 'Complication'
    compText = base.complication.replace(/^\d+:\s*/, '')
  }

  // Everything above draws the card exactly as the script does. The layout
  // below follows the board's terrain (src/data/mapterrain.js): pink edges
  // are walls, a corridor is entered only by its exits, and every exit must
  // meet open floor. The script still draws layouts the old way, so for the
  // same seed the card matches the script but the tiles can differ.
  const byId = new Map(tiles.map((t) => [t.id, t]))
  const picked = pickedTileIds && pickedTileIds.length
    ? pickedTileIds.map((id) => byId.get(id)).filter(Boolean)
    : null
  const map = assembleFrom(picked || tilePool, rng, {
    rooms, maxMarkers: Object.keys(rows).length, picked: !!picked,
  })
  if (map) {
    // the markers carry the card's own row numbers (some cards skip row 3),
    // and only the rows with a marker on this map are deployed
    const keys = Object.keys(rows).sort()
    map.markers = map.markers.map((m) => ({ ...m, n: Number(keys[m.n - 1]) }))
    const onMap = new Set(map.markers.map((m) => String(m.n)))
    for (const k of keys) if (!onMap.has(k)) delete rows[k]
  }
  const deployed = owned ? shareOwned(rows) : rows
  let chosen
  if (map) {
    // the faces the map uses, in placement order, for the piece list
    const seen = new Set()
    chosen = map.placements.map((p) => byId.get(p.tileId)).filter((t) => !seen.has(t.id) && seen.add(t.id))
  } else if (picked) {
    chosen = picked
  } else {
    chosen = drawLayout(tilePool, nTiles, rng)
  }

  return {
    seed,
    title,
    basedOn: { id: base.id, expansion: base.expansion, title: base.title },
    markerHighlight: marker,
    ownedOnly: owned,
    hostilesByStage: deployed,
    complication: { name: compName, text: compText },
    setup: map ? mapSetupText(map) : setupText(chosen),
    warnings: map ? [] : layoutWarnings(chosen),
    tiles: chosen,
    map,
  }
}

// An assembled battlefield from the pieces that have hex geometry, or null
// (no rooms among them, or a hand-picked set that can't be joined).
function assembleFrom(tiles, rng, { rooms, maxMarkers, picked }) {
  const pieces = pieceCatalogue(tiles)
  const roomCount = pieces.filter((p) => p.kind === 'room').length
  if (!roomCount) return null
  if (!picked) return assembleMap(pieces, rng, { rooms, maxMarkers })
  // hand-picked: every room, corridor and single hex that was picked
  return assembleMap(pieces, rng, {
    rooms: roomCount,
    maxMarkers,
    corridors: pieces.filter((p) => p.kind === 'corridor').length,
    locations: pieces.filter((p) => p.kind === 'floor' || p.kind === 'obstruction').length,
    maglev: pieces.some((p) => p.kind === 'maglev'),
  })
}

function mapSetupText(map) {
  const parts = ['Set up the pieces as shown. Pink sides are walls: nothing moves or draws ' +
    'line of sight across them, and a corridor is entered only by its open ends. White sides give cover.']
  if (map.start != null) {
    parts.push('The explorers start anywhere in the maglev transport chamber (red outline).')
  }
  if (map.markers.length) {
    parts.push('For each discovery marker, deploy the matching row of the encounter in or ' +
      'adjacent to that hex: row 1 at marker 1, and so on.')
  }
  if (map.portals.length) {
    parts.push('Portals (pale crystals) sit just off the board: reinforcements arrive adjacent to one.')
  }
  return parts.join(' ')
}

const roleOf = (t) => t.role || 'floor'
const isBoard = (t) => (t.shape_class || '').includes('chamber')
const isOpen = (t) => isBoard(t) || roleOf(t) === 'floor' || roleOf(t) === 'walls'
const ROLE_ORDER = { corridor: 1, floor: 2, walls: 2, obstruction: 3 }

// A chamber board first. A corridor goes in only when there is a separate
// open piece for each of its exits (the chamber takes one). Obstructions are
// set dressing on the chamber, never something to walk through.
export function drawLayout(tilePool, nTiles, rng) {
  const boards = tilePool.filter(isBoard)
  const rest = tilePool.filter((t) => !isBoard(t))
  const floors = rng.shuffle(rest.filter((t) => roleOf(t) === 'floor' || roleOf(t) === 'walls'))
  const corridors = rest.filter((t) => roleOf(t) === 'corridor')
  const obstructions = rest.filter((t) => roleOf(t) === 'obstruction')

  const chosen = []
  if (boards.length) chosen.push(rng.choice(boards))
  else if (floors.length) chosen.push(floors.shift())
  let slots = Math.max(0, nTiles - chosen.length)

  if (chosen.length && slots >= 2) {
    const fits = corridors.filter((c) => (c.exits || 2) - 1 <= Math.min(slots - 1, floors.length))
    if (fits.length && rng.random() < 0.6) {
      const corridor = rng.choice(fits)
      const need = (corridor.exits || 2) - 1
      chosen.push(corridor, ...floors.splice(0, need))
      slots -= 1 + need
    }
  }
  if (obstructions.length && slots > 0) {
    const n = Math.min(slots, obstructions.length, rng.choice([0, 1, 1, 2]))
    chosen.push(...rng.shuffle(obstructions).slice(0, n))
    slots -= n
  }
  chosen.push(...floors.splice(0, slots))

  if (!chosen.length) return rng.shuffle(tilePool).slice(0, Math.min(nTiles, tilePool.length))
  const [first, ...others] = chosen
  return [first, ...others.sort((a, b) => ROLE_ORDER[roleOf(a)] - ROLE_ORDER[roleOf(b)])]
}

// Problems a hand-picked layout can have; a drawn one never has them.
export function layoutWarnings(tiles) {
  const open = tiles.filter(isOpen).length
  const warnings = []
  for (const t of tiles) {
    if (roleOf(t) === 'corridor' && open < (t.exits || 2)) {
      warnings.push(`${t.id} has ${t.exits || 2} exits but this layout has ${open} open ` +
        `piece${open === 1 ? '' : 's'} for them to join. Add floor or a chamber board.`)
    }
  }
  if (tiles.length && !tiles.some(isOpen)) {
    warnings.push('Every piece here is an obstruction or corridor: there is no open floor to fight on.')
  }
  return warnings
}

function setupText(tiles) {
  const parts = ['Set up the combat map using the tiles shown. Pink edges are walls: ' +
    'nothing moves or draws line of sight across them. White edges give cover.']
  if (tiles.some((t) => roleOf(t) === 'corridor')) {
    parts.push('Join each corridor exit to an open floor edge of a different piece, ' +
      'never to a pink edge or an obstruction.')
  }
  if (tiles.some((t) => roleOf(t) === 'obstruction')) {
    parts.push('Set obstructions on the chamber floor, clear of any corridor exit.')
  }
  parts.push('Place the explorers on the hexes marked 1 and the hostiles on the hexes ' +
    'marked 2, as evenly as possible. The explorers have the first activation ' +
    'unless the complication says otherwise.')
  return parts.join(' ')
}
