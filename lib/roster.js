/* Everyone's characters, asked of the apps that keep them.

   Each app is asked over its own API with the visitor's own signed session, so it
   answers exactly what it would show them, and one app being down costs only its own row. */
import { withCharacters, characterUrl } from "./systems.js";
import { COOKIE } from "./mythwired.js";

const text = (v, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function ask(system, origin, token, get) {
  const row = { id: system.id, status: "ok", chars: [] };
  try {
    const r = await get(`${origin}/api/characters`, {
      headers: { Cookie: `${COOKIE}=${token}`, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(8000),
    });
    // The app does not know this session: it has no MYTHWIRED_SECRET yet, or a
    // guest list this address is not on.
    if (r.status === 401 || r.status === 403) return { ...row, status: "closed" };
    if (!r.ok) return { ...row, status: "down" };
    const body = await r.json();
    if (!Array.isArray(body?.chars)) return { ...row, status: "down" };
    row.chars = body.chars.filter((c) => c && typeof c.id === "string" && c.id).map((c) => ({
      id: c.id, name: text(c.name) || "Unnamed", detail: text(c.career),
      updatedAt: Number.isFinite(c.updatedAt) ? c.updatedAt : null,
      url: characterUrl(origin, c.id),
    })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.name.localeCompare(b.name));
    return row;
  } catch {
    return { ...row, status: "down" };
  }
}

export const roster = (token, origins, get = fetch) =>
  Promise.all(withCharacters.map((s) => ask(s, origins[s.id] || s.origin, token, get)));
