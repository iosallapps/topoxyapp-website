/* UI for stereo-70-converter.html. The maths lives in stereo70.js. */
(function () {
  "use strict";
  var S = window.Stereo70;
  if (!S) { return; }

  var RO = (document.documentElement.lang || "en").toLowerCase().indexOf("ro") === 0;
  var T = RO ? {
    lat: "Latitudine", lon: "Longitudine", x: "X (Nord), metri", y: "Y (Est), metri",
    xs: "X (Nord)", ys: "Y (Est)",
    labLat: "Latitudine, grade zecimale", labLon: "Longitudine, grade zecimale",
    empty: "Introdu ambele valori.", nan: "Valorile trebuie să fie numere, de exemplu 326763,93.",
    outside: "Punctul iese în afara României. Verifică dacă X și Y nu sunt inversate.",
    swapped: "Valorile par inversate: în Stereo 70, X este Nord (între circa 215000 și 772000), iar Y este Est (între circa 116000 și 1019000). Am convertit cu ele inversate.",
    wgsSwapped: "Valorile par inversate (latitudinea în România e între 43,6 și 48,3). Am convertit cu ele inversate.",
    copied: "Copiat.", name: "Punct", none: "Nicio linie validă.",
    done: function (ok, bad) { return (ok === 1 ? "1 punct convertit" : ok + " puncte convertite") + (bad ? ", " + (bad === 1 ? "1 linie ignorată" : bad + " linii ignorate") : "") + "."; }
  } : {
    lat: "Latitude", lon: "Longitude", x: "X (northing), metres", y: "Y (easting), metres",
    xs: "X (northing)", ys: "Y (easting)",
    labLat: "Latitude, decimal degrees", labLon: "Longitude, decimal degrees",
    empty: "Enter both values.", nan: "Values must be numbers, for example 326763.93.",
    outside: "The point lands outside Romania. Check that X and Y are not swapped.",
    swapped: "The values look swapped: in Stereo 70, X is the northing (about 215000 to 772000) and Y the easting (about 116000 to 1019000). Converted with them swapped.",
    wgsSwapped: "The values look swapped (latitude in Romania is between 43.6 and 48.3). Converted with them swapped.",
    copied: "Copied.", name: "Point", none: "No valid lines.",
    done: function (ok, bad) { return (ok === 1 ? "1 point converted" : ok + " points converted") + (bad ? ", " + (bad === 1 ? "1 line skipped" : bad + " lines skipped") : "") + "."; }
  };

  /* Romania with a margin, and the Stereo 70 grid box from the app's catalogue. */
  var GEO = { s: 43.3, n: 48.5, w: 20.0, e: 30.0 };
  var GRID = { xMin: 215000, xMax: 772000, yMin: 116000, yMax: 1019000 };
  var dir = "s2w";

  function $(id) { return document.getElementById(id); }
  function num(v) {
    var t = String(v).trim().replace(/\s+/g, "").replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(t)) { return NaN; }
    return parseFloat(t);
  }
  function inRo(lat, lon) { return lat >= GEO.s && lat <= GEO.n && lon >= GEO.w && lon <= GEO.e; }
  function inGrid(x, y) { return x >= GRID.xMin && x <= GRID.xMax && y >= GRID.yMin && y <= GRID.yMax; }
  function fmt(v, d) { var s = v.toFixed(d); return RO ? s.replace(".", ",") : s; }
  function dms(v, pos, neg) {
    var a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
    if (s >= 59.995) { s = 0; m += 1; }
    if (m === 60) { m = 0; d += 1; }
    return d + "° " + m + "′ " + fmt(s, 2) + "″ " + (v < 0 ? neg : pos);
  }

  /* One conversion with the swap heuristics. Returns {out, note} or {err}. */
  function convert(a, b) {
    if (dir === "s2w") {
      var x = a, y = b, note = "";
      if (!inGrid(x, y) && inGrid(y, x)) { x = b; y = a; note = T.swapped; }
      var g = S.stereoToWgs(x, y);
      if (!inRo(g.lat, g.lon)) { return { err: T.outside }; }
      return { out: [g.lat, g.lon], inp: [x, y], note: note };
    }
    var lat = a, lon = b, n2 = "";
    if (!inRo(lat, lon) && inRo(lon, lat)) { lat = b; lon = a; n2 = T.wgsSwapped; }
    if (!inRo(lat, lon)) { return { err: T.outside }; }
    var s = S.wgsToStereo(lat, lon);
    return { out: [s.x, s.y], inp: [lat, lon], note: n2, latlon: [lat, lon] };
  }

  function setLabels() {
    var s2w = dir === "s2w";
    $("lab-a").textContent = s2w ? T.x : T.labLat;
    $("lab-b").textContent = s2w ? T.y : T.labLon;
    $("in-a").placeholder = s2w ? (RO ? "326763,93" : "326763.93") : (RO ? "44,4353" : "44.4353");
    $("in-b").placeholder = s2w ? (RO ? "587533,19" : "587533.19") : (RO ? "26,0980" : "26.0980");
    $("out-ka").textContent = s2w ? T.lat : T.xs;
    $("out-kb").textContent = s2w ? T.lon : T.ys;
  }

  function showSingle(r) {
    var out = $("conv-out"), msg = $("conv-msg");
    if (r.err) { out.hidden = true; msg.textContent = r.err; return; }
    msg.textContent = r.note || "";
    var s2w = dir === "s2w", lat = s2w ? r.out[0] : r.latlon[0], lon = s2w ? r.out[1] : r.latlon[1];
    $("out-a").textContent = s2w ? fmt(r.out[0], 7) : fmt(r.out[0], 2);
    $("out-b").textContent = s2w ? fmt(r.out[1], 7) : fmt(r.out[1], 2);
    $("out-dms").textContent = dms(lat, "N", "S") + ", " + dms(lon, "E", "W");
    $("btn-map").href = "https://www.google.com/maps/search/?api=1&query=" + lat.toFixed(7) + "%2C" + lon.toFixed(7);
    $("btn-copy").dataset.copy = s2w ? lat.toFixed(7) + ", " + lon.toFixed(7) : r.out[0].toFixed(2) + "\t" + r.out[1].toFixed(2);
    out.hidden = false;
  }

  function copyText(text, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = T.copied; setTimeout(function () { btn.textContent = o; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    }
  }

  /* A line: optional name, then two numbers. Tab or semicolon wins, then spaces, then a bare comma. */
  function parseLine(line) {
    var t = line.trim();
    if (!t) { return null; }
    var parts = /[\t;]/.test(t) ? t.split(/[\t;]+/) : (/\s/.test(t) ? t.split(/,?\s+/) : t.split(","));
    parts = parts.map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length < 2) { return { bad: true }; }
    var name = "", a, b;
    if (parts.length >= 3) { name = parts[0]; a = num(parts[1]); b = num(parts[2]); }
    else { a = num(parts[0]); b = num(parts[1]); }
    if (!isFinite(a) || !isFinite(b)) { return { bad: true }; }
    return { name: name, a: a, b: b };
  }

  var rows = [];
  function runBatch() {
    var lines = $("batch-in").value.split(/\r?\n/), ok = 0, bad = 0, i = 0;
    rows = [];
    lines.forEach(function (line) {
      var p = parseLine(line);
      if (!p) { return; }
      if (p.bad) { bad += 1; return; }
      var r = convert(p.a, p.b);
      if (r.err) { bad += 1; return; }
      i += 1; ok += 1;
      rows.push({ name: p.name || (T.name + " " + i), inp: r.inp, out: r.out });
    });
    var s2w = dir === "s2w";
    var head = s2w ? [T.name, T.xs, T.ys, T.lat, T.lon] : [T.name, T.lat, T.lon, T.xs, T.ys];
    var table = $("batch-table");
    table.textContent = "";
    var thead = table.createTHead().insertRow();
    head.forEach(function (h) { var th = document.createElement("th"); th.scope = "col"; th.textContent = h; thead.appendChild(th); });
    var body = table.createTBody();
    rows.forEach(function (r) {
      var tr = body.insertRow();
      [r.name, fmt(r.inp[0], s2w ? 2 : 7), fmt(r.inp[1], s2w ? 2 : 7), fmt(r.out[0], s2w ? 7 : 2), fmt(r.out[1], s2w ? 7 : 2)]
        .forEach(function (v) { tr.insertCell().textContent = v; });
    });
    $("batch-wrap").hidden = rows.length === 0;
    $("batch-copy").hidden = rows.length === 0;
    $("batch-csv").hidden = rows.length === 0;
    $("batch-msg").textContent = rows.length ? T.done(ok, bad) : T.none;
  }

  function tableText(sep, decimalComma) {
    var s2w = dir === "s2w";
    var head = s2w ? [T.name, T.xs, T.ys, T.lat, T.lon] : [T.name, T.lat, T.lon, T.xs, T.ys];
    var f = function (v, d) { var s = v.toFixed(d); return decimalComma ? s.replace(".", ",") : s; };
    return [head.join(sep)].concat(rows.map(function (r) {
      return [r.name, f(r.inp[0], s2w ? 2 : 7), f(r.inp[1], s2w ? 2 : 7), f(r.out[0], s2w ? 7 : 2), f(r.out[1], s2w ? 7 : 2)].join(sep);
    })).join("\n");
  }

  document.querySelectorAll(".conv-dir").forEach(function (btn) {
    btn.addEventListener("click", function () {
      dir = btn.dataset.dir;
      document.querySelectorAll(".conv-dir").forEach(function (b) {
        var on = b === btn; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      $("in-a").value = ""; $("in-b").value = "";
      $("conv-out").hidden = true; $("conv-msg").textContent = "";
      setLabels();
    });
  });

  $("conv-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var av = $("in-a").value, bv = $("in-b").value;
    if (!av.trim() || !bv.trim()) { $("conv-out").hidden = true; $("conv-msg").textContent = T.empty; return; }
    var a = num(av), b = num(bv);
    if (!isFinite(a) || !isFinite(b)) { $("conv-out").hidden = true; $("conv-msg").textContent = T.nan; return; }
    showSingle(convert(a, b));
  });

  /* Pasting "X Y" or "X;Y" into the first field fills both. */
  $("in-a").addEventListener("paste", function (e) {
    var text = (e.clipboardData || window.clipboardData).getData("text");
    var first = (text.split(/\r?\n/)[0] || "").trim();
    /* A lone "326763,93" is one number with a decimal comma, not two values. */
    var twoValues = /[\t;\s]/.test(first) || (first.split(",").length === 2 && first.split(",").every(function (x) { return x.indexOf(".") >= 0; }));
    var p = twoValues ? parseLine(first) : null;
    if (p && !p.bad) { e.preventDefault(); $("in-a").value = String(p.a); $("in-b").value = String(p.b); }
  });

  $("btn-copy").addEventListener("click", function () { copyText(this.dataset.copy || "", this); });
  $("batch-go").addEventListener("click", runBatch);
  $("batch-copy").addEventListener("click", function () { copyText(tableText("\t", RO), this); });
  $("batch-csv").addEventListener("click", function () {
    var blob = new Blob(["﻿" + tableText(RO ? ";" : ",", RO)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = dir === "s2w" ? "stereo70-wgs84.csv" : "wgs84-stereo70.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  setLabels();
})();
