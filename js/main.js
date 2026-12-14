/*
 * DŽUNGLE ÚTĚK – nekonečný běh opice džunglí.
 * Hráč (opice) stojí, svět ubíhá k němu. Opice mění dráhu (3 dráhy), skáče přes nízké
 * překážky a sbírá banány. Za ní běží černý panter: po nárazu se přiblíží,
 * druhý náraz brzy po prvním = panter opici chytí.
 *
 * Ovládání v brýlích: obě ruce doleva / doprava = změna dráhy, obě ruce nad hlavu = skok.
 * Na PC: A / D nebo šipky = dráhy, W / šipka nahoru / mezerník = skok.
 */

var DRAHY = [-1.3, 0, 1.3];   // x souřadnice tří drah
var ZACATEK = -55;            // kde (z) se objevují nové věci – schované v mlze
var KONEC = 5;                // za hráčem se věci schovají
var BARVA_MLHY = '#9cc49a';   // barva mlhy a oblohy u obzoru

// Pomocník: vytvoří A-Frame prvek s atributy a vloží ho do rodiče.
function prvek(tag, atributy, rodic) {
  var el = document.createElement(tag);
  for (var k in atributy) { el.setAttribute(k, atributy[k]); }
  if (rodic) { rodic.appendChild(el); }
  return el;
}

// Jednoduché zvuky generované v prohlížeči (žádné soubory z internetu).
var zvukovyKontext = null;
function zvuk(od, do_, delka, typ, hlasitost) {
  try {
    if (!zvukovyKontext) { zvukovyKontext = new (window.AudioContext || window.webkitAudioContext)(); }
    var c = zvukovyKontext;
    if (c.state === 'suspended') { c.resume(); }
    var o = c.createOscillator();
    var g = c.createGain();
    var t = c.currentTime;
    o.type = typ || 'sine';
    o.frequency.setValueAtTime(od, t);
    o.frequency.exponentialRampToValueAtTime(do_, t + delka);
    g.gain.setValueAtTime(hlasitost || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + delka);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + delka);
  } catch (e) { /* bez zvuku */ }
}

// ================= STAVBA DŽUNGLE =================
// Stromy, rostliny i stezka jsou složené ze základních tvarů (válec, kužel, mnohostěn).
// Kvůli výkonu na Questu se tvary jednoho úseku džungle slijí do JEDNOHO 3D objektu
// (jedno vykreslení místo stovek). Barva je uložená v každém trojúhelníku = low-poly vzhled.

var T = THREE;
var TVARY = null;        // sdílené základní tvary
var MATERIAL = null;     // jeden materiál pro celou džungli
var NAHORU = new T.Vector3(0, 1, 0);
var DELKA_USEKU = 12;    // délka jednoho úseku džungle (m)
var POCET_USEKU = 6;     // úseky se točí dokola: 6 × 12 m

var ZELENE = ['#1f5a2a', '#2b6a2f', '#3a7d36', '#4b8f3a', '#2f6b3f', '#5a9a3c'];
var KVETY = ['#e53935', '#ff7043', '#ffca28', '#ec407a', '#ab47bc', '#ffffff'];

function nahodne(min, max) { return min + Math.random() * (max - min); }
function vyber(pole) { return pole[Math.floor(Math.random() * pole.length)]; }

function tvary() {
  if (TVARY) { return TVARY; }
  TVARY = {
    kmen: new T.CylinderGeometry(0.6, 1, 1, 7, 1),   // zužující se kmen
    valec: new T.CylinderGeometry(1, 1, 1, 6, 1),
    kuzel: new T.ConeGeometry(1, 1, 5, 1),
    ploutev: new T.ConeGeometry(1, 1, 3, 1),
    list: new T.ConeGeometry(1, 1, 4, 1),
    koule0: new T.IcosahedronGeometry(1, 0),         // hranatý kámen / malý keř
    koule1: new T.IcosahedronGeometry(1, 1),         // koruna stromu
    rovina: new T.PlaneGeometry(1, 1, 1, 1)
  };
  MATERIAL = new T.MeshLambertMaterial({ vertexColors: true });
  return TVARY;
}

// Pseudonáhodné číslo 0..1 podle polohy bodu – stejný bod = stejné číslo (tvary bez děr).
function sum(x, y, z) {
  var s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// Natočení: osa Y tvaru míří ve směru (dx, dy, dz), osa X zůstane vodorovně.
var _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3(), _m = new T.Matrix4();
function natoc(dx, dy, dz) {
  _y.set(dx, dy, dz).normalize();
  var pomocna = Math.abs(_y.y) > 0.98 ? _x.set(1, 0, 0) : NAHORU;
  _z.crossVectors(pomocna, _y).normalize();   // vodorovná kolmice
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  return new T.Quaternion().setFromRotationMatrix(_m);
}
function otoc(rx, ry, rz) { return new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)); }

// Stavebnice: sbírá trojúhelníky mnoha tvarů a nakonec z nich udělá jeden 3D objekt.
function Stavebnice() { this.p = []; this.n = []; this.c = []; this.barva = new T.Color(); }
Stavebnice.prototype.pridej = function (tvar, x, y, z, sx, sy, sz, q, barva, rozptyl, hrbolatost) {
  var g = tvar.index ? tvar.toNonIndexed() : tvar.clone();
  var a = g.attributes.position.array;
  var i, j;
  if (hrbolatost) { // nepravidelný tvar (kameny, koruny)
    for (i = 0; i < a.length; i += 3) {
      var k = 1 + (sum(a[i], a[i + 1], a[i + 2]) - 0.5) * hrbolatost;
      a[i] *= k; a[i + 1] *= k; a[i + 2] *= k;
    }
  }
  g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), q || otoc(), new T.Vector3(sx, sy, sz)));
  g.computeVertexNormals();
  a = g.attributes.position.array;
  var n = g.attributes.normal.array;
  this.barva.set(barva);
  rozptyl = rozptyl === undefined ? 0.18 : rozptyl;
  for (i = 0; i < a.length; i += 9) {
    var svetlost = 1 + (Math.random() - 0.5) * rozptyl;
    for (j = 0; j < 9; j++) { this.p.push(a[i + j]); this.n.push(n[i + j]); }
    for (j = 0; j < 3; j++) { this.c.push(this.barva.r * svetlost, this.barva.g * svetlost, this.barva.b * svetlost); }
  }
  g.dispose();
};
// Válec/list od bodu (x,y,z) ve směru (dx,dy,dz) o délce d; vrací koncový bod.
Stavebnice.prototype.vetev = function (tvar, x, y, z, dx, dy, dz, d, sirka, tloustka, barva, rozptyl) {
  var l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx /= l; dy /= l; dz /= l;
  this.pridej(tvar, x + dx * d / 2, y + dy * d / 2, z + dz * d / 2, sirka, d, tloustka, natoc(dx, dy, dz), barva, rozptyl);
  return { x: x + dx * d, y: y + dy * d, z: z + dz * d };
};
Stavebnice.prototype.objekt = function () {
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
  g.computeBoundingSphere();
  return new T.Mesh(g, MATERIAL);
};

