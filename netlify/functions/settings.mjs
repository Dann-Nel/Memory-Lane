// /api/settings — the album owner's cover title & subtitle, shared to everyone
import { getAlbum, json, checkPasscode } from "./_lib.mjs";

const KEY = "settings:cover";
const DEFAULTS = {
  coverTitle: "Memory Lane",
  coverSub: "Friends, pictures & the stories behind them",
};

export default async (req) => {
  const store = getAlbum();

  if (req.method === "GET") {
    const saved = await store.get(KEY, { type: "json" }).catch(() => null);
    return json({ ...DEFAULTS, ...(saved || {}) });
  }

  if (req.method === "PUT") {
    const blocked = checkPasscode(req);
    if (blocked) return blocked;
    const body = await req.json().catch(() => ({}));
    const data = {
      coverTitle: String(body.coverTitle || DEFAULTS.coverTitle).slice(0, 80),
      coverSub: String(body.coverSub || DEFAULTS.coverSub).slice(0, 140),
    };
    await store.setJSON(KEY, data);
    return json(data);
  }

  return json({ error: "method not allowed" }, 405);
};

export const config = { path: "/api/settings" };
