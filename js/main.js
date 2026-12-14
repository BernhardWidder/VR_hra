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
var DELKA_DEKORACI = 66;      // délka úseku, ve kterém se recyklují stromy kolem stezky

// Pomocník: vytvoří A-Frame prvek s atributy a vloží ho do rodiče.
function prvek(tag, atributy, rodic) {
  var el = document.createElement(tag);
  for (var k in atributy) { el.setAttribute(k, atributy[k]); }
  if (rodic) { rodic.appendChild(el); }
  return el;
}

function nahodne(min, max) { return min + Math.random() * (max - min); }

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
    scena.setAttribute('fog', { type: 'linear', color: '#8cc9a0', near: 14, far: 52 });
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
    this.dekorace = [];
    this.postavDekorace();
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

  postavDekorace: function () {
    var svet = this.svet;
    var i, d, el;
    // Stromy, palmy, keře a kapradí kolem stezky.
    for (i = 0; i < 32; i++) {
      var strana = i % 2 ? 1 : -1;
      var r = Math.random();
      el = prvek('a-entity', {}, svet);
      d = { el: el, z: KONEC - i * (DELKA_DEKORACI / 32), x: 0, strana: strana, typ: '' };
      if (r < 0.35) {
        d.typ = 'strom';
        prvek('a-cylinder', { position: '0 3.5 0', radius: 0.35, height: 7, color: '#5d4037' }, el);
        prvek('a-sphere', { position: '0 7 0', radius: 1.8, color: '#2e6b2a' }, el);
        prvek('a-sphere', { position: '1.1 6.3 0.5', radius: 1.3, color: '#3b8c35' }, el);
        prvek('a-sphere', { position: '-1 6.5 -0.4', radius: 1.2, color: '#245a22' }, el);
      } else if (r < 0.65) {
        d.typ = 'palma';
        prvek('a-cylinder', { position: '0 2.5 0', rotation: '0 0 6', radius: 0.17, height: 5, color: '#8d6e4f' }, el);
        for (var l = 0; l < 5; l++) {
          var list = prvek('a-entity', { position: '-0.25 5 0', rotation: '0 ' + (l * 72) + ' 0' }, el);
          prvek('a-box', { position: '1.1 -0.3 0', rotation: '0 0 -25', width: 2.3, height: 0.05, depth: 0.5, color: '#3f9b38' }, list);
        }
      } else if (r < 0.85) {
        d.typ = 'ker';
        prvek('a-sphere', { position: '0 0.45 0', radius: 0.85, color: '#2f7d32' }, el);
        prvek('a-sphere', { position: '0.6 0.35 0.3', radius: 0.6, color: '#43a047' }, el);
      } else {
        d.typ = 'kapradi';
        prvek('a-cone', { position: '0 0.5 0', rotation: '0 0 12', 'radius-bottom': 0.5, 'radius-top': 0, height: 1, color: '#1b5e20' }, el);
        prvek('a-cone', { position: '0.35 0.4 0.2', rotation: '0 0 -15', 'radius-bottom': 0.4, 'radius-top': 0, height: 0.8, color: '#2e7d32' }, el);
        prvek('a-cone', { position: '-0.3 0.35 -0.2', rotation: '10 0 0', 'radius-bottom': 0.35, 'radius-top': 0, height: 0.7, color: '#388e3c' }, el);
      }
      this.umistiDekoraci(d);
      this.dekorace.push(d);
    }
    // Čárky mezi drahami a skvrny na stezce – je vidět, jak rychle běžíš.
    for (i = 0; i < 10; i++) {
      var z = KONEC - i * 6;
      el = prvek('a-box', { position: '-0.65 0.012 ' + z, width: 0.06, height: 0.01, depth: 1.4, color: '#d7b98c' }, svet);
      this.dekorace.push({ el: el, z: z, x: -0.65, y: 0.012, pevne: true, delka: 60 });
      el = prvek('a-box', { position: '0.65 0.012 ' + z, width: 0.06, height: 0.01, depth: 1.4, color: '#d7b98c' }, svet);
      this.dekorace.push({ el: el, z: z, x: 0.65, y: 0.012, pevne: true, delka: 60 });
      var zs = z - 3;
      var xs = nahodne(-1.5, 1.5);
      el = prvek('a-plane', { position: xs + ' 0.008 ' + zs, rotation: '-90 0 0', width: 0.9, height: 0.6, color: '#755636' }, svet);
      this.dekorace.push({ el: el, z: zs, x: xs, y: 0.008, pevne: true, delka: 60 });
    }
  },

  // Náhodně posune strom do strany (při recyklaci se džungle neopakuje).
  umistiDekoraci: function (d) {
    var min = d.typ === 'strom' ? 4.5 : (d.typ === 'palma' ? 3.6 : 2.8);
    d.x = d.strana * nahodne(min, min + 5);
    d.el.object3D.rotation.y = Math.random() * 6.28;
  },

  novaPrekazka: function (typ, nizka, hloubka) {
    var el = prvek('a-entity', { position: '0 -50 0', visible: 'false' }, this.svet);
    var o = { el: el, typ: typ, nizka: nizka, hloubka: hloubka, aktivni: false, zasazena: false,
      draha: 1, z: ZACATEK, odhoz: 0, faze: Math.random() * 6 };
    this.prekazky.push(o);
    return o;
  },

  postavPrekazky: function () {
    var i, o, el;
    // Kámen – nízký, dá se přeskočit.
    for (i = 0; i < 5; i++) {
      o = this.novaPrekazka('kamen', true, 0.35);
      prvek('a-dodecahedron', { radius: 0.32, position: '0 0.2 0', scale: '1.25 0.75 1', color: '#80868b' }, o.el);
      prvek('a-sphere', { radius: 0.12, position: '0.18 0.36 0.05', scale: '1.2 0.5 1', color: '#4f7f3a' }, o.el);
    }
    // Had – nízký, vlní se a plazí se do stran.
    for (i = 0; i < 4; i++) {
      o = this.novaPrekazka('had', true, 0.25);
      o.clanky = [];
      for (var c = 0; c < 7; c++) {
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
      prvek('a-cylinder', { radius: 0.11, height: 1.3, position: '0 0.65 0', color: '#6d4c41' }, o.el);
      prvek('a-sphere', { radius: 0.5, position: '0 1.45 0', color: '#2e7d32' }, o.el);
      prvek('a-sphere', { radius: 0.35, position: '0.15 1.85 0.1', color: '#43a047' }, o.el);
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
      prvek('a-cylinder', { position: '0 0.22 0', rotation: '0 0 90', radius: 0.22, height: 4.2, color: '#6d4c41' }, o.el);
      prvek('a-box', { position: '-0.8 0.43 0', width: 1, height: 0.05, depth: 0.25, color: '#558b2f' }, o.el);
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
    for (i = 0; i < this.dekorace.length; i++) {
      d = this.dekorace[i];
      d.z += dz;
      if (d.pevne) {
        if (d.z > KONEC) { d.z -= d.delka; }
        d.el.object3D.position.set(d.x, d.y, d.z);
      } else {
        if (d.z > KONEC + 3) { d.z -= DELKA_DEKORACI; this.umistiDekoraci(d); }
        d.el.object3D.position.set(d.x, 0, d.z);
      }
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
    this.nebe.setAttribute('color', '#ff7b6b');
    this.el.sceneEl.setAttribute('fog', 'color', '#ff7b6b');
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
        this.nebe.setAttribute('color', '#8cc9a0');
        this.el.sceneEl.setAttribute('fog', 'color', '#8cc9a0');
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
