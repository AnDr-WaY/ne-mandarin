// Пример сцены: показывает все хелперы движка. Копируй как шаблон.
const E = require('../engine');
const { PAL, tw, ease, lerp, blink, hash2, heatmap, gridText, lemon, mandarin, shadow, flame, spark, lamp, textWidth, glow } = E;

module.exports = {
  id: '_example',
  title: 'Пример сцены (API движка)',
  essence: 'Сетка, текст в сетке, фрукты, пламя, искра, лампа, заголовок с обводкой.',
  fires: 'все',
  seconds: 6, fps: 12, bg: PAL.bgDark,
  // img — холст 240x135. t — время в долях лупа, 0 <= t < 1. Функция чистая: зависит только от t.
  draw(img, t) {
    E.text(img, 120 - textWidth('НЕ МАНДАРИН', 3) / 2, 6, 'НЕ МАНДАРИН', PAL.lemon, { scale: 3, outline: '#000000' });
    const geo = heatmap(img, 14, 88, { level: (c, r) => Math.floor(hash2(c, r, 3) * 5), flash: (c, r) => (hash2(c, r, 9) < 0.03 && blink(t, 4)) ? PAL.lemon : null });
    const txt = gridText(geo, 'НЕ МАНДАРИН', 1);
    const n = txt.cells.length, k = Math.floor(ease(tw(t, 0.1, 0.6)) * n);
    txt.cells.slice(0, k).forEach((p) => img.rect(geo.cellX(p.c), geo.cellY(p.r), geo.cell, geo.cell, PAL.lemon));

    shadow(img, 40, 56, 16); lemon(img, 40, 44, 12);
    shadow(img, 90, 56, 15); mandarin(img, 90, 45, 11);
    shadow(img, 130, 56, 6); lemon(img, 130, 51, 4);
    shadow(img, 155, 56, 6); mandarin(img, 155, 51, 4);

    flame(img, 180, 70, 22, 28 * (0.6 + 0.4 * Math.sin(t * 6.28318)), t, 1);
    spark(img, 210, 40, (t * 3) % 1);
    lamp(img, 225, 60, 2, PAL.lamp, PAL.lampGlow, blink(t, 2));
    glow(img, 210, 20, 10, PAL.blue, 0.5);

    // пример спрайта строками
    const rows = ['..#..', '.###.', '#####', '.###.', '..#..'];
    img.sprite(8, 8, rows, { '#': PAL.cyan });
  },
};