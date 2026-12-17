# Движок прототипов (proto/engine.js) — API

Без зависимостей (только Node). Подключение: `const E = require('../engine');`
Холст — логические пиксели **240×135** (16:9). Рендер апскейлит ×4 до 960×540 ближайшими пикселями.

## Файл сцены `proto/scenes/<ID>.js`
```js
const E = require('../engine');
module.exports = {
  id: 'A1',                         // = имени файла
  title: 'A1 «Змейка-стрик»',       // для галереи
  essence: 'одна строка ≤ 120 симв. — суть варианта для галереи',
  fires: 'пламя',                   // какие огоньки показаны: 'пламя' | 'лампочки' | 'искры' | 'нет'
  seconds: 8, fps: 12,              // 6–10 секунд, 12 fps
  bg: E.PAL.bgDark,
  draw(img, t) { /* ... */ },       // t ∈ [0,1) — доля лупа. ЧИСТАЯ функция: только от t.
};
```
`draw` не имеет состояния: никаких `Math.random`, `Date`, счётчиков. Всё, что меняется во времени, — функция от `t`.
Тогда луп бесшовный: кадр `t=0` идёт сразу за последним кадром без склейки. Всё периодично по `t` с периодом 1.

## Запуск (из папки проекта)
```
node proto/render.js <ID> --nogif   → proto/out/<ID>_strip.png  (4 ключевых кадра, быстро)
node proto/render.js <ID>           → proto/out/<ID>_strip.png + proto/out/<ID>.gif
```
Посмотреть: `tools.read({ path: "<проект>/proto/out/<ID>_strip.png" })` — картинка вернётся вложением в результат.

## Холст `Img` (240×135)
- `img.set(x,y,цвет)` · `img.get(x,y)` · `img.clear(цвет)`
- `img.rect(x,y,w,h,цвет)` · `img.frame(x,y,w,h,цвет)` (рамка 1 px) · `img.line(x0,y0,x1,y1,цвет)`
- `img.ellipse(cx,cy,rx,ry,цвет)` · `img.circle(cx,cy,r,цвет)`
- `img.dither(x,y,w,h,цвет,amount,order=4)` — доля `amount` (0..1) пикселей красится в цвет; `amount` может быть функцией `(x,y)=>0..1`
- `img.fill(x,y,w,h,fn)` — `fn(x,y)` возвращает цвет или `null`
- `img.sprite(x,y,rows,pal,scale=1)` — `rows` вида `['.##.','####']`, `pal` вида `{'#': цвет}`
- `img.blit(otherImg,x,y)` · `new E.Img(w,h,bg)` · `img.save(file, scale)`

## Цвета
`E.PAL.*` — общая палитра: `bgDark bgDark2 bgPanel bgPanel2 bgLight white black ink inkDim shadow gh0..gh4 gh0Light lemon lemonLight lemonDark lemonDeep mandarin mandLight mandDark mandDeep leaf leafDark fire0..fire4 red green blue purple cyan yellow lamp lampGlow neon brick brickDark brickLight sewer sewerLight water waterDark waterLight sky sky2 building building2 window windowOff gray1..gray4`.
`E.mix(a,b,t)` — промежуточный цвет, `E.rgb([r,g,b])`. Используй PAL (и mix от него): так GIF лёгкий, а все варианты в одной гамме.
Фон выбирай по идее: тёмный `PAL.bgDark` или светлую карточку `PAL.bgLight`.

## Шрифт mini5 (высота 5 px, заглавные, кириллица + латиница + цифры)
- `E.text(img, x, y, str, цвет, { scale: 2..4, outline: PAL.black, outlineWidth: 1 })` → ширина в px
- `E.textWidth(str, scale, spacing)` — для центрирования: `x = 120 - E.textWidth(s, 3) / 2`
- `E.textBitmap(str, spacing)` → 5 строк из `#` и `.` — для своих крупных букв / клеток
Другое начертание буквы: `E.setGlyph('Д', ['#####', ...])` (5 строк — как остальные буквы, или 7 строк — высокая, с ножками ниже базовой линии; в сетке такое слово поднимается на строку вверх) или файл `proto/font.json` вида `{"Д": ["#####", ".#.#.", ".#.#.", ".#.#.", "#..."]}` — действует на все сцены. Лист вариантов буквы Д: `node proto/tools/font-options.js` → `proto/out/FONT_dash.png`.
Строчные приводятся к заглавным. Есть `А-Я` (Ё=Е, Й=И), `A-Z`, `0-9`, `. , : ; ! ? - _ / " ' ( ) [ ] < > = + * # $ % → ✓ × ♥ …`

