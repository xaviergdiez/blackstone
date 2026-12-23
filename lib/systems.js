/* The game systems on the front page. Read by the page and by the API.

   `origin` works today. `domain`, where there is one, is the address the app should
   have so that the shared sign-in reaches it: api/systems.js looks whether it answers and
   uses it from then on, so adding a domain in Vercel needs no change here.
   `characters` marks an app that keeps characters in an account. */
export const SYSTEMS = [
  {
    id: "rogue", code: "RT", name: "Rogue Trader", kind: "Builder and GM toolkit", tags: ["builder", "maps"],
    origin: "https://rogue.mythwired.com", characters: true, noun: "Explorer", gm: "/api/auth/google?gm=1",
    desc: "From home world to a dossier your crew can read at the table, then the ship, the void war and the boarding action.",
    features: ["Guided origin path, xenos and Acolytes included", "Shared bridge for the whole table", "Battle maps with doors, cover and fog"],
    cta: "Open the cogitator",
  },
  {
    id: "shadowrun", code: "SR", name: "Shadowrun: Anarchy 2.0", kind: "Character builder", tags: ["builder"],
    origin: "https://shadow-run-builder.vercel.app", domain: "https://shadowrun.mythwired.com", characters: true, noun: "Runner",
    desc: "One nuyen budget, six steps, and a sheet that prints for the table.",
    features: ["Every choice draws on one budget", "Sync from a Google Sheet", "AI portraits for your runners"],
    cta: "Open the builder",
  },
  {
    id: "dnd", code: "5E", name: "Dungeons & Dragons 5E", kind: "Character sheet", tags: ["builder"],
    origin: "https://dnd-multi-user.vercel.app", domain: "https://dnd.mythwired.com", characters: true, noun: "Adventurer",
    desc: "Characters, spells and equipment on a sheet that keeps up with play.",
    features: ["Spell picker and printable spell cards", "Sync from a Google Sheet", "AI portraits"],
    cta: "Open the sheets",
  },
  {
    id: "maps", code: "MAP", name: "D&D Battle Maps", kind: "Map builder", tags: ["maps"],
    origin: "https://maps.mythwired.com",
    desc: "Build or generate a dungeon, project it under your miniatures, and see what each spell and weapon reaches.",
    features: ["Turn a sketch into a map", "Doors, cover, fog and trigger zones", "Maps are kept in this browser"],
    cta: "Open the map builder",
  },
  {
    id: "blackstone", code: "BF", name: "Warhammer Quest: Blackstone Fortress", kind: "Companion", tags: ["companion", "maps"],
    origin: "https://www.mythwired.com/blackstone/",
    desc: "Runs the hostiles for you, with every rule traced to its booklet and page.",
    features: ["Behaviour rolls and reinforcements", "Combat maps on the real tiles", "Encounters are kept in this browser"],
    cta: "Open the companion",
  },
  {
    id: "vampire", code: "V5", name: "Vampire: The Masquerade", kind: "Character sheet", tags: ["sheet"],
    origin: "https://vtmmalkavianapp.vercel.app",
    desc: "The terminal of one Malkavian radio engineer: sheet, dice, blood and a decoder.",
    features: ["Hunger dice and rouse checks", "One ready-made character", "Runs without an account"],
    cta: "Open the terminal",
  },
];

export const withCharacters = SYSTEMS.filter((s) => s.characters);
export const characterUrl = (origin, id) => `${origin}/#/char/${encodeURIComponent(id)}`;
