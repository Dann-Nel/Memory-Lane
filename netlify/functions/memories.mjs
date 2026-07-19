// /api/memories  — list & create
// /api/memories/:id — update & delete
import { getAlbum, json, checkPasscode, checkAdmin, normalizeEntry } from "./_lib.mjs";

export default async (req, context) => {
  const store = getAlbum();
  const id = context.params?.id;

  // --- list every memory, oldest first (album timeline order) ---
  if (req.method === "GET") {
    const { blobs } = await store.list({ prefix: "entry:" });
    const items = await Promise.all(
      blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
    );
    const entries = items
      .filter(Boolean)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return json(entries);
  }

  // --- create a new memory ---
  if (req.method === "POST") {
    const blocked = checkPasscode(req);
    if (blocked) return blocked;

    const body = await req.json().catch(() => null);
    if (!body) return json({ error: "bad body" }, 400);

    const entry = normalizeEntry(body);
    if (!entry.photos.length && !entry.memory) return json({ error: "empty" }, 400);

    entry.id = crypto.randomUUID();
    entry.date = new Date().toISOString();
    await store.setJSON(`entry:${entry.id}`, entry);
    return json(entry, 201);
  }

  // --- update an existing memory ---
  if (req.method === "PUT") {
    const blocked = checkPasscode(req);
    if (blocked) return blocked;
    if (!id) return json({ error: "no id" }, 400);

    const existing = await store.get(`entry:${id}`, { type: "json" }).catch(() => null);
    if (!existing) return json({ error: "not found" }, 404);

    const body = await req.json().catch(() => null);
    if (!body) return json({ error: "bad body" }, 400);

    const updated = normalizeEntry(body);
    updated.id = id;
    updated.date = existing.date;

    // clean up photos that were removed during the edit
    const removed = (existing.photos || []).filter((p) => !updated.photos.includes(p));
    await Promise.all(removed.map((p) => store.delete(`photo:${p}`).catch(() => {})));

    await store.setJSON(`entry:${id}`, updated);
    return json(updated);
  }

  // --- delete a memory (and its photos) ---
  if (req.method === "DELETE") {
    const blocked = checkPasscode(req) || checkAdmin(req);
    if (blocked) return blocked;
    if (!id) return json({ error: "no id" }, 400);

    const existing = await store.get(`entry:${id}`, { type: "json" }).catch(() => null);
    if (existing) {
      await Promise.all(
        (existing.photos || []).map((p) => store.delete(`photo:${p}`).catch(() => {}))
      );
      await store.delete(`entry:${id}`);
    }
    return json({ ok: true });
  }

  return json({ error: "method not allowed" }, 405);
};

export const config = { path: ["/api/memories", "/api/memories/:id"] };