// ---------- jednotlivé rostliny (x, z = místo; s = velikost) ----------

function velkyStrom(b, x, z, s) {
  var G = tvary();
  var h = nahodne(7, 11) * s;
  var kura = vyber(['#5b4033', '#4e3a2c', '#6a4b37', '#5e5345']);
  b.pridej(G.kmen, x, h / 2, z, 0.42 * s, h, 0.42 * s, otoc(0, Math.random() * 6, 0), kura, 0.25);
  // kořenové „ploutve“ u paty kmene
  for (var i = 0; i < 4; i++) {
    var a = i * 1.57 + Math.random() * 0.6;
    b.pridej(G.ploutev, x + Math.cos(a) * 0.45 * s, 0.6 * s, z - Math.sin(a) * 0.45 * s, 0.55 * s, 1.2 * s, 0.1 * s, otoc(0, a, 0), kura, 0.2);
  }
  // větve a koruna z mnoha nepravidelných koulí
  var koruna = vyber(ZELENE);
  b.pridej(G.koule1, x, h + 0.6 * s, z, 2.3 * s, 1.4 * s, 2.3 * s, otoc(0, Math.random() * 6, 0), koruna, 0.3, 0.45);
  for (i = 0; i < 3; i++) {
    var u = Math.random() * 6.28;
    var konec = b.vetev(G.valec, x, h * nahodne(0.6, 0.8), z, Math.cos(u), 0.7, Math.sin(u), 2.4 * s, 0.11 * s, 0.11 * s, kura);
    b.pridej(G.koule1, konec.x, konec.y + 0.3, konec.z, nahodne(1.4, 2) * s, nahodne(0.9, 1.2) * s, nahodne(1.4, 2) * s,
      otoc(0, u, 0), vyber(ZELENE), 0.3, 0.45);
    // visící liána
    if (Math.random() < 0.6) {
      b.vetev(G.valec, konec.x, konec.y - 0.2, konec.z, 0.02, -1, 0, nahodne(2, 4) * s, 0.035, 0.035, '#4f6b2a', 0.1);
    }
  }
}

function palma(b, x, z, s) {
  var G = tvary();
  var u = Math.random() * 6.28;
  var naklon = nahodne(0.05, 0.3);
  var p = { x: x, y: 0, z: z };
  for (var i = 0; i < 5; i++) { // prohnutý kmen z článků
    naklon += 0.06;
    p = b.vetev(G.valec, p.x, p.y, p.z, Math.cos(u) * naklon, 1, Math.sin(u) * naklon, 1.25 * s,
      (0.2 - i * 0.015) * s, (0.2 - i * 0.015) * s, i % 2 ? '#7a5c3e' : '#8b6c4a', 0.1);
  }
  for (i = 0; i < 8; i++) { // svěšené listy
    var a = i * 0.785 + Math.random() * 0.3;
    var konec = b.vetev(G.list, p.x, p.y, p.z, Math.cos(a), 0.35, Math.sin(a), 1.6 * s, 0.06 * s, 0.5 * s, i % 2 ? '#3f8f2f' : '#2f7a2a', 0.15);
    b.vetev(G.list, konec.x, konec.y, konec.z, Math.cos(a), -0.8, Math.sin(a), 1.4 * s, 0.05 * s, 0.4 * s, '#4a9a35', 0.15);
  }
  for (i = 0; i < 3; i++) { // kokosy
    b.pridej(G.koule0, p.x + Math.cos(i * 2.1) * 0.18, p.y - 0.15, p.z + Math.sin(i * 2.1) * 0.18, 0.12, 0.12, 0.12, null, '#5d4325', 0.1);
  }
}

function velkeListy(b, x, z, s) { // banánovník / „sloní uši“
  var G = tvary();
  for (var i = 0; i < 6; i++) {
    var a = i * 1.05 + Math.random() * 0.4;
    var vys = nahodne(0.3, 0.9) * s;
    var stonek = b.vetev(G.valec, x, 0, z, Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3, vys + 0.3, 0.03, 0.03, '#5d8a2e', 0.1);
    b.vetev(G.koule0, stonek.x, stonek.y, stonek.z, Math.cos(a), nahodne(0.3, 0.9), Math.sin(a), 1.5 * s, 0.05, 0.5 * s, vyber(['#3c8d2f', '#4da036', '#2e7d32']), 0.15);
  }
}

function kapradi(b, x, z, s) {
  var G = tvary();
  for (var i = 0; i < 8; i++) {
    var a = i * 0.785 + Math.random() * 0.4;
    b.vetev(G.list, x, 0.05, z, Math.cos(a), nahodne(0.5, 1.1), Math.sin(a), nahodne(0.9, 1.3) * s, 0.03, 0.3 * s, vyber(['#2e6b2a', '#3b7d34', '#25602a']), 0.2);
  }
}

function ker(b, x, z, s) {
  var G = tvary();
  for (var i = 0; i < 3; i++) {
    var r = nahodne(0.5, 0.9) * s;
    b.pridej(G.koule1, x + nahodne(-0.6, 0.6) * s, r * 0.6, z + nahodne(-0.6, 0.6) * s, r, r * 0.8, r, otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.4);
  }
  if (Math.random() < 0.6) { // květy
    var barva = vyber(KVETY);
    for (i = 0; i < 4; i++) {
      b.pridej(G.koule0, x + nahodne(-0.7, 0.7) * s, nahodne(0.5, 1.1) * s, z + nahodne(-0.7, 0.7) * s, 0.09, 0.07, 0.09, null, barva, 0.1);
    }
  }
}

