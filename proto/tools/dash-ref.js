'use strict';
// node proto/tools/dash-ref.js [образец.png] — листы кандидатов буквы Д той же высоты, что остальные буквы,
// каждый в своём реальном кадре B4 → proto/out/FONT_dash5.png (соединена снизу), FONT_dash4.png (простые),
// proto/out/FONT_dash3.png (первый лист с образом владельца).
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('../engine');

const T = 0.56, W = 252, GAP = 6, S = 10, WORD = 'НЕ МАНДАРИН', CY0 = 44, CH = 44;
const SHEETS = [
  {
    file: 'FONT_dash5.png', thumb: false,
    title: 'СОЕДИНЕНА СНИЗУ: ЛЕВАЯ И ПРАВАЯ ЧАСТЬ СХОДЯТСЯ ВНИЗУ. ПОД КАЖДЫМ - ЕГО РЕАЛЬНЫЙ КАДР B4',
    cands: [
      ['6', 'длинные ножки, лапы соединены базой с выемкой', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '###.###']],
      ['7', 'лапы в две строки + база с выемкой', ['.#####.', '.#...#.', '.#...#.', '##...##', '###.###']],
      ['8', 'сплошная нижняя перекладина', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '.#####.']],
      ['9', 'широкие перекладины сверху и снизу', ['#######', '.#...#.', '.#...#.', '.#...#.', '#######']],
    ],
  },
  {
    file: 'FONT_dash4.png', thumb: false,
    title: 'НЕ СОЕДИНЕНА СНИЗУ: СОЕДИНЕНА СВЕРХУ, ВНИЗУ ДВЕ НОЖКИ. ПОД КАЖДЫМ - ЕГО РЕАЛЬНЫЙ КАДР B4',
    cands: [
      ['1', 'соединена сверху, две ножки без лап', ['#####', '#...#', '#...#', '#...#', '#...#']],
      ['2', 'две ножки с маленькими лапами', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
      ['3', 'лапы в две строки, не соединены', ['.#####.', '.#...#.', '.#...#.', '##...##', '##...##']],
      ['4', 'перекладина шире ножек, лапы', ['#######', '.#...#.', '.#...#.', '.#...#.', '##...##']],
      ['5', 'узкая: две ножки с лапами', ['.####.', '.#..#.', '.#..#.', '.#..#.', '##..##']],
    ],
  },
  {
    file: 'FONT_dash3.png', thumb: true,
    title: 'ПЕРВЫЙ ЛИСТ С ОБРАЗЦОМ. НИЖЕ - РЕАЛЬНЫЙ КАДР B4',
    cands: [
      ['Д-0', 'так было в начале', ['.###.', '..#..', '..#..', '.#.#.', '#...#']],
      ['P1', 'классика: перекладина + ножки с лапами', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
      ['P5', 'широкая база в две строки', ['.#####.', '.#...#.', '.#...#.', '##...##', '##...##']],
      ['P6', 'сплошная база с выемкой', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '###.###']],
      ['P7', 'ноги с перехватом', ['.#####.', '.#...#.', '..#.#..', '.#...#.', '##...##']],
      ['P8', 'узкая, 6 px', ['.####.', '.#..#.', '.#..#.', '.#..#.', '##..##']],
      ['P9', 'лапы в две строки + база с выемкой', ['.#####.', '.#...#.', '.#...#.', '##...##', '###.###']],
      ['P10', 'P9 с перехватом ног', ['.#####.', '.#...#.', '..#.#..', '##...##', '###.###']],
    ],
  },
];
const CURRENT = E.FONT['Д'].join('|');   // начертание из proto/font.json (или исходное)
const B4PATH = require.resolve('../scenes/B4');

// Сцена B4 строит карту слова один раз при загрузке модуля — для каждого кандидата модуль перезагружается,
// иначе в кадре для всех кандидатов была бы одна и та же буква.
function frameWith(rows) {
  E.setGlyph('Д', rows);
  delete require.cache[B4PATH];
  const B4 = require(B4PATH);
  const frame = new E.Img(240, 135, E.PAL.bgDark);
  B4.draw(frame, T);
  return frame;
}
function row([id, name, rows]) {
  const frame = frameWith(rows);
  const h = 14 + 5 * S + 6 + CH + 4;
  const img = new E.Img(W, h, '#161b22');
  const cur = rows.join('|') === CURRENT;
  img.text(6, 3, id + '  ' + name + (cur ? '  - СТОИТ СЕЙЧАС' : ''), cur ? E.PAL.lemon : E.PAL.ink, { scale: 1 });
  img.sprite(6, 14, rows, { '#': E.PAL.lemon }, S);
  img.text(92, 26, WORD, E.PAL.lemon, { scale: 3, outline: '#000000' });
  const y0 = 14 + 5 * S + 6;
  for (let y = 0; y < CH; y++) for (let x = 0; x < 240; x++) { const c = frame.get(x, CY0 + y); if (c) img.set(6 + x, y0 + y, c); }
  return { img, h, sig: frame.get(140, 60) };
}
function refThumb(REF) {
  try {
    const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', REF]).toString().trim().split(',').map(Number);
    const H = 54, Wd = Math.max(1, Math.round(dims[0] * H / dims[1]));
    const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', REF, '-vf', 'scale=' + Wd + ':' + H + ':flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const im = new E.Img(Wd, H); im.data.set(buf.subarray(0, Wd * H * 3)); return im;
  } catch (e) { return null; }
}
const REF = process.argv[2];
const made = [];
for (const sh of SHEETS) {
  const rowsImg = sh.cands.map(row);
  const HEAD = 66;
  const out = new E.Img(W + 2 * GAP, rowsImg.reduce((a, r) => a + r.h + GAP, 0) + HEAD + GAP, '#0d1117');
  out.text(GAP, 4, sh.title, E.PAL.inkDim, { scale: 1 });
  const ref = sh.thumb && REF ? refThumb(REF) : null;
  if (ref) out.blit(ref, GAP + 4, HEAD - ref.h - 2);
  out.text(GAP + (ref ? ref.w + 10 : 4), HEAD - 24, ref ? 'СЛЕВА - ОБРАЗЕЦ ВЛАДЕЛЬЦА. Д-0 - ТАК БЫЛО В НАЧАЛЕ.' : '', E.PAL.ink, { scale: 1 });
  let y = HEAD;
  for (const r of rowsImg) { out.blit(r.img, GAP, y); y += r.h + GAP; }
  out.save(path.join(__dirname, '..', 'out', sh.file), 4);
  made.push(sh.file + ' ' + out.w + 'x' + out.h);
}
// проверка: кадры кандидатов действительно различаются
const uniq = new Set(SHEETS[0].cands.map((c) => row(c).sig));
E.setGlyph('Д', CURRENT.split('|'));
delete require.cache[B4PATH];
console.log(JSON.stringify({ made, distinctFramesFirstSheet: uniq.size, current: CURRENT }));