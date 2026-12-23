// GET /api/characters -> { systems: [ { id, status, chars: [ { id, name, detail, updatedAt, url } ] } ] }
import { COOKIE, sharedUser } from "../lib/mythwired.js";
import { origins } from "../lib/reach.js";
import { roster } from "../lib/roster.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).end(); }
  if (!sharedUser(req)) return res.status(401).json({ error: "unauthenticated" });
  return res.status(200).json({ systems: await roster(req.cookies[COOKIE], await origins()) });
}
