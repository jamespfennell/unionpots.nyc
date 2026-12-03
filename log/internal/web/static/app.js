// Small progressive enhancements. Pages are swapped by htmx (hx-boost), so
// everything uses event delegation plus an init pass on each htmx:load.
(function () {
  "use strict";


  // Autosave status next to a heading: "Saving…" while there are unsaved
  // edits or a save is in flight, "Saved" briefly once done, and an error if
  // a save fails. Each edit bumps a counter; a save only counts as done if no
  // edits came after it.
  function setSaveState(form, state) {
    var section = form.closest("section") || document;
    var el = section.querySelector("[data-save-status]");
    if (!el) return;
    clearTimeout(el._fade);
    el.dataset.state = state;
    el.textContent = { dirty: "Saving…", saved: "Saved", error: "Couldn’t save. Check your connection." }[state];
    if (state === "saved") {
      el._fade = setTimeout(function () { el.textContent = ""; delete el.dataset.state; }, 2000);
    }
  }

  document.addEventListener("input", function (e) {
    var form = e.target.closest && e.target.closest("form[data-autosave]");
    if (!form) return;
    form._edits = (form._edits || 0) + 1;
    setSaveState(form, "dirty");
  });

  document.addEventListener("htmx:beforeRequest", function (e) {
    var form = e.detail.elt;
    if (form.matches && form.matches("form[data-autosave]")) form._sending = form._edits || 0;
  });

  document.addEventListener("htmx:afterRequest", function (e) {
    var form = e.detail.elt;
    if (!(form.matches && form.matches("form[data-autosave]"))) return;
    if (!e.detail.successful) {
      setSaveState(form, "error");
    } else if (form._sending === (form._edits || 0)) {
      setSaveState(form, "saved");
    }
  });

  // Once other pieces are included, the button says how many: "Mark
  // glazed" becomes "Mark 3 pieces glazed" (from its data-count-label).
  function syncAlsoCount(form) {
    var n = form.querySelectorAll('input[name="also"]:checked').length;
    form.querySelectorAll("[data-count-label]").forEach(function (el) {
      if (el.dataset.oneLabel === undefined) el.dataset.oneLabel = el.textContent;
      el.textContent = n ? el.dataset.countLabel.replace("{n}", n + 1) : el.dataset.oneLabel;
    });
  }

  document.addEventListener("change", function (e) {
    if (e.target.matches && e.target.matches('input[name="also"]')) {
      syncAlsoCount(e.target.form);
      bisquePrice(e.target.form);
    }
  });

  // A measurement as the server reads it (model.ParseMeasure): "4.5",
  // "4 1/2" or "3/4". NaN if it isn't one.
  function parseMeasure(s) {
    var m = s.trim().match(/^(?:(\d+) +)?(\d+)\/(\d+)$/);
    var v = m ? (m[1] ? +m[1] : 0) + m[2] / m[3] : /^(\d+\.?\d*|\.\d+)$/.test(s.trim()) ? +s.trim() : NaN;
    return v > 0 && isFinite(v) ? v : NaN;
  }

  // The volume (height × width × depth) of a row of dimension inputs, by
  // its key ("step" → h_step, w_step, d_step). NaN until all three are given.
  function dimsVolume(form, key) {
    return ["h", "w", "d"].reduce(function (v, k) {
      return v * parseMeasure(form.querySelector('[name="' + k + "_" + key + '"]').value);
    }, 1);
  }

  // Fills el with a heading line and the firing fee for vol cubic inches at
  // each rate, one line (span) each.
  function feeLines(el, first, vol) {
    var rates = el.closest("[data-rates]").dataset.rates.split(" ").map(Number);
    el.replaceChildren.apply(el, [first].concat(rates.map(function (r) {
      return "$" + r.toFixed(2) + "/cu in: $" + (vol * r).toFixed(2);
    })).map(function (t) {
      var s = document.createElement("span");
      s.textContent = t;
      return s;
    }));
  }

  function cubicInches(vol) { return Math.round(vol * 10) / 10 + " cu in"; }

  // Queued for bisque: what firing costs for this piece; with others
  // included, the total goes under the piece picker.
  function bisquePrice(form) {
    var out = form && form.querySelector("[data-bisque-price]");
    if (!out) return;
    var total = form.querySelector("[data-bisque-total]");
    var vol = dimsVolume(form, "step");
    var n = form.querySelectorAll('input[name="also"]:checked').length + 1;
    out.hidden = isNaN(vol);
    if (total) total.hidden = out.hidden || n === 1;
    if (out.hidden) return;
    feeLines(out, "Volume: " + cubicInches(vol) + ". Firing fee:", vol);
    if (total && !total.hidden) feeLines(total, "Total firing fee:", n * vol);
  }

  // Firing calculators, two separate ways: a stack measured as a whole, or
  // the ticked pieces, each at its queued size (just the fee: their total
  // volume means nothing). Both show 0 until something is entered or ticked.
  function firingCalc(form) {
    if (!form || !form.matches("[data-firing]")) return;
    var vol = dimsVolume(form, "stack");
    if (isNaN(vol)) vol = 0;
    feeLines(form.querySelector("[data-firing-stack]"), "Volume: " + cubicInches(vol) + ". Firing fee:", vol);
    var pieces = form.querySelector("[data-firing-pieces]");
    if (pieces) {
      var ticked = form.querySelectorAll('input[name="piece"]:checked');
      feeLines(pieces, "Firing fee for " + ticked.length + (ticked.length === 1 ? " piece:" : " pieces:"),
        Array.prototype.reduce.call(ticked, function (v, c) { return v + Number(c.dataset.volume); }, 0));
    }
  }
  document.addEventListener("change", function (e) {
    if (e.target.matches && e.target.matches('input[name="piece"]')) firingCalc(e.target.form);
  });
  document.addEventListener("input", function (e) {
    if (!(e.target.matches && e.target.matches('.dims input'))) return;
    bisquePrice(e.target.form);
    firingCalc(e.target.form);
  });

  // "How many pieces": typing a number selects "custom"; tapping 1–4 clears it.
  document.addEventListener("input", function (e) {
    if (!(e.target.matches && e.target.matches('input[name="count_custom"]'))) return;
    var custom = e.target.form.querySelector("[data-count-custom]");
    if (custom) custom.checked = e.target.value !== "";
    if (!custom.checked) {
      var one = e.target.form.querySelector('input[name="count"][value="1"]');
      if (one) one.checked = true;
    }
  });
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.matches && t.matches('input[name="count"]') && t.value !== "custom") {
      var other = t.form.querySelector('input[name="count_custom"]');
      if (other) other.value = "";
    }
  });

  // --- Glaze text ---------------------------------------------------------
  // Known glaze names are recognised in free text with the same rules as the
  // server (model.MatchGlazes): ignoring case, whole words only, longest
  // names first, no overlaps.
  var wordChar = /[\p{L}\p{N}]/u;
  function isWordChar(c) { return c !== undefined && wordChar.test(c); }

  function matchGlazes(text, names) {
    var lower = text.toLowerCase();
    var taken = [];
    var matches = [];
    names.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (name) {
      var n = name.toLowerCase();
      if (!n.trim()) return;
      var i = 0;
      while ((i = lower.indexOf(n, i)) !== -1) {
        var end = i + n.length;
        var free = true;
        for (var k = i; k < end; k++) if (taken[k]) free = false;
        if (free && !isWordChar(text[i - 1]) && !isWordChar(text[end])) {
          for (k = i; k < end; k++) taken[k] = true;
          matches.push({ start: i, name: name });
          i = end;
        } else {
          i++;
        }
      }
    });
    matches.sort(function (a, b) { return a.start - b.start; });
    var seen = {};
    return matches.map(function (m) { return m.name; }).filter(function (n) {
      var k = n.toLowerCase();
      return seen[k] ? false : (seen[k] = true);
    });
  }

  function glazeNames(entry) { return JSON.parse(entry.dataset.glazeNames || "[]") || []; }

  // Preview: "Glazes: Pink · Red", so it's clear what will be recorded.
  function glazePreview(entry) {
    var text = entry.querySelector("[data-glaze-text]").value;
    var out = entry.querySelector("[data-glaze-preview]");
    var found = matchGlazes(text, glazeNames(entry));
    out.textContent = "";
    if (!text.trim()) return;
    if (!found.length) {
      out.textContent = "No known glazes recognised.";
      return;
    }
    out.appendChild(document.createTextNode("Glazes: "));
    found.forEach(function (name, i) {
      if (i) out.appendChild(document.createTextNode(" · "));
      var b = document.createElement("strong");
      b.textContent = name;
      out.appendChild(b);
    });
  }

  // Suggestions: known glazes starting with what's just been typed (which
  // may be several words, for names like "Floating Blue").
  function glazeSuggest(entry) {
    var box = entry.querySelector("[data-glaze-text]");
    var list = entry.querySelector("[data-glaze-suggest]");
    var before = box.value.slice(0, box.selectionStart);
    var names = glazeNames(entry);
    var best = null;
    for (var p = Math.max(0, before.length - 40); p < before.length; p++) {
      if (!isWordChar(before[p]) || isWordChar(before[p - 1])) continue;
      var typed = before.slice(p).toLowerCase();
      var hits = names.filter(function (n) {
        var l = n.toLowerCase();
        return l.indexOf(typed) === 0 && l !== typed;
      });
      if (hits.length) { best = { start: p, hits: hits.slice(0, 6) }; break; }
    }
    list.textContent = "";
    list.hidden = !best;
    if (!best) return;
    best.hits.forEach(function (name) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = name;
      b.addEventListener("click", function () {
        var after = box.value.slice(box.selectionStart);
        box.value = box.value.slice(0, best.start) + name + after;
        var caret = best.start + name.length;
        box.focus();
        box.setSelectionRange(caret, caret);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      });
      list.appendChild(b);
    });
  }

  document.addEventListener("input", function (e) {
    var entry = e.target.matches && e.target.matches("[data-glaze-text]") && e.target.closest("[data-glaze-entry]");
    if (!entry) return;
    glazePreview(entry);
    glazeSuggest(entry);
  });

  // "(add a glaze)": a name box that adds a known glaze without leaving the
  // page, then re-checks the text so the new name is recognised.
  function glazeAddClose(entry) {
    var form = entry.querySelector("[data-glaze-add]");
    form.hidden = true;
    form.querySelector("input").value = "";
    entry.querySelector("[data-glaze-add-open]").hidden = false;
  }
  function glazeAddSave(entry) {
    var input = entry.querySelector("[data-glaze-add] input");
    var name = input.value.trim();
    if (!name) { glazeAddClose(entry); return; }
    fetch("/glazes", {
      method: "POST",
      headers: { "Accept": "application/json" },
      body: new URLSearchParams({ title: name }),
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (g) {
      var names = glazeNames(entry);
      if (names.every(function (n) { return n.toLowerCase() !== g.name.toLowerCase(); })) names.push(g.name);
      entry.dataset.glazeNames = JSON.stringify(names);
      glazeAddClose(entry);
      glazePreview(entry);
      // Save again (on the edit page) so the piece picks up the new glaze.
      entry.querySelector("[data-glaze-text]").dispatchEvent(new Event("change", { bubbles: true }));
    }).catch(function () {
      entry.querySelector("[data-glaze-preview]").textContent = "Couldn’t add the glaze. Check your connection.";
    });
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    var entry = t.closest && t.closest("[data-glaze-entry]");
    if (!entry) return;
    if (t.closest("[data-glaze-add-open]")) {
      t.closest("[data-glaze-add-open]").hidden = true;
      var form = entry.querySelector("[data-glaze-add]");
      form.hidden = false;
      form.querySelector("input").focus();
    } else if (t.closest("[data-glaze-add-save]")) {
      glazeAddSave(entry);
    }
  });
  document.addEventListener("keydown", function (e) {
    var input = e.target.closest && e.target.closest("[data-glaze-add] input");
    if (!input) return;
    var entry = input.closest("[data-glaze-entry]");
    if (e.key === "Enter") { e.preventDefault(); glazeAddSave(entry); }
    if (e.key === "Escape") glazeAddClose(entry);
  });

  // Rating pills: tapping the selected number again clears it. The radio's
  // state is remembered on pointerdown, before the browser checks it.
  document.addEventListener("pointerdown", function (e) {
    var label = e.target.closest && e.target.closest("label");
    var radio = label && label.querySelector("input[data-toggle-off]");
    if (radio) radio._wasChecked = radio.checked;
  });
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!(t.matches && t.matches("input[data-toggle-off]")) || !t._wasChecked) return;
    t.checked = false;
    t._wasChecked = false;
    t.dispatchEvent(new Event("change", { bubbles: true }));
  });

  // Choosing what happened (Started / Thrown / Built on the New page, or
  // Thrown / Built for a started piece) shows the inputs that belong to it
  // (elements with data-show-for), disabling the hidden ones so they aren't
  // sent, and updates the next-step button's wording.
  function syncChoice(form) {
    var chosen = form.querySelector('input[type="radio"][name="action"]:checked:not(:disabled)');
    if (!chosen) return;
    form.querySelectorAll("[data-show-for]").forEach(function (el) {
      var show = el.dataset.showFor === chosen.value;
      el.hidden = !show;
      el.querySelectorAll("input, select, textarea").forEach(function (i) { i.disabled = !show; });
    });
    var button = form.querySelector("button[data-count-label]");
    if (button && chosen.dataset.label) {
      button.dataset.countLabel = chosen.dataset.countLabel;
      button.dataset.oneLabel = chosen.dataset.label;
      button.textContent = chosen.dataset.label;
      syncAlsoCount(form);
    }
  }
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.matches && t.matches('input[type="radio"][name="action"]')) syncChoice(t.form);
  });

  // Photos: chosen photos join one queue, uploaded one at a time, each on
  // its own request (phone photos are large). The queue lives here rather
  // than in the page, so it carries on while you move around the app (htmx
  // swaps pages, it never reloads them). A piece's photos section shows its
  // queued photos straight away, faded until each is saved, with a count by
  // the heading; a photo that fails stays there with Retry and ✕. Leaving
  // the app with photos still queued asks first.
  var uploads = []; // {piece, file, url, state: "waiting" | "sending" | "failed", error, final, li}
  var added = {};   // piece → photos saved since its queue was last empty
  var sending = false;

  function photoSection(piece) {
    return document.querySelector('[data-photos][data-piece="' + piece + '"]');
  }

  function plural(n) { return n + (n === 1 ? " photo" : " photos"); }

  document.addEventListener("change", function (e) {
    var input = e.target;
    var form = input.matches && input.matches('input[type="file"]') && input.closest("form[data-photo-upload]");
    if (!form || !input.files.length) return;
    var piece = form.closest("[data-photos]").dataset.piece;
    Array.prototype.forEach.call(input.files, function (file) {
      uploads.push({ piece: piece, file: file, url: URL.createObjectURL(file), state: "waiting" });
    });
    input.value = "";
    showUploads(piece);
    sendNext();
  });

  function sendNext() {
    if (sending) return;
    var u = uploads.find(function (u) { return u.state === "waiting"; });
    if (!u) return;
    sending = true;
    u.state = "sending";
    var body = new FormData();
    body.append("photos", u.file);
    fetch("/pieces/" + u.piece + "/photos", { method: "POST", headers: { "X-Photos": "1" }, body: body })
      .then(function (r) {
        return r.text().then(function (t) {
          if (r.ok) return saved(u);
          u.state = "failed";
          u.final = r.status === 400; // not a photo, too large: trying again won't help
          u.error = u.final ? t.trim() : u.file.name + ": couldn’t upload.";
        });
      })
      .catch(function () {
        u.state = "failed";
        u.error = u.file.name + ": couldn’t upload. Check your connection.";
      })
      .then(function () {
        sending = false;
        showUploads(u.piece);
        sendNext();
      });
  }

  // saved takes an uploaded photo off the queue and, if its piece is on
  // screen, swaps in the section with the photo in it (fetched afresh, as
  // you may have moved between the piece and its edit page meanwhile).
  function saved(u) {
    uploads.splice(uploads.indexOf(u), 1);
    added[u.piece] = (added[u.piece] || 0) + 1;
    var section = photoSection(u.piece);
    var done = Promise.resolve();
    if (section) {
      done = fetch("/pieces/" + u.piece + "/photos" + (section.hasAttribute("data-edit") ? "?edit=1" : ""), { headers: { "X-Photos": "1" } })
        .then(function (r) { return r.ok ? r.text() : null; })
        .then(function (html) {
          var now = photoSection(u.piece);
          if (!html || !now) return;
          var tmp = document.createElement("div");
          tmp.innerHTML = html.trim();
          var fresh = tmp.firstElementChild;
          now.replaceWith(fresh);
          if (window.htmx) htmx.process(fresh);
        })
        .catch(function () {});
    }
    return done.then(function () { URL.revokeObjectURL(u.url); });
  }

  // showUploads puts a piece's queued photos and the upload status into its
  // photos section, if it's on screen.
  function showUploads(piece) {
    var section = photoSection(piece);
    if (!section) return;
    var mine = uploads.filter(function (u) { return u.piece === piece; });
    var grid = section.querySelector(".photo-grid");
    if (!grid && mine.length) {
      grid = document.createElement("ul");
      grid.className = "photo-grid";
      section.querySelector("h2").after(grid);
    }
    if (grid) {
      // Also clears copies left in a page htmx restored from its history.
      grid.querySelectorAll("[data-pending]").forEach(function (li) { li.remove(); });
      mine.forEach(function (u) { grid.appendChild(pendingTile(u)); });
      if (!grid.children.length) grid.remove();
    }

    var status = section.querySelector("[data-photo-status]");
    var active = mine.filter(function (u) { return u.state !== "failed"; }).length;
    var errors = mine.filter(function (u) { return u.state === "failed"; }).map(function (u) { return u.error; });
    var parts = [];
    if (active) {
      parts.push("Uploading " + plural(active) + "…");
    } else if (added[piece]) {
      parts.push("Added " + plural(added[piece]) + (errors.length ? "." : ""));
      added[piece] = 0;
    }
    clearTimeout(status._fade);
    if (errors.length) {
      status.textContent = parts.concat(errors).join(" ");
      status.dataset.state = "error";
    } else if (parts.length) {
      status.textContent = parts[0];
      if (active) {
        delete status.dataset.state;
      } else {
        status.dataset.state = "saved";
        status._fade = setTimeout(function () { status.textContent = ""; delete status.dataset.state; }, 2500);
      }
    } else if (status.dataset.state !== "saved") {
      status.textContent = "";
      delete status.dataset.state;
    }
  }

  // pendingTile is a queued photo's place in the grid: the photo from the
  // phone itself (a grey box if the browser can't show it), faded, with a
  // spinner, or Retry and ✕ if it failed.
  function pendingTile(u) {
    if (!u.li) {
      var li = u.li = document.createElement("li");
      li.className = "pending";
      li.dataset.pending = "";
      li._upload = u;
      li.style.setProperty("--aspect", "1");
      var frame = document.createElement("div");
      frame.className = "pending-photo";
      var name = document.createElement("span");
      name.className = "visually-hidden";
      name.textContent = u.file.name;
      var img = new Image();
      img.alt = "";
      img.onload = function () {
        if (img.naturalWidth) li.style.setProperty("--aspect", (img.naturalWidth / img.naturalHeight).toFixed(4));
      };
      img.onerror = function () { img.remove(); };
      img.src = u.url;
      frame.append(name, img);
      var failed = document.createElement("div");
      failed.className = "pending-failed";
      failed.innerHTML = '<span>Couldn’t upload</span> <button class="link-button" type="button" data-upload-retry>Retry</button>' +
        ' <button class="link-button" type="button" data-upload-cancel aria-label="Don’t upload this photo">✕</button>';
      li.append(frame, failed);
    }
    u.li.dataset.state = u.state;
    u.li.querySelector("[data-upload-retry]").hidden = !!u.final;
    return u.li;
  }

  document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("[data-upload-retry], [data-upload-cancel]");
    if (!button) return;
    var li = button.closest("[data-pending]");
    var u = li && li._upload;
    if (!u || u.state !== "failed") return;
    if (button.hasAttribute("data-upload-retry")) {
      u.state = "waiting";
      u.error = null;
    } else {
      uploads.splice(uploads.indexOf(u), 1);
      URL.revokeObjectURL(u.url);
    }
    showUploads(u.piece);
    sendNext();
  });

  // A photos section that appears (a page swapped in, one restored from
  // history, the section after removing a photo) gets the queued photos.
  function showAllUploads(root) {
    var sections = root.matches && root.matches("[data-photos]") ? [root] : root.querySelectorAll("[data-photos]");
    Array.prototype.forEach.call(sections, function (s) { showUploads(s.dataset.piece); });
  }
  document.addEventListener("htmx:historyRestore", function () { showAllUploads(document); });

  window.addEventListener("beforeunload", function (e) {
    if (!uploads.length) return;
    e.preventDefault();
    e.returnValue = ""; // older browsers need this to ask
  });

  // Clay pills: one clay unless "Multiple clays" is ticked. This runs in
  // the capture phase, before htmx's autosave reads the form, so only the
  // new choice is saved. Unticking it keeps the clay tapped last.
  function keepOneClay(pills, keep) {
    pills.querySelectorAll('input[name="clay"]').forEach(function (other) {
      if (other !== keep) other.checked = false;
    });
  }
  document.addEventListener("change", function (e) {
    var input = e.target;
    var pills = input.closest && input.closest("[data-clay-pills]");
    if (!pills) return;
    var multi = pills.querySelector("[data-clay-multi]");
    if (input === multi) {
      if (multi.checked) return;
      var last = pills._lastClay && pills._lastClay.checked ? pills._lastClay
        : pills.querySelector('input[name="clay"]:checked');
      keepOneClay(pills, last);
      return;
    }
    if (!input.matches('input[name="clay"]') || !input.checked) return;
    pills._lastClay = input;
    if (!multi || !multi.checked) keepOneClay(pills, input);
  }, true);

  // Step dates save as soon as a date in range is picked (a half-typed
  // date is out of range, so it waits).
  document.addEventListener("change", function (e) {
    var input = e.target;
    if (!(input.matches && input.matches("form[data-step-date] input[type=date]"))) return;
    if (input.value && input.checkValidity()) htmx.trigger(input.form, "save");
  });

  // Filter forms apply as soon as a dropdown changes. Filters left at "Any"
  // are left out of the address, so a bookmarked view reads cleanly.
  document.addEventListener("change", function (e) {
    var form = e.target.matches && e.target.matches("select") && e.target.closest("form[data-autosubmit]");
    if (!form) return;
    form.querySelectorAll("select").forEach(function (s) { s.disabled = s.value === ""; });
    form.requestSubmit();
  });

  // The menu closes when you tap anywhere else.
  document.addEventListener("click", function (e) {
    document.querySelectorAll("details[data-menu][open]").forEach(function (m) {
      if (!m.contains(e.target)) m.open = false;
    });
  });

  // --- Photo viewer -------------------------------------------------------
  // Moving between photos (arrows, swipes, ← →) swaps the page and replaces
  // it in the history (the arrows send X-History: replace), so Back and ✕ (or
  // Escape, or tapping the black around the photo) go straight back to the
  // piece.
  function viewerGo(which) {
    var link = document.querySelector("[data-viewer-" + which + "]");
    if (link) link.click();
  }
  document.addEventListener("click", function (e) {
    // Only the black itself: not the photo, the text or the buttons on it.
    if (!e.target.hasAttribute || !e.target.hasAttribute("data-viewer-backdrop")) return;
    document.querySelector("[data-viewer-close]").click();
  });
  document.addEventListener("keydown", function (e) {
    if (!document.querySelector("[data-viewer]") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowLeft") viewerGo("prev");
    else if (e.key === "ArrowRight") viewerGo("next");
    else if (e.key === "Escape") document.querySelector("[data-viewer-close]").click();
  });
  var swipe = null;
  document.addEventListener("touchstart", function (e) {
    swipe = e.touches.length === 1 && e.target.closest && e.target.closest("[data-viewer-stage]")
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (!swipe) return;
    var dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) viewerGo(dx < 0 ? "next" : "prev");
  }, { passive: true });

  // Share sends the photo file itself (to WhatsApp, Messages, …) through the
  // system share sheet. The file is fetched when the viewer opens (it's the
  // photo on screen, so it comes from the cache): browsers only allow
  // sharing straight from the tap, not after waiting for a download. Where
  // files can't be shared, the link downloads the photo instead.
  function prepareShare(link) {
    if (!navigator.canShare) return;
    fetch(link.href).then(function (r) { return r.ok ? r.blob() : null; }).then(function (blob) {
      if (!blob) return;
      var file = new File([blob], link.getAttribute("download"), { type: "image/jpeg" });
      if (navigator.canShare({ files: [file] })) link._file = file;
    }).catch(function () {});
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-share-photo]");
    if (!link || !link._file) return;
    e.preventDefault();
    navigator.share({ files: [link._file] }).catch(function () {});
  });

  function init(root) {
    root.querySelectorAll("[data-share-photo]").forEach(prepareShare);
    showAllUploads(root);
    root.querySelectorAll("form").forEach(function (f) {
      if (f.querySelector("[data-show-for]")) syncChoice(f);
    });
    root.querySelectorAll("[data-glaze-entry]").forEach(glazePreview);
    root.querySelectorAll("form").forEach(function (f) {
      if (f.querySelector('input[name="also"]')) syncAlsoCount(f);
      bisquePrice(f);
      firingCalc(f);
    });
  }

  document.addEventListener("click", function (e) {
    var back = e.target.closest && e.target.closest("[data-back]");
    if (back && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });

  document.addEventListener("htmx:load", function (e) { init(e.target); });
  document.addEventListener("DOMContentLoaded", function () { init(document); });
})();
