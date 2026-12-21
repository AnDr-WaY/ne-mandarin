'use strict';
// node proto/render.js <ID>       — кадры + GIF + полоса ключевых кадров для одной сцены
// node proto/render.js --all      — все сцены из scenes/ (кроме _example)
// node proto/render.js --gallery  — out/index.html (галерея), out/B.html (группа B), out/ALL.png (контактный лист)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('./engine');

const W = 240, H = 135, SCALE = 4;
const scenesDir = path.join(__dirname, 'scenes');
const outDir = path.join(__dirname, 'out');
const reportsDir = path.join(__dirname, 'reports');
const GROUPS = { B: 'B. Свет: без персонажа — ветка, которую выбрал владелец', O: 'Огоньки-тест: одна сцена, три смысла', A: 'A. Игра: график — это поле', C: 'C. Сюжет «меня приняли за мандарина»', D: 'D. Морф: один объект меняется', F: 'F. Канализация → город', E: 'E. Техника' };
const GROUP_PAGES = { B: { file: 'B.html', title: 'НЕ Мандарин — B. Свет: варианты с фоном', first: ['B3', 'B4', 'B5'], note: 'Сверху три новых варианта на базе «Гирлянды» (B3 Radiance, B4 Звездопад, B5 Сияние), ниже — сами базы B1 и B2. Ни один не выбран и не рекомендован.' } };
const FONT_SHEETS = ['FONT_dash5.png', 'FONT_dash4.png', 'FONT_dash3.png', 'FONT_dash.png', 'FONT_dash2.png'];
const FEATURED = 'B4';   // сцена, которая стоит хедером в профильном README
// Эскизы без файла сцены (рендерились не движком).
const EXTRA = [{
  id: 'E4', group: 'E', title: 'E4 «3D через Baku: пиксельный рендер»', fires: 'нет', seconds: 4,
  essence: 'Проба техники: сетка из кубиков, лимон и мандарин собраны в 3D и отрендерены в 240×135 с маппингом на палитру, затем ×4. Не сюжет, а ответ на вопрос «похоже ли на пиксель-арт».',
  more: [
    { file: 'E4_orbit.gif', cap: 'объезд камеры ±14°' },
    { file: 'E4_dither.gif', cap: 'мягкая тень + дизер' },
    { file: 'E4_dark.gif', cap: 'тёмная тема' },
  ],
}];

