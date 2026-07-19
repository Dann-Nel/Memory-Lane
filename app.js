/* ===================================================================
   Memory Lane — photo album

   Runs in two modes, chosen automatically at startup:

   • Shared / cloud  — when the serverless API (Netlify Functions +
     Blobs) is reachable at /api, everyone who opens the site sees and
     contributes to ONE shared album. Photos live in Blob storage.

   • This device     — when there's no backend (e.g. the file opened
     directly, or plain static hosting), everything is kept privately
     in this browser's localStorage, exactly as before.

   The rest of the app talks to a `backend` object, so the UI code is
   the same in both modes.
   =================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "memoryLane.v1";
  const PASS_KEY = "memoryLane.passcode";
  const API = "/api";
  const MAX_DIMENSION = 1600;   // downscale big photos so storage doesn't overflow
  const ENCODE_QUALITY = 0.82;
  // Prefer WebP (smaller files → more photos fit, faster loads); fall back to
  // JPEG where the browser can't encode WebP.
  let ENCODE_TYPE = "image/jpeg";
  try {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    if (probe.toDataURL("image/webp").indexOf("data:image/webp") === 0) {
      ENCODE_TYPE = "image/webp";
    }
  } catch (e) { /* stick with JPEG */ }

  /* ---------------- State ---------------- */
  let entries = [];          // [{ id, title, author, memory, date, photos:[ref] }]
  let stagedPhotos = [];     // [{ url, id }] items in the open dialog
  let editingId = null;      // id being edited, or null when adding
  let backend = null;        // LocalBackend or CloudBackend (set in init)
  let CLOUD = false;         // true once a backend API is detected

  // A photo "ref" is a data URL in local mode, or a photo id in cloud mode.
  const photoSrc = (ref) => (CLOUD ? `${API}/photo/${ref}` : ref);

  /* ---------------- Elements ---------------- */
  const el = {
    entries: document.getElementById("entries"),
    emptyState: document.getElementById("emptyState"),
    addBtn: document.getElementById("addBtn"),
    printBtn: document.getElementById("printBtn"),
    exportBtn: document.getElementById("exportBtn"),
    importBtn: document.getElementById("importBtn"),
    importFile: document.getElementById("importFile"),
    dialog: document.getElementById("entryDialog"),
    form: document.getElementById("entryForm"),
    dialogTitle: document.getElementById("dialogTitle"),
    photoInput: document.getElementById("photoInput"),
    previewGrid: document.getElementById("previewGrid"),
    titleInput: document.getElementById("titleInput"),
    authorInput: document.getElementById("authorInput"),
    memoryInput: document.getElementById("memoryInput"),
    cancelBtn: document.getElementById("cancelBtn"),
    saveBtn: document.getElementById("saveBtn"),
    coverTitle: document.getElementById("coverTitle"),
    coverSub: document.getElementById("coverSub"),
    modeBadge: document.getElementById("modeBadge"),
  };

  /* ===================================================================
     Backends
     Each exposes the same async API so the UI doesn't care which is used:
       loadAll()                     -> { entries, coverTitle, coverSub }
       uploadPhoto(dataURL)          -> photo ref (data URL or id)
       createEntry({..., photos})    -> void
       updateEntry(id, {..., photos})-> void
       deleteEntry(id)               -> void
       saveSettings({coverTitle,...})-> void
     =================================================================== */

  function genId() {
    return "e" + Date.now() + Math.random().toString(36).slice(2, 7);
  }

  // ---- local (this device) ----
  function readLS() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return { version: 1, coverTitle: "", coverSub: "", entries: [] };
  }
  function writeLS(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      alert(
        "Your browser ran out of local storage space, so the last change " +
        "couldn't be saved. Try using fewer or smaller photos, or Export " +
        "your album to a file to keep it safe."
      );
      throw e;
    }
  }

  const LocalBackend = {
    async loadAll() {
      const d = readLS();
      return {
        entries: Array.isArray(d.entries) ? d.entries : [],
        coverTitle: d.coverTitle,
        coverSub: d.coverSub,
      };
    },
    async uploadPhoto(dataURL) { return dataURL; },
    async createEntry(entry) {
      const d = readLS();
      d.entries.push({ ...entry, id: genId(), date: new Date().toISOString() });
      writeLS(d);
    },
    async updateEntry(id, entry) {
      const d = readLS();
      const i = d.entries.findIndex((x) => x.id === id);
      if (i >= 0) d.entries[i] = { ...d.entries[i], ...entry };
      writeLS(d);
    },
    async deleteEntry(id) {
      const d = readLS();
      d.entries = d.entries.filter((x) => x.id !== id);
      writeLS(d);
    },
    async saveSettings(cover) {
      const d = readLS();
      d.coverTitle = cover.coverTitle;
      d.coverSub = cover.coverSub;
      writeLS(d);
    },
  };

  // ---- cloud (shared) ----
  async function cloudFetch(path, opts = {}, allowRetry = true) {
    const isWrite = opts.method && opts.method !== "GET";
    const headers = { ...(opts.headers || {}) };
    const pass = localStorage.getItem(PASS_KEY);
    if (pass) headers["x-album-passcode"] = pass;

    const res = await fetch(path, { ...opts, headers });

    if (res.status === 401 && isWrite && allowRetry) {
      const entered = prompt(
        "This album is passcode-protected. Enter the album passcode to contribute:"
      );
      if (entered) {
        localStorage.setItem(PASS_KEY, entered);
        return cloudFetch(path, opts, false);
      }
    }
    if (!res.ok && isWrite) {
      let detail = "";
      try { detail = (await res.json()).error || ""; } catch (e) { /* ignore */ }
      if (res.status === 401) throw new Error("Wrong or missing album passcode.");
      if (res.status === 403) throw new Error("Only the album owner can do that.");
      throw new Error("Server error (" + res.status + (detail ? ": " + detail : "") + ").");
    }
    return res;
  }

  const CloudBackend = {
    async loadAll() {
      const entries = await cloudFetch(`${API}/memories`).then((r) => r.json());
      let cover = {};
      try { cover = await cloudFetch(`${API}/settings`).then((r) => r.json()); }
      catch (e) { /* settings are optional */ }
      return { entries, coverTitle: cover.coverTitle, coverSub: cover.coverSub };
    },
    async uploadPhoto(dataURL) {
      const r = await cloudFetch(`${API}/photo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data: dataURL }),
      });
      return (await r.json()).id;
    },
    async createEntry(entry) {
      await cloudFetch(`${API}/memories`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(entry),
      });
    },
    async updateEntry(id, entry) {
      await cloudFetch(`${API}/memories/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(entry),
      });
    },
    async deleteEntry(id) {
      await cloudFetch(`${API}/memories/${id}`, { method: "DELETE" });
    },
    async saveSettings(cover) {
      await cloudFetch(`${API}/settings`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cover),
      });
    },
  };

  // Detect a live backend once, at startup.
  async function detectBackend() {
    try {
      const res = await fetch(`${API}/memories`, { method: "GET" });
      if (res.ok) { CLOUD = true; return CloudBackend; }
    } catch (e) { /* no backend reachable */ }
    CLOUD = false;
    return LocalBackend;
  }

  // Pull the whole album from whichever backend is active, then repaint.
  async function reload() {
    try {
      const data = await backend.loadAll();
      entries = Array.isArray(data.entries) ? data.entries : [];
      if (data.coverTitle) el.coverTitle.textContent = data.coverTitle;
      if (data.coverSub) el.coverSub.textContent = data.coverSub;
    } catch (e) {
      console.error("Could not load album:", e);
    }
    render();
  }

  /* ===================================================================
     Image handling — downscale to keep localStorage happy
     =================================================================== */
  function fileToDownscaledDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Bad image"));
        img.onload = () => {
          let { width, height } = img;
          if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
            const scale = MAX_DIMENSION / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          // PNGs with transparency would turn black on JPEG; paint white first
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL(ENCODE_TYPE, ENCODE_QUALITY));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    for (const file of files) {
      try {
        const dataURL = await fileToDownscaledDataURL(file);
        stagedPhotos.push({ url: dataURL, id: null });
      } catch (e) {
        console.warn("Skipped a file:", file.name, e);
      }
    }
    renderPreviews();
  }

  /* ===================================================================
     Dialog
     =================================================================== */
  function openDialog(entry) {
    editingId = entry ? entry.id : null;
    stagedPhotos = entry
      ? entry.photos.map((ref) => ({ url: photoSrc(ref), id: CLOUD ? ref : null }))
      : [];
    el.dialogTitle.textContent = entry ? "Edit memory" : "Add a memory";
    el.titleInput.value = entry ? entry.title || "" : "";
    el.authorInput.value = entry ? entry.author || "" : "";
    el.memoryInput.value = entry ? entry.memory || "" : "";
    el.photoInput.value = "";
    renderPreviews();
    el.dialog.showModal();
  }

  function closeDialog() {
    el.dialog.close();
    stagedPhotos = [];
    editingId = null;
  }

  function renderPreviews() {
    el.previewGrid.innerHTML = "";
    stagedPhotos.forEach((item, i) => {
      const wrap = document.createElement("div");
      wrap.className = "preview-thumb";
      const img = document.createElement("img");
      img.src = item.url;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "×";
      btn.title = "Remove photo";
      btn.addEventListener("click", () => {
        stagedPhotos.splice(i, 1);
        renderPreviews();
      });
      wrap.append(img, btn);
      el.previewGrid.appendChild(wrap);
    });
  }

  async function submitEntry(e) {
    e.preventDefault();
    const title = el.titleInput.value.trim();
    const author = el.authorInput.value.trim();
    const memory = el.memoryInput.value.trim();

    if (stagedPhotos.length === 0 && !memory) {
      alert("Add at least one picture or write a memory before saving.");
      return;
    }

    setSaving(true);
    try {
      // Existing photos keep their ref; new ones are uploaded first.
      const photos = [];
      for (const item of stagedPhotos) {
        photos.push(item.id != null ? item.id : await backend.uploadPhoto(item.url));
      }
      const entry = { title, author, memory, photos };
      if (editingId) await backend.updateEntry(editingId, entry);
      else await backend.createEntry(entry);

      await reload();
      closeDialog();
    } catch (err) {
      alert("Couldn't save this memory: " + err.message);
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  function setSaving(on) {
    el.saveBtn.disabled = on;
    el.saveBtn.textContent = on ? "Saving…" : "Save memory";
  }

  /* ===================================================================
     Rendering the album
     =================================================================== */
  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric", month: "long", day: "numeric",
      });
    } catch (e) {
      return "";
    }
  }

  function render() {
    el.entries.innerHTML = "";
    el.emptyState.style.display = entries.length ? "none" : "flex";

    entries.forEach((entry) => {
      const section = document.createElement("section");
      section.className = "entry";

      // meta line
      const metaBits = [];
      if (entry.author) metaBits.push("by " + entry.author);
      if (entry.date) metaBits.push(formatDate(entry.date));

      // photos
      const count = entry.photos.length;
      const countClass = count === 1 ? "count-1" : count === 2 ? "count-2" : "count-3plus";
      const photosHTML = count
        ? `<div class="entry-photos ${countClass}">` +
            entry.photos.map((ref) => `<img src="${photoSrc(ref)}" alt="" loading="lazy">`).join("") +
          `</div>`
        : "";

      section.innerHTML = `
        <div class="entry-actions no-print">
          <button class="icon-btn" data-edit type="button">Edit</button>
          <button class="icon-btn danger" data-del type="button">Delete</button>
        </div>
        <div class="entry-head">
          <h2 class="entry-title">${escapeHTML(entry.title || "Untitled memory")}</h2>
          ${metaBits.length ? `<span class="entry-meta">${escapeHTML(metaBits.join(" · "))}</span>` : ""}
        </div>
        ${photosHTML}
        ${entry.memory ? `<p class="entry-memory">${escapeHTML(entry.memory)}</p>` : ""}
      `;

      section.querySelector("[data-edit]").addEventListener("click", () => openDialog(entry));
      section.querySelector("[data-del]").addEventListener("click", async () => {
        if (!confirm("Delete this memory? This cannot be undone.")) return;
        try {
          await backend.deleteEntry(entry.id);
          await reload();
        } catch (err) {
          alert("Couldn't delete this memory: " + err.message);
          console.error(err);
        }
      });

      el.entries.appendChild(section);
    });
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  /* ===================================================================
     Export / Import
     The export file always inlines photos as data URLs so it's fully
     portable — you can import it on any device, in either mode.
     =================================================================== */
  async function refToDataURL(ref) {
    if (!CLOUD) return ref; // already a data URL
    const res = await fetch(photoSrc(ref));
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(blob);
    });
  }

  async function exportAlbum() {
    el.exportBtn.disabled = true;
    const prev = el.exportBtn.textContent;
    el.exportBtn.textContent = "Preparing…";
    try {
      const out = {
        version: 1,
        coverTitle: el.coverTitle.textContent.trim(),
        coverSub: el.coverSub.textContent.trim(),
        entries: [],
      };
      for (const en of entries) {
        const photos = [];
        for (const ref of en.photos) photos.push(await refToDataURL(ref));
        out.entries.push({
          title: en.title, author: en.author, memory: en.memory,
          date: en.date, photos,
        });
      }
      const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "memory-lane-album.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Couldn't export the album: " + err.message);
      console.error(err);
    } finally {
      el.exportBtn.disabled = false;
      el.exportBtn.textContent = prev;
    }
  }

  function importAlbum(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      let incoming;
      try {
        const data = JSON.parse(reader.result);
        incoming = Array.isArray(data.entries) ? data.entries : [];
      } catch (e) {
        alert("Sorry, that file couldn't be read as a Memory Lane album.");
        return;
      }
      if (!incoming.length) {
        alert("That file didn't contain any memories.");
        return;
      }
      const where = CLOUD ? "the shared album" : "this device";
      if (!confirm(`Add ${incoming.length} memories from this file to ${where}?`)) return;

      el.importBtn.disabled = true;
      const prev = el.importBtn.textContent;
      el.importBtn.textContent = "Importing…";
      try {
        for (const en of incoming) {
          const srcPhotos = Array.isArray(en.photos) ? en.photos : [];
          const photos = [];
          for (const dataURL of srcPhotos) photos.push(await backend.uploadPhoto(dataURL));
          await backend.createEntry({
            title: en.title || "", author: en.author || "",
            memory: en.memory || "", photos,
          });
        }
        await reload();
      } catch (err) {
        alert("Import stopped early: " + err.message);
        console.error(err);
      } finally {
        el.importBtn.disabled = false;
        el.importBtn.textContent = prev;
      }
    };
    reader.readAsText(file);
  }

  /* ===================================================================
     Cover art — fairy dust, firework bursts and castle battlements.
     Uses a fixed seed so the magic looks composed, not random-each-load.
     =================================================================== */
  const NS = "http://www.w3.org/2000/svg";

  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  const HORIZON = 690;      // y of the grid horizon line
  const VANISH = 400;       // x of the vanishing point
  const BOTTOM = 1120;

  // A point on grid vertical line `bx` (its x at the bottom edge), depth s∈[0..1]
  function gridPt(bx, s) {
    return {
      x: VANISH + (bx - VANISH) * s,
      y: HORIZON + (BOTTOM - HORIZON) * s,
    };
  }

  function buildCoverArt() {
    buildGrid();
    buildBus();
    buildCornerNodes();
  }

  /* --- Tron perspective floor: clean, restrained --- */
  function buildGrid() {
    const layer = document.getElementById("gridLayer");
    if (!layer) return;

    // horizontal lines, gently bunched toward the horizon
    const rows = 11;
    for (let i = 1; i <= rows; i++) {
      const t = i / rows;
      const y = HORIZON + (BOTTOM - HORIZON) * Math.pow(t, 2.0);
      const line = svg("line", { class: "grid-line", x1: 60, y1: y, x2: 740, y2: y });
      line.setAttribute("opacity", (0.16 + 0.5 * t).toFixed(2));
      layer.appendChild(line);
    }
    // vertical lines fanning out from the vanishing point
    const cols = 16;
    for (let k = 0; k <= cols; k++) {
      const bx = -220 + (1240 / cols) * k;
      const line = svg("line", { class: "grid-line", x1: VANISH, y1: HORIZON, x2: bx, y2: BOTTOM });
      line.setAttribute("opacity", "0.28");
      layer.appendChild(line);
    }
    // the glowing horizon itself
    layer.appendChild(svg("line", { class: "horizon", x1: 90, y1: HORIZON, x2: 710, y2: HORIZON }));
    layer.appendChild(svg("line", { class: "horizon-core", x1: 90, y1: HORIZON, x2: 710, y2: HORIZON }));
  }

  /* --- one deliberate full-width data-line dividing the open band --- */
  function buildBus() {
    const layer = document.getElementById("busLayer");
    if (!layer) return;
    const y = 600, x0 = 96, x1 = 704;
    // a single clean line spanning the frame, with a soft fade at each end
    layer.appendChild(svg("line", { class: "bus-line", x1: x0, y1: y, x2: x1, y2: y }));
    // evenly spaced nodes seated on the line
    const nodes = [x0, x0 + (x1 - x0) * 0.25, 400, x1 - (x1 - x0) * 0.25, x1];
    nodes.forEach((x, i) => {
      const isEnd = i === 0 || i === nodes.length - 1;
      layer.appendChild(svg("circle", { class: "via", cx: x, cy: y, r: isEnd ? 2 : 3 }));
      if (!isEnd) {
        layer.appendChild(svg("rect", { class: "pad", x: x - 5, y: y - 5, width: 10, height: 10, rx: 2 }));
        layer.appendChild(svg("circle", { class: "pad-core", cx: x, cy: y, r: 2 }));
      }
    });
  }

  /* --- small lime nodes seated inside the frame's corner brackets --- */
  function buildCornerNodes() {
    const layer = document.querySelector(".frame");
    if (!layer) return;
    [[44, 44], [756, 44], [756, 1076], [44, 1076]].forEach(([x, y]) => {
      layer.appendChild(svg("circle", { class: "frame-node", cx: x, cy: y, r: 3 }));
    });
  }

  /* ===================================================================
     Wire up events
     =================================================================== */
  function saveCover() {
    backend.saveSettings({
      coverTitle: el.coverTitle.textContent.trim(),
      coverSub: el.coverSub.textContent.trim(),
    });
  }

  function updateModeBadge() {
    if (!el.modeBadge) return;
    if (CLOUD) {
      el.modeBadge.textContent = "☁ Shared album";
      el.modeBadge.title = "Everyone who opens this site shares one album.";
    } else {
      el.modeBadge.textContent = "🔒 This device";
      el.modeBadge.title =
        "No backend detected — memories are saved privately in this browser. " +
        "Deploy with the serverless backend to share an album.";
    }
    el.modeBadge.dataset.mode = CLOUD ? "cloud" : "local";
  }

  async function init() {
    buildCoverArt();

    el.addBtn.addEventListener("click", () => openDialog(null));
    el.printBtn.addEventListener("click", () => window.print());
    el.exportBtn.addEventListener("click", exportAlbum);
    el.importBtn.addEventListener("click", () => el.importFile.click());
    el.importFile.addEventListener("change", (e) => {
      if (e.target.files[0]) importAlbum(e.target.files[0]);
      e.target.value = "";
    });

    el.photoInput.addEventListener("change", (e) => handleFiles(e.target.files));
    el.form.addEventListener("submit", submitEntry);
    el.cancelBtn.addEventListener("click", closeDialog);
    el.dialog.addEventListener("cancel", closeDialog);

    // Save editable cover text when the user clicks away
    el.coverTitle.addEventListener("blur", saveCover);
    el.coverSub.addEventListener("blur", saveCover);
    // Keep contenteditable plain-text only
    [el.coverTitle, el.coverSub].forEach((node) => {
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); node.blur(); }
      });
    });

    backend = await detectBackend();
    updateModeBadge();
    await reload();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
