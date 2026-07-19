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
     Circuit-board cover art (generated so it's rich & unique)
     =================================================================== */
  function buildCircuit() {
    const g = document.querySelector(".traces");
    if (!g) return;
    const W = 800, H = 1120;
    const NS = "http://www.w3.org/2000/svg";
    const rand = (a, b) => a + Math.random() * (b - a);
    const snap = (v, step) => Math.round(v / step) * step;
    const step = 40;

    // A set of orthogonal "traces" that turn at right angles, like PCB routing
    const traceCount = 26;
    for (let i = 0; i < traceCount; i++) {
      let x = snap(rand(20, W - 20), step);
      let y = snap(rand(20, H - 20), step);
      let d = `M ${x} ${y}`;
      const segments = Math.floor(rand(2, 6));
      let horizontal = Math.random() > 0.5;
      for (let s = 0; s < segments; s++) {
        const len = snap(rand(60, 220), step);
        if (horizontal) x += Math.random() > 0.5 ? len : -len;
        else y += Math.random() > 0.5 ? len : -len;
        x = Math.max(10, Math.min(W - 10, x));
        y = Math.max(10, Math.min(H - 10, y));
        d += ` L ${x} ${y}`;
        horizontal = !horizontal;
      }
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.style.animationDelay = (Math.random() * 3).toFixed(2) + "s";
      g.appendChild(path);

      // solder node at the end of the trace
      const node = document.createElementNS(NS, "circle");
      node.setAttribute("cx", x);
      node.setAttribute("cy", y);
      node.setAttribute("r", rand(2.5, 5).toFixed(1));
      node.style.animationDelay = (Math.random() * 3).toFixed(2) + "s";
      g.appendChild(node);
    }

    // A few IC "pads" (rings) scattered around
    for (let i = 0; i < 10; i++) {
      const ring = document.createElementNS(NS, "circle");
      ring.setAttribute("class", "pad");
      ring.setAttribute("cx", snap(rand(30, W - 30), step));
      ring.setAttribute("cy", snap(rand(30, H - 30), step));
      ring.setAttribute("r", rand(5, 9).toFixed(1));
      g.appendChild(ring);
    }
  }

  /* ===================================================================
     Wire up events
     =================================================================== */
  function init() {
    load();
    buildCircuit();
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