function trava(b, x, z) {
  var G = tvary();
  for (var i = 0; i < 5; i++) {
    b.vetev(G.ploutev, x + nahodne(-0.2, 0.2), 0, z + nahodne(-0.2, 0.2), nahodne(-0.4, 0.4), 1, nahodne(-0.4, 0.4), nahodne(0.3, 0.7), 0.04, 0.04, vyber(['#4c8c2c', '#5fa035', '#3f7a28']), 0.2);
  }
}

function kamen(b, x, z, s) {
  var G = tvary();
  b.pridej(G.koule0, x, 0.15 * s, z, 0.5 * s, 0.35 * s, 0.45 * s, otoc(0, Math.random() * 6, 0), vyber(['#6f7377', '#7d7a72', '#5f6468']), 0.3, 0.6);
  b.pridej(G.koule0, x + 0.1 * s, 0.38 * s, z, 0.32 * s, 0.1 * s, 0.3 * s, otoc(0, Math.random() * 6, 0), '#4f7f3a', 0.3, 0.5); // mech
}

function houby(b, x, z) {
  var G = tvary();
  for (var i = 0; i < 3; i++) {
    var hx = x + nahodne(-0.25, 0.25), hz = z + nahodne(-0.25, 0.25), v = nahodne(0.08, 0.18);
    b.pridej(G.valec, hx, v / 2, hz, 0.025, v, 0.025, null, '#efe6d2', 0.05);
    b.pridej(G.kuzel, hx, v + 0.03, hz, 0.09, 0.07, 0.09, null, i % 2 ? '#d32f2f' : '#ff8f00', 0.1);
  }
}

// Liána obloukem přes stezku – vysoko nad hlavou.
function lianaOblouk(b, z) {
  var G = tvary();
  var body = [];
  for (var i = 0; i <= 8; i++) {
    var t = i / 8;
    body.push({ x: -3.6 + 7.2 * t, y: 7.5 - Math.sin(t * Math.PI) * nahodne(2, 2.6), z: z + Math.sin(t * 3) * 0.3 });
  }
  for (i = 0; i < 8; i++) {
    var a = body[i], c = body[i + 1];
    var dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z;
    b.vetev(G.valec, a.x, a.y, a.z, dx, dy, dz, Math.sqrt(dx * dx + dy * dy + dz * dz), 0.05, 0.05, '#556b2f', 0.15);
    if (i % 2) { // lístky na liáně
      b.pridej(G.koule0, a.x, a.y - 0.1, a.z, 0.22, 0.06, 0.15, otoc(0, Math.random() * 6, 0.4), '#3f8f2f', 0.2);
    }
  }
}

// Jeden úsek džungle se stezkou: z = 0 (blíž) až -12 (dál).
function postavUsek() {
  var G = tvary();
  var b = new Stavebnice();
  var D = DELKA_USEKU;
  var i, z, strana, x, r;

  // zem džungle a stezka
  b.pridej(G.rovina, 0, 0, -D / 2, 64, D, 1, otoc(-Math.PI / 2, 0, 0), '#2f5a22', 0.3);
  for (i = 0; i < 4; i++) { // tmavší skvrny mechu a listí
    for (strana = -1; strana <= 1; strana += 2) {
      b.pridej(G.koule0, strana * nahodne(3, 14), 0, -nahodne(0, D), nahodne(1, 2.5), 0.03, nahodne(1, 2.5), otoc(0, Math.random() * 6, 0), vyber(['#264d1c', '#3a6b26', '#4a5e24']), 0.3);
    }
  }
  // hliněná stezka (rozdělená na menší dlaždice, ať je hlína různě tmavá)
  for (z = 0; z < D; z += 1.5) {
    for (x = -1.5; x <= 1.5; x += 1.5) {
      b.pridej(G.rovina, x * 1.3 / 1.5, 0.02, -z - 0.75, 1.4, 1.5, 1, otoc(-Math.PI / 2, 0, 0), '#7a5636', 0.25);
    }
    // ploché kamínky mezi drahami
    b.pridej(G.koule0, -0.65, 0.03, -z - nahodne(0.2, 1.3), 0.1, 0.035, 0.16, otoc(0, Math.random(), 0), '#a89574', 0.2);
    b.pridej(G.koule0, 0.65, 0.03, -z - nahodne(0.2, 1.3), 0.1, 0.035, 0.16, otoc(0, Math.random(), 0), '#a89574', 0.2);
  }
  for (strana = -1; strana <= 1; strana += 2) {
    // mechem obrostlý kmen podél okraje stezky
    b.pridej(G.valec, strana * 2.2, 0.13, -D / 2, 0.17, D, 0.17, otoc(Math.PI / 2, 0, 0), '#5a3f2a', 0.2);
    for (i = 0; i < 4; i++) {
      b.pridej(G.koule0, strana * 2.2, 0.27, -nahodne(0.5, D - 0.5), 0.2, 0.06, nahodne(0.4, 0.9), null, '#5b8c34', 0.3);
    }
    for (i = 0; i < 3; i++) { kamen(b, strana * nahodne(2.5, 3), -nahodne(0, D), nahodne(0.5, 0.9)); }
    for (i = 0; i < 6; i++) { trava(b, strana * nahodne(2.5, 4), -nahodne(0, D)); }

    // hustý podrost u stezky
    for (i = 0; i < 5; i++) {
      x = strana * nahodne(2.8, 5.5);
      z = -(i + Math.random() * 0.8) * D / 5;
      r = Math.random();
      if (r < 0.3) { kapradi(b, x, z, nahodne(0.9, 1.3)); }
      else if (r < 0.6) { velkeListy(b, x, z, nahodne(0.8, 1.3)); }
      else if (r < 0.85) { ker(b, x, z, nahodne(0.8, 1.2)); }
      else { houby(b, x, z); }
    }
    // stromy blízko stezky (nakloněné nad ní tvoří tunel)
    for (i = 0; i < 2; i++) {
      x = strana * nahodne(4.2, 6.5);
      z = -(i + Math.random() * 0.7) * D / 2;
      if (Math.random() < 0.45) { palma(b, x, z, nahodne(0.9, 1.2)); } else { velkyStrom(b, x, z, nahodne(0.8, 1.05)); }
    }
    // koruny nad okrajem stezky
    b.pridej(G.koule1, strana * nahodne(3.6, 4.6), nahodne(7.5, 9), -nahodne(2, D - 2), nahodne(2, 2.8), nahodne(1, 1.4), nahodne(2.5, 3.5), otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.45);
    // střední a vzdálená řada stromů
    for (i = 0; i < 3; i++) {
      x = strana * nahodne(7, 12);
      z = -(i + Math.random() * 0.8) * D / 3;
      if (Math.random() < 0.35) { palma(b, x, z, nahodne(1, 1.4)); } else { velkyStrom(b, x, z, nahodne(0.95, 1.3)); }
      if (Math.random() < 0.6) { ker(b, x + strana * 1.5, z + 1.5, nahodne(1, 1.6)); }
    }
    for (i = 0; i < 3; i++) {
      velkyStrom(b, strana * nahodne(13, 26), -(i + Math.random() * 0.8) * D / 3, nahodne(1.2, 1.7));
    }
    for (i = 0; i < 3; i++) { velkeListy(b, strana * nahodne(7, 14), -nahodne(0, D), nahodne(1, 1.6)); }
    // visící liány u stezky
    for (i = 0; i < 2; i++) {
      x = strana * nahodne(2.7, 3.6);
      b.vetev(G.valec, x, 9, -nahodne(0, D), 0.03, -1, 0, nahodne(4, 6), 0.035, 0.035, '#4f6b2a', 0.15);
    }
  }
  if (Math.random() < 0.6) { lianaOblouk(b, -nahodne(2, D - 2)); }
  return b.objekt();
}

