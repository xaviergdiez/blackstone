// Punchboard pieces, as the map assembler uses them. Hand-kept.
//
// Some tile faces in mapdata.js are really several pieces that were scanned
// as one: the cuts are in scripts/recut/core-game.json ("pieces") and their
// cells in src/data/mapgeom.js. This names each of those pieces, in the same
// order, and says what it is on the board:
//
//   room    a chamber: open floor that the combat happens in
//   maglev  a maglev transport chamber (red outline on the combat cards):
//           the explorers start in it
//
// Faces not listed here are one piece each, and their kind comes from
// mapterrain.js (corridor, obstruction, floor) or, for chamber boards, room.

export const SPLIT_PIECES = {
  'core-game-01': [
    { kind: 'room', name: 'purple lightning over cracked floor' },
    { kind: 'room', name: 'teal skull among rocks' },
  ],
  'core-game-02': [
    { kind: 'room', name: 'purple haze over debris' },
    { kind: 'room', name: 'green machinery' },
  ],
  'core-game-07': [
    { kind: 'room', name: 'orange maglev machine' },
    { kind: 'maglev', name: 'maglev transport chamber, teal' },
    { kind: 'maglev', name: 'maglev transport chamber, violet' },
  ],
  'core-game-08': [
    { kind: 'room', name: 'pink lightning over rocks' },
    { kind: 'maglev', name: 'maglev transport chamber, green' },
    { kind: 'maglev', name: 'maglev transport chamber, green' },
  ],
  'core-game-09': [
    { kind: 'room', name: 'pink ruins and machinery' },
    { kind: 'room', name: 'blue faceted sphere' },
  ],
  'core-game-10': [
    { kind: 'room', name: 'drill machine over rubble' },
    { kind: 'room', name: 'teal mist floor' },
  ],
  'core-game-11': [
    { kind: 'room', name: 'teal organic growth' },
    { kind: 'room', name: 'teal crystal floor' },
  ],
  'core-game-12': [
    { kind: 'room', name: 'pale floor with pink lightning' },
    { kind: 'room', name: 'blue rocks with red stains' },
  ],
}
