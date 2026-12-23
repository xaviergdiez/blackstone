// Self-check for the front page's list of characters. Run: node lib/roster.check.mjs
import assert from 'node:assert/strict'
import { SYSTEMS, withCharacters } from './systems.js'
import { origins } from './reach.js'
import { roster } from './roster.js'

assert.equal(new Set(SYSTEMS.map((s) => s.id)).size, SYSTEMS.length)
for (const s of SYSTEMS) assert.ok(s.origin.startsWith('https://') && s.name && s.desc && s.cta && s.features.length, s.id)

const reply = (status, body, type = 'application/json') => ({ status, ok: status < 300, headers: new Headers({ 'content-type': type }), json: async () => body })

// an app's own domain is used once it answers as that app, and not before
assert.equal((await origins(async () => { throw new Error('no such host') })).shadowrun, 'https://shadow-run-builder.vercel.app')
assert.equal((await origins(async () => reply(404, {}, 'text/html'))).dnd, 'https://dnd-multi-user.vercel.app')
assert.equal((await origins(async () => reply(200, {}, 'text/html'))).dnd, 'https://dnd-multi-user.vercel.app')
assert.equal((await origins(async () => reply(401, {}))).shadowrun, 'https://shadowrun.mythwired.com')

// one app down, one closed, one with characters: each has its own row
const seen = []
const rows = await roster('TOKEN', { rogue: 'https://rogue.mythwired.com' }, async (url, o) => {
  seen.push([url, o.headers.Cookie])
  if (url.includes('rogue')) return reply(200, { chars: [{ id: 'old', name: 'A', updatedAt: 1 }, { id: 'new', name: ' Ilse ', career: 'Acolyte', updatedAt: 2 }, { name: 'no id' }, null] })
  if (url.includes('shadow')) return reply(401, {})
  throw new Error('down')
})
assert.deepEqual(rows.map((r) => [r.id, r.status]), [['rogue', 'ok'], ['shadowrun', 'closed'], ['dnd', 'down']])
assert.deepEqual(rows[0].chars.map((c) => [c.id, c.name, c.detail, c.url]), [
  ['new', 'Ilse', 'Acolyte', 'https://rogue.mythwired.com/#/char/new'], ['old', 'A', '', 'https://rogue.mythwired.com/#/char/old']])
assert.equal(seen.length, withCharacters.length)
assert.ok(seen.every(([, c]) => c === 'mw_session=TOKEN'))
assert.equal((await roster('T', {}, async () => reply(200, '<html>')))[0].status, 'down', 'a page is not a list')
console.log('roster ok')
