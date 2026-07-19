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

  function buildCoverArt() {
    const rng = seeded(20220711);

    // --- castle battlements (crenellations) along the curtain wall ---
    const merlons = document.getElementById("merlons");
    if (merlons) {
      for (let x = 124; x <= 664; x += 32) {
        merlons.appendChild(svg("rect", {
          class: "stone", x: x, y: 368, width: 16, height: 15,
        }));
      }
    }

    // --- fairy-dust sparkles across the sky (kept clear of the castle) ---
    const stars = document.getElementById("starLayer");
    if (stars) {
      const starPath =
        "M0,-9 L2.3,-2.3 L9,0 L2.3,2.3 L0,9 L-2.3,2.3 L-9,0 L-2.3,-2.3 Z";
      let placed = 0, guard = 0;
      while (placed < 30 && guard++ < 400) {
        const x = 30 + rng() * 740;
        const y = 30 + rng() * 640;
        // leave a margin around the central title and the castle base
        if (y > 380 && y < 560 && x > 150 && x < 650) continue;
        const s = 0.5 + rng() * 0.85;
        const g = svg("g", { transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s.toFixed(2)})` });
        const star = svg("path", { class: "spark", d: starPath });
        star.style.animationDelay = (rng() * 2.6).toFixed(2) + "s";
        g.appendChild(star);
        stars.appendChild(g);
        placed++;
      }
    }

    // --- firework bursts: the red glowing lines, now bursting in the sky ---
    const fw = document.getElementById("fwLayer");
    if (fw) {
      const bursts = [
        { x: 176, y: 118, n: 12, r: 64 },
        { x: 628, y: 150, n: 12, r: 54 },
        { x: 402, y: 66,  n: 14, r: 46 },
        { x: 286, y: 214, n: 10, r: 34 },
        { x: 540, y: 236, n: 10, r: 38 },
      ];
      bursts.forEach((b, bi) => {
        const g = svg("g", {});
        for (let k = 0; k < b.n; k++) {
          const ang = (k / b.n) * Math.PI * 2;
          const inner = b.r * 0.28;
          const x1 = b.x + Math.cos(ang) * inner;
          const y1 = b.y + Math.sin(ang) * inner;
          const x2 = b.x + Math.cos(ang) * b.r;
          const y2 = b.y + Math.sin(ang) * b.r;
          const line = svg("path", {
            class: "fw-line",
            d: `M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`,
          });
          line.style.animationDelay = (bi * 0.4).toFixed(2) + "s";
          g.appendChild(line);
          const dot = svg("circle", {
            class: "fw-dot", cx: x2.toFixed(1), cy: y2.toFixed(1), r: 2,
          });
          dot.style.animationDelay = (bi * 0.4).toFixed(2) + "s";
          g.appendChild(dot);
        }
        g.appendChild(svg("circle", { class: "fw-core", cx: b.x, cy: b.y, r: 3 }));
        fw.appendChild(g);
      });
    }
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
