/* ===================================================================
   Memory Lane — client-side photo album
   Photos & text live in your browser (localStorage). Nothing is
   uploaded to a server, so the album is private until you print or
   export it.
   =================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "memoryLane.v1";
  const MAX_DIMENSION = 1600;   // downscale big photos so storage doesn't overflow
  const JPEG_QUALITY = 0.82;

  /* ---------------- State ---------------- */
  let entries = [];          // [{ id, title, author, memory, date, photos:[dataURL] }]
  let stagedPhotos = [];     // photos in the open dialog
  let editingId = null;      // id being edited, or null when adding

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
    coverTitle: document.getElementById("coverTitle"),
    coverSub: document.getElementById("coverSub"),
  };

  /* ===================================================================
     Persistence
     =================================================================== */
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      entries = Array.isArray(data.entries) ? data.entries : [];
      if (data.coverTitle) el.coverTitle.textContent = data.coverTitle;
      if (data.coverSub) el.coverSub.textContent = data.coverSub;
    } catch (e) {
      console.warn("Could not load saved album:", e);
    }
  }

  function save() {
    try {
      const payload = {
        version: 1,
        coverTitle: el.coverTitle.textContent.trim(),
        coverSub: el.coverSub.textContent.trim(),
        entries: entries,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      alert(
        "Your browser ran out of local storage space, so the last change " +
        "couldn't be saved. Try using fewer or smaller photos, or Export " +
        "your album to a file to keep it safe."
      );
      console.error(e);
    }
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
          resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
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
        stagedPhotos.push(dataURL);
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
    stagedPhotos = entry ? entry.photos.slice() : [];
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
    stagedPhotos.forEach((src, i) => {
      const wrap = document.createElement("div");
      wrap.className = "preview-thumb";
      const img = document.createElement("img");
      img.src = src;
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

  function submitEntry(e) {
    e.preventDefault();
    const title = el.titleInput.value.trim();
    const author = el.authorInput.value.trim();
    const memory = el.memoryInput.value.trim();

    if (stagedPhotos.length === 0 && !memory) {
      alert("Add at least one picture or write a memory before saving.");
      return;
    }

    if (editingId) {
      const entry = entries.find((x) => x.id === editingId);
      if (entry) {
        entry.title = title;
        entry.author = author;
        entry.memory = memory;
        entry.photos = stagedPhotos.slice();
      }
    } else {
      entries.push({
        id: "e" + Date.now() + Math.random().toString(36).slice(2, 7),
        title,
        author,
        memory,
        date: new Date().toISOString(),
        photos: stagedPhotos.slice(),
      });
    }
    save();
    render();
    closeDialog();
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
            entry.photos.map((src) => `<img src="${src}" alt="" loading="lazy">`).join("") +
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
      section.querySelector("[data-del]").addEventListener("click", () => {
        if (confirm("Delete this memory? This cannot be undone.")) {
          entries = entries.filter((x) => x.id !== entry.id);
          save();
          render();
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
     Export / Import (so the album can move between devices / people)
     =================================================================== */
  function exportAlbum() {
    const payload = {
      version: 1,
      coverTitle: el.coverTitle.textContent.trim(),
      coverSub: el.coverSub.textContent.trim(),
      entries: entries,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "memory-lane-album.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function importAlbum(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const incoming = Array.isArray(data.entries) ? data.entries : [];
        if (!incoming.length) {
          alert("That file didn't contain any memories.");
          return;
        }
        const mode = entries.length
          ? confirm(
              "Import " + incoming.length + " memories.\n\n" +
              "OK = merge with what you already have\n" +
              "Cancel = replace everything"
            )
          : true;
        if (mode) {
          entries = entries.concat(incoming);
        } else {
          entries = incoming;
          if (data.coverTitle) el.coverTitle.textContent = data.coverTitle;
          if (data.coverSub) el.coverSub.textContent = data.coverSub;
        }
        save();
        render();
      } catch (e) {
        alert("Sorry, that file couldn't be read as a Memory Lane album.");
        console.error(e);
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
    const rng = seeded(20220711);
    buildGrid();
    buildTrails();
    buildCircuits(rng);
  }

  /* --- Tron perspective floor --- */
  function buildGrid() {
    const layer = document.getElementById("gridLayer");
    if (!layer) return;

    // horizontal lines, bunched near the horizon (perspective)
    const rows = 15;
    for (let i = 1; i <= rows; i++) {
      const t = i / rows;
      const y = HORIZON + (BOTTOM - HORIZON) * Math.pow(t, 1.9);
      const line = svg("line", { class: "grid-line", x1: 0, y1: y, x2: 800, y2: y });
      line.setAttribute("opacity", (0.22 + 0.65 * t).toFixed(2));
      layer.appendChild(line);
    }
    // vertical lines fanning out from the vanishing point
    const cols = 22;
    for (let k = 0; k <= cols; k++) {
      const bx = -360 + (1520 / cols) * k;
      const line = svg("line", { class: "grid-line", x1: VANISH, y1: HORIZON, x2: bx, y2: BOTTOM });
      line.setAttribute("opacity", "0.4");
      layer.appendChild(line);
    }
    // the glowing horizon itself
    layer.appendChild(svg("line", { class: "horizon", x1: 40, y1: HORIZON, x2: 760, y2: HORIZON }));
    layer.appendChild(svg("line", { class: "horizon-core", x1: 40, y1: HORIZON, x2: 760, y2: HORIZON }));
  }

  /* --- red light-cycle ribbons racing across the grid --- */
  function buildTrails() {
    const layer = document.getElementById("trailLayer");
    if (!layer) return;
    // each ribbon runs "into" the screen along a vertical line, then turns
    const specs = [
      { bx: 150, turn: -150, s0: 0.98, s1: 0.46 },
      { bx: 650, turn: 150,  s0: 0.9,  s1: 0.4 },
    ];
    specs.forEach((sp) => {
      const a = gridPt(sp.bx, sp.s0);
      const b = gridPt(sp.bx, sp.s1);
      const c = { x: b.x + sp.turn, y: b.y };
      layer.appendChild(svg("path", {
        class: "trail",
        d: `M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)} L${c.x.toFixed(1)},${c.y.toFixed(1)}`,
      }));
      layer.appendChild(svg("circle", { class: "trail-head", cx: c.x.toFixed(1), cy: c.y.toFixed(1), r: 3.5 }));
    });
  }

  /* --- glowing red circuitry with travelling data pulses --- */
  function buildCircuits(rng) {
    const layer = document.getElementById("circuitLayer");
    if (!layer) return;

    // Right-angle routes authored on the left half, then mirrored for symmetry.
    const leftRoutes = [
      [[24, 150], [24, 250], [150, 250], [150, 330]],
      [[0, 330], [110, 330], [110, 150], [250, 150]],
      [[40, 470], [40, 600], [190, 600]],
      [[0, 650], [150, 650], [150, 510], [280, 510]],
      [[90, 90], [300, 90], [300, 190]],
      [[210, 300], [210, 410], [340, 410]],
      [[130, 560], [130, 470], [60, 470]],
      [[250, 220], [250, 300]],
      [[60, 410], [60, 300], [110, 300]],
    ];
    const centreRoutes = [
      [[400, 58], [400, 116]],
      [[336, 132], [464, 132]],
    ];

    const mirror = (route) => route.map(([x, y]) => [800 - x, y]);
    const routes = leftRoutes.concat(leftRoutes.map(mirror), centreRoutes);

    const toPath = (pts) =>
      pts.map((p, i) => (i ? "L" : "M") + p[0] + "," + p[1]).join(" ");

    routes.forEach((pts, i) => {
      const d = toPath(pts);
      layer.appendChild(svg("path", { class: "trace", d: d }));

      const pulse = svg("path", { class: "pulse", d: d, pathLength: 400 });
      pulse.style.animationDelay = (-rng() * 3.2).toFixed(2) + "s";
      pulse.style.animationDuration = (2.6 + rng() * 1.4).toFixed(2) + "s";
      layer.appendChild(pulse);

      // solder pads at both ends of the route
      [pts[0], pts[pts.length - 1]].forEach((p) => {
        layer.appendChild(svg("rect", {
          class: "pad", x: p[0] - 6, y: p[1] - 6, width: 12, height: 12, rx: 3,
        }));
        layer.appendChild(svg("circle", { class: "pad-core", cx: p[0], cy: p[1], r: 2.4 }));
      });
    });

    // a few IC "chips" with pins, mirrored for balance
    [[200, 180], [600, 180], [400, 620]].forEach((c) => addChip(layer, c[0], c[1]));

    // scattered vias
    [[400, 116], [24, 150], [776, 150], [340, 410], [460, 410]].forEach((p) =>
      layer.appendChild(svg("circle", { class: "via", cx: p[0], cy: p[1], r: 3 }))
    );
  }

  function addChip(layer, cx, cy) {
    const w = 64, h = 34, pins = 4;
    const g = svg("g", {});
    g.appendChild(svg("rect", {
      class: "chip", x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 4,
    }));
    for (let i = 0; i < pins; i++) {
      const py = cy - h / 2 + (h / (pins + 1)) * (i + 1);
      g.appendChild(svg("line", {
        class: "chip-pin", x1: cx - w / 2 - 8, y1: py, x2: cx - w / 2, y2: py,
      }));
      g.appendChild(svg("line", {
        class: "chip-pin", x1: cx + w / 2, y1: py, x2: cx + w / 2 + 8, y2: py,
      }));
    }
    // orientation dot
    g.appendChild(svg("circle", { class: "pad-core", cx: cx - w / 2 + 8, cy: cy - h / 2 + 8, r: 2.4 }));
    layer.appendChild(g);
  }

  /* ===================================================================
     Wire up events
     =================================================================== */
  function init() {
    load();
    buildCoverArt();
    render();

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
    el.coverTitle.addEventListener("blur", save);
    el.coverSub.addEventListener("blur", save);
    // Keep contenteditable plain-text only
    [el.coverTitle, el.coverSub].forEach((node) => {
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); node.blur(); }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
