/* The one place anyone signs in. See lib/mythwired.js.

     /api/auth/google?return=<app>   off to Google
     /api/auth/callback              back from Google, and on to that app
     /api/auth/me                    who is signed in
     /api/auth/logout  (POST)        signs out of every app */
import crypto from "node:crypto";
import {
  TTL, secret, signSession, sharedUser, sharedCookie, addCookie, clearShared, mayEnter, safeReturn,
} from "../../lib/mythwired.js";

const env = (name) => String(process.env[name] || "").trim();
const redirectUri = (req) => `${req.headers["x-forwarded-proto"] ?? "http"}://${req.headers.host}/api/auth/callback`;
const short = (name, value, maxAge) => [
  `${name}=${value}`, "HttpOnly", "Path=/api/auth", "SameSite=Lax", `Max-Age=${maxAge}`, ...(process.env.VERCEL ? ["Secure"] : []),
].join("; ");

function notReady(res) {
  const missing = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"].filter((n) => !env(n));
  if (!secret()) missing.push("MYTHWIRED_SECRET (32 characters or more)");
  if (!missing.length) return false;
  console.error("[auth] not configured:", missing.join(", "));
  res.status(500).send(`Sign-in is not configured yet. Missing on this deployment: ${missing.join(", ")}.`);
  return true;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const { action } = req.query;

  if (action === "google") {
    if (notReady(res)) return;
    const back = safeReturn(req.query.return);
    // Already signed in: straight back to the app that asked, with no Google in between.
    if (req.query.return && sharedUser(req)) return res.redirect(302, back);
    const state = crypto.randomBytes(32).toString("hex");
    addCookie(res, short("mw_state", state, 600));
    addCookie(res, short("mw_return", encodeURIComponent(back), 600));
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    for (const [k, v] of Object.entries({
      client_id: env("GOOGLE_CLIENT_ID"), redirect_uri: redirectUri(req), response_type: "code",
      scope: "openid email profile", state, prompt: "select_account",
    })) url.searchParams.set(k, v);
    return res.redirect(302, url.toString());
  }

  if (action === "callback") {
    if (notReady(res)) return;
    const { code, state } = req.query;
    if (!code || !state || state !== req.cookies?.mw_state) {
      return res.status(400).send("That sign-in has expired. Go back to mythwired.com and try again.");
    }
    // Vercel hands cookies over decoded, and a plain parser may not. Both read the same here.
    let back = req.cookies?.mw_return || "/";
    try { back = decodeURIComponent(back); } catch { /* leave it */ }
    addCookie(res, short("mw_state", "", 0));
    addCookie(res, short("mw_return", "", 0));

    const answer = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: env("GOOGLE_CLIENT_ID"), client_secret: env("GOOGLE_CLIENT_SECRET"),
        redirect_uri: redirectUri(req), grant_type: "authorization_code",
      }),
    });
    if (!answer.ok) {
      console.error("[auth] token exchange failed:", await answer.text());
      return res.status(502).send("Google did not complete the sign-in. Please try again.");
    }
    // Straight from Google's token endpoint over TLS, so it is trusted by transport.
    // Never read a token the browser supplied this way.
    const { id_token } = await answer.json();
    const { sub, email, name, email_verified } = JSON.parse(Buffer.from(id_token.split(".")[1], "base64url").toString("utf8"));
    if (!sub || !email || email_verified === false) {
      return res.status(403).send("That Google account has no verified email address.");
    }
    if (!mayEnter(email)) return res.status(403).send("Mythwired is not open for sign-ups yet.");
    addCookie(res, sharedCookie(signSession({ uid: sub, email, name }), TTL, req));
    return res.redirect(302, safeReturn(back));
  }

  if (action === "me") {
    const who = sharedUser(req);
    return who ? res.status(200).json({ email: who.email, name: who.name }) : res.status(401).json({ error: "unauthenticated" });
  }

  if (action === "logout") {
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
    clearShared(req, res);
    return res.status(200).json({ ok: true });
  }

  return res.status(404).json({ error: "unknown_action" });
}
