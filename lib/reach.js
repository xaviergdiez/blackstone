// Which address each app is really at. An app's own mythwired.com domain is used once it
// answers as that app; until then the front page links to where it lives today.
import { SYSTEMS } from "./systems.js";

const answers = async (domain, get) => {
  try {
    const r = await get(`${domain}/api/auth/me`, { redirect: "manual", signal: AbortSignal.timeout(2500) });
    // Signed out is 401 and JSON. A parked or unknown address gives neither.
    return (r.status === 401 || r.status === 200) && /json/.test(r.headers.get("content-type") || "");
  } catch {
    return false;
  }
};

export async function origins(get = fetch) {
  const pairs = await Promise.all(SYSTEMS.map(async (s) =>
    [s.id, s.domain && await answers(s.domain, get) ? s.domain : s.origin]));
  return Object.fromEntries(pairs);
}
