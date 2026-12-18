/* The Reading Room: a personal reading tracker. All data stays on this device (localStorage). */
(function () {
  'use strict';
  var KEY = 'readingRoom.v2';
  var STATUSES = ['Want to read', 'Reading', 'Read', 'DNF'];
  var GENRES = ['Fantasy', 'Romantasy', 'Romance', 'Mystery', 'Thriller', 'Horror', 'Historical fiction', 'Literary fiction',
    'Contemporary', 'Science fiction', 'Non-fiction', 'Memoir', 'Poetry', 'Classics', 'Young adult', 'Other'];
  var FORMATS = ['Hardcover', 'Paperback', 'Ebook', 'Audiobook', 'Library loan'];
  var MOODS = ['Adventurous', 'Cosy', 'Dark', 'Emotional', 'Funny', 'Hopeful', 'Reflective', 'Romantic', 'Tense'];
  var GENRE_TINT = { 'Fantasy': '#3E5A4A', 'Romantasy': '#5B3550', 'Romance': '#7A3446', 'Mystery': '#2F3F5A', 'Thriller': '#3A3A3A',
    'Horror': '#2A1E1E', 'Historical fiction': '#6B4A2A', 'Literary fiction': '#4A4560', 'Contemporary': '#2F5560',
    'Science fiction': '#22465A', 'Non-fiction': '#5A5230', 'Memoir': '#6A4A3A', 'Poetry': '#5A3A5A', 'Classics': '#4A3A28' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ---------- storage ---------- */
  var memory = null;
  function load() {
    try { var raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) { if (memory) return memory; }
    return null;
  }
  function save() {
    memory = S;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode: keep in memory */ }
  }

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function today() { return iso(new Date()); }
  function nice(s) { if (!s) return ''; var d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function short(s) { var d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  /* ---------- state ---------- */
  function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  function sampleState() {
    var src = JSON.parse(JSON.stringify(window.RR_SAMPLE));
    if (src.realData) {
      // a real (non-demo) library seed: keep its true dates, no demo shifting
      return { v: 1, sample: false, seededReal: true, coversVersion: src.coversVersion || 1, settings: { name: '', goal: 40, speed: 40 }, books: src.books, log: src.log };
    }
    // move the sample so its last reading day is yesterday: the demo always looks current
    var last = src.log.reduce(function (m, l) { return l.date > m ? l.date : m; }, '');
    var shift = daysBetween(last, addDays(today(), -1));
    function mv(s) { return s ? addDays(s, shift) : s; }
    src.books.forEach(function (b) { b.started = mv(b.started); b.finished = mv(b.finished); b.added = mv(b.added); b.target = mv(b.target); });
    src.log.forEach(function (l) { l.date = mv(l.date); });
    return { v: 1, sample: true, settings: { name: '', goal: 20, speed: 40 }, books: src.books, log: src.log };
  }
  function freshState() { return { v: 1, sample: false, seededReal: true, settings: { name: '', goal: 30, speed: 40 }, books: [], log: [] }; }
  var S = load() || sampleState();
  // If this device still holds the old sample library or an emptied state from
  // before the real library was seeded, replace it with the real seed.
  if (window.RR_SAMPLE && window.RR_SAMPLE.realData && !S.seededReal && (S.sample || !S.books || S.books.length === 0)) {
    S = sampleState();
    save();
  }
  // One-time cover refresh: when the seed carries newer cover art, copy it
  // onto the stored books (matched by id) without touching anything else.
  if (window.RR_SAMPLE && window.RR_SAMPLE.realData && window.RR_SAMPLE.coversVersion && S.coversVersion !== window.RR_SAMPLE.coversVersion) {
    var seedCovers = {};
    window.RR_SAMPLE.books.forEach(function (b) { if (b.cover) seedCovers[b.id] = b.cover; });
    S.books.forEach(function (b) { if (seedCovers[b.id]) b.cover = seedCovers[b.id]; });
    S.coversVersion = window.RR_SAMPLE.coversVersion;
    save();
  }
  S.settings = S.settings || { name: '', goal: 30, speed: 40 };

  /* ---------- derived numbers ---------- */
  function book(id) { for (var i = 0; i < S.books.length; i++) if (S.books[i].id === id) return S.books[i]; return null; }
  function sessions() {
    // pages read per session = page reached minus the furthest page reached before it
    var sorted = S.log.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var best = {};
    return sorted.map(function (l) {
      var prev = best[l.bookId] || 0;
      var read = Math.max(0, (+l.page || 0) - prev);
      best[l.bookId] = Math.max(prev, +l.page || 0);
      return { id: l.id, date: l.date, bookId: l.bookId, page: +l.page || 0, minutes: +l.minutes || 0, mood: l.mood, read: read };
    });
  }
  function pageNow(b) {
    var m = +b.currentPage || 0;
    S.log.forEach(function (l) { if (l.bookId === b.id) m = Math.max(m, +l.page || 0); });
    if (b.pages) m = Math.min(m, +b.pages);
    return b.status === 'Read' ? (+b.pages || m) : m;
  }
  function speed() {
    var p = 0, m = 0, n = 0;
    sessions().forEach(function (s) { if (s.minutes > 0 && s.read > 0) { p += s.read; m += s.minutes; n++; } });
    return n >= 3 && m > 0 ? Math.round(p / m * 60) : (+S.settings.speed || 40);
  }
  function byDay() { var d = {}; sessions().forEach(function (s) { d[s.date] = (d[s.date] || 0) + s.read; }); return d; }
  function streaks() {
    var days = byDay(), keys = Object.keys(days).filter(function (k) { return days[k] > 0; }).sort();
    var longest = 0, run = 0, prev = null;
    keys.forEach(function (k) { run = prev && daysBetween(prev, k) === 1 ? run + 1 : 1; longest = Math.max(longest, run); prev = k; });
    var cur = 0, t = today(), d = days[t] > 0 ? t : addDays(t, -1);
    while (days[d] > 0) { cur++; d = addDays(d, -1); }
    return { current: cur, longest: longest, days: days };
  }
  function readIn(year) {
    return S.books.filter(function (b) { return b.status === 'Read' && b.finished && b.finished.slice(0, 4) === String(year); })
      .sort(function (a, b) { return a.finished < b.finished ? -1 : 1; });
  }
  function level(p) { return !p ? 0 : p < 20 ? 1 : p < 40 ? 2 : p < 70 ? 3 : 4; }
  function reading() { return S.books.filter(function (b) { return b.status === 'Reading'; }); }
  function upNext() {
    var rank = { High: 0, Medium: 1, Low: 2 };
    return S.books.filter(function (b) { return b.status === 'Want to read'; })
      .sort(function (a, b) { return (rank[a.priority] !== undefined ? rank[a.priority] : 3) - (rank[b.priority] !== undefined ? rank[b.priority] : 3) || (a.added < b.added ? -1 : 1); });
  }

  /* ---------- small helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-GB'); }
  function stars(r) { r = +r || 0; if (!r) return ''; return '★'.repeat(Math.floor(r)) + (r % 1 ? '½' : ''); }
  function stClass(s) { return 'st-' + (s === 'Want to read' ? 'Want' : s); }
  function cover(b, cls) {
    var tint = GENRE_TINT[b.genre] || '#4A3A30';
    var ph = '<div class="cover ph ' + (cls || '') + '" style="background:linear-gradient(160deg,' + tint + ',#1E1612)">' + esc(b.title) + '<small>' + esc(b.author) + '</small></div>';
    if (!b.cover) return ph;
    return '<img class="cover ' + (cls || '') + '" loading="lazy" alt="" src="' + esc(b.cover) + '" data-ph="' + encodeURIComponent(ph) + '">';
  }
  function fixCovers(root) {
    $$('img.cover', root).forEach(function (img) {
      function swap() { if (!img.parentNode) return; var t = document.createElement('div'); t.innerHTML = decodeURIComponent(img.dataset.ph); img.replaceWith(t.firstChild); }
      img.addEventListener('error', swap);
      // Open Library answers a missing cover with a 1x1 picture
      img.addEventListener('load', function () { if (img.naturalWidth < 10) swap(); });
    });
  }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2200); }
  function opts(list, cur, blank) { return (blank !== undefined ? '<option value="">' + blank + '</option>' : '') + list.map(function (o) { return '<option' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join(''); }
  function greeting() { var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
  function header(kicker, title, sub, right) {
    return '<div class="head"><div><div class="kicker">' + kicker + '</div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div>' + (right || '') + '</div>';
  }
  function sampleBanner() {
    return S.sample ? '<div class="note banner row between"><span>✦ You are looking at a sample library with invented books. Make it yours when you are ready.</span>' +
      '<button class="btn sm" data-act="fresh">Start my library</button></div>' : '';
  }
  function ring(value, max, size, label) {
    var r = size / 2 - 10, c = 2 * Math.PI * r, f = max ? Math.min(1, value / max) : 0;
    return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px"><svg width="' + size + '" height="' + size + '">' +
      '<defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" style="stop-color:var(--gold3)"/><stop offset="1" style="stop-color:var(--gold2)"/></linearGradient></defs>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,240,220,.08)" stroke-width="12"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="url(#rg)" stroke-width="12" stroke-linecap="round" ' +
      'stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" class="arc" style="filter:drop-shadow(0 0 6px rgba(var(--acc),.7))"/></svg>' +
      '<div class="c"><div><div class="big" style="font-size:' + Math.round(size / 4) + 'px">' + value + '</div><div class="small muted">' + label + '</div></div></div></div>';
  }

  /* ---------- colour themes ---------- */
  var THEMES = {
    academia: { name: 'Dark Academia', bg: '#16100D', cream: '#F6EEDF', soft: '#CDBDA6', faint: '#9C8B78', acc: '#E2C27A', gold2: '#F3DDA3', gold3: '#B8913F', on: '#2A211C',
      tint: '255,240,220', edge: '240,214,160', panel: '44,32,26', bg1: '120,72,40', bg2: '110,43,58', bg3: '60,40,28' },
    burgundy: { name: 'Burgundy', bg: '#1A0B10', cream: '#FBEFF2', soft: '#DDBFC8', faint: '#A98C95', acc: '#E8B4A0', gold2: '#F6D3C4', gold3: '#B97A66', on: '#2A1018',
      tint: '255,228,235', edge: '240,190,200', panel: '52,22,32', bg1: '130,34,60', bg2: '90,22,44', bg3: '60,18,30' },
    midnight: { name: 'Midnight', bg: '#0A0F1E', cream: '#EEF2FB', soft: '#B9C3DB', faint: '#8792B0', acc: '#C9D3EA', gold2: '#EEF2FF', gold3: '#8E9BBE', on: '#121A30',
      tint: '220,230,255', edge: '190,205,240', panel: '22,30,52', bg1: '40,64,130', bg2: '120,100,50', bg3: '20,28,60' },
    forest: { name: 'Forest', bg: '#0C140F', cream: '#EEF3EA', soft: '#BECDB7', faint: '#8B9D85', acc: '#CDAA64', gold2: '#E8D19C', gold3: '#AC8C4C', on: '#1A2418',
      tint: '230,245,225', edge: '210,225,190', panel: '24,38,28', bg1: '44,86,56', bg2: '90,72,30', bg3: '24,46,30' },
    parchment: { name: 'Parchment', light: true, bg: '#F4EDE2', cream: '#2A211C', soft: '#5E5045', faint: '#73645A', acc: '#8A6118', gold2: '#EBD39A', gold3: '#CFA455', on: '#2A211C',
      tint: '255,255,255', edge: '110,80,50', panel: '250,245,237', bg1: '230,190,120', bg2: '220,170,175', bg3: '236,222,200',
      extra: { '--in-bg': 'rgba(255,255,255,.9)', '--step-bg': 'rgba(255,255,255,.55)', '--sh': 'rgba(90,60,30,.12)', '--p-reading': '#3E6B47',
        '--p-read': '#7A5512', '--p-dnf': '#9C3550', '--heart': '#A63E56', '--danger-t': '#8E2E45' } },
    blush: { name: 'Blush', bg: '#1C0916', cream: '#FFF0F7', soft: '#EBC0D6', faint: '#BB8DA6', acc: '#FF9FCB', gold2: '#FFD0E6', gold3: '#C45C92', on: '#2A0A1E',
      tint: '255,225,240', edge: '255,190,220', panel: '60,20,46', bg1: '200,40,130', bg2: '130,30,95', bg3: '80,20,60' }
  };
  function rgbOf(hex) { var n = parseInt(String(hex).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function hexOf(c) { return '#' + c.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join('').toUpperCase(); }
  function mix(c, to, t) { return c.map(function (v, i) { return v + (to[i] - v) * t; }); }
  function lum(c) { var a = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
  /* A chosen accent: lightened until it reads on the dark page, with a lighter and a deeper shade for the glows and buttons. */
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function accentSet(hex, t) {
    var c = rgbOf(hex), k = 0;
    if (t && t.light) {
      // light page: darken until it reads on the page; buttons are light tints with dark text, or deep with white text
      var bg = rgbOf(t.bg), ink = rgbOf('#1E1712');
      while (contrast(c, bg) < 4.6 && k++ < 30) c = mix(c, [0, 0, 0], 0.1);
      var h1 = mix(c, [255, 255, 255], 0.62), l1 = mix(c, [255, 255, 255], 0.42);
      if (Math.min(contrast(ink, h1), contrast(ink, l1)) >= 4.5) return { acc: c, gold2: hexOf(h1), gold3: hexOf(l1), on: '#1E1712', read: hexOf(c) };
      return { acc: c, gold2: hexOf(mix(c, [255, 255, 255], 0.12)), gold3: hexOf(c), on: '#FFFFFF', read: hexOf(c) };   // checked: 1,011 colours
    }
    while (lum(c) < 0.3 && k++ < 20) c = mix(c, [255, 255, 255], 0.12);
    var hi = mix(c, [255, 255, 255], 0.45), lo = mix(c, [0, 0, 0], 0.1);
    return { acc: c, gold2: hexOf(hi), gold3: hexOf(lo), on: '#1E1712' };   // checked: readable for any colour
  }
  function applyTheme() {
    var t = THEMES[S.settings.theme] || THEMES.academia, r = document.documentElement.style;
    var a = S.settings.accent ? accentSet(S.settings.accent, t) : { acc: rgbOf(t.acc), gold2: t.gold2, gold3: t.gold3, on: t.on };
    var vars = { '--bg': t.bg, '--cream': t.cream, '--soft': t.soft, '--faint': t.faint, '--tint': t.tint, '--edge': t.edge, '--panel': t.panel,
      '--bg1': t.bg1, '--bg2': t.bg2, '--bg3': t.bg3, '--acc': a.acc.map(Math.round).join(','), '--gold2': a.gold2, '--gold3': a.gold3, '--on-acc': a.on };
    Object.keys(vars).forEach(function (k) { r.setProperty(k, vars[k]); });
    // light-page extras: set them for Parchment, and take them away again for the dark themes
    ['--in-bg', '--step-bg', '--sh', '--p-reading', '--p-read', '--p-dnf', '--heart', '--danger-t'].forEach(function (k) {
      if (t.extra && t.extra[k]) r.setProperty(k, t.extra[k]); else r.removeProperty(k);
    });
    if (t.light && a.read) r.setProperty('--p-read', a.read);
    document.documentElement.classList.toggle('light', !!t.light);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t.bg);
  }

  /* ---------- views ---------- */
  var V = {};
  var homePick = null;

  V.home = function () {
    var now = today(), year = now.slice(0, 4), st = streaks(), sp = speed();
    var done = readIn(year), goal = +S.settings.goal || 0;
    var dayOfYear = daysBetween(year + '-01-01', now) + 1, daysInYear = daysBetween(year + '-01-01', (+year + 1) + '-01-01');
    var due = Math.floor(goal * dayOfYear / daysInYear), diff = done.length - due;
    var ss = sessions().filter(function (s) { return s.date.slice(0, 4) === year; });
    var pagesYear = ss.reduce(function (a, s) { return a + s.read; }, 0);
    var minutes = ss.reduce(function (a, s) { return a + s.minutes; }, 0);
    var hours = Math.round(minutes / 60 + ss.filter(function (s) { return !s.minutes; }).reduce(function (a, s) { return a + s.read; }, 0) / sp);
    var cur = reading();
    if (!homePick || !book(homePick) || book(homePick).status !== 'Reading') homePick = cur.length ? cur[0].id : null;
    var b = homePick ? book(homePick) : null;
    var week = [];
    for (var i = 6; i >= 0; i--) { var d = addDays(now, -i); week.push({ d: d, on: st.days[d] > 0, l: 'MTWTFSS'.charAt((parse(d).getDay() + 6) % 7) }); }
    var name = S.settings.name ? ', ' + esc(S.settings.name) : '';

    var hero;
    if (b) {
      var p = pageNow(b), total = +b.pages || 0, pct = total ? Math.round(p / total * 100) : 0, left = Math.max(0, total - p);
      var hrs = left / sp;
      hero = '<div class="tabs-mini">' + cur.map(function (x) { return '<button class="chip' + (x.id === b.id ? ' on' : '') + '" data-pick="' + x.id + '">' + esc(x.title) + '</button>'; }).join('') + '</div>' +
        '<div class="hero"><div>' + cover(b) + '</div><div>' +
        '<div class="t">' + esc(b.title) + '</div><div class="muted" style="margin:4px 0 14px">by ' + esc(b.author) + (b.series ? ' · ' + esc(b.series) + (b.seriesNo ? ' #' + esc(b.seriesNo) : '') : '') + '</div>' +
        '<div class="row between small" style="margin-bottom:8px"><span><b>' + pct + '%</b> <span class="muted">· page ' + fmt(p) + ' of ' + fmt(total) + '</span></span><span class="muted">' + (left ? 'about ' + (hrs < 1 ? Math.round(hrs * 60) + ' min' : Math.round(hrs * 10) / 10 + ' h') + ' left' : 'finished!') + '</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '</div><div class="hero-act"><div class="stepper"><button class="round" data-step="-1" aria-label="Back a page">−</button>' +
        '<div class="num"><input id="pg" type="number" inputmode="numeric" min="0" max="' + total + '" value="' + p + '"><div class="tiny muted">page I reached · hold + to speed up</div></div>' +
        '<button class="round" data-step="1" aria-label="Forward a page">+</button></div>' +
        '<div class="row" style="margin-top:12px;flex-wrap:wrap"><input id="mins" class="in" type="number" inputmode="numeric" min="0" placeholder="Minutes (optional)" style="max-width:190px">' +
        '<button class="btn" data-act="quicklog">Log today’s reading</button></div></div></div>';
    } else {
      hero = '<div class="empty">Nothing on the go. Pick your next read from Up next, or add a book.</div><div class="row" style="justify-content:center"><button class="btn" data-act="add">+ Add a book</button></div>';
    }

    var monthStart = now.slice(0, 8) + '01', first = (parse(monthStart).getDay() + 6) % 7, dim = new Date(+year, parse(now).getMonth() + 1, 0).getDate();
    var cells = '';
    'MTWTFSS'.split('').forEach(function (l) { cells += '<div class="tiny faint" style="text-align:center">' + l + '</div>'; });
    for (i = 0; i < first; i++) cells += '<div></div>';
    for (i = 1; i <= dim; i++) { var dd = now.slice(0, 8) + pad(i); cells += '<div class="cell l' + level(st.days[dd]) + (dd === now ? ' today' : '') + '" title="' + (st.days[dd] || 0) + ' pages">' + i + '</div>'; }
    var monthPages = Object.keys(st.days).filter(function (k) { return k.slice(0, 7) === now.slice(0, 7); }).reduce(function (a, k) { return a + st.days[k]; }, 0);
    var next = upNext().slice(0, 8);

    return sampleBanner() + header(MONTHS_LONG[parse(now).getMonth()] + ' ' + parse(now).getDate() + ', ' + year, greeting() + name, 'Settle in. Your reading life, all in one place.',
      '<button class="btn" data-act="add">+ Add a book</button>') +
      '<div class="grid g-home">' +
      '<section class="card hot s8"><h3>Currently reading</h3>' + hero + '</section>' +
      '<section class="card s4" style="text-align:center"><h3>' + year + ' reading challenge</h3>' + ring(done.length, goal, 168, 'of ' + goal + ' books') +
      '<div style="margin-top:12px" class="small">' + (goal ? (diff >= 0 ? '<span class="gold"><b>' + (diff ? diff + ' ahead' : 'Right on track') + '</b></span> of schedule ✦' : '<b>' + (-diff) + ' behind</b> <span class="muted">schedule, you’ve got this</span>') : 'Set a goal in Settings') + '</div>' +
      '<a href="#challenge" class="tiny muted" style="display:inline-block;margin-top:8px">See the challenge ›</a></section>' +
      '<section class="card tile s3"><div class="lab">Streak</div><div class="val">' + st.current + ' <span class="mid muted" style="font-size:18px">day' + (st.current === 1 ? '' : 's') + '</span></div><div class="dots" style="margin-top:10px">' +
      week.map(function (w) { return '<div class="dot' + (w.on ? ' on' : '') + '">' + w.l + '</div>'; }).join('') + '</div><div class="tiny muted" style="margin-top:10px">Longest: ' + st.longest + ' days</div></section>' +
      '<section class="card tile s3"><div class="lab">Books this year</div><div class="val">' + done.length + '</div><div class="small muted">' + S.books.filter(function (x) { return x.status === 'Read'; }).length + ' read in all</div></section>' +
      '<section class="card tile s3"><div class="lab">Pages this year</div><div class="val">' + fmt(pagesYear) + '</div><div class="small muted">' + fmt(monthPages) + ' this month</div></section>' +
      '<section class="card tile s3"><div class="lab">Hours reading</div><div class="val">' + fmt(hours) + '</div><div class="small muted">' + sp + ' pages an hour</div></section>' +
      '<section class="card s5"><div class="row between"><h3>' + MONTHS_LONG[parse(now).getMonth()] + '</h3><a href="#calendar" class="tiny muted">Calendar ›</a></div><div class="heat hm">' + cells + '</div></section>' +
      '<section class="card s7"><div class="row between"><h3>Up next</h3><a href="#gallery" class="tiny muted">All my TBR ›</a></div>' +
      (next.length ? '<div class="shelf">' + next.map(function (x) { return '<div class="b" data-open="' + x.id + '">' + cover(x) + '<div class="bt">' + esc(x.title) + '</div>' + (x.priority ? '<div class="tiny gold">' + esc(x.priority) + ' priority</div>' : '') + '</div>'; }).join('') + '</div>'
        : '<div class="empty">Your TBR is empty. Add books with status Want to read.</div>') + '</section>' +
      '</div>';
  };

  V.reading = function () {
    var cur = reading(), sp = speed(), now = today();
    var body = cur.length ? '<div class="grid g-home">' + cur.map(function (b) {
      var p = pageNow(b), total = +b.pages || 0, pct = total ? Math.round(p / total * 100) : 0, left = Math.max(0, total - p);
      var perDay = b.target && daysBetween(now, b.target) > 0 ? Math.ceil(left / (daysBetween(now, b.target) + 1)) : null;
      var lastS = sessions().filter(function (s) { return s.bookId === b.id; }).pop();
      return '<section class="card s6"><div class="hero" style="grid-template-columns:104px 1fr">' + '<div data-open="' + b.id + '" style="cursor:pointer">' + cover(b) + '</div><div>' +
        '<div class="t" style="font-size:21px">' + esc(b.title) + '</div><div class="muted small" style="margin:3px 0 12px">by ' + esc(b.author) + '</div>' +
        '<div class="row between small" style="margin-bottom:6px"><b>' + pct + '%</b><span class="muted">' + fmt(p) + ' / ' + fmt(total) + '</span></div><div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="small" style="margin-top:12px;line-height:1.7">' +
        '<div><span class="muted">Time left:</span> about ' + Math.round(left / sp * 10) / 10 + ' hours</div>' +
        '<div><span class="muted">Started:</span> ' + (b.started ? nice(b.started) : '–') + '</div>' +
        '<div><span class="muted">Last read:</span> ' + (lastS ? nice(lastS.date) : 'not logged yet') + '</div>' +
        '<div><span class="muted">Finish by:</span> <input type="date" class="in" data-target="' + b.id + '" value="' + esc(b.target) + '" style="width:auto;padding:5px 8px;font-size:13px"></div>' +
        (perDay ? '<div class="gold"><b>' + perDay + ' pages a day</b> to finish by ' + short(b.target) + '</div>' : '') + '</div>' +
        '<div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-logfor="' + b.id + '">Log reading</button><button class="btn sm ghost" data-finish="' + b.id + '">Mark as read</button></div>' +
        '</div></div></section>';
    }).join('') + '</div>' : '<div class="card empty">Nothing on the go right now. In the Library, set a book to Reading.</div>';
    return header('On the go', 'Currently reading', cur.length + ' book' + (cur.length === 1 ? '' : 's') + ' open on your nightstand') + body;
  };

  var lib = { q: '', st: 'All', sort: 'added' };
  V.library = function () {
    var q = lib.q.toLowerCase();
    var list = S.books.filter(function (b) {
      return (lib.st === 'All' || b.status === lib.st) && (!q || (b.title + ' ' + b.author + ' ' + b.genre + ' ' + b.series).toLowerCase().indexOf(q) >= 0);
    });
    var sorts = { added: function (a, b) { return a.added < b.added ? 1 : -1; }, title: function (a, b) { return a.title.localeCompare(b.title); },
      author: function (a, b) { return a.author.localeCompare(b.author); }, rating: function (a, b) { return (+b.rating || 0) - (+a.rating || 0); } };
    list.sort(sorts[lib.sort]);
    var counts = {}; S.books.forEach(function (b) { counts[b.status] = (counts[b.status] || 0) + 1; });
    return header('Every book', 'Library', S.books.length + ' books on your shelves', '<button class="btn" data-act="add">+ Add a book</button>') +
      '<div class="card"><div class="toolbar"><input class="in search" id="q" placeholder="Search title, author, genre or series" value="' + esc(lib.q) + '">' +
      '<select class="in" id="sort" style="width:auto">' + [['added', 'Newest first'], ['title', 'Title A–Z'], ['author', 'Author A–Z'], ['rating', 'Highest rated']].map(function (o) { return '<option value="' + o[0] + '"' + (lib.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="chips" style="margin-bottom:16px">' + ['All'].concat(STATUSES).map(function (s) { return '<button class="chip' + (lib.st === s ? ' on' : '') + '" data-st="' + s + '">' + s + ' <span class="faint">' + (s === 'All' ? S.books.length : counts[s] || 0) + '</span></button>'; }).join('') + '</div>' +
      (list.length ? '<div class="list">' + list.map(function (b) {
        return '<div class="li" data-open="' + b.id + '">' + cover(b) + '<div><div class="t">' + esc(b.title) + (b.fav ? ' <span style="color:var(--heart)">♥</span>' : '') + '</div><div class="small muted">' + esc(b.author) + (b.genre ? ' · ' + esc(b.genre) : '') + (b.series ? ' · ' + esc(b.series) + (b.seriesNo ? ' #' + esc(b.seriesNo) : '') : '') + '</div></div>' +
          '<div class="right" style="text-align:right"><span class="pill ' + stClass(b.status) + '">' + esc(b.status) + '</span><div class="stars" style="margin-top:5px">' + stars(b.rating) + '</div></div></div>';
      }).join('') + '</div>' : '<div class="empty">No books match.</div>') + '</div>';
  };

  var gal = { st: 'Read' };
  V.gallery = function () {
    var list = S.books.filter(function (b) { return gal.st === 'All' || b.status === gal.st; });
    if (gal.st === 'Read') list.sort(function (a, b) { return (b.finished || '') < (a.finished || '') ? -1 : 1; });
    if (gal.st === 'Want to read') list = upNext();
    return header('Your shelves', 'Gallery', 'Every cover, all together') +
      '<div class="chips" style="margin-bottom:20px">' + ['Read', 'Reading', 'Want to read', 'DNF', 'All'].map(function (s) { return '<button class="chip' + (gal.st === s ? ' on' : '') + '" data-gst="' + s + '">' + s + '</button>'; }).join('') + '</div>' +
      (list.length ? '<div class="gal">' + list.map(function (b) {
        return '<div class="b" data-open="' + b.id + '">' + cover(b) + (b.fav ? '<span class="fav">♥</span>' : '') + '<div class="bt small" style="margin-top:8px;font-weight:800;line-height:1.25">' + esc(b.title) + '</div><div class="tiny muted">' + esc(b.author) + '</div>' + (b.rating ? '<div class="stars tiny">' + stars(b.rating) + '</div>' : '') + '</div>';
      }).join('') + '</div>' : '<div class="card empty">No books here yet.</div>');
  };

  V.log = function () {
    var ss = sessions().reverse(), cur = reading();
    var choices = cur.concat(S.books.filter(function (b) { return b.status !== 'Reading'; }).sort(function (a, b) { return a.title.localeCompare(b.title); }));
    var t = today(), wk = ss.filter(function (s) { return daysBetween(s.date, t) < 7; });
    return header('Every session', 'Reading log', 'Note the page you reached; the pages read work themselves out') +
      '<div class="grid g-home" style="margin-bottom:18px">' +
      '<section class="card tile s4"><div class="lab">Last 7 days</div><div class="val">' + fmt(wk.reduce(function (a, s) { return a + s.read; }, 0)) + '</div><div class="small muted">pages in ' + wk.length + ' sessions</div></section>' +
      '<section class="card tile s4"><div class="lab">Your speed</div><div class="val">' + speed() + '</div><div class="small muted">pages an hour</div></section>' +
      '<section class="card tile s4"><div class="lab">Sessions</div><div class="val">' + fmt(ss.length) + '</div><div class="small muted">logged in all</div></section></div>' +
      '<section class="card" style="margin-bottom:18px"><h3>Log a session</h3><div class="form">' +
      '<label class="field">Date<input class="in" type="date" id="l-date" value="' + t + '"></label>' +
      '<label class="field" style="grid-column:span 2">Book<select class="in" id="l-book">' + choices.map(function (b) { return '<option value="' + b.id + '">' + esc(b.title) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field">Page I reached<input class="in" type="number" inputmode="numeric" id="l-page" min="0"></label>' +
      '<label class="field">Minutes<input class="in" type="number" inputmode="numeric" id="l-min" min="0" placeholder="optional"></label>' +
      '<label class="field">Mood<select class="in" id="l-mood">' + opts(MOODS, '', '–') + '</select></label>' +
      '<button class="btn" data-act="addlog">Add to log</button></div></section>' +
      '<section class="card"><h3>History</h3>' + (ss.length ? '<div style="overflow-x:auto"><table><tr><th>Date</th><th>Book</th><th>Page</th><th>Pages read</th><th class="hide-sm">Minutes</th><th class="hide-sm">Pages/hour</th><th class="hide-sm">Mood</th><th></th></tr>' +
        ss.slice(0, 120).map(function (s) {
          var b = book(s.bookId);
          return '<tr><td>' + short(s.date) + '</td><td><b>' + esc(b ? b.title : '(deleted book)') + '</b></td><td>' + s.page + '</td><td class="gold"><b>' + s.read + '</b></td><td class="hide-sm">' + (s.minutes || '–') + '</td><td class="hide-sm">' + (s.minutes && s.read ? Math.round(s.read / s.minutes * 60) : '–') + '</td><td class="hide-sm muted">' + esc(s.mood || '') + '</td>' +
            '<td><button class="chip" data-dellog="' + s.id + '" aria-label="Delete">✕</button></td></tr>';
        }).join('') + '</table></div>' + (ss.length > 120 ? '<div class="tiny muted" style="margin-top:10px">Showing the latest 120 sessions.</div>' : '') : '<div class="empty">No sessions yet.</div>') + '</section>';
  };

  var cal = { year: null, month: null };
  V.calendar = function () {
    var t = today(), st = streaks();
    if (cal.year === null) { cal.year = +t.slice(0, 4); cal.month = parse(t).getMonth(); }
    var y = cal.year, rows = '', readDays = 0, pages = 0;
    for (var m = 0; m < 12; m++) {
      rows += '<div class="m">' + MONTHS[m] + '</div>';
      var dim = new Date(y, m + 1, 0).getDate();
      for (var d = 1; d <= 31; d++) {
        if (d > dim) { rows += '<div></div>'; continue; }
        var k = y + '-' + pad(m + 1) + '-' + pad(d), p = st.days[k] || 0;
        if (p) { readDays++; pages += p; }
        rows += '<div class="cell l' + level(p) + (k === t ? ' today' : '') + '" title="' + nice(k) + ': ' + p + ' pages"></div>';
      }
    }
    var mStart = y + '-' + pad(cal.month + 1) + '-01', first = (parse(mStart).getDay() + 6) % 7, mdim = new Date(y, cal.month + 1, 0).getDate(), cells = '', mp = 0, md = 0;
    'Mon Tue Wed Thu Fri Sat Sun'.split(' ').forEach(function (l) { cells += '<div class="tiny faint" style="text-align:center">' + l + '</div>'; });
    for (var i = 0; i < first; i++) cells += '<div></div>';
    for (i = 1; i <= mdim; i++) {
      var dk = y + '-' + pad(cal.month + 1) + '-' + pad(i), pp = st.days[dk] || 0; mp += pp; if (pp) md++;
      cells += '<div class="cell l' + level(pp) + (dk === t ? ' today' : '') + '" style="aspect-ratio:auto;min-height:58px;flex-direction:column;align-content:center;font-size:13px"><b>' + i + '</b>' + (pp ? '<span class="tiny">' + pp + ' p</span>' : '') + '</div>';
    }
    return header('Day by day', 'Calendar', 'Every day you opened a book, glowing') +
      '<div class="toolbar"><button class="chip" data-cy="-1">‹ ' + (y - 1) + '</button><b class="mid">' + y + '</b><button class="chip" data-cy="1">' + (y + 1) + ' ›</button></div>' +
      '<div class="grid g-home" style="margin-bottom:18px">' +
      '<section class="card tile s3"><div class="lab">Days read</div><div class="val">' + readDays + '</div><div class="small muted">in ' + y + '</div></section>' +
      '<section class="card tile s3"><div class="lab">Pages</div><div class="val">' + fmt(pages) + '</div><div class="small muted">in ' + y + '</div></section>' +
      '<section class="card tile s3"><div class="lab">Current streak</div><div class="val">' + st.current + '</div><div class="small muted">days</div></section>' +
      '<section class="card tile s3"><div class="lab">Longest streak</div><div class="val">' + st.longest + '</div><div class="small muted">days</div></section></div>' +
      '<section class="card" style="margin-bottom:18px"><h3>The year in pages</h3><div class="year">' + rows + '</div>' +
      '<div class="row tiny muted" style="margin-top:12px;gap:8px">Less <span class="cell l1" style="width:14px;display:inline-block"></span><span class="cell l2" style="width:14px;display:inline-block"></span><span class="cell l3" style="width:14px;display:inline-block"></span><span class="cell l4" style="width:14px;display:inline-block"></span> More</div></section>' +
      '<section class="card"><div class="row between" style="margin-bottom:12px"><button class="chip" data-cm="-1">‹</button><h2>' + MONTHS_LONG[cal.month] + ' ' + y + '</h2><button class="chip" data-cm="1">›</button></div>' +
      '<div class="heat hm">' + cells + '</div><div class="small muted" style="margin-top:12px">' + fmt(mp) + ' pages on ' + md + ' days</div></section>';
  };

  var chy = null;
  V.challenge = function () {
    var t = today(); if (chy === null) chy = +t.slice(0, 4);
    var done = readIn(chy), goal = +S.settings.goal || 0, per = [];
    for (var m = 0; m < 12; m++) per.push(done.filter(function (b) { return +b.finished.slice(5, 7) === m + 1; }).length);
    var max = Math.max.apply(null, per.concat([1])), pages = done.reduce(function (a, b) { return a + (+b.pages || 0); }, 0);
    var rated = done.filter(function (b) { return b.rating; }), avg = rated.length ? (rated.reduce(function (a, b) { return a + +b.rating; }, 0) / rated.length).toFixed(1) : '–';
    return header('Your goal', chy + ' reading challenge', goal ? done.length + ' of ' + goal + ' books' : 'Set your goal in Settings') +
      '<div class="toolbar"><button class="chip" data-chy="-1">‹ ' + (chy - 1) + '</button><button class="chip" data-chy="1">' + (chy + 1) + ' ›</button></div>' +
      '<div class="grid g-home">' +
      '<section class="card hot s4" style="text-align:center">' + ring(done.length, goal, 200, 'of ' + goal + ' books') + '<div class="small muted" style="margin-top:12px">' + (goal ? Math.min(100, Math.round(done.length / goal * 100)) + '% of the way' : '') + '</div></section>' +
      '<section class="card s8"><h3>Books finished each month</h3><div class="bars">' + per.map(function (n, i) {
        return '<div class="col"><div class="n">' + (n || '') + '</div><div class="bv' + (n ? '' : ' z') + '" style="height:' + Math.max(4, n / max * 130) + 'px"></div><div class="mlab">' + MONTHS[i].charAt(0) + '</div></div>';
      }).join('') + '</div></section>' +
      '<section class="card tile s4"><div class="lab">Pages in finished books</div><div class="val">' + fmt(pages) + '</div></section>' +
      '<section class="card tile s4"><div class="lab">Average rating</div><div class="val">' + avg + ' <span class="stars">★</span></div></section>' +
      '<section class="card tile s4"><div class="lab">Favourites</div><div class="val">' + done.filter(function (b) { return b.fav; }).length + ' <span style="color:var(--heart)">♥</span></div></section>' +
      '<section class="card s12"><h3>Finished in ' + chy + '</h3>' + (done.length ? '<div class="gal" style="grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:14px">' + done.map(function (b, i) {
        return '<div class="b" data-open="' + b.id + '">' + cover(b) + '<div class="tiny gold" style="margin-top:6px"><b>#' + (i + 1) + '</b> · ' + short(b.finished) + '</div></div>';
      }).join('') + '</div>' : '<div class="empty">No finished books yet this year.</div>') + '</section></div>';
  };

  V.prefs = function () {
    var s = S.settings;
    return header('Make it yours', 'Settings', 'Everything is saved on this device only') +
      '<div class="grid g-home">' +
      '<section class="card s12"><h3>Colours</h3><div class="chips" style="gap:12px">' + Object.keys(THEMES).map(function (k) {
        var t = THEMES[k], on = (s.theme || 'academia') === k;
        return '<button class="chip' + (on ? ' on' : '') + '" data-theme="' + k + '" style="display:flex;align-items:center;gap:10px;padding:8px 14px 8px 8px">' +
          '<span style="width:30px;height:30px;border-radius:50%;background:radial-gradient(circle at 35% 30%,' + t.acc + ' 0 30%,' + t.bg + ' 75%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)"></span>' + t.name + '</button>';
      }).join('') + '</div>' +
      '<div class="row" style="margin-top:16px;flex-wrap:wrap;gap:12px"><label class="row small" style="gap:10px;font-weight:700">Accent colour <input type="color" id="s-acc" value="' + esc(s.accent || THEMES[s.theme || 'academia'].acc) + '" style="width:48px;height:36px;border:0;background:none;padding:0;cursor:pointer"></label>' +
      (s.accent ? '<button class="btn ghost sm" data-act="accreset">Use the theme’s colour</button>' : '<span class="small muted">The glow, buttons and rings. Pick any colour you like.</span>') + '</div></section>' +
      '<section class="card s6"><h3>You</h3><div class="form" style="grid-template-columns:1fr 1fr">' +
      '<label class="field" style="grid-column:span 2">Your name<input class="in" id="s-name" value="' + esc(s.name) + '" placeholder="for the greeting on Home"></label>' +
      '<label class="field">Books this year<input class="in" type="number" id="s-goal" min="0" value="' + esc(s.goal) + '"></label>' +
      '<label class="field">Pages an hour<input class="in" type="number" id="s-speed" min="1" value="' + esc(s.speed) + '"></label></div>' +
      '<p class="small muted">Pages an hour is a starting guess. After 3 timed sessions in the log, your real speed takes over.</p>' +
      '<button class="btn" data-act="savesettings">Save</button></section>' +
      '<section class="card s6"><h3>Import from Goodreads or Kindle</h3><p class="small muted" style="line-height:1.6">Kindle readers: link Kindle to Goodreads first. Then on Goodreads go to My Books › Import and export › Export library, and choose that file here. Books you already have are skipped.</p>' +
      '<input type="file" accept=".csv,text/csv" id="gr" class="in"></section>' +
      '<section class="card s6"><h3>Backup</h3><p class="small muted" style="line-height:1.6">Your library lives in this browser. Save a backup now and then, and use it to move your library to another device.</p>' +
      '<div class="row" style="flex-wrap:wrap"><button class="btn" data-act="backup">Save a backup</button><label class="btn ghost" style="cursor:pointer">Restore a backup<input type="file" accept=".json,application/json" id="restore" hidden></label></div></section>' +
      '<section class="card s6"><h3>Start again</h3><p class="small muted" style="line-height:1.6">' + (S.sample ? 'You are looking at the sample library.' : 'You can restore your saved library at any time. It replaces your current books, so save a backup first.') + '</p>' +
      '<div class="row" style="flex-wrap:wrap">' + (S.sample ? '<button class="btn" data-act="fresh">Start my own library</button>' : '<button class="btn danger" data-act="sample">Restore my saved library</button><button class="btn danger" data-act="wipe">Delete everything</button>') + '</div></section>' +
      '<section class="card s12"><h3>Add to your Home Screen</h3><p class="small muted" style="line-height:1.7;margin:0">iPhone and iPad: in Safari, tap Share › Add to Home Screen. Android: in Chrome, tap ⋮ › Add to Home screen. Computer: in Chrome or Edge, click the install icon in the address bar. It then opens like an app and works offline.</p></section>' +
      '</div>';
  };

  /* ---------- book editor ---------- */
  function editBook(id) {
    var b = id ? book(id) : { id: '', title: '', author: '', genre: '', format: '', pages: '', status: 'Want to read', rating: 0, fav: false, series: '', seriesNo: '',
      owned: false, priority: '', mood: '', started: '', finished: '', currentPage: 0, added: today(), cover: '', isbn: '', notes: '', target: '' };
    var m = $('#modal');
    m.innerHTML = '<div class="sheet ed"><div class="sheet-top row between"><h2>' + (id ? 'Edit book' : 'Add a book') + '</h2>' +
      '<div class="row" style="gap:8px"><button class="btn ghost sm" data-act="close">Cancel</button><button class="btn" data-save="' + (id || '') + '">Save</button></div></div>' +
      '<div class="row" style="align-items:flex-start;gap:18px;flex-wrap:wrap"><div style="width:110px" id="e-cov">' + cover(b) + '</div><div class="form" style="flex:1;min-width:240px;grid-template-columns:1fr 1fr">' +
      '<label class="field" style="grid-column:span 2">Title<input class="in" id="e-title" value="' + esc(b.title) + '"></label>' +
      '<label class="field" style="grid-column:span 2">Author<input class="in" id="e-author" value="' + esc(b.author) + '"></label>' +
      '<label class="field">Status<select class="in" id="e-status">' + opts(STATUSES, b.status) + '</select></label>' +
      '<label class="field">Pages<input class="in" type="number" id="e-pages" value="' + esc(b.pages) + '"></label></div></div>' +
      '<div class="form" style="margin-top:14px">' +
      '<label class="field">Genre<select class="in" id="e-genre">' + opts(GENRES.indexOf(b.genre) < 0 && b.genre ? GENRES.concat([b.genre]) : GENRES, b.genre, '–') + '</select></label>' +
      '<label class="field">Format<select class="in" id="e-format">' + opts(FORMATS, b.format, '–') + '</select></label>' +
      '<label class="field">Mood<select class="in" id="e-mood">' + opts(MOODS, b.mood, '–') + '</select></label>' +
      '<label class="field">Rating<select class="in" id="e-rating">' + [0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(function (r) { return '<option value="' + r + '"' + (+b.rating === r ? ' selected' : '') + '>' + (r ? stars(r) : '–') + '</option>'; }).join('') + '</select></label>' +
      '<label class="field">Series<input class="in" id="e-series" value="' + esc(b.series) + '"></label>' +
      '<label class="field">Book #<input class="in" id="e-sno" value="' + esc(b.seriesNo) + '"></label>' +
      '<label class="field">Priority<select class="in" id="e-pri">' + opts(['High', 'Medium', 'Low'], b.priority, '–') + '</select></label>' +
      '<label class="field">Page I’m on<input class="in" type="number" id="e-cur" value="' + esc(b.currentPage || '') + '"></label>' +
      '<label class="field">Started<input class="in" type="date" id="e-started" value="' + esc(b.started) + '"></label>' +
      '<label class="field">Finished<input class="in" type="date" id="e-finished" value="' + esc(b.finished) + '"></label>' +
      '<label class="field">ISBN<input class="in" id="e-isbn" value="' + esc(b.isbn) + '" placeholder="finds the cover"></label>' +
      '<label class="field">Cover link<input class="in" id="e-cover" value="' + (b.cover && b.cover.indexOf('openlibrary') < 0 ? esc(b.cover) : '') + '" placeholder="optional"></label>' +
      '<label class="field" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="e-fav"' + (b.fav ? ' checked' : '') + '> Favourite ♥</label>' +
      '<label class="field" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="e-owned"' + (b.owned ? ' checked' : '') + '> I own it</label>' +
      '<label class="field" style="grid-column:1/-1">Notes and review<textarea class="in" id="e-notes" rows="3">' + esc(b.notes) + '</textarea></label></div>' +
      (id ? '<div style="margin-top:18px"><button class="btn danger" data-del="' + id + '">Delete book</button></div>' : '') + '</div>';
    m.hidden = false;
    fixCovers(m);
    var title = $('#e-title'); if (!id) title.focus();
  }
  function coverFrom(isbn, link) {
    if (link) return link;
    var n = String(isbn || '').replace(/[^0-9Xx]/g, '');
    return n.length >= 10 ? 'https://covers.openlibrary.org/b/isbn/' + n + '-L.jpg' : '';
  }
  function saveBook(id) {
    var v = function (k) { return $('#e-' + k).value.trim(); };
    if (!v('title')) { toast('Add a title first'); return; }
    var b = id ? book(id) : { id: uid(), added: today(), target: '' };
    var was = b.status;
    b.title = v('title'); b.author = v('author'); b.status = v('status'); b.pages = +v('pages') || ''; b.genre = v('genre'); b.format = v('format');
    b.mood = v('mood'); b.rating = +v('rating') || 0; b.series = v('series'); b.seriesNo = v('sno'); b.priority = v('pri'); b.currentPage = +v('cur') || 0;
    b.started = v('started'); b.finished = v('finished'); b.isbn = v('isbn'); b.notes = $('#e-notes').value; b.fav = $('#e-fav').checked; b.owned = $('#e-owned').checked;
    var keepSample = b.cover && b.cover.indexOf('covers/') === 0 && !v('cover') && !v('isbn');
    if (!keepSample) b.cover = coverFrom(v('isbn'), v('cover'));
    if (b.status === 'Reading' && !b.started) b.started = today();
    if (b.status === 'Read' && !b.finished) b.finished = today();
    if (!id) S.books.push(b);
    if (was !== b.status && b.status === 'Read') toast('Finished! ✦ Another one for the shelf'); else toast('Saved');
    save(); closeModal(); render();
  }
  function closeModal() { var m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
  function ask(msg, yes) {
    var o = document.createElement('div'); o.className = 'modal'; o.style.zIndex = 70;
    o.innerHTML = '<div class="sheet" style="width:min(420px,100%);text-align:center"><p style="font-size:17px;line-height:1.5;margin:4px 0 20px">' + esc(msg) + '</p>' +
      '<div class="row" style="justify-content:center"><button class="btn ghost" data-no>Cancel</button><button class="btn" data-yes>Yes, go ahead</button></div></div>';
    document.body.appendChild(o);
    o.addEventListener('click', function (e) {
      if (e.target.closest('[data-yes]')) { e.stopPropagation(); o.remove(); yes(); }
      else if (e.target === o || e.target.closest('[data-no]')) { e.stopPropagation(); o.remove(); }
    });
  }

  /* ---------- Goodreads import ---------- */
  function csvRows(text) {
    var rows = [], row = [], f = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (q) { if (c === '"') { if (text.charAt(i + 1) === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
      else if (c !== '\r') f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  function importGoodreads(text) {
    var rows = csvRows(text.replace(/^\uFEFF/, ''));
    var head = (rows[0] || []).map(function (h) { return h.trim(); }), col = {};
    head.forEach(function (h, i) { col[h] = i; });
    if (!('Title' in col) || !('Exclusive Shelf' in col)) throw new Error('This does not look like a Goodreads export file.');
    var get = function (r, h) { return h in col && r[col[h]] != null ? String(r[col[h]]).trim() : ''; };
    var key = function (t, a) { return (t + '|' + a).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9|]/g, ''); };
    var seen = {};
    S.books.forEach(function (b) { seen[key(b.title, b.author)] = 1; if (b.isbn) seen[b.isbn] = 1; });
    var added = 0, skipped = 0;
    rows.slice(1).forEach(function (r) {
      var title = get(r, 'Title'); if (!title) return;
      var author = get(r, 'Author'), isbn = (get(r, 'ISBN13') || get(r, 'ISBN')).replace(/[^0-9Xx]/g, '');
      if (seen[key(title, author)] || (isbn && seen[isbn])) { skipped++; return; }
      seen[key(title, author)] = 1; if (isbn) seen[isbn] = 1;
      var shelf = get(r, 'Exclusive Shelf').toLowerCase();
      var status = shelf === 'read' ? 'Read' : shelf === 'currently-reading' ? 'Reading' : /did-not-finish|dnf/.test(shelf) ? 'DNF' : 'Want to read';
      var series = '', no = '', m = title.match(/^(.*?)\s*\(([^()#]+?),?\s*#(\d+(?:\.\d+)?)\)\s*$/);
      if (m) { title = m[1]; series = m[2].trim(); no = m[3]; }
      var gd = function (h) { var s = get(r, h); var p = s.split('/'); return p.length === 3 ? p[0] + '-' + pad(+p[1]) + '-' + pad(+p[2]) : ''; };
      var bind = get(r, 'Binding').toLowerCase();
      var format = /kindle|ebook|nook/.test(bind) ? 'Ebook' : /audio|audible/.test(bind) ? 'Audiobook' : /hardcover/.test(bind) ? 'Hardcover' : /paperback/.test(bind) ? 'Paperback' : '';
      var rating = +get(r, 'My Rating') || 0;
      var review = get(r, 'My Review').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
      S.books.push({ id: uid(), title: title, author: author, genre: '', format: format, pages: +get(r, 'Number of Pages') || '', status: status, rating: rating,
        fav: false, series: series, seriesNo: no, owned: /owned/.test(get(r, 'Bookshelves').toLowerCase()), priority: '', mood: '',
        started: status === 'Reading' ? today() : '', finished: status === 'Read' ? gd('Date Read') : '', currentPage: 0, added: gd('Date Added') || today(),
        cover: coverFrom(isbn), isbn: isbn, notes: review, target: '' });
      added++;
    });
    return { added: added, skipped: skipped };
  }
  function download(name, text) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- render and events ---------- */
  function view() { var v = (location.hash || '#home').slice(1); return V[v] ? v : 'home'; }
  var lastView = null;
  function render() {
    var v = view(), main = $('#main');
    applyTheme();
    main.innerHTML = V[v]();
    $$('#nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.v === v); });
    fixCovers(main);
    if (v !== lastView) animateIn(main);      // only when you arrive on a tab, not on every tap
    lastView = v;
  }

  /* ---------- arrival animations: cards rise in, rings and bars fill, numbers count up ---------- */
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function animateIn(root) {
    if (calm) return;
    $$('.card, .gal .b, .li', root).slice(0, 24).forEach(function (el, i) {
      el.style.animationDelay = Math.min(i, 12) * 45 + 'ms'; el.classList.add('rise');
    });
    var fills = [];
    $$('.arc', root).forEach(function (c) { fills.push([c, 'strokeDasharray', c.getAttribute('stroke-dasharray')]); c.style.strokeDasharray = '0 999'; });
    $$('.bar > i', root).forEach(function (b) { fills.push([b, 'width', b.style.width]); b.style.width = '0%'; });
    $$('.bars .bv', root).forEach(function (b) { fills.push([b, 'height', b.style.height]); b.style.height = '4px'; });
    $$('.val, .ring .big', root).forEach(countUp);
    // two frames later the browser has drawn the empty state, so the change animates
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      fills.forEach(function (f) { f[0].classList.add('fill'); f[0].style[f[1]] = f[2]; });
    }); });
  }
  function countUp(el) {
    var node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    var m = node.nodeValue.match(/^(\s*)([\d,]+(?:\.\d+)?)([\s\S]*)$/);
    if (!m) return;
    var target = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, start = null;
    if (!target) return;
    function show(v) { node.nodeValue = m[1] + (dec ? v.toFixed(dec) : Math.round(v).toLocaleString('en-GB')) + m[3]; }
    show(0);
    function step(t) {
      if (start === null) start = t;
      var k = Math.min(1, (t - start) / 900), e = 1 - Math.pow(1 - k, 3);
      show(target * e);
      if (k < 1) requestAnimationFrame(step); else show(target);
    }
    requestAnimationFrame(step);
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  function logSession(bookId, date, page, minutes, mood) {
    var b = book(bookId); if (!b) return;
    page = Math.max(0, Math.round(+page || 0)); if (b.pages) page = Math.min(page, +b.pages);
    S.log.push({ id: uid(), date: date, bookId: bookId, page: page, minutes: Math.max(0, +minutes || 0), mood: mood || '' });
    if (b.status === 'Want to read') { b.status = 'Reading'; b.started = b.started || date; }
    b.currentPage = Math.max(+b.currentPage || 0, page);
    var fin = b.pages && page >= +b.pages && b.status === 'Reading';
    if (fin) { b.status = 'Read'; b.finished = date; }
    save(); render();
    toast(fin ? 'You finished ' + b.title + '! ✦' : 'Logged ✦');
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act],[data-theme],[data-open],[data-pick],[data-st],[data-gst],[data-save],[data-del],[data-dellog],[data-logfor],[data-finish],[data-cy],[data-cm],[data-chy]');
    if (!t) { if (e.target.id === 'modal') closeModal(); return; }
    var d = t.dataset, a = d.act;
    if (d.open) return editBook(d.open);
    if (d.pick) { homePick = d.pick; return render(); }
    if (d.st) { lib.st = d.st; return render(); }
    if (d.gst) { gal.st = d.gst; return render(); }
    if (d.save !== undefined) return saveBook(d.save);
    if (d.del) { ask('Delete this book and its log sessions?', function () { S.books = S.books.filter(function (b) { return b.id !== d.del; }); S.log = S.log.filter(function (l) { return l.bookId !== d.del; }); save(); closeModal(); render(); }); return; }
    if (d.dellog) { S.log = S.log.filter(function (l) { return l.id !== d.dellog; }); save(); return render(); }
    if (d.logfor) { location.hash = '#log'; setTimeout(function () { var s = $('#l-book'); if (s) { s.value = d.logfor; $('#l-page').focus(); } }, 30); return; }
    if (d.finish) { var fb = book(d.finish); fb.status = 'Read'; fb.finished = today(); fb.currentPage = +fb.pages || fb.currentPage; save(); render(); return toast('Finished! ✦ Another one for the shelf'); }
    if (d.cy) { cal.year += +d.cy; return render(); }
    if (d.cm) { cal.month += +d.cm; if (cal.month < 0) { cal.month = 11; cal.year--; } if (cal.month > 11) { cal.month = 0; cal.year++; } return render(); }
    if (d.chy) { chy += +d.chy; return render(); }
    if (d.theme) { S.settings.theme = d.theme; S.settings.accent = ''; save(); applyTheme(); render(); return; }
    if (a === 'accreset') { S.settings.accent = ''; save(); applyTheme(); render(); return; }
    if (a === 'add') return editBook(null);
    if (a === 'close') return closeModal();
    if (a === 'quicklog') { var pg = $('#pg'); return logSession(homePick, today(), pg.value, $('#mins').value, ''); }
    if (a === 'addlog') {
      var page = $('#l-page').value;
      if (page === '') { toast('Add the page you reached'); return; }
      return logSession($('#l-book').value, $('#l-date').value || today(), page, $('#l-min').value, $('#l-mood').value);
    }
    if (a === 'savesettings') {
      S.settings.name = $('#s-name').value.trim(); S.settings.goal = Math.max(0, +$('#s-goal').value || 0); S.settings.speed = Math.max(1, +$('#s-speed').value || 40);
      save(); render(); return toast('Saved');
    }
    if (a === 'backup') return download('reading-room-backup-' + today() + '.json', JSON.stringify(S, null, 1));
    if (a === 'fresh') { ask('Clear the sample books and start your own library?', function () { var keep = S.settings; S = freshState(); S.settings.name = keep.name; save(); location.hash = '#home'; render(); toast('Your library is ready ✦'); }); return; }
    if (a === 'sample') { ask('Restore your saved library? This replaces your current books, so save a backup first if you want to keep them.', function () { S = sampleState(); save(); render(); }); return; }
    if (a === 'wipe') { ask('Delete every book and session? This cannot be undone.', function () { S = freshState(); save(); render(); }); return; }
  });

  // hold + or − to move faster
  var holdT = null;
  function stepBy(n) { var pg = $('#pg'); if (!pg) return; var max = +pg.max || Infinity; pg.value = Math.max(0, Math.min(max, (+pg.value || 0) + n)); }
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest('[data-step]'); if (!b) return;
    e.preventDefault();
    var dir = +b.dataset.step, n = 0;
    stepBy(dir);
    (function tick() { holdT = setTimeout(function () { n++; stepBy(dir * (n > 25 ? 10 : n > 10 ? 5 : 1)); tick(); }, n ? 90 : 420); })();
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(holdT); }); });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'q') { lib.q = e.target.value; var pos = e.target.selectionStart; render(); var q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'sort') { lib.sort = t.value; render(); }
    if (t.id === 's-acc') { S.settings.accent = t.value; save(); applyTheme(); render(); }
    if (t.dataset.target) { book(t.dataset.target).target = t.value; save(); render(); }
    if (t.id === 'gr' && t.files[0]) {
      t.files[0].text().then(function (text) {
        try { var r = importGoodreads(text); S.sample = false; save(); render(); toast(r.added + ' books added, ' + r.skipped + ' already here'); }
        catch (err) { toast(err.message); }
      });
    }
    if (t.id === 'restore' && t.files[0]) {
      t.files[0].text().then(function (text) {
        try { var d = JSON.parse(text); if (!d.books || !d.log) throw new Error(); S = d; save(); render(); toast('Backup restored ✦'); }
        catch (err) { toast('That file is not a Reading Room backup'); }
      });
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  // offline copy is saved after the first screen has loaded, so it does not slow the first visit
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) window.addEventListener('load', function () { setTimeout(function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }, 1500); });
  applyTheme();
  render();
  window.RR_TEST = { state: function () { return S; }, sessions: sessions, speed: speed, streaks: streaks, importGoodreads: importGoodreads, pageNow: pageNow };
})();