function sceneIds() {
  return fs.readdirSync(scenesDir).filter((f) => f.endsWith('.js') && !f.startsWith('_')).map((f) => f.slice(0, -3)).sort();
}
function drawAt(scene, t) {
  const img = new E.Img(scene.w || W, scene.h || H, scene.bg || E.PAL.bgDark);
  scene.draw(img, t);
  return img;
}
function renderScene(id, o = {}) {
  const scene = require(path.join(scenesDir, id + '.js'));
  const fps = o.fps || scene.fps || 12, seconds = o.seconds || scene.seconds || 8;
  const n = Math.round(fps * seconds);
  const scale = scene.scale || SCALE;   // сцена может задать свой формат: w, h, scale (например баннер Discord 200×80 ×3)
  const dir = path.join(outDir, id, 'frames');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  for (let i = 0; i < n; i++) drawAt(scene, i / n).save(path.join(dir, String(i).padStart(3, '0') + '.png'), scale);
  const drawMs = Date.now() - t0;
  let gifBytes = null;
  if (!o.noGif) {
    const gif = path.join(outDir, id + '.gif');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, '%03d.png'),
      '-filter_complex', '[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', gif]);
    gifBytes = fs.statSync(gif).size;
  }
  const ts = scene.stripAt || [0, 0.3, 0.6, 0.85];
  E.strip(ts.map((tt) => { const i = Math.min(n - 1, Math.round(tt * n)); return { img: drawAt(scene, i / n), label: id + '  t=' + (i / fps).toFixed(1) + 's' }; }), { scale: 3 })
    .save(path.join(outDir, id + '_strip.png'));
  if (scene.posterAt != null) drawAt(scene, scene.posterAt).save(path.join(outDir, id + '_poster.png'), scale);   // статичный кадр (постер)
  const result = { id, frames: n, fps, seconds, gifBytes, drawMs, w: scene.w || W, h: scene.h || H, scale };
  console.log(JSON.stringify(result));
  return result;
}
const kb = (b) => (b == null ? '—' : (b / 1024).toFixed(0) + ' КБ');
const ascii = (s) => String(s).replace(/«/g, '"').replace(/»/g, '"').replace(/[—–]/g, '-').replace(/…/g, '...');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function gifFrame(gif) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', gif, '-frames:v', '1', '-vf', 'scale=' + W + ':' + H + ':flags=neighbor', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const img = new E.Img(W, H); img.data.set(buf.subarray(0, W * H * 3)); return img;
}
function reportFor(id) {
  const f = path.join(reportsDir, id[0] === 'O' ? 'O' : id[0] === 'E' ? 'E4' : id) + '.json';
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
}
const CSS = 'body{margin:0;padding:24px;background:#0d1117;color:#c9d1d9;font:15px/1.45 -apple-system,Segoe UI,Roboto,sans-serif}h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:34px 0 12px;color:#e6edf3;border-bottom:1px solid #30363d;padding-bottom:6px}' +
  '.note{color:#8b949e;margin:0 0 8px;max-width:900px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(440px,1fr));gap:18px}.card{background:#161b22;border:1px solid #30363d;border-radius:8px;padding:10px}' +
  '.card img{width:100%;image-rendering:pixelated;display:block;background:#000;border-radius:4px}.t{font-weight:600;margin:8px 0 2px}.e{color:#c9d1d9}.m{color:#8b949e;font-size:13px;margin-top:4px}.compare{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}' +
  '.more{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}.more figure{margin:0}.more figcaption{color:#8b949e;font-size:12px;margin-top:2px}' +
  'details{margin-top:8px;font-size:13px}summary{cursor:pointer;color:#58a6ff}details h4{margin:8px 0 2px;font-size:13px;color:#e6edf3}details ul{margin:0;padding-left:18px;color:#c9d1d9}details li{margin:2px 0}a{color:#58a6ff}';
