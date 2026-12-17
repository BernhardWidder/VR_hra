/*
 * DŽUNGLE ÚTĚK – nekonečný běh opice džunglí.
 * Hráč (opice) stojí, svět ubíhá k němu. Opice mění dráhu (3 dráhy), skáče přes nízké
 * překážky a sbírá banány. Za ní běží černý panter: po nárazu se přiblíží,
 * druhý náraz brzy po prvním = panter opici chytí.
 *
 * Vysoké ploché keře: dá se na ně vyskočit (nebo vyběhnout po nájezdu) a běžet o patro výš.
 * Náraz čelem do keře = konec.
 *
 * Malé jeskyně: pod nízký skalní převis se musí podklouznout (skluz).
 *
 * Ovládání v brýlích: mávnutí oběma rukama doprava = dráha vpravo, oběma rukama doleva = vlevo,
 * obě ruce nad hlavu = skok, obě ruce prudce dolů = skluz.
 * Na PC: A / D nebo šipky = dráhy, W / šipka nahoru / mezerník = skok, S / šipka dolů = skluz.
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
function zvuk(od, do_, delka, typ, hlasitost, zpozdeni) {
  try {
    if (!zvukovyKontext) { zvukovyKontext = new (window.AudioContext || window.webkitAudioContext)(); }
    var c = zvukovyKontext;
    if (c.state === 'suspended') { c.resume(); }
    var o = c.createOscillator();
    var g = c.createGain();
    var t = c.currentTime + (zpozdeni || 0);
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
    kvadr: new T.BoxGeometry(1, 1, 1),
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
  for (strana = -1; strana <= 1; strana += 2) {
    if (!DETAIL.kapradi) { for (i = 0; i < 6; i++) { trava(b, strana * nahodne(2.5, 4), -nahodne(0, D)); } }

    // hustý podrost u stezky
    for (i = 0; i < 5; i++) {
      x = strana * nahodne(4.5, 6.5);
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
    // rostliny a stromy z free modelů (pokud se načetly)
    for (i = 0; i < 2; i++) {
      b.pridejModel(Math.random() < 0.5 ? 'ker' : 'kerTmavy', strana * nahodne(3, 6), 0, -nahodne(0, D), nahodne(0.7, 1.3), nahodne(0.7, 1.2), nahodne(0.7, 1.3), Math.random() * 6, nahodne(0.85, 1.1));
    }
    b.pridejModel('bananovnik', strana * nahodne(3.3, 7), 0, -nahodne(0, D), 0.8, nahodne(0.7, 1), 0.8, Math.random() * 6);
    x = strana * nahodne(7.5, 13);
    r = Math.random();
    b.pridejModel(r < 0.4 ? 'tropicky' : (r < 0.7 ? 'cekropie' : 'palma'), x, 0, -nahodne(0, D), nahodne(0.85, 1.15), nahodne(0.85, 1.2), nahodne(0.85, 1.15), Math.random() * 6, nahodne(0.8, 1));
    b.pridejModel(Math.random() < 0.5 ? 'tropicky' : 'cekropie', strana * nahodne(14, 24), 0, -nahodne(0, D), 1.2, nahodne(1.1, 1.5), 1.2, Math.random() * 6, 0.85);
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

// ================= MODELY Z INTERNETU (složka modely/) =================
// Free modely s licencí CC0 (volné dílo):
//   bush_green, bush_dark, banana_plant, tropical_tree, palm_tree, cecropia_tree – Kayque Rotondo,
//     „Nature & Countryside Low Poly 3D Models“ (github.com/kayquer/nature-countryside-low-poly-3d-models)
//   bridgeRamp – Kenney, „Platformer Kit“ (www.kenney.nl)
// Modely se po načtení „rozpustí“ do úseků džungle (žádná další vykreslení navíc).

var MODELY = {
  ker: 'modely/bush_green.glb',
  kerTmavy: 'modely/bush_dark.glb',
  bananovnik: 'modely/banana_plant.glb',
  tropicky: 'modely/tropical_tree.glb',
  palma: 'modely/palm_tree.glb',
  cekropie: 'modely/cecropia_tree.glb',
  rampa: 'modely/bridgeRamp.glb'
};
var NACTENE = {};   // název -> části modelu připravené ke slití

// Modely Poly Haven mají vlastní UV, textury a normálové mapy.
// Na rozdíl od vzdálených stromů je nesléváme do barevných trojúhelníků.
var DETAILY = ['balvan', 'kamen', 'kapradi', 'parez', 'banan', 'kmen'];
var DETAIL = {};
var dlazba;

function nactiDlazbu() {
  var loader = new T.TextureLoader();
  function mapa(soubor) {
    var tex = loader.load('modely/' + soubor);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(2, 6);
    tex.anisotropy = 4;
    return tex;
  }
  var barva = mapa('dlazba.jpg');
  barva.colorSpace = T.SRGBColorSpace;
  dlazba = new T.MeshStandardMaterial({ map: barva, normalMap: mapa('dlazba-n.jpg'), roughness: 0.9 });
}

// Všechny nové GLB mají střed v počátku a rozměry 1 × 1 × 1.
// Každá sada opakovaných kamenů nebo rostlin stojí jedno vykreslení.
function rozmisti(rodic, nazev, polohy) {
  var vzor = DETAIL[nazev];
  if (!vzor) { return; }
  var sada = new T.InstancedMesh(vzor.geometry, vzor.material, polohy.length);
  var bod = new T.Object3D();
  polohy.forEach(function (p, i) {
    bod.position.set(p[0], p[1], p[2]);
    bod.scale.set(p[3], p[4], p[5]);
    bod.rotation.y = p[6] || 0;
    bod.updateMatrix();
    sada.setMatrixAt(i, bod.matrix);
  });
  rodic.add(sada);
}

function ozdobStezku(obj) {
  var cesta = new T.Mesh(new T.PlaneGeometry(4, DELKA_USEKU), dlazba);
  cesta.rotation.x = -Math.PI / 2;
  cesta.position.set(0, 0.021, -DELKA_USEKU / 2);
  obj.add(cesta);
  // Dvojice přerušovaných značek zachovává čitelnost tří drah na kameni.
  var znacky = new T.InstancedMesh(new T.PlaneGeometry(0.048, 0.38),
    new T.MeshBasicMaterial({ color: '#ffc953', transparent: true, opacity: 0.65 }), 16);
  for (var k = 0; k < 16; k++) {
    znacky.setMatrixAt(k, new T.Matrix4().makeRotationX(-Math.PI / 2)
      .setPosition(k % 2 ? 0.65 : -0.65, 0.026, -0.75 - 1.5 * Math.floor(k / 2)));
  }
  obj.add(znacky);
  var skaly = [], listy = [], bloky = [];
  for (var s = -1; s <= 1; s += 2) {
    for (var i = 0; i < 6; i++) {
      bloky.push([s * 2.24, 0.08, -1 - 2 * i, 0.62, 0.52, 2.18, i % 2 * Math.PI]);
      if (i % 2 === 0) { listy.push([s * 2.92, 0.49, -2 * i - 1, 2.2, 1.21, 2.2, nahodne(0, 6)]); }
    }
    for (i = 0; i < 3; i++) {
      var h = nahodne(1.3, 3.6);
      skaly.push([s * 3.95, h * 0.34, -4 * i - 2, 2.6, h, 2.7, nahodne(0, 6)]);
    }
  }
  rozmisti(obj, 'kamen', bloky);
  rozmisti(obj, 'balvan', skaly);
  rozmisti(obj, 'kapradi', listy);
}

function skalniBrana(sirka) {
  var g = new T.Group(), p = sirka / 2, v = VYSKA_JESKYNE;
  var sloupy = [], rostliny = [];
  for (var s = -1; s <= 1; s += 2) {
    sloupy.push([s * (p + 0.14), v / 2, 0, 0.46, v + 0.46, 1.6, s * 0.08]);
    rostliny.push([s * p, v + 0.75, 0, 1.1, 0.63, 1.2, s * 0.7]);
  }
  rozmisti(g, 'balvan', sloupy);
  rozmisti(g, 'kamen', [[0, v + 0.48, 0, sirka + 1, 0.96, 1.8]]);
  rozmisti(g, 'kapradi', rostliny);
  return g;
}

function modelBananu(el, zlaty) {
  var plod = DETAIL.banan.clone();
  var s = zlaty ? 1.5 : 1;
  plod.scale.set(0.19 * s, 0.08 * s, 0.35 * s);
  plod.rotation.set(Math.PI / 2, 0, 0.55);
  if (zlaty) {
    plod.material = plod.material.clone();
    plod.material.emissive.set('#ff9c00');
  }
  el.setObject3D('mesh', plod);
}

function nactiModely(hotovo) {
  nactiDlazbu();
  tvary();
  var nazvy = Object.keys(MODELY).concat(DETAILY);
  var zbyva = nazvy.length;
  var loader = new THREE.GLTFLoader();
  function dalsi() { zbyva--; if (zbyva === 0) { hotovo(); } }
  nazvy.forEach(function (nazev) {
    var cesta = MODELY[nazev] || 'modely/' + nazev + '.glb';
    loader.load(cesta, function (gltf) {
      if (MODELY[nazev]) {
        NACTENE[nazev] = pripravModel(gltf.scene);
      } else {
        DETAIL[nazev] = gltf.scene.children[0];
        if (nazev === 'banan') { DETAIL.banan.material.emissive.set('#725200'); }
        if (nazev === 'kapradi') { DETAIL.kapradi.material.color.set('#aaff88'); }
      }
      dalsi();
    }, undefined, function () {
      console.warn('Model se nenačetl: ' + cesta + ' (spusť hru přes webový server)');
      dalsi();
    });
  });
}

// Z modelu vytáhne trojúhelníky (poloha, normála, barva) a posune ho tak,
// aby stál na zemi a měl střed v ose.
function pripravModel(scena) {
  scena.updateMatrixWorld(true);
  var casti = [];
  var box = new T.Box3().setFromObject(scena);
  var stred = box.getCenter(new T.Vector3());
  scena.traverse(function (o) {
    if (!o.isMesh) { return; }
    var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) { g.computeVertexNormals(); }
    var pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
    var mc = (o.material && o.material.color) ? o.material.color : new T.Color(1, 1, 1);
    var n = pos.count;
    var p = new Float32Array(n * 3), nn = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      p[i * 3] = pos.getX(i) - stred.x;
      p[i * 3 + 1] = pos.getY(i) - box.min.y;
      p[i * 3 + 2] = pos.getZ(i) - stred.z;
      nn[i * 3] = nor.getX(i); nn[i * 3 + 1] = nor.getY(i); nn[i * 3 + 2] = nor.getZ(i);
      c[i * 3] = (col ? col.getX(i) : 1) * mc.r;
      c[i * 3 + 1] = (col ? col.getY(i) : 1) * mc.g;
      c[i * 3 + 2] = (col ? col.getZ(i) : 1) * mc.b;
    }
    casti.push({ p: p, n: nn, c: c });
    g.dispose();
  });
  return casti;
}

// Vloží načtený model do stavebnice: poloha, měřítko (sx, sy, sz) a otočení kolem svislé osy.
Stavebnice.prototype.pridejModel = function (nazev, x, y, z, sx, sy, sz, rotY, odstin) {
  var casti = NACTENE[nazev];
  if (!casti) { return false; }
  var cs = Math.cos(rotY || 0), sn = Math.sin(rotY || 0);
  var k = odstin || 1;
  for (var j = 0; j < casti.length; j++) {
    var cast = casti[j];
    for (var i = 0; i < cast.p.length; i += 3) {
      var px = cast.p[i] * sx, py = cast.p[i + 1] * sy, pz = cast.p[i + 2] * sz;
      this.p.push(x + px * cs + pz * sn, y + py, z - px * sn + pz * cs);
      var nx = cast.n[i], nz = cast.n[i + 2];
      this.n.push(nx * cs + nz * sn, cast.n[i + 1], -nx * sn + nz * cs);
      this.c.push(cast.c[i] * k, cast.c[i + 1] * k, cast.c[i + 2] * k);
    }
  }
  return true;
};

// ================= VYSOKÝ PLOCHÝ KEŘ (dá se po něm běhat) =================
var VYSKA_KERE = 1.1;   // jak vysoko je hráč na keři (m)
var DELKA_RAMPY = 3;    // délka nájezdu před keřem

// Keř začíná na z = 0 (přední stěna) a táhne se dozadu do z = -delka. Nájezd je v z = 0 až +3.
function postavVysokyKer(delka, rampa) {
  var G = tvary();
  var b = new Stavebnice();
  var H = VYSKA_KERE, S = 1.15;
  var z, i;
  b.pridej(G.kvadr, 0, H / 2, -delka / 2, S, H, delka, null, '#2c6327', 0.3);
  // zastřižený vršek z dlaždic různě zelených lístků
  for (z = 0; z < delka; z += 0.55) {
    b.pridej(G.rovina, 0, H + 0.004, -z - 0.275, S, 0.55, 1, otoc(-Math.PI / 2, 0, 0), vyber(['#3f8a35', '#4a9a3a', '#377d2f']), 0.25);
  }
  // listy vystupující z boků a z čela
  for (z = 0.3; z < delka; z += 0.5) {
    for (var s = -1; s <= 1; s += 2) {
      b.pridej(G.koule1, s * S / 2, nahodne(0.2, H - 0.15), -z, 0.1, nahodne(0.18, 0.3), nahodne(0.22, 0.35), otoc(0, Math.random() * 6, 0), vyber(ZELENE), 0.3, 0.4);
    }
    if (Math.random() < 0.3) { // květy
      b.pridej(G.koule0, (Math.random() < 0.5 ? -1 : 1) * (S / 2 + 0.04), nahodne(0.3, H - 0.1), -z, 0.05, 0.05, 0.05, null, vyber(KVETY), 0.1);
    }
  }
  for (i = 0; i < 4; i++) {
    b.pridej(G.koule1, nahodne(-0.45, 0.45), nahodne(0.2, H - 0.2), 0.02, 0.25, 0.22, 0.08, null, vyber(ZELENE), 0.3, 0.4);
  }
  // keře (model z internetu) u paty po obou stranách
  for (z = 0.8; z < delka - 0.5; z += 2.2) {
    var strana = Math.random() < 0.5 ? -1 : 1;
    if (!b.pridejModel(Math.random() < 0.5 ? 'ker' : 'kerTmavy', strana * 0.62, 0, -z, 0.5, 0.55, 0.5, Math.random() * 6)) {
      b.pridej(G.koule1, strana * 0.62, 0.3, -z, 0.45, 0.35, 0.45, null, vyber(ZELENE), 0.3, 0.4);
    }
  }
  if (rampa) {
    // dřevěný nájezd (model z internetu), náhradou šikmé prkno
    if (!b.pridejModel('rampa', 0, 0, DELKA_RAMPY / 2, S, H / 0.47, DELKA_RAMPY / 0.88, Math.PI)) {
      b.pridej(G.kvadr, 0, H / 2 - 0.05, DELKA_RAMPY / 2, S, 0.1, Math.sqrt(DELKA_RAMPY * DELKA_RAMPY + H * H), otoc(Math.atan2(H, DELKA_RAMPY), 0, 0), '#8d6e4f', 0.2);
    }
  }
  return b.objekt();
}

// ================= JESKYNĚ =================
// Skalní brána: štíhlé pilíře po stranách a strop ve výšce ~1,1 m – velký otvor, ve skluzu
// se pod ním hlava v pohodě vejde (ve skluzu jsou oči ~0,55 m nad zemí). Krápníky jen u krajů,
// tmavý strop zevnitř, mech a svítící houbičky ukazují vchod.
var VYSKA_JESKYNE = 1.1;   // spodek stropu (m)
function postavJeskyni(sirka) {
  if (DETAIL.kamen && DETAIL.balvan) { return skalniBrana(sirka); }
  var G = tvary();
  var b = new Stavebnice();
  var SKALA = ['#6d6a63', '#5f5c56', '#7a766c'];
  var p = sirka / 2;
  var V = VYSKA_JESKYNE;
  var i, x, s;
  for (s = -1; s <= 1; s += 2) {   // štíhlé pilíře – vnitřní hrana je až na kraji dráhy
    b.pridej(G.koule0, s * (p + 0.14), 0.45, 0, 0.2, 0.55, 0.75, otoc(0, nahodne(-0.15, 0.15), 0), vyber(SKALA), 0.3, 0.4);
    b.pridej(G.koule0, s * (p + 0.16), 1.15, 0, 0.22, 0.5, 0.8, otoc(0, nahodne(-0.15, 0.15), 0), vyber(SKALA), 0.3, 0.4);
    b.pridej(G.koule0, s * (p + 0.3), 0.25, 0.3, 0.25, 0.25, 0.3, null, vyber(SKALA), 0.3, 0.5); // balvany u paty
  }
  // klenba stropu z balvanů – spodek přesně ve výšce V
  for (x = -p - 0.1; x <= p + 0.11; x += 0.6) {
    b.pridej(G.koule1, x, V + 0.42, nahodne(-0.08, 0.08), 0.5, 0.42, 0.9, otoc(0, Math.random() * 6, 0), vyber(SKALA), 0.3, 0.35);
  }
  b.pridej(G.kvadr, 0, V + 0.03, 0, sirka + 0.2, 0.06, 1.5, null, '#2b2925', 0.15);   // tmavý strop zevnitř
  b.pridej(G.koule1, 0, V + 0.85, 0, p + 0.45, 0.28, 0.9, null, '#4f7f3a', 0.3, 0.5);   // mech a tráva navrchu
  for (i = 0; i < Math.round(sirka * 3); i++) {   // kapradí na střeše
    b.vetev(G.list, nahodne(-p, p), V + 1, nahodne(-0.5, 0.5), nahodne(-1, 1), 1.2, nahodne(-1, 1), nahodne(0.3, 0.5), 0.08, 0.02, vyber(ZELENE), 0.25);
  }
  // krátké krápníky jen u krajů, aby nebyly v cestě hlavě
  for (i = 0; i < Math.round(sirka * 2); i++) {
    s = Math.random() < 0.5 ? -1 : 1;
    x = s * nahodne(p - 0.28, p - 0.05);
    b.pridej(G.kuzel, x, V - 0.06, nahodne(-0.6, 0.6), nahodne(0.03, 0.05), nahodne(0.1, 0.18), nahodne(0.03, 0.05), otoc(Math.PI, 0, 0), vyber(SKALA), 0.2);
  }
  // liány visící po stranách vchodu
  for (s = -1; s <= 1; s += 2) {
    for (i = 0; i < 2; i++) {
      b.vetev(G.valec, s * (p - 0.05 - i * 0.12), V + 0.05, -0.75, s * 0.05, -1, 0, nahodne(0.35, 0.6), 0.012, 0.012, '#3e6b2a', 0.2);
    }
  }
  // svítící houbičky u paty pilířů a na hraně stropu (ukazují otvor)
  for (s = -1; s <= 1; s += 2) {
    for (i = 0; i < 3; i++) {
      b.pridej(G.koule0, s * (p - 0.05), 0.05, -0.6 + i * 0.6, 0.06, 0.04, 0.06, null, '#b2ff59', 0.1);
    }
  }
  for (x = -p + 0.2; x <= p - 0.2 + 0.01; x += 0.35) {
    b.pridej(G.koule0, x, V + 0.08, -0.76, 0.035, 0.025, 0.035, null, '#b2ff59', 0.1);
  }
  return b.objekt();
}

// ================= PANTER =================
var VELIKOST_PANTERA = 1.8;   // obří panter (1 = skutečná velikost)
var MEZERA_DALEKO = 6.5;      // normálně běží takhle daleko za hráčem (m)
var MEZERA_BLIZKO = 3.3;      // po nárazu je takhle blízko – hlava kousek za hráčem
var MEZERA_VYPAD = 2.15;      // při výpadu má tlamu těsně u obličeje
// Černý panter z mnoha dílů: svalnaté tělo, hlava s otevírací tlamou a tesáky,
// svítící oči, nohy ze dvou článků (cval) a dlouhý ocas.
function postavPantera() {
  var G = tvary();
  var SRST = '#15151b', SRST2 = '#1d1d26', ZUBY = '#f1ece0', TLAMA = '#6e0b12';
  var koren = new T.Group();
  function dil(rodic, x, y, z) { var g = new T.Group(); g.position.set(x, y, z); rodic.add(g); return g; }
  function mesh(rodic, stavba) { var m = stavba(new Stavebnice()).objekt(); rodic.add(m); return m; }

  // trup
  var trup = dil(koren, 0, 0.62, 0);
  mesh(trup, function (b) {
    b.pridej(G.koule1, 0, 0.04, -0.36, 0.23, 0.29, 0.36, null, SRST, 0.22, 0.12);   // hrudník
    b.pridej(G.koule1, 0, 0.02, 0.04, 0.14, 0.17, 0.38, null, SRST2, 0.22, 0.1);    // vyhublý pas
    for (var z = 0; z < 4; z++) {   // vystouplá žebra – panter je hladový
      b.pridej(G.koule0, -0.16 + z * 0.012, 0.02, -0.2 + z * 0.09, 0.05, 0.17, 0.025, otoc(0, 0, 0.15), '#262631', 0.15);
      b.pridej(G.koule0, 0.16 - z * 0.012, 0.02, -0.2 + z * 0.09, 0.05, 0.17, 0.025, otoc(0, 0, -0.15), '#262631', 0.15);
    }
    b.pridej(G.koule1, 0, 0.03, 0.4, 0.2, 0.24, 0.27, null, SRST, 0.22, 0.12);     // boky
    b.pridej(G.koule1, -0.12, 0.2, -0.42, 0.09, 0.08, 0.14, null, SRST2, 0.2, 0.1); // lopatky
    b.pridej(G.koule1, 0.12, 0.2, -0.42, 0.09, 0.08, 0.14, null, SRST2, 0.2, 0.1);
    b.pridej(G.koule1, 0, 0.21, 0.0, 0.06, 0.05, 0.5, null, SRST2, 0.2, 0.1);      // páteř
    return b;
  });

  // hlava na krku
  var hlava = dil(trup, 0, 0.14, -0.62);
  mesh(hlava, function (b) {
    b.vetev(G.koule1, 0, -0.12, 0.2, 0, 0.35, -1, 0.34, 0.13, 0.14, SRST);           // krk
    b.pridej(G.koule1, 0, 0.04, -0.1, 0.16, 0.14, 0.18, null, SRST, 0.2, 0.15);       // lebka
    b.pridej(G.koule1, 0, -0.02, -0.28, 0.085, 0.065, 0.12, null, SRST2, 0.2, 0.1);   // čenich
    b.pridej(G.koule0, 0, 0.015, -0.395, 0.035, 0.022, 0.02, null, '#050505', 0.1);  // nos
    b.pridej(G.koule0, -0.065, 0.085, -0.21, 0.075, 0.022, 0.05, otoc(0, 0, 0.45), '#0c0c10', 0.1); // zamračené čelo
    b.pridej(G.koule0, 0.065, 0.085, -0.21, 0.075, 0.022, 0.05, otoc(0, 0, -0.45), '#0c0c10', 0.1);
    b.vetev(G.ploutev, -0.09, 0.12, -0.02, -0.4, 1, 0.6, 0.1, 0.06, 0.025, SRST);      // uši sklopené dozadu
    b.vetev(G.ploutev, 0.09, 0.12, -0.02, 0.4, 1, 0.6, 0.1, 0.06, 0.025, SRST);
    b.pridej(G.koule0, 0, -0.075, -0.26, 0.065, 0.025, 0.1, null, TLAMA, 0.15);     // patro
    b.pridej(G.kuzel, -0.038, -0.11, -0.33, 0.014, 0.075, 0.014, otoc(Math.PI, 0, 0), ZUBY, 0.05); // horní tesáky
    b.pridej(G.kuzel, 0.038, -0.11, -0.33, 0.014, 0.075, 0.014, otoc(Math.PI, 0, 0), ZUBY, 0.05);
    for (var i = -2; i <= 2; i++) { b.pridej(G.kuzel, i * 0.013, -0.09, -0.36, 0.007, 0.025, 0.007, otoc(Math.PI, 0, 0), ZUBY, 0.05); }
    return b;
  });
  // spodní čelist – otevírá se
  var celist = dil(hlava, 0, -0.07, -0.16);
  mesh(celist, function (b) {
    b.pridej(G.koule1, 0, -0.035, -0.12, 0.07, 0.03, 0.125, null, SRST2, 0.2, 0.1);
    b.pridej(G.koule0, 0, -0.012, -0.12, 0.05, 0.015, 0.09, null, '#a3202a', 0.15); // jazyk
    b.pridej(G.kuzel, -0.033, 0.01, -0.21, 0.012, 0.06, 0.012, null, ZUBY, 0.05);  // spodní tesáky
    b.pridej(G.kuzel, 0.033, 0.01, -0.21, 0.012, 0.06, 0.012, null, ZUBY, 0.05);
    return b;
  });
  // svítící oči se zúženou zorničkou a světelnou září
  var oci = [];
  var matOko = new T.MeshBasicMaterial({ color: '#ffd21f' });
  var matZornice = new T.MeshBasicMaterial({ color: '#000000' });
  var matZare = new T.MeshBasicMaterial({ color: '#ffb300', transparent: true, opacity: 0.35, depthWrite: false, blending: T.AdditiveBlending });
  for (var s = -1; s <= 1; s += 2) {
    var oko = new T.Mesh(G.koule1, matOko);
    oko.position.set(s * 0.06, 0.055, -0.262); oko.scale.set(0.022, 0.013, 0.014); oko.rotation.z = s * -0.35;
    var zornice = new T.Mesh(G.koule0, matZornice);
    zornice.position.set(s * 0.06, 0.055, -0.276); zornice.scale.set(0.004, 0.012, 0.003);
    var zare = new T.Mesh(G.koule1, matZare);
    zare.position.set(s * 0.06, 0.055, -0.27); zare.scale.set(0.042, 0.026, 0.02); zare.rotation.z = s * -0.35;
    hlava.add(oko); hlava.add(zornice); hlava.add(zare);
    oci.push(zare);
  }

  // nohy: horní článek (stehno/rameno) a spodní (holeň + tlapa s drápy)
  var nohy = [];
  [[-0.13, -0.38, true], [0.13, -0.38, true], [-0.13, 0.38, false], [0.13, 0.38, false]].forEach(function (n) {
    var horni = dil(trup, n[0], 0.0, n[1]);
    var sila = n[2] ? 0.08 : 0.1;
    mesh(horni, function (b) { b.pridej(G.koule1, 0, -0.12, 0, sila, 0.19, sila * 1.2, null, SRST, 0.2, 0.1); return b; });
    var dolni = dil(horni, 0, -0.3, 0);
    mesh(dolni, function (b) {
      b.pridej(G.valec, 0, -0.13, 0, 0.04, 0.27, 0.045, null, SRST2, 0.2);
      b.pridej(G.koule1, 0, -0.28, -0.03, 0.06, 0.035, 0.08, null, SRST, 0.2, 0.1);
      for (var d = -1; d <= 1; d++) { b.pridej(G.kuzel, d * 0.025, -0.29, -0.11, 0.008, 0.035, 0.008, otoc(-Math.PI / 2, 0, 0), ZUBY, 0.05); }
      return b;
    });
    nohy.push({ horni: horni, dolni: dolni, predni: n[2] });
  });

  // ocas z článků
  var ocas = [];
  var rodic = dil(trup, 0, 0.12, 0.62);
  for (var i = 0; i < 7; i++) {
    var clanek = new T.Group();
    if (i > 0) { clanek.position.z = 0.13; }
    rodic.add(clanek);
    mesh(clanek, function (b) { b.pridej(G.valec, 0, 0, 0.065, 0.04 - i * 0.004, 0.14, 0.04 - i * 0.004, otoc(Math.PI / 2, 0, 0), SRST, 0.2); return b; });
    ocas.push(clanek);
    rodic = clanek;
  }
  // sliny visící z tlamy (natahují se a odkapávají)
  var sliny = [];
  var matSliny = new T.MeshLambertMaterial({ color: '#dfe9ef', transparent: true, opacity: 0.75 });
  [[-0.045, -0.3], [0.05, -0.28], [0.0, -0.33]].forEach(function (m) {
    var slina = new T.Group();
    slina.position.set(m[0], -0.03, m[1]);
    var kapka = new T.Mesh(G.koule1, matSliny);
    kapka.position.y = -0.5; kapka.scale.set(0.006, 0.5, 0.006);
    slina.add(kapka);
    celist.add(slina);
    sliny.push({ obj: slina, faze: Math.random() * 6 });
  });
  koren.scale.setScalar(VELIKOST_PANTERA);
  return { obj: koren, trup: trup, hlava: hlava, celist: celist, nohy: nohy, ocas: ocas, oci: oci, sliny: sliny };
}

// Hluboké zavrčení / řev panteru (šum přes filtr + nízký tón).
function vrceni(sila, delka) {
  try {
    if (!zvukovyKontext) { zvukovyKontext = new (window.AudioContext || window.webkitAudioContext)(); }
    var c = zvukovyKontext;
    if (c.state === 'suspended') { c.resume(); }
    var t = c.currentTime;
    var n = Math.floor(c.sampleRate * delka);
    var buf = c.createBuffer(1, n, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < n; i++) { data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / c.sampleRate * 2 * Math.PI * 23)); }
    var sum = c.createBufferSource(); sum.buffer = buf;
    var filtr = c.createBiquadFilter(); filtr.type = 'lowpass';
    filtr.frequency.setValueAtTime(420, t); filtr.frequency.exponentialRampToValueAtTime(110, t + delka);
    var g = c.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(sila, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + delka);
    sum.connect(filtr); filtr.connect(g); g.connect(c.destination);
    sum.start(t); sum.stop(t + delka);
    zvuk(75, 45, delka, 'sawtooth', sila * 0.5);
  } catch (e) { /* bez zvuku */ }
}

