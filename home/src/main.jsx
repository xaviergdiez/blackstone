import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SYSTEMS, withCharacters } from '../../lib/systems.js'
import './home.css'

const FILTERS = [['all', 'All'], ['builder', 'Character builders'], ['maps', 'Battle maps'], ['companion', 'Companions'], ['sheet', 'Sheets']]
const byId = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]))

const json = async (url) => {
  const r = await fetch(url)
  if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) throw new Error(String(r.status))
  return r.json()
}

const when = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')

function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 22 L10 6 L14 16 L18 6 L24 22" /><circle cx="4" cy="22" r="2" /><circle cx="24" cy="22" r="2" />
    </svg>
  )
}

const signIn = '/api/auth/google'

function Header({ me, canSignIn, onOut }) {
  return (
    <header className="bar">
      <div className="wrap bar-in">
        <a className="brand" href="/"><Mark />Mythwired</a>
        <nav aria-label="Main">
          <a href="#systems">Systems</a>
          {me && <a href="#characters">Characters</a>}
          {me
            ? <><span className="who">{me.email}</span><button className="btn" onClick={onOut}>Sign out</button></>
            : canSignIn && <a className="btn" href={signIn}>Sign in</a>}
        </nav>
      </div>
    </header>
  )
}

function Hero({ signedOut }) {
  return (
    <section className="wrap hero">
      <div className="hero-text">
        <p className="eyebrow">Tools for the tabletop</p>
        <h1>Storytelling,<br />wired.</h1>
        <p className="lead">Character builders, companion apps and battle maps for the games you actually play. Built by a DM, tested at a real table, shared with yours.</p>
        <div className="row">
          <a className="btn solid" href="#systems">Pick your system</a>
          {signedOut && <a className="btn" href={signIn}>Sign in with Google</a>}
        </div>
        {signedOut && <p className="fine">One sign-in brings up your characters from every builder. The rest works without an account.</p>}
      </div>
      <div className="rack">
        <p className="rack-h">Connected systems</p>
        <ul>
          {SYSTEMS.map((s) => (
            <li key={s.id}><a href={'#' + s.id}><span className="code">{s.code}</span><span>{s.name}</span></a></li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Characters({ rows, failed, onRetry, origins }) {
  const total = rows ? rows.reduce((n, r) => n + r.chars.length, 0) : 0
  return (
    <section id="characters" className="wrap roster">
      <div className="head">
        <h1>Your characters</h1>
        {rows && <p>{total === 0 ? 'None yet. Start one in any builder and it shows up here.' : `${total} across ${rows.filter((r) => r.chars.length).length} ${rows.filter((r) => r.chars.length).length === 1 ? 'game' : 'games'}.`}</p>}
      </div>
      {failed && <p className="note" role="alert">Your characters could not be loaded. <button className="link" onClick={onRetry}>Try again</button></p>}
      {!rows && !failed && <p className="note" role="status">Asking each builder for your characters.</p>}
      {rows && (
        <div className="games">
          {rows.map((r) => {
            const s = byId[r.id]
            const origin = origins[r.id] || s.origin
            return (
              <section key={r.id} className="game" aria-labelledby={'g-' + r.id}>
                <h2 id={'g-' + r.id}><span className="code">{s.code}</span>{s.name}</h2>
                {r.status === 'ok' && r.chars.length > 0 && (
                  <ul>
                    {r.chars.map((c) => (
                      <li key={c.id}>
                        <a href={c.url}>
                          <span className="c-name">{c.name}</span>
                          <span className="c-detail">{[c.detail, when(c.updatedAt)].filter(Boolean).join(' · ')}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {r.status === 'ok' && r.chars.length === 0 && <p className="note">No {s.noun.toLowerCase()} yet.</p>}
                {r.status === 'closed' && <p className="note">This builder does not know your Mythwired sign-in yet. Open it and sign in there.</p>}
                {r.status === 'down' && <p className="note">This builder did not answer. <button className="link" onClick={onRetry}>Try again</button></p>}
                <p className="game-links">
                  <a href={origin}>{r.chars.length ? 'Open the builder' : `Create an ${s.noun}`.replace(/an (?=[^AEIOU])/, 'a ')}</a>
                  {s.gm && <a href={origin + s.gm}>Open as Game Master</a>}
                </p>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Systems({ origins }) {
  const [filter, setFilter] = useState('all')
  const shown = SYSTEMS.filter((s) => filter === 'all' || s.tags.includes(filter))
  return (
    <section id="systems" className="band">
      <div className="wrap">
        <div className="head split">
          <div>
            <h2>Pick your system</h2>
            <p>Every tool runs in the browser, on a laptop, a tablet or under a projector.</p>
          </div>
          <div role="group" aria-label="Show" className="chips">
            {FILTERS.map(([id, label]) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="cards">
          {shown.map((s) => (
            <article key={s.id} id={s.id}>
              <span className="code big">{s.code}</span>
              <div>
                <p className="kind">{s.kind}</p>
                <h3>{s.name}</h3>
              </div>
              <p className="desc">{s.desc}</p>
              <ul>{s.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <a className="btn wide" href={origins[s.id] || s.origin}>{s.cta}<span aria-hidden="true">→</span></a>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function App() {
  const [me, setMe] = useState(undefined)          // undefined: not known yet, null: signed out
  const [origins, setOrigins] = useState({})
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)        // no sign-in button until there is a sign-in
  const canSignIn = me === null && ready

  const load = () => {
    setFailed(false); setRows(null)
    json('/api/characters').then((d) => setRows(d.systems)).catch(() => setFailed(true))
  }
  useEffect(() => {
    json('/api/systems').then((d) => { setOrigins(d.origins); setReady(d.signIn) }).catch(() => {})
    json('/api/auth/me').then((u) => { setMe(u); load() }).catch(() => setMe(null))
  }, [])

  const signOut = async () => {
    const r = await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null)
    if (r && r.ok) { setMe(null); setRows(null) }
  }

  return (
    <>
      <Header me={me} canSignIn={canSignIn} onOut={signOut} />
      <main>
        {me ? <Characters rows={rows} failed={failed} onRetry={load} origins={origins} /> : <Hero signedOut={canSignIn} />}
        <Systems origins={origins} />
        <section className="wrap about">
          <h2>Built at the table, not in a boardroom.</h2>
          <div>
            <p>Mythwired started as tools for one group’s campaigns: a Rogue Trader crew, a Blackstone Fortress expedition, runners in the Sixth World.</p>
            <p>Every feature gets played before it ships, on a projector-lit table with real miniatures. If it slows the story down, it doesn’t make the cut.</p>
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <p><b>Mythwired</b></p>
          <p>Independent fan-made tools. Not affiliated with or endorsed by the publishers of the games listed. All trademarks belong to their respective owners.</p>
          <p>Built in Amsterdam</p>
        </div>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