// Obloha: velká koule s přechodem barev (nahoře modrá, u obzoru barva mlhy).
function postavNebe(barvaObzoru) {
  var g = new T.SphereGeometry(400, 24, 12);
  var nahore = new T.Color('#5fb4e0'), obzor = new T.Color(barvaObzoru), c = new T.Color();
  var a = g.attributes.position.array, barvy = [];
  for (var i = 0; i < a.length; i += 3) {
    var v = Math.max(0, a[i + 1] / 400);
    c.copy(obzor).lerp(nahore, Math.pow(v, 0.6));
    barvy.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(barvy, 3));
  return new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false }));
}

// Motýl: dvě křídla, mávají a poletují podél stezky.
function postavMotyla() {
  var G = tvary();
  var skupina = new T.Group();
  var mat = new T.MeshLambertMaterial({ color: vyber(['#29b6f6', '#ffca28', '#ff7043', '#ec407a', '#ab47bc']) });
  var kridla = [];
  for (var i = -1; i <= 1; i += 2) {
    var pant = new T.Group();
    var k = new T.Mesh(G.koule0, mat);
    k.scale.set(0.09, 0.01, 0.07);
    k.position.x = i * 0.08;
    pant.add(k);
    skupina.add(pant);
    kridla.push({ pant: pant, strana: i });
  }
  return { obj: skupina, kridla: kridla };
}

// ================= HRA =================

