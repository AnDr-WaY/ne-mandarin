'use strict';
// node proto/tools/font-options.js — листы вариантов начертания буквы Д → proto/out/FONT_dash.png, proto/out/FONT_dash2.png
const path = require('path');
const E = require('../engine');

const WORD = 'НЕ МАНДАРИН';
// [id, название, строки глифа (5 — как остальные буквы, 7 — с ножками ниже базовой линии)]
const SHEETS = [
  {
    file: 'FONT_dash.png', title: 'БУКВА Д: ВАРИАНТЫ НАЧЕРТАНИЯ. Д-0 - ТАК СЕЙЧАС. В КЛЕТКАХ СЕТКИ СЛОВУ ХВАТАЕТ МЕСТА',
    options: [
      ['Д-0', 'так сейчас', ['.###.', '..#..', '..#..', '.#.#.', '#...#']],
      ['Д-1', 'уши + тренога', ['#####', '.#.#.', '.#.#.', '.#.#.', '#...#']],
      ['Д-2', 'П на лапах', ['#####', '#...#', '#...#', '#...#', '##.##']],
      ['Д-3', 'классика', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
      ['Д-4', 'уши + лапы', ['#######', '..#.#..', '..#.#..', '..#.#..', '.##.##.']],
      ['Д-5', 'широкая тренога', ['.#####.', '...#...', '..#.#..', '.#...#.', '##...##']],
    ],
  },
  {
    file: 'FONT_dash2.png', title: 'БУКВА Д, ВТОРАЯ ПОПЫТКА: ВЫШЕ ОСТАЛЬНЫХ БУКВ, НОЖКИ НИЖЕ БАЗОВОЙ ЛИНИИ',
    options: [
      ['Д-6', 'Press Start', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
      ['Д-7', 'уши + длинные лапы', ['#######', '..#.#..', '..#.#..', '..#.#..', '..#.#..', '..#.#..', '.##.##.']],
      ['Д-8', 'трапеция', ['.#####.', '..#.#..', '..#.#..', '.#...#.', '.#...#.', '#.....#', '##...##']],
      ['Д-9', 'строгая, узкая', ['#####', '#...#', '#...#', '#...#', '#...#', '#...#', '##.##']],
      ['Д-10', 'рукописная, круглый верх', ['..###..', '.#####.', '.#...#.', '.#...#.', '.#...#.', '.#...#.', '##...##']],
    ],
  },
];
const S = 9, W = 252, HEAD = 16, GAP = 6;

function block([id, name, rows]) {
  E.setGlyph('Д', rows);
  const lh = rows.length * S;
  const h = 14 + lh + 8 + 27 + 4;
  const img = new E.Img(W, h, '#161b22');
  img.text(6, 3, id + '  ' + name + '  (' + rows[0].length + 'x' + rows.length + ')', E.PAL.ink, { scale: 1 });
  img.sprite(6, 14, rows, { '#': E.PAL.lemon }, S);
  img.text(84, 14 + Math.floor((lh - 15) / 2), WORD, E.PAL.lemon, { scale: 3, outline: '#000000' });
  const geo = E.heatmap(img, 20, 14 + lh + 8, { level: (c, r) => (E.hash2(c, r, 5) < 0.25 ? 1 : 0), colors: ['#161b22', '#1f4a2c', E.PAL.gh2, E.PAL.gh3, E.PAL.gh4] });
  const t = E.gridText(geo, WORD, 1);
  for (const p of t.cells) img.rect(geo.cellX(p.c), geo.cellY(p.r), geo.cell, geo.cell, E.PAL.lemon);
  return img;
}
const made = [];
for (const sh of SHEETS) {
  const blocks = sh.options.map(block);
  const cols = 2, rowsN = Math.ceil(blocks.length / cols), H = blocks[0].h;
  const out = new E.Img(cols * W + (cols + 1) * GAP, rowsN * H + (rowsN + 1) * GAP + HEAD, '#0d1117');
  out.text(GAP, 4, sh.title, E.PAL.inkDim, { scale: 1 });
  blocks.forEach((b, i) => out.blit(b, GAP + (i % cols) * (W + GAP), HEAD + GAP + Math.floor(i / cols) * (H + GAP)));
  out.save(path.join(__dirname, '..', 'out', sh.file), 4);
  made.push(sh.file + ' ' + out.w + 'x' + out.h);
}
console.log(JSON.stringify({ made }));