// Ptačí cvrlikání v korunách stromů (2–4 rychlé tóny, náhodná výška).
function ptak() {
  var zaklad = nahodne(1800, 3200);
  var pocet = 2 + Math.floor(Math.random() * 3);
  for (var i = 0; i < pocet; i++) {
    zvuk(zaklad, zaklad * nahodne(1.2, 1.6), 0.07, 'sine', 0.025, i * 0.11);
  }
}
// Krátká vítězná melodie (zlatý banán, milník).
function melodie(tony, hlasitost) {
  for (var i = 0; i < tony.length; i++) { zvuk(tony[i], tony[i] * 1.01, 0.16, 'triangle', hlasitost || 0.08, i * 0.08); }
}

// ================= ČÁSTICE =================
// Jeden 3D objekt z mnoha bodů (jiskry od banánů, prach, světlušky) = jedno vykreslení, šetří výkon.
// Body žijí ve světě (#svet), takže ubíhají s džunglí k hráči.
function Castice(pocet, velikost, aditivni) {
  this.n = pocet;
  this.pos = new Float32Array(pocet * 3);
  this.barvy = new Float32Array(pocet * 3);
  this.zaklad = new Float32Array(pocet * 3);   // původní barva (jiskry postupně hasnou)
  this.v = new Float32Array(pocet * 3);
  this.zivot = new Float32Array(pocet);
  this.delka = new Float32Array(pocet);
  this.tize = new Float32Array(pocet);
  this.dalsi = 0;
  this.aditivni = aditivni;
  this.barva = new T.Color();
  for (var i = 0; i < pocet; i++) { this.pos[i * 3 + 1] = -100; }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
  g.setAttribute('color', new T.BufferAttribute(this.barvy, 3));
  this.obj = new T.Points(g, new T.PointsMaterial({ size: velikost, vertexColors: true, transparent: true,
    opacity: aditivni ? 1 : 0.85, depthWrite: false, blending: aditivni ? T.AdditiveBlending : T.NormalBlending }));
  this.obj.frustumCulled = false;
}
// Vypustí jeden bod: poloha, rychlost, barva, délka života (s) a tíže (m/s²).
Castice.prototype.vypust = function (x, y, z, vx, vy, vz, barva, delka, tize) {
  var i = this.dalsi;
  this.dalsi = (this.dalsi + 1) % this.n;
  var j = i * 3;
  this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
  this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz;
  this.barva.set(barva);
  this.zaklad[j] = this.barva.r; this.zaklad[j + 1] = this.barva.g; this.zaklad[j + 2] = this.barva.b;
  this.zivot[i] = delka; this.delka[i] = delka; this.tize[i] = tize || 0;
};
// Výbuch bodů do všech stran.
Castice.prototype.vybuch = function (x, y, z, pocet, sila, barvy, delka, tize) {
  for (var k = 0; k < pocet; k++) {
    var a = Math.random() * Math.PI * 2, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b) * sila;
    this.vypust(x, y, z, Math.cos(a) * r, b * sila + sila * 0.5, Math.sin(a) * r,
      barvy[k % barvy.length], delka * nahodne(0.6, 1.2), tize);
  }
};
Castice.prototype.krok = function (dt, dz) {
  for (var i = 0; i < this.n; i++) {
    if (this.zivot[i] <= 0) { continue; }
    var j = i * 3;
    this.zivot[i] -= dt;
    if (this.zivot[i] <= 0) { this.pos[j + 1] = -100; continue; }
    this.v[j + 1] -= this.tize[i] * dt;
    this.pos[j] += this.v[j] * dt;
    this.pos[j + 1] += this.v[j + 1] * dt;
    this.pos[j + 2] += this.v[j + 2] * dt + dz;
    // jiskry hasnou (u sčítaných barev = průhlednost), prach jen na konci zmizí
    var k = this.aditivni ? Math.min(1, this.zivot[i] / this.delka[i] * 2) : 1;
    this.barvy[j] = this.zaklad[j] * k; this.barvy[j + 1] = this.zaklad[j + 1] * k; this.barvy[j + 2] = this.zaklad[j + 2] * k;
  }
  this.obj.geometry.attributes.position.needsUpdate = true;
  this.obj.geometry.attributes.color.needsUpdate = true;
};