AFRAME.registerComponent('dzungle-beh', {
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;

    this.svet = document.querySelector('#svet');
    this.panter = document.querySelector('#panter');
    this.panterTelo = document.querySelector('#panter-telo');
    this.panterNohy = document.querySelectorAll('.panter-noha');
    this.opice = document.querySelector('#opice');
    this.opiceNohy = document.querySelectorAll('.opice-noha');
    this.hud = document.querySelector('#hud');
    this.skore = document.querySelector('#skore');
    this.varovani = document.querySelector('#varovani');
    this.menu = document.querySelector('#menu');
    this.info = document.querySelector('#info');
    this.nebe = document.querySelector('#nebe');
    this.kamera = document.querySelector('#kamera');
    this.ruce = scena.querySelectorAll('[hand-tracking-grab-controls]');

    // Mlha schová místo, kde se objevují nové překážky.
    scena.setAttribute('fog', { type: 'linear', color: BARVA_MLHY, near: 10, far: 46 });
    this.nebeObj = postavNebe(BARVA_MLHY);
    this.nebe.setObject3D('mesh', this.nebeObj);
    // Hráč nechodí klávesami WASD – klávesy mění dráhu a skáčou.
    this.kamera.setAttribute('wasd-controls', 'enabled', false);

    this.vHlava = new THREE.Vector3();
    this.vRuka = new THREE.Vector3();

    this.stav = 'menu';    // menu | hra | konec
    this.cas = 0;
    this.hracX = 0;        // aktuální (plynulá) poloha hráče do stran
    this.draha = 1;        // 0 vlevo, 1 uprostřed, 2 vpravo
    this.vyska = 0;        // výška skoku
    this.skokCas = -1;     // -1 = neskáče
    this.mezera = 4.5;     // jak daleko za hráčem je panter
    this.panterX = 0;
    this.klopyt = 0;       // jak dlouho ještě je panter blízko po nárazu
    this.rychlost = 0;
    this.blikani = 0;
    this.ruceNahore = false;
    this.rekord = 0;
    try { this.rekord = parseInt(localStorage.getItem('dzungle-rekord'), 10) || 0; } catch (e) { }

    this.prekazky = [];
    this.banany = [];
    this.useky = [];
    this.motyli = [];
    this.postavDzungli();
    this.postavPrekazky();
    this.postavBanany();

    this.info.setAttribute('value',
      'Jsi opice a utikas dzungli.\nZa tebou jde cerny panter - ohledni se!\n' +
      'Sbirej banany a uhybej prekazkam.\n\n' +
      'BRYLE: obe ruce doleva / doprava = zmena drahy,\n' +
      'obe ruce nad hlavu = skok (kameny, hadi, kmeny).\n' +
      'PC: A / D nebo sipky, mezernik = skok.\n\n' +
      'Dva narazy rychle po sobe = panter te chyti!' +
      (this.rekord ? '\nRekord: ' + this.rekord : ''));

    // Start: cedule paprskem / klikem, nebo tlačítko na pařezu prstem.
    document.querySelector('#start-cedule').addEventListener('click', function () { self.start(); });
    document.querySelector('#start-tlacitko').addEventListener('dotyk', function () { self.start(); });

    // Klávesnice na PC.
    window.addEventListener('keydown', function (e) {
      var k = e.code;
      if (self.stav === 'menu') {
        if (k === 'Space' || k === 'Enter') { self.start(); }
        return;
      }
      if (self.stav !== 'hra') { return; }
      if (k === 'KeyA' || k === 'ArrowLeft') { self.zmenDrahu(self.draha - 1); }
      if (k === 'KeyD' || k === 'ArrowRight') { self.zmenDrahu(self.draha + 1); }
      if (k === 'KeyW' || k === 'ArrowUp' || k === 'Space') { self.skoc(); }
    });
  },

  // ---------- stavba světa ----------

  // Šest úseků džungle za sebou; co uteče za hráče, přesune se zase dopředu.
  postavDzungli: function () {
    var svet = this.svet.object3D;
    for (var i = 0; i < POCET_USEKU; i++) {
      var obj = postavUsek();
      svet.add(obj);
      this.useky.push({ obj: obj, z: 18 - i * DELKA_USEKU });
    }
    for (i = 0; i < 6; i++) {
      var m = postavMotyla();
      svet.add(m.obj);
      m.z = -i * 9;
      m.x = (i % 2 ? 1 : -1) * nahodne(1.8, 3);
      m.faze = Math.random() * 6;
      this.motyli.push(m);
    }
  },

  novaPrekazka: function (typ, nizka, hloubka) {
    var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
    var o = { el: el, typ: typ, nizka: nizka, hloubka: hloubka, aktivni: false, zasazena: false,
      draha: 1, z: ZACATEK, odhoz: 0, faze: Math.random() * 6 };
    this.prekazky.push(o);
    return o;
  },

  postavPrekazky: function () {
    var G = tvary();
    var i, o, el, b, c;
    // Kámen – nízký, dá se přeskočit.
    for (i = 0; i < 5; i++) {
      o = this.novaPrekazka('kamen', true, 0.35);
      b = new Stavebnice();
      b.pridej(G.koule0, 0, 0.2, 0, 0.42, 0.3, 0.38, otoc(0, Math.random() * 6, 0), '#7a7e82', 0.3, 0.55);
      b.pridej(G.koule0, 0.25, 0.1, 0.12, 0.2, 0.14, 0.18, otoc(0, Math.random() * 6, 0), '#696d70', 0.3, 0.5);
      b.pridej(G.koule0, 0.05, 0.42, 0, 0.3, 0.08, 0.26, otoc(0, Math.random() * 6, 0), '#4f7f3a', 0.3, 0.5); // mech
      o.el.setObject3D('mesh', b.objekt());
    }
    // Had – nízký, vlní se a plazí se do stran.
    for (i = 0; i < 4; i++) {
      o = this.novaPrekazka('had', true, 0.25);
      o.clanky = [];
      for (c = 0; c < 7; c++) {
        el = prvek('a-sphere', { radius: 0.075, position: ((c - 3) * 0.13) + ' 0.075 0', color: c % 2 ? '#fdd835' : '#43a047' }, o.el);
        o.clanky.push(el.object3D);
      }
      var hlava = prvek('a-entity', { position: '0.52 0.1 0' }, o.el);
      prvek('a-sphere', { radius: 0.1, scale: '1.3 0.8 1', color: '#2e7d32' }, hlava);
      prvek('a-sphere', { radius: 0.025, position: '0.07 0.05 0.05', material: 'shader: flat; color: #d50000' }, hlava);
      prvek('a-sphere', { radius: 0.025, position: '0.07 0.05 -0.05', material: 'shader: flat; color: #d50000' }, hlava);
      prvek('a-box', { position: '0.18 0 0', width: 0.1, height: 0.01, depth: 0.02, color: '#ff1744' }, hlava);
      o.hlava = hlava.object3D;
    }
    // Malý strom – vysoký, musí se oběhnout.
    for (i = 0; i < 5; i++) {
      o = this.novaPrekazka('strom', false, 0.3);
      b = new Stavebnice();
      b.pridej(G.kmen, 0, 0.75, 0, 0.13, 1.5, 0.13, null, '#6d4c41', 0.25);
      for (c = 0; c < 3; c++) {
        b.pridej(G.ploutev, Math.cos(c * 2.1) * 0.13, 0.2, -Math.sin(c * 2.1) * 0.13, 0.22, 0.4, 0.05, otoc(0, c * 2.1, 0), '#5d4037', 0.2);
      }
      b.pridej(G.koule1, 0, 1.6, 0, 0.6, 0.45, 0.6, otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.45);
      b.pridej(G.koule1, 0.2, 1.95, 0.1, 0.42, 0.35, 0.42, otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.45);
      b.pridej(G.koule1, -0.25, 1.75, -0.1, 0.4, 0.3, 0.4, otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.45);
      for (c = 0; c < 4; c++) {
        b.pridej(G.koule0, nahodne(-0.45, 0.45), nahodne(1.5, 2), 0.45, 0.06, 0.05, 0.06, null, '#ff7043', 0.1);
      }
      o.el.setObject3D('mesh', b.objekt());
    }
    // Lovec s oštěpem – vysoký, jde hráči naproti a bodá.
    for (i = 0; i < 3; i++) {
      o = this.novaPrekazka('lovec', false, 0.3);
      prvek('a-box', { position: '-0.1 0.35 0', width: 0.12, height: 0.7, depth: 0.12, color: '#3e2723' }, o.el);
      prvek('a-box', { position: '0.1 0.35 0', width: 0.12, height: 0.7, depth: 0.12, color: '#3e2723' }, o.el);
      prvek('a-box', { position: '0 0.95 0', width: 0.4, height: 0.55, depth: 0.25, color: '#6d8b3a' }, o.el);
      prvek('a-sphere', { position: '0 1.38 0', radius: 0.14, color: '#c68642' }, o.el);
      prvek('a-torus', { position: '0 1.43 0', rotation: '90 0 0', radius: 0.14, 'radius-tubular': 0.02, color: '#c62828' }, o.el);
      var ruka = prvek('a-entity', { position: '0.26 1.1 0' }, o.el);
      prvek('a-box', { position: '0 0 0.1', width: 0.08, height: 0.08, depth: 0.3, color: '#c68642' }, ruka);
      prvek('a-cylinder', { position: '0 0 0.3', rotation: '90 0 0', radius: 0.02, height: 1.8, color: '#8d6e63' }, ruka);
      prvek('a-cone', { position: '0 0 1.3', rotation: '90 0 0', 'radius-bottom': 0.05, 'radius-top': 0, height: 0.2, color: '#b0bec5' }, ruka);
      o.ruka = ruka.object3D;
    }
    // Padlý kmen přes celou stezku – nízký, musí se přeskočit.
    for (i = 0; i < 2; i++) {
      o = this.novaPrekazka('kmen', true, 0.3);
      b = new Stavebnice();
      b.pridej(G.valec, 0, 0.24, 0, 0.24, 4.2, 0.24, otoc(0, 0, Math.PI / 2), '#6d4c41', 0.3);
      b.pridej(G.valec, -2.11, 0.24, 0, 0.2, 0.03, 0.2, otoc(0, 0, Math.PI / 2), '#c9a77a', 0.1); // letokruhy
      b.pridej(G.valec, 2.11, 0.24, 0, 0.2, 0.03, 0.2, otoc(0, 0, Math.PI / 2), '#c9a77a', 0.1);
      b.vetev(G.valec, 0.9, 0.4, 0, 0.3, 1, -0.2, 0.5, 0.05, 0.05, '#5d4037');
      b.vetev(G.valec, -1.2, 0.4, 0, -0.2, 1, 0.3, 0.4, 0.04, 0.04, '#5d4037');
      for (c = 0; c < 5; c++) {
        b.pridej(G.koule0, nahodne(-1.8, 1.8), 0.46, 0, nahodne(0.2, 0.4), 0.06, 0.2, null, '#5b8c34', 0.3);
      }
      houby(b, 1.5, 0.25);
      o.el.setObject3D('mesh', b.objekt());
    }
  },

  postavBanany: function () {
    for (var i = 0; i < 30; i++) {
      var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
      prvek('a-torus', { radius: 0.11, 'radius-tubular': 0.03, arc: 120, rotation: '0 0 -60',
        'segments-radial': 6, 'segments-tubular': 12, material: 'color: #ffe135; emissive: #5a4500' }, el);
      this.banany.push({ el: el, aktivni: false, x: 0, y: 0, z: 0 });
    }
  },

  // ---------- průběh hry ----------

  start: function () {
    if (this.stav !== 'menu') { return; }
    this.uklid();
    this.stav = 'hra';
    this.metry = 0;
    this.pocetBananu = 0;
    this.zaklad = 6;          // základní rychlost v m/s, postupně roste
    this.zpomaleni = 1;
    this.draha = 1;
    this.vyska = 0;
    this.skokCas = -1;
    this.klopyt = 0;
    this.mezera = 4.5;
    this.doRady = 12;         // za kolik metrů přijde další řada překážek
    this.casHudu = 0;
    this.casVrceni = 3;
    this.menu.object3D.visible = false;
    this.menu.object3D.position.y = -100; // pryč, aby na menu nemířil paprsek
    this.hud.object3D.visible = true;
    // první překážky hned na začátku, ať se nečeká
    this.spawnRada(-30);
    this.spawnRada(-43);
    zvuk(300, 900, 0.25, 'triangle', 0.15);
  },

  uklid: function () {
    var i;
    for (i = 0; i < this.prekazky.length; i++) { this.schovej(this.prekazky[i]); }
    for (i = 0; i < this.banany.length; i++) { this.schovej(this.banany[i]); }
  },

  schovej: function (o) {
    o.aktivni = false;
    o.el.object3D.visible = false;
  },

  konec: function () {
    this.stav = 'konec';
    this.casKonce = 0;
    this.varovani.object3D.visible = false;
    var metry = Math.floor(this.metry);
    var body = metry + this.pocetBananu * 10;
    var novy = body > this.rekord;
    if (novy) {
      this.rekord = body;
      try { localStorage.setItem('dzungle-rekord', body); } catch (e) { }
    }
    this.info.setAttribute('value',
      'CHYTIL TE PANTER!\n\nBanany: ' + this.pocetBananu + '    Vzdalenost: ' + metry + ' m\n' +
      'Skore: ' + body + (novy ? '   NOVY REKORD!' : '   Rekord: ' + this.rekord) +
      '\n\nZmackni START a utikej znovu.');
    zvuk(500, 60, 1.1, 'sawtooth', 0.25);
  },

  zmenDrahu: function (nova) {
    nova = Math.max(0, Math.min(2, nova));
    if (nova === this.draha) { return; }
    this.draha = nova;
    zvuk(500, 300, 0.08, 'sine', 0.08);
  },

  skoc: function () {
    if (this.stav !== 'hra' || this.skokCas >= 0) { return; }
    this.skokCas = 0;
    zvuk(250, 700, 0.25, 'triangle', 0.12);
  },

  // Ruce: poloha obou dlaní vůči hlavě určuje dráhu, ruce nad hlavou = skok.
  ovladaniRukama: function () {
    if (!veBrylich(this.el.sceneEl)) { return; }
    var kamera = this.kamera.getObject3D('camera');
    if (!kamera) { return; }
    kamera.getWorldPosition(this.vHlava);
    var n = 0, soucetX = 0, nejnizsi = Infinity;
    for (var i = 0; i < this.ruce.length; i++) {
      var ruka = this.ruce[i];
      var ovladani = ruka.components['hand-tracking-controls'];
      if (!ovladani || !ovladani.hasPoses) { continue; }
      var k = ovladani.jointPoses;
      var o = 10 * 16 + 12; // kloub uprostřed dlaně (záprstí prostředníčku)
      this.vRuka.set(k[o], k[o + 1], k[o + 2]);
      ruka.object3D.localToWorld(this.vRuka);
      n++;
      soucetX += this.vRuka.x;
      nejnizsi = Math.min(nejnizsi, this.vRuka.y);
    }
    if (!n) { return; }
    var dx = soucetX / n - this.vHlava.x;
    var prah = n === 2 ? 0.2 : 0.35;
    var nova = dx < -prah ? 0 : (dx > prah ? 2 : 1);
    // Aby dráha neposkakovala na hranici: zpět doprostřed až kus před prahem.
    if (nova === 1 && this.draha !== 1 && Math.abs(dx) > prah - 0.07) { nova = this.draha; }
    this.zmenDrahu(nova);
    var nahore = n === 2 && nejnizsi > this.vHlava.y;
    if (nahore && !this.ruceNahore) { this.skoc(); }
    this.ruceNahore = nahore;
  },

  // Nová řada překážek daleko vpředu (v mlze).
  spawnRada: function (z) {
    var i;
    if (Math.random() < 0.12) {
      this.aktivuj('kmen', null, z);
      this.bananovyOblouk(Math.floor(Math.random() * 3), z);
      return;
    }
    var drahy = [0, 1, 2].sort(function () { return Math.random() - 0.5; });
    var pocet = Math.random() < 0.5 ? 1 : 2;
    var nizka = -1;
    for (i = 0; i < pocet; i++) {
      var r = Math.random();
      var typ = r < 0.28 ? 'kamen' : (r < 0.5 ? 'had' : (r < 0.8 ? 'strom' : 'lovec'));
      if (this.aktivuj(typ, drahy[i], z) && (typ === 'kamen' || typ === 'had')) { nizka = drahy[i]; }
    }
    if (nizka >= 0 && Math.random() < 0.5) {
      this.bananovyOblouk(nizka, z);
    } else if (Math.random() < 0.75) {
      var volna = drahy[pocet];
      for (i = 0; i < 5; i++) { this.pridejBanan(DRAHY[volna], 0.55, z + 3 - i * 1.5); }
    }
  },

  bananovyOblouk: function (draha, z) {
    for (var i = -2; i <= 2; i++) {
      this.pridejBanan(DRAHY[draha], 0.55 + 0.75 * (1 - (i * i) / 6), z + i * 1.2);
    }
  },

  aktivuj: function (typ, draha, z) {
    for (var i = 0; i < this.prekazky.length; i++) {
      var o = this.prekazky[i];
      if (o.aktivni || o.typ !== typ) { continue; }
      o.aktivni = true;
      o.zasazena = false;
      o.odhoz = 0;
      o.draha = draha;
      o.z = z;
      o.el.object3D.rotation.set(0, 0, 0);
      o.el.object3D.visible = true;
      return o;
    }
    return null;
  },

  pridejBanan: function (x, y, z) {
    for (var i = 0; i < this.banany.length; i++) {
      var b = this.banany[i];
      if (b.aktivni) { continue; }
      b.aktivni = true;
      b.x = x; b.y = y; b.z = z;
      b.el.object3D.visible = true;
      return;
    }
  },

  // Posune všechno ve světě o dz směrem k hráči a recykluje to, co je za ním.
  posunSvet: function (dz, dt) {
    var i, d, o, p;
    for (i = 0; i < this.useky.length; i++) {
      var u = this.useky[i];
      u.z += dz;
      if (u.z - DELKA_USEKU > KONEC + 8) { u.z -= POCET_USEKU * DELKA_USEKU; }
      u.obj.position.z = u.z;
    }
    for (i = 0; i < this.motyli.length; i++) {
      var m = this.motyli[i];
      m.z += dz * 0.85;
      if (m.z > KONEC) { m.z = ZACATEK + nahodne(0, 10); m.x = (Math.random() < 0.5 ? -1 : 1) * nahodne(1.8, 3.2); }
      m.obj.position.set(m.x + Math.sin(this.cas * 1.3 + m.faze) * 0.5, 1.6 + Math.sin(this.cas * 2.1 + m.faze) * 0.4, m.z);
      m.obj.rotation.y = Math.sin(this.cas * 0.7 + m.faze);
      for (var k = 0; k < 2; k++) { m.kridla[k].pant.rotation.z = m.kridla[k].strana * Math.sin(this.cas * 18 + m.faze) * 0.9; }
    }
    for (i = 0; i < this.prekazky.length; i++) {
      o = this.prekazky[i];
      if (!o.aktivni) { continue; }
      o.z += dz;
      if (o.typ === 'lovec' && !o.zasazena && this.stav === 'hra') { o.z += 1.5 * dt; } // lovec jde naproti
      if (o.z > KONEC) { this.schovej(o); continue; }
      var x = o.draha === null ? 0 : DRAHY[o.draha];
      if (o.typ === 'had') { x += Math.sin(this.cas * 2 + o.faze) * 0.15; }
      p = o.el.object3D;
      if (o.zasazena) {
        o.odhoz += dt;
        p.rotation.x = -o.odhoz * 6;
        p.position.set(x + o.odhoz * 2, Math.max(0, 2.5 * o.odhoz - 4 * o.odhoz * o.odhoz), o.z - o.odhoz * 3);
      } else {
        p.position.set(x, 0, o.z);
      }
    }
    for (i = 0; i < this.banany.length; i++) {
      var b = this.banany[i];
      if (!b.aktivni) { continue; }
      b.z += dz;
      if (b.z > KONEC) { this.schovej(b); continue; }
      b.el.object3D.position.set(b.x, b.y + Math.sin(this.cas * 3 + b.z) * 0.04, b.z);
      b.el.object3D.rotation.y = this.cas * 3 + b.z;
    }
  },

  kolize: function () {
    var i;
    var teloY = 0.6 + this.vyska; // střed těla opice
    for (i = 0; i < this.prekazky.length; i++) {
      var o = this.prekazky[i];
      if (!o.aktivni || o.zasazena) { continue; }
      if (Math.abs(o.z) > o.hloubka + 0.25) { continue; }
      var x = o.draha === null ? this.hracX : DRAHY[o.draha];
      if (Math.abs(x - this.hracX) > 0.7) { continue; }
      if (o.nizka && this.vyska > 0.35) { continue; } // přeskočil
      this.naraz(o);
      if (this.stav !== 'hra') { return; }
    }
    for (i = 0; i < this.banany.length; i++) {
      var b = this.banany[i];
      if (!b.aktivni) { continue; }
      if (Math.abs(b.z) < 0.5 && Math.abs(b.x - this.hracX) < 0.55 && Math.abs(b.y - teloY) < 0.75) {
        this.schovej(b);
        this.pocetBananu++;
        zvuk(900, 1800, 0.12, 'square', 0.06);
      }
    }
  },

  naraz: function (o) {
    o.zasazena = true;
    this.blikani = 0.3;
    this.nebeObj.material.color.set('#ff9a8a');
    this.el.sceneEl.setAttribute('fog', 'color', '#c9776b');
    if (this.klopyt > 0) {   // druhý náraz, panter je blízko -> chytil tě
      this.konec();
      return;
    }
    this.klopyt = 6;
    this.zpomaleni = 0.55;
    this.varovani.object3D.visible = true;
    zvuk(180, 50, 0.35, 'sawtooth', 0.25);
    zvuk(120, 60, 0.9, 'sawtooth', 0.12); // zavrčení panteru
  },

  // ---------- smyčka ----------

  tick: function (t, dtMs) {
    var dt = Math.min(dtMs || 16, 50) / 1000;
    this.cas += dt;

    if (this.stav === 'hra') {
      this.krokHry(dt);
    } else if (this.stav === 'konec') {
      this.krokKonce(dt);
    } else {
      this.rychlost = 1.5;
      this.posunSvet(1.5 * dt, dt);
      this.hracX += (0 - this.hracX) * Math.min(1, dt * 4);
      this.mezera += (4.5 - this.mezera) * Math.min(1, dt * 2);
    }

    // Červené bliknutí po nárazu.
    if (this.blikani > 0) {
      this.blikani -= dt;
      if (this.blikani <= 0) {
        this.nebeObj.material.color.set('#ffffff');
        this.el.sceneEl.setAttribute('fog', 'color', BARVA_MLHY);
      }
    }

    // Svět posunutý podle polohy hráče do strany a výšky skoku.
    this.svet.object3D.position.set(-this.hracX, -this.vyska, 0);
    this.animuj(dt);
  },

  krokHry: function (dt) {
    this.ovladaniRukama();
    this.zaklad = Math.min(16, this.zaklad + 0.12 * dt);
    this.zpomaleni = Math.min(1, this.zpomaleni + dt * 0.35);
    var v = this.zaklad * this.zpomaleni;
    this.rychlost = v;
    var dz = v * dt;
    this.metry += dz;

    // plynulý přesun mezi drahami
    this.hracX += (DRAHY[this.draha] - this.hracX) * Math.min(1, dt * 12);

    // skok (parabola, 0,75 s, výška 1 m)
    if (this.skokCas >= 0) {
      this.skokCas += dt;
      var p = this.skokCas / 0.75;
      if (p >= 1) { this.skokCas = -1; this.vyska = 0; } else { this.vyska = 4 * p * (1 - p); }
    }

    // nové překážky – s rychlostí jsou řady dál od sebe, ale přijdou dřív
    this.doRady -= dz;
    if (this.doRady <= 0) {
      this.spawnRada(ZACATEK);
      this.doRady = 10 + v * 0.4;
    }

    this.posunSvet(dz, dt);
    this.kolize();
    if (this.stav !== 'hra') { return; }

    // panter: po nárazu se přiblíží, pak zase zaostane
    if (this.klopyt > 0) {
      this.klopyt -= dt;
      if (this.klopyt <= 0) { this.varovani.object3D.visible = false; }
    }
    var cilMezera = this.klopyt > 0 ? 1.7 : 4.5;
    this.mezera += (cilMezera - this.mezera) * Math.min(1, dt * 1.5);
    this.casVrceni -= dt;
    if (this.casVrceni <= 0) {
      zvuk(110, 55, 0.7, 'sawtooth', this.klopyt > 0 ? 0.12 : 0.04);
      this.casVrceni = this.klopyt > 0 ? 1.5 : nahodne(4, 8);
    }

    // skóre na tabuli (ne každý snímek – šetří výkon)
    this.casHudu -= dt;
    if (this.casHudu <= 0) {
      this.casHudu = 0.15;
      this.skore.setAttribute('value', 'BANANY ' + this.pocetBananu + '   |   ' + Math.floor(this.metry) + ' m');
    }
  },

  // Panter skočí na opici, pak se ukáže menu s výsledkem.
  krokKonce: function (dt) {
    this.casKonce += dt;
    this.rychlost = 0;
    var p = Math.min(1, this.casKonce / 0.5);
    this.mezera += (0.5 - this.mezera) * p;
    this.panterSkok = Math.sin(p * Math.PI) * 0.7;
    if (this.casKonce > 1.6) {
      this.panterSkok = 0;
      this.vyska = 0;
      this.skokCas = -1;
      this.uklid();
      this.stav = 'menu';
      this.hud.object3D.visible = false;
      this.menu.object3D.position.y = 0;
      this.menu.object3D.visible = true;
    }
  },

  animuj: function (dt) {
    var t = this.cas;
    var i;
    var beh = this.rychlost > 0.1;
    var frekvence = 4 + this.rychlost * 0.9;

    // panter – sleduje dráhu hráče se zpožděním, běží nohama
    this.panterX += (this.hracX - this.panterX) * Math.min(1, dt * 2.5);
    this.panter.object3D.position.set(this.panterX, this.panterSkok || 0, this.mezera);
    for (i = 0; i < this.panterNohy.length; i++) {
      var faze = (i < 2 ? 0 : Math.PI) + (i % 2) * 0.5;
      this.panterNohy[i].object3D.rotation.x = beh ? Math.sin(t * frekvence + faze) * 0.7 : 0;
    }
    this.panterTelo.object3D.position.y = beh ? Math.abs(Math.sin(t * frekvence)) * 0.06 : 0;

    // tělo opice – drží se pod hlavou hráče, nohy běží (při skoku skrčené)
    var kamera = this.kamera.getObject3D('camera');
    if (kamera) {
      kamera.getWorldPosition(this.vHlava);
      this.opice.object3D.position.set(this.vHlava.x, 0, this.vHlava.z + 0.08);
    }
    for (i = 0; i < this.opiceNohy.length; i++) {
      var noha = this.opiceNohy[i].object3D;
      if (this.vyska > 0.05) { noha.rotation.x = -1.1; } else {
        noha.rotation.x = beh ? Math.sin(t * frekvence + i * Math.PI) * 0.8 : 0;
      }
    }

    // hadi se vlní, lovci bodají oštěpem
    for (i = 0; i < this.prekazky.length; i++) {
      var o = this.prekazky[i];
      if (!o.aktivni) { continue; }
      if (o.typ === 'had') {
        for (var c = 0; c < o.clanky.length; c++) {
          o.clanky[c].position.set((c - 3) * 0.13, 0.075, Math.sin(t * 7 + c * 0.9 + o.faze) * 0.09);
        }
        o.hlava.position.set(0.52, 0.1, Math.sin(t * 7 + 7 * 0.9 + o.faze) * 0.09);
      } else if (o.typ === 'lovec') {
        o.ruka.position.set(0.26, 1.1, Math.max(0, Math.sin(t * 5 + o.faze)) * 0.35);
      }
    }
  }
});
