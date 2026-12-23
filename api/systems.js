// GET /api/systems -> { origins: { <system id>: <address> }, signIn: <is it set up> }.
// Public, and cached at the edge.
import { secret } from "../lib/mythwired.js";
import { origins } from "../lib/reach.js";

export default async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).end(); }
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  return res.status(200).json({
    origins: await origins(),
    signIn: Boolean(secret() && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  });
}
