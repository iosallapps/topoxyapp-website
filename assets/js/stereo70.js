/* Stereo 70 <-> WGS 84, the same operation as the TopoXY app:
   EPSG transformation Pulkovo 1942(58) to WGS 84 (19), 7-parameter Helmert
   (coordinate frame), then Oblique Stereographic (EPSG 9809) on Krassovsky 1940
   with lat_0 46, lon_0 25, k 0.99975, false origin 500000 / 500000. */
(function (root) {
  "use strict";
  var D2R = Math.PI / 180;
  var WGS = { a: 6378137, f: 1 / 298.257223563 };
  var KRA = { a: 6378245, f: 1 / 298.3 };
  var AS = D2R / 3600;
  var H = { tx: 2.329, ty: -147.042, tz: -92.08, rx: 0.309 * AS, ry: -0.325 * AS, rz: -0.497 * AS, s: 5.69e-6 };
  var LAT0 = 46 * D2R, LON0 = 25 * D2R, K0 = 0.99975, FE = 500000, FN = 500000;

  function e2(el) { return el.f * (2 - el.f); }

  function toCart(lat, lon, el) {
    var es = e2(el), sl = Math.sin(lat), n = el.a / Math.sqrt(1 - es * sl * sl);
    return [n * Math.cos(lat) * Math.cos(lon), n * Math.cos(lat) * Math.sin(lon), n * (1 - es) * sl];
  }

  function fromCart(x, y, z, el) {
    var es = e2(el), p = Math.hypot(x, y), lon = Math.atan2(y, x);
    var lat = Math.atan2(z, p * (1 - es)), i, n, sl;
    for (i = 0; i < 10; i++) {
      sl = Math.sin(lat);
      n = el.a / Math.sqrt(1 - es * sl * sl);
      lat = Math.atan2(z + es * n * sl, p);
    }
    return [lat, lon];
  }

  /* Coordinate frame rotation, Pulkovo -> WGS 84. */
  function helmertFwd(c) {
    var m = 1 + H.s, x = c[0], y = c[1], z = c[2];
    return [H.tx + m * (x + H.rz * y - H.ry * z),
            H.ty + m * (-H.rz * x + y + H.rx * z),
            H.tz + m * (H.ry * x - H.rx * y + z)];
  }

  /* Exact inverse of the linearised matrix above. */
  function helmertInv(c) {
    var m = 1 + H.s, x = (c[0] - H.tx) / m, y = (c[1] - H.ty) / m, z = (c[2] - H.tz) / m;
    var a = [[1, H.rz, -H.ry], [-H.rz, 1, H.rx], [H.ry, -H.rx, 1]];
    var det = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    function col(i, v) { var b = a.map(function (r) { return r.slice(); }); b[0][i] = v[0]; b[1][i] = v[1]; b[2][i] = v[2];
      return b[0][0] * (b[1][1] * b[2][2] - b[1][2] * b[2][1]) - b[0][1] * (b[1][0] * b[2][2] - b[1][2] * b[2][0]) + b[0][2] * (b[1][0] * b[2][1] - b[1][1] * b[2][0]); }
    var v = [x, y, z];
    return [col(0, v) / det, col(1, v) / det, col(2, v) / det];
  }

  /* Oblique Stereographic (EPSG 9809), constants for the conformal sphere. */
  var ES = e2(KRA), E = Math.sqrt(ES), S0 = Math.sin(LAT0);
  var RHO0 = KRA.a * (1 - ES) / Math.pow(1 - ES * S0 * S0, 1.5);
  var NU0 = KRA.a / Math.sqrt(1 - ES * S0 * S0);
  var R = Math.sqrt(RHO0 * NU0);
  var N = Math.sqrt(1 + ES * Math.pow(Math.cos(LAT0), 4) / (1 - ES));
  var S1 = (1 + S0) / (1 - S0), S2 = (1 - E * S0) / (1 + E * S0);
  var W1 = Math.pow(S1 * Math.pow(S2, E), N);
  var SINCHI0 = (W1 - 1) / (W1 + 1);
  var C = (N + S0) * (1 - SINCHI0) / ((N - S0) * (1 + SINCHI0));
  var W2 = C * W1;
  var CHI0 = Math.asin((W2 - 1) / (W2 + 1));
  var LAM0 = LON0;

  function chiOf(lat) {
    var s = Math.sin(lat), sa = (1 + s) / (1 - s), sb = (1 - E * s) / (1 + E * s);
    var w = C * Math.pow(sa * Math.pow(sb, E), N);
    return Math.asin((w - 1) / (w + 1));
  }

  function project(lat, lon) {
    var chi = chiOf(lat), lam = N * (lon - LAM0) + LAM0;
    var b = 1 + Math.sin(chi) * Math.sin(CHI0) + Math.cos(chi) * Math.cos(CHI0) * Math.cos(lam - LAM0);
    var e = FE + 2 * R * K0 * Math.cos(chi) * Math.sin(lam - LAM0) / b;
    var n = FN + 2 * R * K0 * (Math.sin(chi) * Math.cos(CHI0) - Math.cos(chi) * Math.sin(CHI0) * Math.cos(lam - LAM0)) / b;
    return [e, n];
  }

  function unproject(e, n) {
    var g = 2 * R * K0 * Math.tan(Math.PI / 4 - CHI0 / 2);
    var h = 4 * R * K0 * Math.tan(CHI0) + g;
    var i = Math.atan((e - FE) / (h + (n - FN)));
    var j = Math.atan((e - FE) / (g - (n - FN))) - i;
    var chi = CHI0 + 2 * Math.atan(((n - FN) - (e - FE) * Math.tan(j / 2)) / (2 * R * K0));
    var lam = j + 2 * i + LAM0;
    var lon = (lam - LAM0) / N + LAM0;
    var psi = 0.5 * Math.log((1 + Math.sin(chi)) / (C * (1 - Math.sin(chi)))) / N;
    var lat = 2 * Math.atan(Math.exp(psi)) - Math.PI / 2, k, psiI;
    for (k = 0; k < 15; k++) {
      psiI = Math.log(Math.tan(lat / 2 + Math.PI / 4) * Math.pow((1 - E * Math.sin(lat)) / (1 + E * Math.sin(lat)), E / 2));
      lat = lat - (psiI - psi) * Math.cos(lat) * (1 - ES * Math.pow(Math.sin(lat), 2)) / (1 - ES);
    }
    return [lat, lon];
  }

  /* Public API, degrees and metres. X is northing, Y is easting, as Romanian surveyors write them. */
  function wgsToStereo(lat, lon) {
    var c = helmertInv(toCart(lat * D2R, lon * D2R, WGS));
    var g = fromCart(c[0], c[1], c[2], KRA);
    var p = project(g[0], g[1]);
    return { x: p[1], y: p[0] };
  }

  function stereoToWgs(x, y) {
    var g = unproject(y, x);
    var c = helmertFwd(toCart(g[0], g[1], KRA));
    var w = fromCart(c[0], c[1], c[2], WGS);
    return { lat: w[0] / D2R, lon: w[1] / D2R };
  }

  var api = { wgsToStereo: wgsToStereo, stereoToWgs: stereoToWgs };
  if (typeof module === "object" && module.exports) { module.exports = api; } else { root.Stereo70 = api; }
})(this);
