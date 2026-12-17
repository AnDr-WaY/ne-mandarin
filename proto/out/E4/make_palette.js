// E4-probe: палитры PNG (1×N) для точного маппинга кадров на PAL в ffmpeg paletteuse.
// Запуск из папки проекта: node proto/out/E4/make_palette.js
'use strict';
const path = require('path');
const E = require('../../engine');
const P = E.PAL;
const mix = (a, b, t) => { const c = E.mix(a, b, t); return Array.isArray(c) ? '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('') : c; };
const PAL = {
  light: [P.gray1, P.bgLight, P.gray2, P.gh0Light, P.gh1, P.gh2, P.gh3, P.gh4,
          P.lemonLight, P.lemon, P.lemonDark, P.lemonDeep, P.mandLight, P.mandarin, P.mandDark, P.mandDeep, P.leaf, P.leafDark],
  dark:  [P.black, P.bgDark, P.bgDark2, P.bgPanel, mix(P.bgDark2, P.black, 0.55), mix(P.gh4, P.bgDark, 0.45),
          P.gh1, P.gh2, P.gh3, P.gh4, P.lemonLight, P.lemon, P.lemonDark, P.lemonDeep, P.mandLight, P.mandarin, P.mandDark, P.mandDeep,
          P.leaf, P.leafDark, P.fire0],
  soft:  [P.white, P.gray1, P.gray2, P.shadow, P.gh0Light, P.gh1, P.gh2, P.gh3, P.gh4,
          P.lemonLight, P.lemon, P.lemonDark, P.lemonDeep, P.mandLight, P.mandarin, P.mandDark, P.mandDeep, P.leaf, P.leafDark],
};
const out = path.join(__dirname);
for (const [name, cols] of Object.entries(PAL)) {
  // ffmpeg paletteuse требует палитру ровно 256 пикселей: 16×16, свободные — пурпурный (не встречается в кадрах)
  const img = new E.Img(16, 16, '#ff00ff');
  cols.forEach((c, i) => img.set(i % 16, Math.floor(i / 16), c));
  img.save(path.join(out, 'palette_' + name + '.png'), 1);
  console.log(name, cols.length, cols.join(' '));
}
