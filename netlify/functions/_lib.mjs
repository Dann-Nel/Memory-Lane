// Shared helpers for the Memory Lane serverless API.
import { getStore } from "@netlify/blobs";

export const STORE_NAME = "memory-lane";
// Strong consistency so a memory is visible the instant after it's written
// (the default is eventual, which made new entries briefly disappear).
export const getAlbum = () => getStore({ name: STORE_NAME, consistency: "strong" });

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

// Optional shared passcode: set the ALBUM_PASSCODE env var to require it on
// every write. Leave it unset to let anyone with the link contribute.
export function checkPasscode(req) {
  const required = process.env.ALBUM_PASSCODE;
  if (!required) return null;
  const got = req.headers.get("x-album-passcode");
  if (got !== required) return json({ error: "passcode" }, 401);
  return null;
}

// Optional owner token: set ADMIN_TOKEN to restrict deletes to the owner.
// If unset, the passcode (if any) governs deletes instead.
export function checkAdmin(req) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return null;
  const got = req.headers.get("x-admin-token");
  if (got !== token) return json({ error: "admin" }, 403);
  return null;
}

export function normalizeEntry(b) {
  return {
    title: String(b?.title || "").slice(0, 120),
    author: String(b?.author || "").slice(0, 80),
    memory: String(b?.memory || "").slice(0, 4000),
    photos: Array.isArray(b?.photos)
      ? b.photos.filter((x) => typeof x === "string").slice(0, 200)
      : [],
  };
}