## Сетка GitHub (53 недели × 7 дней)
```js
const geo = E.heatmap(img, x0, y0, {
  cols: 53, rows: 7, cell: 3, gap: 1,            // по умолчанию; шаг клетки 4 px
  level: (c, r) => 0..4,                          // уровень (может зависеть от t через замыкание)
  colors: [5 цветов], empty: цвет,                // по умолчанию зелёный GitHub
  mode: 'github' | 'dither',                      // dither — уровень как плотность точек одного цвета
  flash: (c, r) => цвет | null,                   // подсветка клетки поверх
});
geo.cellX(c), geo.cellY(r), geo.cell, geo.gap, geo.cols, geo.rows, geo.w (212), geo.h (27)
```
Ширина сетки 212 px → `x0 = 14` ставит её по центру; высота 27 px.
Текст клетками сетки: `const t = E.gridText(geo, 'НЕ МАНДАРИН', 1)` → `{ cells: [{c, r}], width }`; буквы высотой 5 клеток, по центру, строка сетки `row` (1 = строки 1–5). «НЕ МАНДАРИН» занимает 49 колонок из 53.

## Фрукты и эффекты
- `E.shadow(img, cx, y, rx, цвет?, amount?, order?)` — дизерная тень как на аватарке. Рисовать ДО фрукта.
- `E.lemon(img, cx, cy, r, { tilt?, base?, light?, dark?, deep? })` — лимон с бликом и дизерными переходами
- `E.mandarin(img, cx, cy, r, { leaf?, ... })` — мандарин с листиком
- `E.flame(img, x, baseY, w, h, t, seed)` — пламя, само мигает по `t`; `x` — левый край, `baseY` — нижний ряд (не включается)
- `E.spark(img, x, y, age)` — искра: `age` 0..1, вспышка крестом → точка → гаснет
- `E.lamp(img, cx, cy, r, цвет?, ореол?, on?, off?)` — лампочка размером `2r+1` с дизерным ореолом
- `E.glow(img, cx, cy, r, цвет, amount?)` — дизерное свечение; рисовать до спрайтов

## Время и шум (всё периодично по t)
- `E.tw(t, t0, t1)` — прогресс 0..1 между моментами t0 и t1 (в долях лупа), вне — 0 или 1
- `E.ease(x)` · `E.easeOut(x)` · `E.easeIn(x)` · `E.lerp(a,b,x)` · `E.clamp(v,a,b)`
- `E.pingpong(x)` — туда-обратно · `E.blink(t, n, duty=0.5)` — n вспышек за луп
- `E.pnoise(x, t, seed)` — гладкий шум 0..1 · `E.hash2(x, y, seed)` — детерминированный «случайный» 0..1
- `E.bayer(x, y, order)` — порог дизера 0..1
Движение без склейки: позиция = периодическая функция от `t` (угол `2π·t`), либо объект уходит за край и в этот же момент появляется с другого.

## Сборки
`E.strip([{img, label}], { scale })` → Img · `E.sheet([{img, label}], { scale, cols })` → Img

## Требования к эскизу
- Первая секунда: видно, о чём вариант (сетку, город, конвейер, терминал — узнаётся сразу).
- Слово «НЕ МАНДАРИН» появляется хотя бы в одном такте и читается (вне сетки — `scale ≥ 2`, с обводкой на пёстром фоне).
- Только PAL (+ mix): не больше ~40 цветов в кадре. GIF ≤ 3 МБ; если больше — `fps: 10` или меньше движения.
- Рабочий цикл: написал → `node proto/render.js <ID> --nogif` → посмотрел `_strip.png` → поправил. Минимум два просмотра.