// ================= KARTY (BLACKJACK) =================
// ================= ROZHRANÍ V PROSTORU =================
// Kreslíme přímo na textury v A-Frame, takže české písmo i obrysy vidí obě oči.
// Každá aktivní plocha má vlastní paprskový cíl. Překresluje se jen při změně.
var INK = '#160e30';
var ZLATO = ['#fff8ac', '#ffcf21', '#ff8613'];
var ZELENA = ['#c5ff54', '#53eb12', '#00ac49'];
var MODRA = ['#78ffff', '#17c8ff', '#4254ff'];
var RUZOVA = ['#ff96ed', '#ff3b9c', '#bf16c4'];
var SAZKY = [50, 100, 500, 1000, 2500, 5000, 10000, 25000, 50000];
var VKLAD = 10000;

function cislo(n) { return n.toLocaleString('cs-CZ'); }

function platno(w, h) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  var ctx = c.getContext('2d');
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  return ctx;
}

function textura(ctx) {
  var mapa = new T.CanvasTexture(ctx.canvas);
  mapa.colorSpace = T.SRGBColorSpace;
  return mapa;
}

function panel(el, w, h) {
  var ctx = platno(w, h);
  var mapa = textura(ctx);
  mapa.generateMipmaps = false;
  mapa.minFilter = T.LinearFilter;
  var plocha = new T.Mesh(new T.PlaneGeometry(w / 1000, h / 1000),
    new T.MeshBasicMaterial({ map: mapa, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  plocha.renderOrder = 100;
  el.setObject3D('mesh', plocha);
  ctx.obnov = function () { mapa.needsUpdate = true; };
  return ctx;
}

function prechod(c, y, h, barvy) {
  var g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  barvy.forEach(function (b, i) { g.addColorStop(i / (barvy.length - 1), b); });
  return g;
}

function ramecek(c, x, y, w, h, r, barva, okraj, tl) {
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, r);
  c.fillStyle = barva;
  c.fill();
  if (okraj) { c.lineWidth = tl; c.strokeStyle = okraj; c.stroke(); }
}

function napis(c, t, x, y, px, barva, sirka, lem) {
  c.font = px + 'px Bungee, "Arial Black", sans-serif';
  c.strokeStyle = INK;
  c.lineWidth = lem === undefined ? Math.max(5, px * 0.15) : lem;
  if (lem !== 0) { c.strokeText(t, x, y, sirka); }
  c.fillStyle = Array.isArray(barva) ? prechod(c, y, px * 0.82, barva) : barva;
  c.fillText(t, x, y, sirka);
}

function hvezda(c, x, y, r, n, barva) {
  c.beginPath();
  for (var i = 0; i < n * 2; i++) {
    var a = i * Math.PI / n, d = i % 2 ? r * (n === 4 ? 0.32 : 0.56) : r;
    c.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
  }
  c.closePath();
  c.fillStyle = barva; c.fill();
  if (n === 5) { c.strokeStyle = INK; c.lineWidth = r * 0.13; c.stroke(); }
}

function mince(c, x, y, r) {
  c.save();
  c.translate(x, y);
  c.rotate(0.16);
  c.beginPath();
  for (var i = 0; i < 6; i++) { c.lineTo(Math.sin(i * Math.PI / 3) * r, Math.cos(i * Math.PI / 3) * r); }
  c.closePath();
  c.fillStyle = prechod(c, 0, 2 * r, ZLATO); c.fill();
  c.strokeStyle = INK; c.lineWidth = r * 0.14; c.stroke();
  ramecek(c, 0, 0, r * 0.78, r * 0.78, 4, '#a34715', '#fff39a', 3);
  c.restore();
}

// Lesklé tlačítko s dvojitým okrajem a spodním lemem.
function tlacitkoUI(c, x, y, w, h, barvy, text, klavesa, aktivni) {
  c.save(); c.translate(x, y);
  if (aktivni) { c.scale(1.05, 1.05); }
  var r = Math.min(30, h / 3);
  ramecek(c, 0, 7, w, h + 8, r, barvy[2], INK, 14);
  ramecek(c, 0, -3, w - 4, h - 8, r, prechod(c, 0, h, barvy), aktivni ? '#fff' : '#ffffffa8', 5);
  ramecek(c, 0, -h * 0.25, w - 18, h * 0.34, r, '#ffffff38');
  napis(c, text, 0, klavesa ? -17 : -4, klavesa ? 54 : 67, '#fff', w - 38, 9);
  if (klavesa) { napis(c, klavesa, 0, 30, 23, INK, w - 30, 0); }
  hvezda(c, w / 2 - 15, -h / 2 + 6, 18, 4, '#fff');
  c.restore();
}

function titul(c, text, barvy, podtext) {
  c.save(); c.translate(800, 158); c.rotate(-0.04);
  var velikost = Math.min(116, 885 / text.length);
  napis(c, text, 0, 12, velikost, '#96306e', 680, 27);
  napis(c, text, 0, 0, velikost, barvy, 680, 16);
  if (podtext) {
    var w = Math.min(740, 56 + podtext.length * 19);
    ramecek(c, 0, 91, w, 57, 21, prechod(c, 91, 60, ['#ab44ff', '#6711d8']), INK, 9);
    napis(c, podtext, 0, 91, 29, '#fff', w - 34);
  }
  hvezda(c, -339, -39, 32, 4, '#fff');
  hvezda(c, 338, 42, 34, 4, '#fff');
  hvezda(c, 375, 5, 17, 4, '#ffef5c');
  c.restore();
}

function stavovyStitek(c, x, y, nazev, hodnota, barva) {
  ramecek(c, x, y, 298, 104, 32, '#201539ed', INK, 10);
  ramecek(c, x, y - 2, 292, 98, 29, '#ffffff08', barva, 4);
  napis(c, nazev, x, y - 24, 24, barva, 265);
  napis(c, hodnota, x, y + 15, 41, '#fff', 258);
}

// Karty sdílejí rub a během rozdávání mění jen texturu líce.
function obrazKarty(h, b) {
  var c = platno(224, 320);
  var rub = h === undefined;
  var ink = b < 2 ? '#ee1459' : '#211735';
  ramecek(c, 112, 160, 218, 314, 19, '#fffdf1', INK, 6);
  if (rub) {
    ramecek(c, 112, 160, 192, 288, 12, prechod(c, 160, 270, ['#942bff', '#3a127d']));
    for (var j = 0; j < 5; j++) {
      for (var i = 0; i < 3; i++) { hvezda(c, 54 + 58 * i, 50 + 55 * j, 19, 4, '#ffffff55'); }
    }
    mince(c, 112, 160, 65);
  } else {
    napis(c, HODNOTY_KARET[h], 57, 61, 83, ink, 95, 0);
    c.font = '126px serif';
    c.fillText('♥♦♠♣'[b], 128, 189);
    c.rotate(Math.PI);
    napis(c, HODNOTY_KARET[h], -191, -282, 44, ink, 50, 0);
  }
  return c.canvas;
}

function stulKasina(rodic) {
  var c = platno(1024, 1024);
  var zelena = c.createRadialGradient(512, 512, 60, 512, 512, 512);
  zelena.addColorStop(0, '#178b7a'); zelena.addColorStop(1, '#004036');
  c.fillStyle = zelena; c.fillRect(0, 0, 1024, 1024);
  for (var i = 0; i < 45000; i++) {
    c.fillStyle = i % 2 ? '#ffffff12' : '#0000001c';
    c.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  [468, 481, 504].forEach(function (r, i) {
    c.beginPath(); c.arc(512, 512, r, 0, Math.PI * 2);
    c.strokeStyle = '#ffdb70'; c.lineWidth = i === 2 ? 12 : 4; c.stroke();
  });
  var sukno = new T.Mesh(new T.CircleGeometry(0.705, 64), new T.MeshBasicMaterial({ map: textura(c) }));
  sukno.rotation.x = -Math.PI / 2;
  sukno.position.set(0, 0.778, -0.85);
  rodic.add(sukno);
  // Žetony kolem karet, čtyři sloupky v jednom vykreslení.
  var zetony = new T.InstancedMesh(new T.CylinderGeometry(0.056, 0.056, 0.012, 24),
    new T.MeshBasicMaterial(), 48);
  var pocet = 0;
  for (var s = -1; s <= 1; s += 2) {
    for (var j = 0; j < 2; j++) {
      for (i = 0; i < (j ? 9 : 15); i++) {
        zetony.setMatrixAt(pocet, new T.Matrix4().makeTranslation(s * (0.46 + j * 0.105), 0.785 + i * 0.012, -0.92 + j * 0.11));
        zetony.setColorAt(pocet++, new T.Color(i % 2 ? '#fff5ce' : (j ? '#ffae00' : s > 0 ? '#00abff' : '#fb1850')));
      }
    }
  }
  rodic.add(zetony);
}

var HODNOTY_KARET = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// Součet karet v blackjacku: obrázky = 10, eso = 11 nebo 1.
function soucetKaret(karty) {
  var soucet = 0, esa = 0;
  for (var i = 0; i < karty.length; i++) {
    var h = karty[i].h;
    if (h === 0) { esa++; soucet += 11; } else { soucet += Math.min(10, h + 1); }
  }
  while (soucet > 21 && esa > 0) { soucet -= 10; esa--; }
  return soucet;
}

// ================= HRA =================

AFRAME.registerComponent('dzungle-beh', {
  init: function () {
    var self = this;
    var scena = this.el.sceneEl;

    this.svet = document.querySelector('#svet');
    this.panter = document.querySelector('#panter');
    this.opice = document.querySelector('#opice');
    this.opiceNohy = document.querySelectorAll('.opice-noha');
    this.hud = document.querySelector('#hud');
    this.bjStul = document.querySelector('#blackjack');
    this.robuxy = VKLAD;
    this.sazka = 1000;
    this.panterOtoceni = 0;   // 0 = panter běží za hráčem, PI = sedí čelem k hráči (blackjack)
    this.postavKarty();
    this.menu = document.querySelector('#menu');
    this.pripravUI();
    stulKasina(this.bjStul.object3D);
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

    this.stav = 'nacitani';    // nacitani | blackjack | skok | hra | konec
    this.cas = 0;
    this.hracX = 0;        // aktuální (plynulá) poloha hráče do stran
    this.draha = 1;        // 0 vlevo, 1 uprostřed, 2 vpravo
    this.y = 0;            // výška nohou hráče nad zemí (skok, keř)
    this.vy = 0;           // svislá rychlost
    this.zem = 0;          // výška povrchu pod hráčem (0 = stezka, VYSKA_KERE = keř)
    this.panterSkok = 0;
    this.tlama = 0;        // jak moc má panter otevřenou tlamu
    this.tukCas = 0;
    this.nacteno = false;
    this.mezera = MEZERA_DALEKO; // jak daleko za hráčem je panter
    this.panterX = 0;
    this.klopyt = 0;       // jak dlouho ještě je panter blízko po nárazu
    this.rychlost = 0;
    this.blikani = 0;
    this.ruceNahore = false;
    this.ruka = { left: { p: new THREE.Vector3(), v: new THREE.Vector3(), ok: false },
      right: { p: new THREE.Vector3(), v: new THREE.Vector3(), ok: false } };
    this.cekaniRuce = 0;   // pauza po mávnutí, aby jedno mávnutí = jedna dráha
    this.poSkoku = 0;      // po spuštění rukou ze skoku se chvíli nehlídá skluz
    this.skluzCas = 0;     // jak dlouho ještě klouže
    this.prikrceni = 0;    // 0 = stojí, 1 = leží ve skluzu
    this.korekceX = 0;     // automatické vycentrování na dráhu (vyrovná fyzický posun hlavy do strany)
    // Šipka na zemi před hráčem – ukazuje, ve které dráze je (žlutá „V“ ukazující dopředu).
    this.sipka = new THREE.Group();
    var matSipky = new THREE.MeshBasicMaterial({ color: '#ffe135', transparent: true, opacity: 0.6, depthWrite: false });
    for (var r = -1; r <= 1; r += 2) {
      var pruh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.38), matSipky);
      pruh.position.set(r * 0.12, 0, 0.1);
      pruh.rotation.y = r * 0.7;
      this.sipka.add(pruh);
    }
    this.sipka.visible = false;
    this.svet.object3D.add(this.sipka);
    this.rekord = 0;
    try { this.rekord = parseInt(localStorage.getItem('dzungle-rekord'), 10) || 0; } catch (e) { }

    this.prekazky = [];
    this.banany = [];
    this.useky = [];
    this.motyli = [];
    this.kere = [];
    this.obsazeno = [0, 0, 0]; // kolik metrů je ještě dráha zabraná keřem (u místa, kde vznikají překážky)
    this.pt = postavPantera();
    this.panter.setObject3D('telo', this.pt.obj);

    // částice: jiskry a světlušky (svítí) + prach od nohou
    this.jiskry = new Castice(320, 0.06, true);
    this.prach = new Castice(90, 0.09, false);
    this.svet.object3D.add(this.jiskry.obj);
    this.svet.object3D.add(this.prach.obj);
    this.dz = 0;           // o kolik se svět v tomto snímku posunul (pro částice)
    this.casPtaka = 2;
    this.svetlusky = 0;
    this.krokPantera = 0;
    this.bonusCas = 0;
    this.magnet = 0;

    // Místní písmo i modely se načítají souběžně.
    var pismo = new FontFace('Bungee', 'url(font/Bungee.ttf)');
    pismo.load().then(function (font) {
      document.fonts.add(font);
      self.bjUkaz();
    }).catch(function () { console.warn('Používám systémové písmo.'); });
    nactiModely(function () {
      self.postavPrekazky();
      self.postavBanany();
      self.postavZlatyBanan();
      self.postavDzungli();
      rozmisti(self.bjStul.object3D, 'parez', [[0, 0.21, -0.85, 1.65, 1.13, 1.75]]);
      self.postavKere();
      self.nacteno = true;
      self.posunSvet(0, 0);
      self.zacniBlackjack();
    });

    // Blackjack: tlačítka na stole (prstem, paprskem nebo klikem).
    document.querySelector('#bj-karta').addEventListener('dotyk', function () { self.bjKartu(); });
    document.querySelector('#bj-staci').addEventListener('dotyk', function () { self.bjStaci(); });

    // Klávesnice na PC.
    window.addEventListener('keydown', function (e) {
      var k = e.code;
      if (self.stav === 'blackjack') {
        if (e.repeat) { return; }
        if (self.bjFaze === 'hrac') {
          if (k === 'Space' || k === 'KeyH' || k === 'ArrowUp') { self.bjKartu(); }
          if (k === 'Enter' || k === 'KeyS' || k === 'ArrowDown') { self.bjStaci(); }
        } else {
          if (k === 'KeyR') { self.volba('vpravo'); }
          if (k === 'Enter' || k === 'Space') { self.volba('vlevo'); }
          if (k === 'ArrowLeft' || k === 'Minus') { self.volba('mene'); }
          if (k === 'ArrowRight' || k === 'Equal') { self.volba('vice'); }
        }
        return;
      }
      if (self.stav !== 'hra') { return; }
      if (k === 'KeyA' || k === 'ArrowLeft') { self.zmenDrahu(self.draha - 1); }
      if (k === 'KeyD' || k === 'ArrowRight') { self.zmenDrahu(self.draha + 1); }
      if (k === 'KeyW' || k === 'ArrowUp' || k === 'Space') { self.skoc(); }
      if (k === 'KeyS' || k === 'ArrowDown') { self.skluz(); }
    });
  },

  pripravUI: function () {
    var self = this;
    this.ui = panel(this.menu, 1600, 1000);
    this.pocitadlo = panel(this.hud, 1000, 260);
    this.zasahy = {};
    ['mene', 'vice', 'vlevo', 'vpravo'].forEach(function (id) {
      var el = prvek('a-plane', { id: 'hra-' + id, material: 'transparent: true; opacity: 0; depthWrite: false' }, self.menu);
      self.zasahy[id] = el;
      el.addEventListener('mouseenter', function () { self.najeto = id; self.bjUkaz(); });
      el.addEventListener('mouseleave', function () { self.najeto = null; self.bjUkaz(); });
      el.addEventListener('click', function () { self.volba(id); });
    });
    this.ui.clearRect(0, 0, 1600, 1000);
    titul(this.ui, 'DŽUNGLE', ZLATO, 'NAČÍTÁNÍ…');
    this.ui.obnov();
    this.rozmerUI();
    window.addEventListener('resize', function () { self.rozmerUI(); });
    this.el.sceneEl.addEventListener('enter-vr', function () { self.rozmerUI(); });
    this.el.sceneEl.addEventListener('exit-vr', function () { self.rozmerUI(); });
  },

  rozmerUI: function () {
    var vr = this.el.sceneEl.is('vr-mode');
    var pomer = window.innerWidth / window.innerHeight;
    var s = vr ? 1.65 : Math.min(2.26, 2.26 * pomer / 1.6);
    this.menu.object3D.scale.setScalar(s);
    this.hud.object3D.scale.setScalar(vr ? 1.9 : Math.min(2.5, 3.2 * pomer));
    this.hud.object3D.position.y = vr ? 2.04 : 2.38;
    this.bjUkaz();
  },

  volba: function (id) {
    if (this.stav !== 'blackjack') { return; }
    var faze = this.bjFaze;
    if (faze === 'hrac') {
      if (id === 'vlevo') { this.bjKartu(); }
      if (id === 'vpravo') { this.bjStaci(); }
      return;
    }
    if (faze !== 'sazka' && faze !== 'konec') { return; }
    if (id === 'vpravo') { this.zacniSkok(); return; }
    if (id === 'vlevo') {
      if (faze === 'konec') { this.pripravSazku(); }
      else if (this.robuxy < SAZKY[0]) { this.robuxy += VKLAD; this.pripravSazku(); }
      else { this.novaRuka(); }
      return;
    }
    if (faze === 'sazka' && (id === 'mene' || id === 'vice')) {
      var index = SAZKY.indexOf(this.sazka) + (id === 'vice' ? 1 : -1);
      if (SAZKY[index] && SAZKY[index] <= this.robuxy) {
        this.sazka = SAZKY[index];
        zvuk(550, 940, 0.09, 'triangle', 0.09);
        this.bjUkaz();
      }
    }
  },

  bjUkaz: function () {
    if (this.stav !== 'blackjack') { return; }
    var self = this, c = this.ui, faze = this.bjFaze;
    c.clearRect(0, 0, 1600, 1000);
    var cile = {}, vr = this.el.sceneEl.is('vr-mode');
    function akce(id, x, y, w, h, barvy, text, tip, povoleno) {
      if (povoleno === false) { barvy = ['#b2a7c7', '#706483', '#473b61']; }
      else { cile[id] = [x, y, w, h]; }
      tlacitkoUI(c, x, y, w, h, barvy, text, vr && tip ? (id === 'vpravo' && faze !== 'hrac' ? 'BĚH DŽUNGLÍ' : 'ŠTÍPNI PRSTY') : tip, self.najeto === id && !!cile[id]);
    }
    stavovyStitek(c, 201, 111, 'HERNÍ ROBUXY', cislo(this.robuxy), '#ffdf54');
    mince(c, 63, 107, 48);
    stavovyStitek(c, 1399, 111, 'REKORD', cislo(this.rekord), '#74edff');
    hvezda(c, 1530, 102, 52, 5, prechod(c, 103, 87, ZLATO));
    var beh = faze === 'sazka' || faze === 'konec';
    if (faze === 'sazka') {
      if (this.vysledekBehu) {
        titul(c, this.vysledekBehu.titul, ZLATO, this.vysledekBehu.popis);
      } else {
        titul(c, 'BLACKJACK', ZLATO, 'PANTEROVO KASINO');
      }
      ramecek(c, 800, 766, 450, 138, 38, '#21133bf7', INK, 12);
      ramecek(c, 800, 761, 442, 130, 35, '#ffffff09', '#b771ff', 5);
      if (this.robuxy >= SAZKY[0]) {
        napis(c, 'SÁZKA', 800, 722, 31, '#fff', 210);
        napis(c, cislo(this.sazka), 800, 778, 54, ZLATO, 222);
        akce('mene', 624, 760, 92, 102, RUZOVA, '−', '', this.sazka > SAZKY[0]);
        akce('vice', 976, 760, 92, 102, MODRA, '+', '', SAZKY[SAZKY.indexOf(this.sazka) + 1] <= this.robuxy);
      } else {
        napis(c, 'MÁLO ROBUXŮ', 800, 737, 35, '#fff', 399);
        napis(c, 'DOPLŇ SI 10 000', 800, 785, 34, ZLATO, 399);
      }
      akce('vlevo', 324, 751, 401, 139, ZELENA, this.robuxy >= SAZKY[0] ? 'ROZDAT!' : 'DOPLNIT', 'ENTER');
    } else {
      var odkryte = this.bjPanter.filter(function (k) { return !k.skryta; });
      var panter = soucetKaret(odkryte) + (odkryte.length < this.bjPanter.length ? ' + ?' : '');
      stavovyStitek(c, 355, 549, 'TY', this.bjHrac.length ? soucetKaret(this.bjHrac) : '–', '#b1ff4b');
      stavovyStitek(c, 1245, 549, 'PANTER', this.bjPanter.length ? panter : '–', '#ff86d9');
      if (faze === 'konec') {
        titul(c, this.bjZprava, this.bjVysl === 'prohra' ? RUZOVA : ZLATO, this.vyuctovani);
        akce('vlevo', 324, 751, 401, 139, ZELENA, 'DALŠÍ KOLO', 'ENTER');
      } else {
        titul(c, this.bjZprava, ZLATO, 'SÁZKA  ' + cislo(this.sazka) + '  ROBUXŮ');
        if (faze === 'hrac') {
          akce('vlevo', 324, 751, 401, 139, ZELENA, 'KARTU!', 'H  /  MEZERNÍK');
          akce('vpravo', 1276, 751, 401, 139, RUZOVA, 'STAČÍ', 'S  /  ENTER');
        }
      }
    }
    if (beh) {
      akce('vpravo', 1276, 751, 401, 139, MODRA, 'UTÉCT »', 'R  /  BĚH DŽUNGLÍ');
      if (this.bjBonus) { napis(c, 'BONUS +' + cislo(this.bjBonus), 1276, 872, 32, ZLATO, 340); }
      if (faze === 'sazka') {
        napis(c, 'VÝHRA 1 : 1   •   BLACKJACK 3 : 2', 800, 888, 26, '#fff', 520);
        var navod = vr ? 'OBĚ RUCE DO STRAN • NAHORU SKOK • DOLŮ SKLUZ' : 'A / D  SMĚR     •     MEZERNÍK  SKOK     •     S  SKLUZ';
        napis(c, navod, 800, 953, 23, '#fff', 850);
      }
    }
    Object.keys(this.zasahy).forEach(function (id) {
      var el = self.zasahy[id], cil = cile[id];
      el.classList.toggle('clickable', !!cil);
      if (!cil) { el.object3D.position.y = -100; return; }
      el.object3D.position.set((cil[0] - 800) / 1000, (500 - cil[1]) / 1000, 0.001);
      el.object3D.scale.set(cil[2] / 1000, cil[3] / 1000, 1);
    });
    c.obnov();
  },

  ukazSkore: function () {
    var c = this.pocitadlo, m = Math.floor(this.metry);
    c.clearRect(0, 0, 1000, 260);
    stavovyStitek(c, 175, 65, 'BANÁNY  ×' + this.nasobic, this.pocetBananu, '#ffe142');
    stavovyStitek(c, 500, 65, 'SKÓRE', cislo(m + this.bodyBanany), '#8cff46');
    stavovyStitek(c, 825, 65, 'METRY', cislo(m), '#42eeff');
    if (this.klopyt > 0) { napis(c, 'PANTER TĚ DOHÁNÍ!', 500, 158, 42, '#ff546e', 895); }
    else if (this.magnet > 0) { napis(c, 'MAGNET  ' + Math.ceil(this.magnet) + ' s', 500, 158, 35, ZLATO, 850); }
    if (this.bonusCas > 0) { napis(c, this.bonusText, 500, 218, 38, this.bonusBarva, 910); }
    c.obnov();
  },

  // ---------- stavba světa ----------

  // Šest úseků džungle za sebou; co uteče za hráče, přesune se zase dopředu.
  postavDzungli: function () {
    var svet = this.svet.object3D;
    // sluneční paprsky prosvítající korunami (průsvitné kužely, sdílený materiál)
    var matPaprsku = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.1,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    var tvarPaprsku = new THREE.CylinderGeometry(0.2, 0.7, 8, 8, 1, true);
    for (var i = 0; i < POCET_USEKU; i++) {
      var obj = postavUsek();
      ozdobStezku(obj);
      for (var r = 0; r < 2; r++) {
        var paprsek = new THREE.Mesh(tvarPaprsku, matPaprsku);
        var strana = r ? 1 : -1;
        paprsek.position.set(strana * nahodne(2.8, 5), 3.6, -r * 6 - nahodne(0, 5));
        paprsek.rotation.set(nahodne(-0.15, 0.15), 0, -strana * nahodne(0.2, 0.4));
        obj.add(paprsek);
      }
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

  // Vysoké ploché keře – pár délek, s nájezdem i bez něj.
  postavKere: function () {
    var delky = [8, 10, 12, 14, 9, 11];
    for (var i = 0; i < delky.length; i++) {
      var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
      var rampa = i % 2 === 0;
      el.setObject3D('mesh', postavVysokyKer(delky[i], rampa));
      this.kere.push({ el: el, delka: delky[i], rampa: rampa, aktivni: false, draha: 1, z: ZACATEK });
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
      o.vyskaPrek = 0.45;
      if (DETAIL.balvan) {
        rozmisti(o.el.object3D, 'balvan', [[0, 0.2, 0, 0.91, 0.56, 0.76, i * 1.5]]);
        continue;
      }
      b = new Stavebnice();
      b.pridej(G.koule0, 0, 0.2, 0, 0.42, 0.3, 0.38, otoc(0, Math.random() * 6, 0), '#7a7e82', 0.3, 0.55);
      b.pridej(G.koule0, 0.25, 0.1, 0.12, 0.2, 0.14, 0.18, otoc(0, Math.random() * 6, 0), '#696d70', 0.3, 0.5);
      b.pridej(G.koule0, 0.05, 0.42, 0, 0.3, 0.08, 0.26, otoc(0, Math.random() * 6, 0), '#4f7f3a', 0.3, 0.5); // mech
      o.el.setObject3D('mesh', b.objekt());
    }
    // Had – nízký, vlní se a plazí se do stran.
    for (i = 0; i < 4; i++) {
      o = this.novaPrekazka('had', true, 0.25);
      o.vyskaPrek = 0.25;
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
      o.vyskaPrek = 2.3;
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
      o.vyskaPrek = 1.6;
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
      o.vyskaPrek = 0.48;
      if (DETAIL.kmen) {
        rozmisti(o.el.object3D, 'kmen', [[0, 0.25, 0, 4.25, 0.5, 0.54, i * Math.PI]]);
        continue;
      }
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
    // Malá jeskyně (skalní převis) v jedné dráze a široká přes celou stezku – podklouznout!
    for (i = 0; i < 5; i++) {
      var siroka = i >= 3;
      o = this.novaPrekazka(siroka ? 'tunel' : 'jeskyne', false, 0.9);
      o.podlez = true;
      o.vyskaPrek = 9;
      o.el.setObject3D('mesh', postavJeskyni(siroka ? 4.5 : 1.5));
    }
  },

  postavBanany: function () {
    for (var i = 0; i < 30; i++) {
      var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
      if (DETAIL.banan) { modelBananu(el, false); }
      else { prvek('a-torus', { radius: 0.11, 'radius-tubular': 0.03, arc: 120, rotation: '0 0 -60',
        'segments-radial': 6, 'segments-tubular': 12, material: 'color: #ffe135; emissive: #5a4500' }, el); }
      this.banany.push({ el: el, aktivni: false, x: 0, y: 0, z: 0 });
    }
  },

  // Zlatý banán = magnet: 8 sekund si opice přitahuje všechny banány kolem.
  postavZlatyBanan: function () {
    var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
    if (DETAIL.banan) { modelBananu(el, true); }
    else { prvek('a-torus', { radius: 0.16, 'radius-tubular': 0.045, arc: 130, rotation: '0 0 -65',
      'segments-radial': 6, 'segments-tubular': 14, material: 'color: #ffc400; emissive: #ff8f00; emissiveIntensity: 0.8; metalness: 0.4; roughness: 0.3' }, el); }
    prvek('a-sphere', { radius: 0.3, 'segments-width': 10, 'segments-height': 8,
      material: 'color: #ffd54f; shader: flat; transparent: true; opacity: 0.22; blending: additive; depthWrite: false' }, el);
    this.zlaty = { el: el, aktivni: false, x: 0, y: 0, z: 0 };
  },

  // Krátký nápis nad skóre (kombo, magnet, milník).
  ukazBonus: function (text, barva) {
    this.bonusText = text;
    this.bonusBarva = barva || '#ffd54f';
    this.bonusCas = 1.6;
  },

  // ---------- průběh hry ----------

  // ---------- BLACKJACK S PANTEREM ----------
  postavKarty: function () {
    var plocha = new T.PlaneGeometry(0.14, 0.2);
    this.rub = obrazKarty();
    this.karty = [];
    for (var i = 0; i < 18; i++) {
      var el = prvek('a-entity', { visible: 'false' }, this.bjStul);
      var mapa = new T.CanvasTexture(this.rub);
      mapa.colorSpace = T.SRGBColorSpace;
      var karta = new T.Mesh(plocha, new T.MeshBasicMaterial({ map: mapa, alphaTest: 0.5 }));
      karta.rotation.x = -0.85;
      el.setObject3D('mesh', karta);
      this.karty.push({ el: el, mapa: mapa, cil: new T.Vector3(), volna: true });
    }
  },

  zacniBlackjack: function () {
    this.uklid();
    this.stav = 'blackjack';
    this.bjBonus = 0;
    this.klopyt = 0;
    this.menu.object3D.visible = true;
    this.menu.object3D.position.y = 1.2;
    this.bjStul.object3D.position.y = 0;
    this.bjStul.object3D.visible = true;
    this.mezera = -3.4;           // panter si sedne naproti přes stůl
    this.panterOtoceni = Math.PI;
    this.panterX = 0;
    this.hracX = 0;
    this.draha = 1;
    this.pripravSazku();
  },

  pripravSazku: function () {
    this.bjFaze = 'sazka';
    this.bjVysl = null;
    this.bjZlost = 0;
    this.bjHrac = [];
    this.bjPanter = [];
    this.karty.forEach(function (k) { k.volna = true; k.el.object3D.visible = false; });
    while (this.sazka > SAZKY[0] && this.sazka > this.robuxy) {
      this.sazka = SAZKY[SAZKY.indexOf(this.sazka) - 1];
    }
    this.bjUkaz();
  },

  novaRuka: function () {
    if (this.stav !== 'blackjack' || this.bjFaze !== 'sazka' || this.sazka > this.robuxy) { return; }
    this.robuxy -= this.sazka;
    this.vysledekBehu = null;
    var i;
    // zamíchaný balíček 52 karet
    this.balicek = [];
    for (var b = 0; b < 4; b++) { for (var h = 0; h < 13; h++) { this.balicek.push({ h: h, b: b }); } }
    for (i = this.balicek.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var x = this.balicek[i]; this.balicek[i] = this.balicek[j]; this.balicek[j] = x;
    }
    this.bjFaze = 'rozdavani';
    this.bjFronta = ['h', 'p', 'h', 'P'];   // P = panterova karta rubem nahoru
    this.bjCas = 0.5;
    this.bjZprava = 'ROZDÁVÁM';
    this.bjZlost = 0;
    this.bjUkaz();
  },

  // Dá kartu hráči ('h') nebo panterovi ('p', 'P' = skrytá).
  bjDej: function (komu) {
    var data = this.balicek.pop();
    var k = null;
    for (var i = 0; i < this.karty.length; i++) { if (this.karty[i].volna) { k = this.karty[i]; break; } }
    var ruka = komu === 'h' ? this.bjHrac : this.bjPanter;
    var karta = { h: data.h, b: data.b, skryta: komu === 'P', k: k };
    ruka.push(karta);
    if (k) {
      k.volna = false;
      k.lic = obrazKarty(data.h, data.b);
      k.mapa.image = karta.skryta ? this.rub : k.lic;
      k.mapa.needsUpdate = true;
      k.el.object3D.position.set(0, 1.05, -1.7);   // karta vylétne z panterovy tlapy
      k.el.object3D.visible = true;
    }
    this.bjRozloz(this.bjHrac, -0.68);
    this.bjRozloz(this.bjPanter, -1.09);
    zvuk(1400, 500, 0.06, 'triangle', 0.06);
  },

  // Karty v řadě vedle sebe uprostřed stolu.
  bjRozloz: function (ruka, z) {
    for (var i = 0; i < ruka.length; i++) {
      if (!ruka[i].k) { continue; }
      ruka[i].k.cil.set((i - (ruka.length - 1) / 2) * Math.min(0.155, 0.72 / Math.max(1, ruka.length - 1)), 0.85 + i * 0.002, z);
    }
  },

  bjKartu: function () {
    if (this.stav !== 'blackjack' || this.bjFaze !== 'hrac') { return; }
    this.bjDej('h');
    var s = soucetKaret(this.bjHrac);
    if (s > 21) { this.bjVysledek('prohra', 'PŘES 21!'); return; }
    if (s === 21) { this.bjStaci(); return; }
    this.bjUkaz();
  },

  bjStaci: function () {
    if (this.stav !== 'blackjack' || this.bjFaze !== 'hrac') { return; }
    this.bjFaze = 'panter';
    this.bjCas = 0.6;
    this.bjOdkryj();
    this.bjZprava = 'TAH PANTERA';
    this.bjUkaz();
  },

  bjOdkryj: function () {
    for (var i = 0; i < this.bjPanter.length; i++) {
      var k = this.bjPanter[i];
      if (k.skryta) { k.skryta = false; if (k.k) { k.k.mapa.image = k.k.lic; k.k.mapa.needsUpdate = true; } zvuk(900, 1300, 0.08, 'triangle', 0.06); }
    }
  },

  bjVysledek: function (typ, duvod) {
    if (this.stav !== 'blackjack' || (this.bjFaze !== 'panter' && this.bjFaze !== 'hrac')) { return; }
    this.bjFaze = 'konec';
    this.bjOdkryj();
    // Sázka už odešla při rozdání. Při výhře se vrací spolu s čistým ziskem.
    if (typ === 'vyhra') {
      var blackjack = this.bjHrac.length === 2 && soucetKaret(this.bjHrac) === 21;
      var zisk = this.sazka * (blackjack ? 1.5 : 1);
      this.robuxy += this.sazka + zisk;
      this.bjBonus += blackjack ? 150 : 100;
      this.bjZprava = blackjack ? 'BLACKJACK!' : 'VÝHRA!';
      this.vyuctovani = '+' + cislo(zisk) + ' ROBUXŮ';
      melodie([523, 659, 784, 1047], 0.08);
      this.jiskry.vybuch(0, 1.8, -2.35, 54, 2, ['#ffe135', '#ffffff', '#ff64ce'], 1.2, 3);
    } else if (typ === 'remiza') {
      this.robuxy += this.sazka;
      this.bjZprava = 'REMÍZA';
      this.vyuctovani = 'SÁZKA VRÁCENA';
      zvuk(500, 500, 0.25, 'triangle', 0.06);
    } else {
      this.bjZprava = duvod || 'PROHRA';
      this.vyuctovani = '−' + cislo(this.sazka) + ' ROBUXŮ';
      this.bjZlost = 1;
      vrceni(0.6, 1.6);
      zvuk(400, 80, 0.8, 'sawtooth', 0.15);
    }
    this.bjVysl = typ;
    this.bjUkaz();
  },

  // Průběh blackjacku každý snímek: rozdávání, panterův tah, pauza po výsledku, let karet.
  krokBlackjack: function (dt) {
    var i;
    for (i = 0; i < this.karty.length; i++) {
      var k = this.karty[i];
      if (!k.volna) { k.el.object3D.position.lerp(k.cil, Math.min(1, dt * 9)); }
    }
    if (this.bjFaze !== 'rozdavani' && this.bjFaze !== 'panter') { return; }
    this.bjCas -= dt;
    if (this.bjCas > 0) { return; }
    if (this.bjFaze === 'rozdavani') {
      if (this.bjFronta.length) {
        this.bjDej(this.bjFronta.shift());
        this.bjCas = 0.35;
        this.bjUkaz();
        return;
      }
      if (soucetKaret(this.bjHrac) === 21 || soucetKaret(this.bjPanter) === 21) { this.bjFaze = 'hrac'; this.bjStaci(); return; }
      this.bjFaze = 'hrac';
      this.bjZprava = 'TVŮJ TAH';
      this.bjUkaz();
    } else if (this.bjFaze === 'panter') {
      var p = soucetKaret(this.bjPanter);
      if (p < 17) { this.bjDej('p'); this.bjCas = 0.7; this.bjUkaz(); return; }
      var h = soucetKaret(this.bjHrac);
      var hracBJ = this.bjHrac.length === 2 && h === 21, panterBJ = this.bjPanter.length === 2 && p === 21;
      if (panterBJ && !hracBJ) { this.bjVysledek('prohra', 'PANTER MÁ 21!'); }
      else if ((hracBJ && !panterBJ) || p > 21 || h > p) { this.bjVysledek('vyhra'); }
      else if (h === p) { this.bjVysledek('remiza'); }
      else { this.bjVysledek('prohra'); }
    }
  },

  // Panter skočí přes stůl i přes hráče, otočí se ve vzduchu a začne honička.
  zacniSkok: function () {
    if (this.stav !== 'blackjack' || (this.bjFaze !== 'konec' && this.bjFaze !== 'sazka')) { return; }
    this.stav = 'skok';
    this.menu.object3D.visible = false;
    this.menu.object3D.position.y = -100;
    this.casSkoku = 0;
    vrceni(0.6, 1.3);
  },

  krokSkoku: function (dt) {
    this.casSkoku += dt;
    var p = Math.min(1, this.casSkoku / 1.15);
    var e = p * p * (3 - 2 * p);
    this.mezera = -3.4 + (MEZERA_DALEKO + 3.4) * e;
    this.panterSkok = Math.sin(p * Math.PI) * 2.7;
    var otoc = Math.max(0, Math.min(1, (p - 0.45) / 0.5));
    this.panterOtoceni = Math.PI * (1 - otoc * otoc * (3 - 2 * otoc));
    this.bjStul.object3D.position.y = -3 * e;   // stůl zajede do země
    if (p >= 1) {
      this.panterSkok = 0;
      this.panterOtoceni = 0;
      this.bjStul.object3D.visible = false;
      this.bjStul.object3D.position.y = -10;
      for (var i = 0; i < this.karty.length; i++) { this.karty[i].volna = true; this.karty[i].el.object3D.visible = false; }
      zvuk(110, 40, 0.3, 'sine', 0.3);   // dopad za zády
      this.zacniBeh();
    }
  },

  // Začátek honičky po potvrzení hráčem.
  zacniBeh: function () {
    this.uklid();
    this.stav = 'hra';
    this.metry = 0;
    this.pocetBananu = 0;
    this.zaklad = 6;          // základní rychlost v m/s, postupně roste
    this.zpomaleni = 1;
    this.draha = 1;
    this.y = 0;
    this.vy = 0;
    this.zem = 0;
    this.skluzCas = 0;
    this.obsazeno = [0, 0, 0];
    this.klopyt = 0;
    this.mezera = MEZERA_DALEKO;
    this.doRady = 12;         // za kolik metrů přijde další řada překážek
    this.casHudu = 0;
    this.casVrceni = 3;
    this.serie = 0;           // banány v řadě bez nárazu
    this.nasobic = 1;         // násobič bodů za banány (každých 10 banánů v řadě +1, max ×5)
    this.bodyBanany = this.bjBonus || 0;   // bonus vyhraný v blackjacku
    this.magnet = 0;
    this.dalsiMilnik = 250;
    this.hud.object3D.visible = true;
    this.ukazSkore();
    // první překážky hned na začátku, ať se nečeká
    this.spawnRada(-30);
    this.spawnRada(-43);
    zvuk(300, 900, 0.25, 'triangle', 0.15);
    if (this.bjBonus) { this.ukazBonus('BONUS Z BLACKJACKU +' + this.bjBonus, '#80ff80'); }
  },

  uklid: function () {
    var i;
    for (i = 0; i < this.prekazky.length; i++) { this.schovej(this.prekazky[i]); }
    for (i = 0; i < this.banany.length; i++) { this.schovej(this.banany[i]); }
    for (i = 0; i < this.kere.length; i++) { this.schovej(this.kere[i]); }
    this.schovej(this.zlaty);
    this.magnet = 0;
    this.bonusCas = 0;
  },

  schovej: function (o) {
    o.aktivni = false;
    o.el.object3D.visible = false;
  },

  konec: function (duvod) {
    this.stav = 'konec';
    this.casKonce = 0;
    this.bonusCas = 0;
    var metry = Math.floor(this.metry);
    var body = metry + this.bodyBanany;
    var novy = body > this.rekord;
    if (novy) {
      this.rekord = body;
      try { localStorage.setItem('dzungle-rekord', body); } catch (e) { }
    }
    this.vysledekBehu = {
      titul: novy ? 'NOVÝ REKORD!' : (duvod === 'ker' ? 'NÁRAZ DO KEŘE' : 'CHYCEN!'),
      popis: metry + ' M  •  ' + this.pocetBananu + ' BANÁNŮ  •  ' + body + ' BODŮ'
    };
    zvuk(500, 60, 1.1, 'sawtooth', 0.2);
    vrceni(0.5, 1.4);
  },

  zmenDrahu: function (nova) {
    nova = Math.max(0, Math.min(2, nova));
    if (nova === this.draha) { return; }
    // do boku vysokého keře se vběhnout nedá (jen když jsi nahoře)
    if (this.stav === 'hra' && this.zablokovano(nova)) {
      if (this.tukCas <= 0) { zvuk(160, 90, 0.12, 'square', 0.1); this.tukCas = 0.5; }
      return;
    }
    this.draha = nova;
    zvuk(500, 300, 0.08, 'sine', 0.08);
  },

  zablokovano: function (draha) {
    for (var i = 0; i < this.kere.length; i++) {
      var k = this.kere[i];
      if (!k.aktivni || k.draha !== draha) { continue; }
      if (k.z > -0.3 && k.z - k.delka < 0.3 && this.y < VYSKA_KERE - 0.2) { return true; }
    }
    return false;
  },

  skoc: function () {
    if (this.stav !== 'hra' || this.y - this.zem > 0.05) { return; }
    this.vy = 7.8;   // výskok ~1,25 m – stačí na keř
    this.skluzCas = 0;
    zvuk(250, 700, 0.25, 'triangle', 0.12);
  },

  // Skluz: opice se na chvíli přikrčí k zemi (projde pod jeskyní). Ve vzduchu rychle spadne dolů.
  skluz: function () {
    if (this.stav !== 'hra') { return; }
    if (this.y - this.zem > 0.05) { this.vy = -12; }
    if (this.skluzCas <= 0) { zvuk(600, 150, 0.35, 'triangle', 0.1); }
    this.skluzCas = 0.85;
  },

  // Ruce: mávnutí OBĚMA rukama doprava = dráha vpravo, oběma doleva = dráha vlevo,
  // obě ruce nad hlavou = skok, obě ruce prudce dolů = skluz.
  ovladaniRukama: function (dt) {
    if (this.cekaniRuce > 0) { this.cekaniRuce -= dt; }
    if (this.poSkoku > 0) { this.poSkoku -= dt; }
    if (!veBrylich(this.el.sceneEl)) { return; }
    var kamera = this.kamera.getObject3D('camera');
    if (!kamera) { return; }
    kamera.getWorldPosition(this.vHlava);
    var n = 0, dolu = 0, doprava = 0, doleva = 0, nejnizsi = Infinity, nejvyssi = -Infinity;
    for (var i = 0; i < this.ruce.length; i++) {
      var ruka = this.ruce[i];
      var ovladani = ruka.components['hand-tracking-controls'];
      if (!ovladani) { continue; }
      var stav = this.ruka[ovladani.data.hand];
      if (!stav) { continue; }
      if (!ovladani.hasPoses) { stav.ok = false; continue; }
      var k = ovladani.jointPoses;
      var o = 10 * 16 + 12; // kloub uprostřed dlaně (záprstí prostředníčku)
      this.vRuka.set(k[o], k[o + 1], k[o + 2]);
      ruka.object3D.localToWorld(this.vRuka);
      // rychlost ruky (vyhlazená)
      if (stav.ok && dt > 0) {
        var a = Math.min(1, dt * 18);
        stav.v.x += ((this.vRuka.x - stav.p.x) / dt - stav.v.x) * a;
        stav.v.y += ((this.vRuka.y - stav.p.y) / dt - stav.v.y) * a;
      } else {
        stav.v.set(0, 0, 0);
      }
      stav.p.copy(this.vRuka);
      stav.ok = true;
      n++;
      nejnizsi = Math.min(nejnizsi, this.vRuka.y);
      nejvyssi = Math.max(nejvyssi, this.vRuka.y);
      // rychlý pohyb ruky do strany (víc do strany než nahoru/dolů)
      if (Math.abs(stav.v.x) > 0.9 && Math.abs(stav.v.x) > Math.abs(stav.v.y) * 1.2) {
        if (stav.v.x > 0) { doprava++; } else { doleva++; }
      }
      if (stav.v.y < -1.1) { dolu++; }
    }
    if (!n) { return; }
    // změna dráhy jen když obě ruce mávnou stejným směrem
    if (this.cekaniRuce <= 0 && n === 2) {
      if (doprava === 2) { this.zmenDrahu(this.draha + 1); this.cekaniRuce = 0.4; }
      if (doleva === 2) { this.zmenDrahu(this.draha - 1); this.cekaniRuce = 0.4; }
    }
    var nahore = n === 2 && nejnizsi > this.vHlava.y;
    if (nahore && !this.ruceNahore) { this.skoc(); }
    if (!nahore && this.ruceNahore) { this.poSkoku = 0.7; }   // ruce padající ze skoku nejsou skluz
    this.ruceNahore = nahore;
    if (dolu === 2 && this.poSkoku <= 0 && nejvyssi < this.vHlava.y - 0.25 && this.skluzCas <= 0) { this.skluz(); }
  },

  // Nová řada překážek daleko vpředu (v mlze).
  spawnRada: function (z) {
    var i;
    if (!this.zlaty.aktivni && this.magnet <= 0 && this.metry > 80 && Math.random() < 0.05) {
      var zd = [0, 1, 2].filter(function (d) { return this.obsazeno[d] <= 0; }, this);
      if (zd.length) {
        this.zlaty.aktivni = true;
        this.zlaty.x = DRAHY[vyber(zd)]; this.zlaty.y = 0.75; this.zlaty.z = z + 5;
        this.zlaty.el.object3D.visible = true;
      }
    }
    var volne = [0, 1, 2].filter(function (d) { return this.obsazeno[d] <= 0; }, this);
    // vysoký keř v jedné z volných drah
    if (volne.length >= 2 && Math.random() < 0.32) {
      var d = volne[Math.floor(Math.random() * volne.length)];
      var ker = this.aktivujKer(d, z);
      if (ker) {
        this.obsazeno[d] = ker.delka + (ker.rampa ? DELKA_RAMPY : 0) + 6;
        volne.splice(volne.indexOf(d), 1);
        for (i = 0; i < 5; i++) { this.pridejBanan(DRAHY[d], VYSKA_KERE + 0.55, z - 1.5 - i * 1.6); }
      }
    }
    if (volne.length < 3) {
      // jen překážky ve volných drahách, aspoň jedna dráha zůstane průchozí
      volne.sort(function () { return Math.random() - 0.5; });
      if (volne.length === 2 && Math.random() < 0.6) {
        var typ2 = vyber(['kamen', 'had', 'strom', 'lovec', 'jeskyne']);
        this.aktivuj(typ2, volne[0], z);
      }
      if (Math.random() < 0.6) {
        var dv = volne[volne.length - 1];
        for (i = 0; i < 4; i++) { this.pridejBanan(DRAHY[dv], 0.55, z + 2 - i * 1.5); }
      }
      return;
    }
    if (Math.random() < 0.1) {   // široká jeskyně přes celou stezku – jen skluzem
      this.aktivuj('tunel', null, z);
      for (i = 0; i < 4; i++) { this.pridejBanan(DRAHY[1], 0.3, z + 1.5 - i * 1.2); }
      return;
    }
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
      var typ = r < 0.22 ? 'kamen' : (r < 0.4 ? 'had' : (r < 0.62 ? 'strom' : (r < 0.8 ? 'lovec' : 'jeskyne')));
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

  aktivujKer: function (draha, z) {
    var volne = this.kere.filter(function (k) { return !k.aktivni; });
    if (!volne.length) { return null; }
    var k = volne[Math.floor(Math.random() * volne.length)];
    k.aktivni = true;
    k.draha = draha;
    k.z = z;
    k.el.object3D.visible = true;
    return k;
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
    this.dz += dz;
    var Z = this.zlaty;
    if (Z.aktivni) {
      Z.z += dz;
      if (Z.z > KONEC) { this.schovej(Z); } else {
        Z.el.object3D.position.set(Z.x, Z.y + Math.sin(this.cas * 4) * 0.08, Z.z);
        Z.el.object3D.rotation.y = this.cas * 4;
        if (Math.random() < dt * 12) {
          this.jiskry.vypust(Z.x + nahodne(-0.2, 0.2), Z.y + nahodne(-0.2, 0.2), Z.z, 0, 0.4, 0, '#ffd54f', 0.6, 0);
        }
      }
    }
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
    for (i = 0; i < this.kere.length; i++) {
      var k = this.kere[i];
      if (!k.aktivni) { continue; }
      k.z += dz;
      if (k.z - k.delka > KONEC) { this.schovej(k); continue; }
      k.el.object3D.position.set(DRAHY[k.draha], 0, k.z);
    }
    for (i = 0; i < this.banany.length; i++) {
      var b = this.banany[i];
      if (!b.aktivni) { continue; }
      b.z += dz;
      if (b.z > KONEC) { this.schovej(b); continue; }
      if (this.magnet > 0 && b.z > -9 && b.z < 0.6) {   // magnet: banány letí k opici
        var tah = Math.min(1, dt * 7);
        b.x += (this.hracX - b.x) * tah;
        b.y += (0.6 + this.y - b.y) * tah;
        b.z += (0 - b.z) * tah * 0.5;
      }
      b.el.object3D.position.set(b.x, b.y + Math.sin(this.cas * 3 + b.z) * 0.04, b.z);
      b.el.object3D.rotation.y = this.cas * 3 + b.z;
    }
  },

  kolize: function () {
    var i;
    var teloY = 0.6 + this.y - this.prikrceni * 0.35; // střed těla opice
    for (i = 0; i < this.prekazky.length; i++) {
      var o = this.prekazky[i];
      if (!o.aktivni || o.zasazena) { continue; }
      if (Math.abs(o.z) > o.hloubka + 0.25) { continue; }
      var x = o.draha === null ? this.hracX : DRAHY[o.draha];
      if (Math.abs(x - this.hracX) > 0.7) { continue; }
      if (o.podlez) {   // jeskyně: projde jen ve skluzu
        if (this.prikrceni > 0.5 || this.skluzCas > 0.1) { continue; }
      } else if (this.y > o.vyskaPrek * 0.7) { continue; } // přeskočil (nebo běží po keři)
      this.naraz(o);
      if (this.stav !== 'hra') { return; }
    }
    for (i = 0; i < this.banany.length; i++) {
      var b = this.banany[i];
      if (!b.aktivni) { continue; }
      if (Math.abs(b.z) < 0.5 && Math.abs(b.x - this.hracX) < 0.55 && Math.abs(b.y - teloY) < 0.75) {
        this.schovej(b);
        this.seberBanan(b);
      }
    }
    var Z = this.zlaty;
    if (Z.aktivni && Math.abs(Z.z) < 0.6 && Math.abs(Z.x - this.hracX) < 0.6 && Math.abs(Z.y - teloY) < 0.8) {
      this.schovej(Z);
      this.magnet = 8;
      this.jiskry.vybuch(Z.x, Z.y, Z.z - 0.6, 40, 2.2, ['#ffd54f', '#ffffff', '#ff9800'], 0.9, 2);
      melodie([523, 659, 784, 1047, 1319], 0.09);
      this.ukazBonus('MAGNET NA BANANY!', '#ffc400');
    }
  },

  // Sebraný banán: body podle násobiče, jiskry a tón, který s řadou stoupá.
  seberBanan: function (b) {
    this.pocetBananu++;
    this.serie++;
    var novy = Math.min(5, 1 + Math.floor(this.serie / 10));
    if (novy > this.nasobic) {
      this.nasobic = novy;
      this.ukazBonus('KOMBO x' + novy + '!', '#ffe135');
      melodie([660, 880, 1320], 0.07);
    }
    this.bodyBanany += 10 * this.nasobic;
    var vyska = (this.serie % 10) * 70;
    zvuk(900 + vyska, 1800 + vyska, 0.12, 'square', 0.05);
    this.jiskry.vybuch(b.x, b.y, b.z - 0.4, 9, 1.4, ['#ffe135', '#fff59d', '#ffffff'], 0.45, 3);
  },

  naraz: function (o, doKere) {
    if (o) { o.zasazena = true; }
    this.serie = 0;
    this.nasobic = 1;
    this.prach.vybuch(this.hracX, this.y + 0.5, -0.8, 24, 2.5, ['#8d6e63', '#6d4c41', '#4caf50', '#a1887f'], 0.6, 6);
    this.blikani = 0.3;
    this.nebeObj.material.color.set('#ff9a8a');
    this.el.sceneEl.setAttribute('fog', 'color', '#c9776b');
    if (doKere) { this.konec('ker'); return; }   // čelem do keře
    if (this.klopyt > 0) {   // druhý náraz, panter je blízko -> chytil tě
      this.konec();
      return;
    }
    this.klopyt = 6;
    this.zpomaleni = 0.55;
    this.casHudu = 0;
    zvuk(180, 50, 0.35, 'sawtooth', 0.25);
    vrceni(0.45, 1.2); // zavrčení panteru
  },

  // ---------- smyčka ----------

  tick: function (t, dtMs) {
    if (!this.nacteno) { return; }
    var dt = Math.min(dtMs || 16, 50) / 1000;
    this.cas += dt;
    this.dz = 0;

    if (this.stav === 'hra') {
      this.krokHry(dt);
    } else if (this.stav === 'konec') {
      this.krokKonce(dt);
    } else if (this.stav === 'blackjack') {
      this.rychlost = 0;
      this.krokBlackjack(dt);
    } else if (this.stav === 'skok') {
      this.rychlost = 0;
      this.krokSkoku(dt);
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
    // při skluzu se svět zvedne = hráč je níž u země
    if (this.skluzCas > 0) { this.skluzCas -= dt; }
    this.prikrceni += ((this.skluzCas > 0 ? 1 : 0) - this.prikrceni) * Math.min(1, dt * 14);
    // Automatické vycentrování: když se hráč v brýlích fyzicky posune nebo nakloní do strany,
    // svět se posune s ním, takže je pořád přesně uprostřed své dráhy (i po skoku a skluzu).
    var kam = this.kamera.getObject3D('camera');
    if (kam) {
      kam.getWorldPosition(this.vHlava);
      this.korekceX += (this.vHlava.x - this.korekceX) * Math.min(1, dt * 10);
    }
    this.svet.object3D.position.set(-this.hracX + this.korekceX, -this.y + this.prikrceni * 0.6, 0);
    // šipka dráhy: míří do cílové dráhy, leží na zemi / na keři kousek před hráčem
    this.sipka.visible = this.stav === 'hra';
    this.sipka.position.set(this.sipka.position.x + (DRAHY[this.draha] - this.sipka.position.x) * Math.min(1, dt * 20), this.zem + 0.04, -2.2);
    this.efekty(dt);
    this.animuj(dt);
  },

  // Částice, světlušky, ptáci a nápisy – „šťáva“ hry.
  efekty: function (dt) {
    // světlušky poletují v džungli po stranách stezky (víc, když se běží)
    this.svetlusky += dt * (this.stav === 'hra' ? 14 : 5);
    while (this.svetlusky >= 1) {
      this.svetlusky -= 1;
      var s = Math.random() < 0.5 ? -1 : 1;
      this.jiskry.vypust(s * nahodne(2.2, 6), nahodne(0.4, 3.2), nahodne(-38, -6),
        nahodne(-0.2, 0.2), nahodne(-0.1, 0.25), nahodne(-0.2, 0.2), vyber(['#c6ff00', '#ffee58', '#b2ff59']), nahodne(2.5, 5), 0);
    }
    // ve skluzu odletuje prach od nohou
    if (this.stav === 'hra' && this.skluzCas > 0 && this.y - this.zem < 0.05 && Math.random() < dt * 40) {
      this.prach.vypust(this.hracX + nahodne(-0.25, 0.25), this.zem + 0.03, 0.1, nahodne(-0.6, 0.6), nahodne(0.4, 1.2), 1.5,
        this.zem > 0 ? '#5b8c34' : '#a1887f', 0.4, 3);
    }
    this.jiskry.krok(dt, this.dz);
    this.prach.krok(dt, this.dz);
    // ptáci v korunách
    this.casPtaka -= dt;
    if (this.casPtaka <= 0) { ptak(); this.casPtaka = nahodne(1.5, 5); }
    if (this.bonusCas > 0) { this.bonusCas -= dt; }
    // magnet
    if (this.magnet > 0) {
      this.magnet -= dt;
      if (Math.random() < dt * 20) {
        var a = Math.random() * Math.PI * 2;
        this.jiskry.vypust(this.hracX + Math.cos(a) * 0.5, this.y + 0.6 + Math.sin(a) * 0.5, -0.4, 0, 0, 0, '#ffc400', 0.3, 0);
      }
      if (this.magnet <= 0) { zvuk(800, 300, 0.3, 'triangle', 0.08); }
    }
  },

  krokHry: function (dt) {
    this.ovladaniRukama(dt);
    this.zaklad = Math.min(16, this.zaklad + 0.12 * dt);
    this.zpomaleni = Math.min(1, this.zpomaleni + dt * 0.35);
    var v = this.zaklad * this.zpomaleni;
    this.rychlost = v;
    var dz = v * dt;
    this.metry += dz;

    // plynulý přesun mezi drahami
    this.hracX += (DRAHY[this.draha] - this.hracX) * Math.min(1, dt * 14);
    if (Math.abs(DRAHY[this.draha] - this.hracX) < 0.01) { this.hracX = DRAHY[this.draha]; }   // přesně na střed dráhy

    if (this.tukCas > 0) { this.tukCas -= dt; }
    for (var d = 0; d < 3; d++) { this.obsazeno[d] -= dz; }

    // nové překážky – s rychlostí jsou řady dál od sebe, ale přijdou dřív
    this.doRady -= dz;
    if (this.doRady <= 0) {
      this.spawnRada(ZACATEK);
      this.doRady = 10 + v * 0.4;
    }

    this.posunSvet(dz, dt);
    this.fyzika(dt);
    if (this.stav !== 'hra') { return; }
    this.kolize();
    if (this.stav !== 'hra') { return; }

    // panter: po nárazu se přiblíží, pak zase zaostane
    if (this.klopyt > 0) { this.klopyt -= dt; }
    var cilMezera = this.klopyt > 0 ? MEZERA_BLIZKO : MEZERA_DALEKO;
    this.mezera += (cilMezera - this.mezera) * Math.min(1, dt * 1.5);
    this.casVrceni -= dt;
    if (this.casVrceni <= 0) {
      vrceni(this.klopyt > 0 ? 0.35 : 0.12, this.klopyt > 0 ? 1.1 : 0.8);
      this.casVrceni = this.klopyt > 0 ? 1.5 : nahodne(4, 8);
    }

    // skóre na tabuli (ne každý snímek – šetří výkon)
    this.casHudu -= dt;
    if (this.casHudu <= 0) {
      this.casHudu = 0.15;
      this.ukazSkore();
    }
    // milník každých 250 m – fanfára, džungle zrychlí
    if (this.metry >= this.dalsiMilnik) {
      this.ukazBonus(this.dalsiMilnik + ' m! ZRYCHLUJES!', '#80ff80');
      melodie([392, 523, 659, 784], 0.07);
      this.dalsiMilnik += 250;
    }
  },

  // Gravitace, skoky a běh po keřích.
  fyzika: function (dt) {
    var zem = 0, i, k, x;
    for (i = 0; i < this.kere.length; i++) {
      k = this.kere[i];
      if (!k.aktivni) { continue; }
      x = DRAHY[k.draha];
      if (Math.abs(x - this.hracX) > 0.72) { continue; }
      var h = 0;
      if (k.z >= 0 && k.z - k.delka <= 0) {
        h = VYSKA_KERE;
        // čelem do keře (bez nájezdu, nedoskočil) = konec hry
        if (this.y < VYSKA_KERE - 0.25) {
          if (k.z < 0.7 && Math.abs(x - this.hracX) < 0.4) { this.naraz(null, true); return; }
          continue; // bok keře při přebíhání – sem se zmenDrahu nepustí
        }
      } else if (k.rampa && k.z < 0 && k.z >= -DELKA_RAMPY) {
        h = VYSKA_KERE * (k.z + DELKA_RAMPY) / DELKA_RAMPY;   // nájezd
      }
      if (h > zem) { zem = h; }
    }
    this.zem = zem;
    if (this.y <= zem + 0.001 && this.vy <= 0) {
      this.y = zem;   // stojí na zemi, na keři nebo jede po nájezdu nahoru
      this.vy = 0;
    } else {
      this.vy -= 24 * dt;
      this.y += this.vy * dt;
      if (this.y < zem) {
        if (this.vy < -4) { this.dopad(zem); }
        this.y = zem; this.vy = 0;
      }
    }
  },

  // Dopad po skoku – obláček prachu (na keři lístečky) a tupé žuchnutí.
  dopad: function (zem) {
    for (var i = 0; i < 12; i++) {
      var a = Math.random() * Math.PI * 2;
      this.prach.vypust(this.hracX + Math.cos(a) * 0.15, zem + 0.05, -0.35 + Math.sin(a) * 0.15,
        Math.cos(a) * 1.2, nahodne(0.3, 0.8), Math.sin(a) * 1.2, zem > 0 ? '#5b8c34' : '#a1887f', 0.45, 3);
    }
    zvuk(140, 60, 0.12, 'sine', 0.15);
  },

  // Panter skočí na opici, pak se ukáže menu s výsledkem.
  krokKonce: function (dt) {
    this.casKonce += dt;
    this.rychlost = 0;
    // výpad až k obličeji hráče s otevřenou tlamou
    var p = Math.min(1, this.casKonce / 0.45);
    this.mezera += (MEZERA_VYPAD - this.mezera) * p;
    this.panterSkok = this.y - 0.3 * Math.sin(p * Math.PI / 2) + Math.sin(p * Math.PI) * 0.4;
    if (this.casKonce > 2) {
      this.panterSkok = 0;
      this.y = 0;
      this.vy = 0;
      this.uklid();
      this.hud.object3D.visible = false;
      this.zacniBlackjack();
    }
  },

  animuj: function (dt) {
    var t = this.cas;
    var i;
    var beh = this.rychlost > 0.1;
    var frekvence = 4 + this.rychlost * 0.9;

    // panter – sleduje dráhu hráče se zpožděním, cválá
    var P = this.pt;
    this.panterX += (this.hracX - this.panterX) * Math.min(1, dt * 2.5);
    this.panter.object3D.position.set(this.panterX, this.panterSkok || 0, this.mezera);
    this.panter.object3D.rotation.y = this.panterOtoceni;
    this.fazeBehu = (this.fazeBehu || 0) + dt * (beh ? 5 + this.rychlost * 0.75 : 0);
    var f = this.fazeBehu;
    // dupání tlap: při každém doskoku cvalu tupá rána (blíž = hlasitější)
    var krok = Math.floor(f / Math.PI);
    if (beh && krok !== this.krokPantera && this.stav === 'hra') {
      zvuk(95, 38, 0.14, 'sine', this.klopyt > 0 ? 0.3 : 0.1);
    }
    this.krokPantera = krok;
    var vypad = this.stav === 'konec' ? Math.min(1, this.casKonce / 0.3) : (this.stav === 'skok' ? 1 : 0);
    for (i = 0; i < P.nohy.length; i++) {
      var n = P.nohy[i];
      var strana = i % 2 ? 0.35 : 0;
      if (vypad) {
        n.horni.rotation.x = n.predni ? 1.3 * vypad : -0.6 * vypad;   // tlapy natažené k hráči
        n.dolni.rotation.x = n.predni ? -0.3 : 0.5;
      } else if (beh) {
        var fz = f + (n.predni ? 0 : Math.PI) + strana;
        n.horni.rotation.x = Math.sin(fz) * (n.predni ? 0.75 : 0.7);
        n.dolni.rotation.x = n.predni ? -Math.max(0, Math.sin(fz + 1.2)) * 1.1 : Math.max(0, Math.sin(fz + 1.2)) * 0.9;
      } else {
        n.horni.rotation.x = n.predni ? 0.15 : -0.25;   // přikrčený, připravený ke skoku
        n.dolni.rotation.x = n.predni ? -0.3 : 0.55;
      }
    }
    P.trup.position.y = beh ? 0.62 + Math.abs(Math.sin(f)) * 0.05 : 0.52 + Math.sin(t * 2.2) * 0.012;
    P.trup.rotation.x = vypad ? 0.35 * vypad : (beh ? Math.sin(f) * 0.07 : 0.06);
    P.hlava.rotation.x = vypad ? 0.25 : -0.08 + (beh ? Math.sin(f + 0.6) * 0.05 : 0.12);
    P.hlava.rotation.y = vypad ? 0 : Math.sin(t * 0.7) * 0.18;
    // tlama: vrčí, po nárazu cení zuby, při výpadu řve naplno
    var cilTlama = this.stav === 'konec' || this.stav === 'skok' || (this.stav === 'blackjack' && this.bjZlost) ? 1 : (this.klopyt > 0 ? 0.75 : 0.2 + Math.max(0, Math.sin(t * 1.7)) * 0.45);
    this.tlama += (cilTlama - this.tlama) * Math.min(1, dt * 8);
    P.celist.rotation.x = -0.05 - this.tlama * 0.55;
    for (i = 0; i < P.ocas.length; i++) {
      P.ocas[i].rotation.y = Math.sin(t * 3 - i * 0.7) * 0.22;
      P.ocas[i].rotation.x = i === 0 ? 0.9 : -0.13;
    }
    var zare = 0.28 + Math.sin(t * 5) * 0.08 + (this.klopyt > 0 || vypad ? 0.3 : 0);
    P.oci[0].material.opacity = zare;
    for (i = 0; i < P.sliny.length; i++) {   // sliny se natahují a odkapávají
      var sl = P.sliny[i];
      var cyklus = ((t * 0.6 + sl.faze) % 1);
      sl.obj.scale.set(1, 0.03 + cyklus * (0.06 + this.tlama * 0.08), 1);
    }

    // tělo opice – drží se pod hlavou hráče, nohy běží (při skoku skrčené)
    var kamera = this.kamera.getObject3D('camera');
    if (kamera) {
      kamera.getWorldPosition(this.vHlava);
      this.opice.object3D.position.set(this.vHlava.x, -this.prikrceni * 0.6, this.vHlava.z + 0.08);
    }
    for (i = 0; i < this.opiceNohy.length; i++) {
      var noha = this.opiceNohy[i].object3D;
      if (this.prikrceni > 0.3) { noha.rotation.x = -1.4; } else if (this.y - this.zem > 0.05) { noha.rotation.x = -1.1; } else {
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
