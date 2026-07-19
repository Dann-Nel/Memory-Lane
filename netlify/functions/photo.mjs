// /api/photo      — POST a base64 image, returns { id }
// /api/photo/:id  — GET the raw image bytes
import { getAlbum, json, checkPasscode } from "./_lib.mjs";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB after decoding

export default async (req, context) => {
  const store = getAlbum();
  const id = context.params?.id;

  if (req.method === "GET") {
    if (!id) return json({ error: "no id" }, 400);
    const res = await store
      .getWithMetadata(`photo:${id}`, { type: "arrayBuffer" })
      .catch(() => null);
    if (!res || !res.data) return new Response("Not found", { status: 404 });
    const contentType = res.metadata?.contentType || "image/jpeg";
    return new Response(res.data, {
      headers: {
        "content-type": contentType,
        // Browser cache…
        "cache-control": "public, max-age=31536000, immutable",
        // …and Netlify's edge CDN, kept across deploys. Photo ids never
        // change, so each image is served from the CDN after the first
        // fetch instead of re-invoking this function — keeps invocations
        // low even with lots of images and viewers.
        "netlify-cdn-cache-control": "public, max-age=31536000, immutable, durable",
      },
    });
  }

  if (req.method === "POST") {
    const blocked = checkPasscode(req);
    if (blocked) return blocked;

    const body = await req.json().catch(() => null);
    if (!body || !body.data) return json({ error: "no data" }, 400);

    const match = /^data:([^;]+);base64,(.+)$/s.exec(body.data);
    if (!match) return json({ error: "expected a base64 data URL" }, 400);

    const contentType = match[1];
    if (!contentType.startsWith("image/")) return json({ error: "not an image" }, 415);

    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > MAX_BYTES) return json({ error: "image too large" }, 413);

    const photoId = crypto.randomUUID();
    await store.set(`photo:${photoId}`, bytes, { metadata: { contentType } });
    return json({ id: photoId }, 201);
  }

  return json({ error: "method not allowed" }, 405);
};

export const config = { path: ["/api/photo", "/api/photo/:id"] };