const page = (title, note, body) => '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + CSS + '</style></head><body><h1>' + esc(title) + '</h1><p class="note">' + esc(note) + '</p>' + body + '</body></html>';
function cardHtml(c) {
  const meta = [c.fires ? 'огоньки: ' + c.fires : '', c.seconds + ' с', c.size ? c.size + ' px' : '', 'GIF ' + kb(c.gif)].filter(Boolean).join(' · ');
  let h = '<div class="card"><img src="' + c.id + '.gif" alt=""><div class="t">' + esc(c.title) + '</div><div class="e">' + esc(c.essence) + '</div><div class="m">' + esc(meta) +
    (fs.existsSync(path.join(outDir, c.id + '_strip.png')) ? ' · <a href="' + c.id + '_strip.png">ключевые кадры</a>' : '') + '</div>';
  if (c.more && c.more.length) {
    h += '<div class="more">';
    for (const m of c.more) h += '<figure><img src="' + m.file + '" alt=""><figcaption>' + esc(m.cap) + ' · ' + kb(fs.statSync(path.join(outDir, m.file)).size) + '</figcaption></figure>';
    h += '</div>';
  }
  const r = reportFor(c.id);
  if (r) {
    const ul = (arr) => '<ul>' + (arr || []).map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul>';
    h += '<details><summary>Что сказал исполнитель</summary><h4>Получилось</h4>' + ul(r.works) + '<h4>Не получилось</h4>' + ul(r.problems) + '<h4>Возражения по идее</h4>' + ul(r.objections) + '</details>';
  }
  return h + '</div>';
}
function buildGallery() {
  const ids = sceneIds();
  const cards = [];
  for (const id of ids) {
    const s = require(path.join(scenesDir, id + '.js'));
    const gif = path.join(outDir, id + '.gif');
    cards.push({ id, group: id[0], title: s.title || id, essence: s.essence || '', fires: s.fires || '', seconds: s.seconds, gif: fs.existsSync(gif) ? fs.statSync(gif).size : null, custom: !!(s.w || s.h), size: s.w ? s.w * (s.scale || SCALE) + '×' + s.h * (s.scale || SCALE) : null });
  }
  for (const x of EXTRA) if (fs.existsSync(path.join(outDir, x.id + '.gif'))) cards.push({ ...x, gif: fs.statSync(path.join(outDir, x.id + '.gif')).size, more: (x.more || []).filter((m) => fs.existsSync(path.join(outDir, m.file))) });

  const sections = {};
  for (const g of Object.keys(GROUPS)) {
    const list = cards.filter((c) => c.group === g && c.id !== FEATURED);
    if (!list.length) continue;
    sections[g] = '<h2>' + esc(GROUPS[g]) + '</h2>' + (g === 'O' ? '<div class="compare">' : '<div class="grid">') + list.map(cardHtml).join('') + '</div>';
  }
  const feat = cards.find((c) => c.id === FEATURED);
  const top = feat
    ? '<h2>' + esc(feat.title) + ' — хедер профильного README</h2><p class="note">То, что стоит на github.com/AnDr-WaY. Ниже — лист начертаний буквы Д с образцом владельца.</p><div class="grid">' +
      cardHtml({ ...feat, essence: (feat.essence || '') + ' Буква Д — той же высоты, что остальные: длинные ножки, внизу левая и правая часть соединены.' }).replace('<div class="card">', '<div class="card" style="grid-column:1/-1;max-width:980px">') + '</div>'
    : '';
  const sheets = FONT_SHEETS.filter((f) => fs.existsSync(path.join(outDir, f)));
  const fontSection = sheets.length
    ? '<h2>Буква Д — начертания</h2><p class="note">Сверху — лист «соединена снизу» (варианты 6–9), под каждым его реальный кадр B4. Затем лист без соединения снизу (1–5), лист с образцом владельца, лист 1 — в высоту остальных букв. Лист 2 — высокая, с ножками ниже базовой линии: в сетке такое слово занимает все 7 строк. Текущее начертание задаёт proto/font.json, затем node proto/render.js --all.</p>' +
      sheets.map((f) => '<div class="card"><img src="' + f + '" alt="" style="image-rendering:pixelated"></div>').join('')
    : '';
  fs.writeFileSync(path.join(outDir, 'index.html'), page('НЕ Мандарин — прототипы',
    'Эскизы, а не финал: смотрим идею и ритм, не качество спрайтов. Владелец выбрал ветку B «Свет»; внутри неё варианты равны, ни один не рекомендован. Что смотреть: узнаётся ли первая секунда, читается ли «НЕ Мандарин», хочется ли пересмотреть. В каждой карточке — что сказал исполнитель с чистым контекстом.',
    top + fontSection + Object.values(sections).join('')));
  for (const g of Object.keys(GROUP_PAGES)) {
    const p = GROUP_PAGES[g];
    if (!sections[g]) continue;
    const list = cards.filter((c) => c.group === g).sort((a, b) => (p.first.includes(b.id) ? 1 : 0) - (p.first.includes(a.id) ? 1 : 0));
    fs.writeFileSync(path.join(outDir, p.file), page(p.title, p.note + ' <a href="index.html">Вся галерея</a>',
      '<div class="grid">' + list.map(cardHtml).join('') + '</div>'));
  }
  const items = cards.filter((c) => c.gif != null && !c.custom).map((c) => ({ img: fs.existsSync(path.join(scenesDir, c.id + '.js')) ? drawAt(require(path.join(scenesDir, c.id + '.js')), 0.5) : gifFrame(path.join(outDir, c.id + '.gif')), label: ascii(c.id + ' ' + c.title.replace(/^[A-Z]\d[a-z]?\s*/, '')) }));
  if (items.length) E.sheet(items, { scale: 2, cols: 4 }).save(path.join(outDir, 'ALL.png'));
  console.log(JSON.stringify({ gallery: path.join(outDir, 'index.html'), pages: Object.keys(GROUP_PAGES).filter((g) => sections[g]), cards: cards.length, sheet: items.length }));
}

const args = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
if (args.includes('--gallery')) buildGallery();
else {
  const opts = {};
  for (let i = 0; i < args.length; i++) { if (args[i] === '--fps') opts.fps = +args[++i]; if (args[i] === '--seconds') opts.seconds = +args[++i]; if (args[i] === '--nogif') opts.noGif = true; }
  const ids = args.includes('--all') ? sceneIds() : args.filter((a) => !a.startsWith('--'));
  for (const id of ids) renderScene(id, opts);
}