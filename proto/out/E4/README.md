# E4 — техническая проба: пиксель-арт рендером 3D (Blender 5.3 через Baku)

Итог: `../E4.gif` — 960×540, 48 кадров, 12 fps (4 с), луп бесшовный (кадр 49 = кадр 1, PSNR inf).

## Как получается «пиксельный рендер»
1. `scene_build.js` (Psychoscript, запускается в сессии Baku `E4-probe`) собирает сцену: пол-карточка, contribution-сетка 53×7
   из кубиков (5 уровней = высота + цвет GitHub), «НЕ МАНДАРИН» кубиками по битмапу шрифта mini5 движка, низкополигональные
   лимон (14×9 граней, с носиками) и мандарин (+ листик), 12 «огоньков»-кубиков, солнце, 4 камеры, ключи анимации на 48 кадров.
2. EEVEE, **1 сэмпл TAA** (без антиалиасинга), плоские грани, материалы toon: `Diffuse → Shader to RGB → пороги по cos(θ) → Emission`,
   цвета — PAL из `proto/engine.js`. Рендер кадра — 240×135 (`render.sequence`).
3. `post.sh`: маппинг на точную палитру PAL (`ffmpeg paletteuse`, палитра-PNG из `make_palette.js`) →
   `scale=960:540:flags=neighbor` (×4 ближайшими) → GIF (`palettegen/paletteuse, dither=none`).

```sh
ba --session E4-probe script --root <этот каталог> --params '{"theme":"light","mode":"hard"}' - < scene_build.js
ba --session E4-probe render.sequence --out_dir <этот каталог>/light_hard/raw --frame_start 1 --frame_end 48
./post.sh light_hard light none 0 12
```

Параметры: `theme` = light (карточка как на аватарке) | dark (GitHub dark); `mode` = hard (1 сэмпл, жёсткая тень, без дизера) |
soft (16 сэмплов, мягкое солнце 15°, тень с полутенью → Байер-дизер в `post.sh`); `orbit` = амплитуда азимута камеры, град.

## Варианты
| файл | что | кадр | 48 кадров | GIF |
|---|---|---|---|---|
| `../E4.gif` = `light_hard/E4_light_hard.gif` | светлая тема, hard, фронтальная ортокамера, прыжки | 33 мс | 1.75 с | 161 КБ |
| `../E4_dark.gif` = `dark_hard/E4_dark_hard.gif` | тёмная тема, hard | 37 мс | 1.79 с | 162 КБ |
| `../E4_dither.gif` = `light_soft/E4_light_soft.gif` | светлая, soft + Байер-дизер тени (bayer_scale=2) | 80 мс | 3.87 с | 237 КБ |
| `light_hard_orbit/E4_light_hard_orbit.gif` | светлая, hard, камера объезжает ±14° | 36 мс | 1.73 с | 980 КБ |

Статичные кадры: `E4_<tag>_{front,turn,persp,close}.png` — исходные 240×135, `*_x4.png` — 960×540 после палитры.
`../E4_sheet.png` — контактный лист (front / turn / persp / dither / крупный план hard / крупный план soft), `../E4_strip.png` — 8 кадров лупа.
Палитры: `palette_{light,dark,soft}.png` (16×16, первые N — PAL).

Цветов в кадре: light hard 18, dark hard 20, light soft 19 (все — из PAL; без паса маппинки рендер даёт 87–96 оттенков из-за округления 8 бит).
Сцены: `E4_light_hard.blend`, `E4_dark_hard.blend`, `E4_light_soft.blend` (orbit воспроизводится параметром `orbit`).
