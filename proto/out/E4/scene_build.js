// E4-probe — сборка 3D-сцены «пиксельный рендер» (Blender 5.3 через Baku, Psychoscript)
// Параметры (ba script --params): theme = 'light' | 'dark', mode = 'hard' | 'soft'
//   hard — 1 сэмпл TAA (без AA), toon-материалы из палитры PAL, жёсткое солнце
//   soft — 16 сэмплов, обычный diffuse, мягкое солнце (потом Байер-дизер через ffmpeg paletteuse)
import { Vector } from 'mathutils';
const T0 = Date.now();
const OUT = '/Users/andrway/Documents/Проект по умолчанию/код/ne-mandarin/proto/out/E4';
const P = params ?? {};
const THEME = P.theme ?? 'light', MODE = P.mode ?? 'hard';
const SAMPLES = MODE === 'soft' ? 16 : 1;
const TAG = THEME + '_' + MODE;

await ba.session.reset({ width: 240, height: 135, fps: 12, samples: SAMPLES });
const sc = C.scene;
const T_RESET = Date.now();

// ---------- палитра (PAL движка proto/engine.js) ----------
const PAL = { bgDark:'#0d1117', bgDark2:'#161b22', bgPanel:'#21262d', black:'#000000', white:'#ffffff',
  bgLight:'#f6f8fa', gray1:'#d0d7de', gray2:'#8c959f', gh0Light:'#ebedf0',
  gh1:'#9be9a8', gh2:'#40c463', gh3:'#30a14e', gh4:'#216e39',
  lemon:'#ffd23f', lemonLight:'#fff3a8', lemonDark:'#e0a800', lemonDeep:'#a86e00',
  mandarin:'#ff8c1a', mandLight:'#ffc46b', mandDark:'#d95f00', mandDeep:'#8f3a00',
  leaf:'#3fb950', leafDark:'#2a8a3e', fire0:'#fff8c2' };
function h2rgb(h){ const n = parseInt(h.slice(1), 16); return [(n>>16)&255, (n>>8)&255, n&255]; }
function mix(a, b, t){ const A = h2rgb(a), B = h2rgb(b); return '#' + A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join(''); }
function lin(h){ return h2rgb(h).map(v=>{ v/=255; return v<=0.04045 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }); }
function rgba(h){ const c = lin(h); return [c[0], c[1], c[2], 1]; }
function lin1(v){ return v<=0.04045 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }

// ---------- темы ----------
const THEMES = {
  light: {
    worldBg: PAL.gray1, ambient: MODE === 'soft' ? 0.33 : 0, sunE: MODE === 'soft' ? 2.8 : 1,
    floorLight: PAL.bgLight, floorShadow: PAL.gray2,
    gh0: PAL.gh0Light, front: PAL.gh4, side: null,
    lemon: [PAL.lemonDeep, PAL.lemonDark, PAL.lemon, PAL.lemonLight],
    mand:  [PAL.mandDeep, PAL.mandDark, PAL.mandarin, PAL.mandLight],
    txtL:  [PAL.lemonDeep, PAL.lemonDark, PAL.lemon], txtM: [PAL.mandDeep, PAL.mandDark, PAL.mandLight],
    leaf:  PAL.leaf, leafDark: PAL.leafDark,
    sparks: [PAL.mandLight, PAL.mandarin, PAL.mandDark],
    ghCol: [PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4],
  },
  dark: {
    worldBg: PAL.black, ambient: 0, sunE: 1,
    floorLight: PAL.bgDark2, floorShadow: PAL.bgDark,
    gh0: PAL.bgPanel, front: mix(PAL.bgDark2, PAL.black, 0.55), side: mix(PAL.gh4, PAL.bgDark, 0.45),
    lemon: [PAL.lemonDeep, PAL.lemonDark, PAL.lemon, PAL.lemonLight],
    mand:  [PAL.mandDeep, PAL.mandDark, PAL.mandarin, PAL.mandLight],
    txtL:  [PAL.lemonDark, PAL.lemon, PAL.lemonLight], txtM: [PAL.mandDark, PAL.mandarin, PAL.mandLight],
    leaf:  PAL.leaf, leafDark: PAL.leafDark,
    sparks: [PAL.fire0, PAL.lemon, PAL.mandarin],
    ghCol: [PAL.gh1, PAL.gh2, PAL.gh3, PAL.gh4],
  },
};
const TH = THEMES[THEME];

// ---------- рендер ----------
sc.render.engine = 'BLENDER_EEVEE';
sc.eevee.taa_render_samples = SAMPLES;
sc.eevee.use_raytracing = false;
sc.view_settings.view_transform = 'Standard';
sc.view_settings.look = 'None';
sc.view_settings.exposure = 0; sc.view_settings.gamma = 1;
sc.render.image_settings.file_format = 'PNG';
sc.render.image_settings.color_mode = 'RGB';
sc.render.image_settings.color_depth = '8';
sc.render.image_settings.compression = 15;
sc.render.fps = 12; sc.frame_start = 1; sc.frame_end = 48;
const world = sc.world ?? D.worlds.new('World');
sc.world = world; world.use_nodes = true;
const bgNode = world.node_tree.nodes.get('Background');
bgNode.inputs[0].default_value = [1,1,1,1]; bgNode.inputs[1].default_value = 0;
// камера видит цвет фона, освещение от мира — только то, что задано ambient
const wn = world.node_tree.nodes, wl = world.node_tree.links;
const wOut = wn.get('World Output'); const bgCam = wn.new('ShaderNodeBackground'); bgCam.inputs[0].default_value = [0,0,0,1]; const lp = wn.new('ShaderNodeLightPath'); const mixW = wn.new('ShaderNodeMixShader');
wl.new(lp.outputs.get('Is Camera Ray'), mixW.inputs[0]); wl.new(bgNode.outputs[0], mixW.inputs[1]); wl.new(bgCam.outputs[0], mixW.inputs[2]); wl.new(mixW.outputs[0], wOut.inputs.get('Surface'));

// ---------- свет: одно солнце слева-сверху-чуть сзади ----------
const LDIR = Vector([-0.7, 0.12, 1]).normalized().toArray();
const sunData = D.lights.new('Sun', 'SUN');
sunData.energy = TH.sunE; sunData.angle = MODE === 'soft' ? 15*Math.PI/180 : 0.01; sunData.use_shadow = true;
const sun = D.objects.new('Sun', sunData);
sc.collection.objects.link(sun);
sun.rotation_euler = Vector(LDIR).to_track_quat('Z', 'Y').to_euler();

// ---------- камеры ----------
function makeCam(name, loc, target, ortho, scaleOrLens) {
  const cd = D.cameras.new(name); const co = D.objects.new(name, cd);
  sc.collection.objects.link(co); co.location = loc;
  cd.type = ortho ? 'ORTHO' : 'PERSP'; cd.clip_start = 0.1; cd.clip_end = 600; cd.sensor_width = 36;
  if (ortho) cd.ortho_scale = scaleOrLens; else cd.lens = scaleOrLens;
  co.rotation_euler = Vector(target).sub(co.location).to_track_quat('-Z', 'Y').to_euler();
  return co;
}
const D2R = Math.PI/180;
function orbit(target, azDeg, elDeg, dist) {
  const az = azDeg*D2R, el = elDeg*D2R;
  const dir = [Math.sin(az)*Math.cos(el), Math.cos(az)*Math.cos(el), -Math.sin(el)];
  return [target[0] - dir[0]*dist, target[1] - dir[1]*dist, target[2] - dir[2]*dist];
}
const TGT = [0, -5.4, 0];
const camFront = makeCam('CamFront', orbit(TGT, 0, 50, 90), TGT, true, 55);
const camTurn  = makeCam('CamTurn',  orbit([0, -4.2, 0], 16, 50, 90), [0, -4.2, 0], true, 58);
const camPersp = makeCam('CamPersp', [-8, -56, 58], [0, -4.0, 0], false, 50);
const camClose = makeCam('CamClose', orbit([-0.6, -14.4, 2.2], 10, 42, 60), [-0.6, -14.4, 2.2], true, 30);
sc.camera = camFront;

// ---------- материалы ----------
function clearNodes(m) { const n = m.node_tree.nodes; for (const nd of Array.from(n)) if (nd.name !== 'Material Output') n.remove(nd); return { n, l: m.node_tree.links, out: m.node_tree.nodes.get('Material Output').inputs.get('Surface') }; }
function rawMat(name) { // калибровка: Diffuse -> ShaderToRGB -> Emission
  const m = D.materials.new(name); m.use_nodes = true;
  const { n, l, out } = clearNodes(m);
  const d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = [1,1,1,1];
  const s = n.new('ShaderNodeShaderToRGB'); const e = n.new('ShaderNodeEmission');
  l.new(d.outputs[0], s.inputs[0]); l.new(s.outputs.get('Color'), e.inputs.get('Color'));
  l.new(e.outputs.get('Emission'), out);
  return m;
}
function diffMat(name, hex) { // мягкий режим: обычный ламберт
  const m = D.materials.new(name); m.use_nodes = true;
  const { n, l, out } = clearNodes(m);
  const d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = hex ? rgba(hex) : [1,1,1,1];
  l.new(d.outputs[0], out);
  return m;
}
// toon-материал: ступени по cos(theta) = dot(N, L); stops = [[порог, hex], ...] по возрастанию
function toon(name, stops, K, amb) {
  const m = D.materials.new(name); m.use_nodes = true;
  const { n, l, out } = clearNodes(m);
  const d = n.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = [1,1,1,1];
  const s = n.new('ShaderNodeShaderToRGB');
  const bw = n.new('ShaderNodeRGBToBW');
  const sb = n.new('ShaderNodeMath'); sb.operation = 'SUBTRACT'; sb.inputs[1].default_value = amb ?? 0;   // вычесть ambient (soft)
  const dv = n.new('ShaderNodeMath'); dv.operation = 'DIVIDE'; dv.inputs[1].default_value = K;
  const ad = n.new('ShaderNodeMath'); ad.operation = 'ADD'; ad.inputs[1].default_value = 1;
  const d2 = n.new('ShaderNodeMath'); d2.operation = 'DIVIDE'; d2.inputs[1].default_value = 2;
  const rp = n.new('ShaderNodeValToRGB'); const cr = rp.color_ramp; cr.interpolation = 'CONSTANT';
  // cos(theta) -1..1 → 0..1; сначала создаём все элементы, потом (по возрастанию позиции) красим
  const sp = stops.map(st => (st[0] + 1) / 2);
  const base = Array.from(cr.elements); while (base.length > 1) cr.elements.remove(base.pop());   // оставить один элемент
  cr.elements[0].position = sp[0];
  for (let i = 1; i < sp.length; i++) cr.elements.new(sp[i]);
  const els = Array.from(cr.elements);
  if (els.length !== stops.length) throw new Error('ColorRamp: expected ' + stops.length + ' elements, got ' + els.length);
  for (let i = 0; i < els.length; i++) { els[i].position = sp[i]; els[i].color = rgba(stops[i][1]); }
  const em = n.new('ShaderNodeEmission'); em.inputs.get('Strength').default_value = 1;
  l.new(d.outputs[0], s.inputs[0]); l.new(s.outputs.get('Color'), bw.inputs[0]);
  l.new(bw.outputs[0], sb.inputs[0]); l.new(sb.outputs[0], dv.inputs[0]); l.new(dv.outputs[0], ad.inputs[0]); l.new(ad.outputs[0], d2.inputs[0]); l.new(d2.outputs[0], rp.inputs.get('Fac'));
  l.new(rp.outputs.get('Color'), em.inputs.get('Color'));
  l.new(em.outputs.get('Emission'), out);
  return m;
}
function sparkMat() {
  const m = D.materials.new('Spark'); m.use_nodes = true;
  const { n, l, out } = clearNodes(m);
  const oi = n.new('ShaderNodeObjectInfo'); const em = n.new('ShaderNodeEmission');
  em.inputs.get('Strength').default_value = 1;
  l.new(oi.outputs.get('Color'), em.inputs.get('Color'));
  l.new(em.outputs.get('Emission'), out);
  return m;
}

// ---------- меши ----------
function meshObj(name, verts, faces, mats, faceMat) {
  const me = D.meshes.new(name);
  me.from_pydata(verts, [], faces);
  if (faceMat) me.polygons.foreach_set('material_index', faceMat);
  for (const m of mats) me.materials.append(m);
  me.validate(); me.update();
  const ob = D.objects.new(name, me);
  sc.collection.objects.link(ob);
  return ob;
}
function box(V, F, M, x0, y0, z0, x1, y1, z1, mi) {
  const b = V.length;
  V.push([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]);
  const q = (a,b2,c,d)=>{ F.push([b+a,b+b2,b+c,b+d]); M.push(mi); };
  q(0,3,2,1); q(4,5,6,7); q(0,1,5,4); q(1,2,6,5); q(2,3,7,6); q(3,0,4,7);
}
function sphereGeo(seg, rings, fn) { // низкополигональная UV-сфера (flat)
  const V = [], F = [];
  for (let r = 1; r < rings; r++) { const th = Math.PI*r/rings;
    for (let s = 0; s < seg; s++) { const ph = 2*Math.PI*s/seg;
      V.push(fn(Math.sin(th)*Math.cos(ph), Math.sin(th)*Math.sin(ph), Math.cos(th))); } }
  const top = V.length; V.push(fn(0,0,1)); const bot = V.length; V.push(fn(0,0,-1));
  const nr = rings - 1;
  for (let s = 0; s < seg; s++) F.push([top, s, (s+1)%seg]);
  for (let r = 0; r < nr - 1; r++) for (let s = 0; s < seg; s++) {
    const a = r*seg + s, a1 = r*seg + (s+1)%seg, b = (r+1)*seg + s, b1 = (r+1)*seg + (s+1)%seg;
    F.push([a, b, b1, a1]); }
  const lb = (nr-1)*seg;
  for (let s = 0; s < seg; s++) F.push([bot, lb + (s+1)%seg, lb + s]);
  return { V, F };
}
function hash(a, b) { let h = Math.imul(a+1, 73856093) ^ Math.imul(b+1, 19349663) ^ 0x9e3779b9; h = Math.imul(h ^ (h>>>13), 0x5bd1e995); h ^= h>>>15; return (h>>>0)/4294967296; }

// пол-карточка: от заднего края (y=+8.4) вниз за кадр
const floorRaw = rawMat('FloorRaw');
const floor = meshObj('Floor', [[-90,8.4,0],[-90,-90,0],[90,-90,0],[90,8.4,0]], [[0,1,2,3]], [floorRaw]);

// ---------- задник за карточкой (эмиссия цвета фона) ----------
const MBackdrop = (() => { const m = D.materials.new('M_Backdrop'); m.use_nodes = true;
  const { n, l, out } = clearNodes(m); const em = n.new('ShaderNodeEmission'); em.inputs.get('Strength').default_value = 1;
  em.inputs.get('Color').default_value = rgba(TH.worldBg); l.new(em.outputs.get('Emission'), out); return m; })();
const backdrop = meshObj('Backdrop', [[-400,8.4,-0.02],[-400,400,-0.02],[400,400,-0.02],[400,8.4,-0.02]], [[0,1,2,3]], [MBackdrop]);

// ---------- калибровка K: яркость белого диффуза при cos(theta)=1 ----------
let K = 1, calibInfo = null;
{
  await ba.render.frame({ path: OUT + '/_calib.png', attach: 'none' });
  const im = D.images.load(OUT + '/_calib.png');
  const px = new Float32Array(4 * 240 * 135); im.pixels.foreach_get(px);
  // чистый пол перед фруктами: 3-я строка снизу (строка 0 — нижняя), 120-й столбец; медиана трёх точек
  const cand = [40, 120, 200].map(x => lin1(px[4 * (2 * 240 + x)])).sort((a, b) => a - b);
  const vTop = cand[1];
  K = vTop / LDIR[2];     // ShaderToRGB не учитывает ambient мира (проверено), поэтому K одинаков в обоих режимах
  calibInfo = { vTop, cand };
}
// фон мира за карточкой (виден камере) и ambient (для soft)
bgCam.inputs[0].default_value = rgba(TH.worldBg); bgCam.inputs[1].default_value = 1;
if (MODE === 'soft') { bgNode.inputs[0].default_value = [1,1,1,1]; bgNode.inputs[1].default_value = TH.ambient; }

// ---------- материалы сцены ----------
let MFloor, MText, MGh, MLemon, MMand, MLeaf, MSpark;
const AMB = MODE === 'soft' ? TH.ambient : 0;
{
  MText = { lem: toon('M_TxtLemon', [[0, TH.txtL[0]],[0.38, TH.txtL[1]],[0.70, TH.txtL[2]]], K, AMB),
            man: toon('M_TxtMand',   [[0, TH.txtM[0]],[0.38, TH.txtM[1]],[0.70, TH.txtM[2]]], K, AMB) };
  MGh = [ toon('M_gh0', [[0, TH.front],[0.70, TH.gh0]], K, AMB) ];
  for (let k = 1; k <= 4; k++) MGh.push(TH.side
    ? toon('M_gh'+k, [[0, TH.front],[0.38, TH.side],[0.70, TH.ghCol[k-1]]], K, AMB)
    : toon('M_gh'+k, [[0, TH.front],[0.38, TH.ghCol[k-1]]], K, AMB));
  // фрукт: отвёрнутые от света грани (dot<-0.25) → тень у терминатора → основной тон → блик
  const FS = (c) => [[-0.25, c[0]],[0.02, c[1]],[0.16, c[2]],[0.62, c[3]]];
  MLemon = toon('M_Lemon', FS(TH.lemon), K, AMB);
  MMand  = toon('M_Mand',  FS(TH.mand), K, AMB);
  MLeaf  = toon('M_Leaf',  [[0, TH.leafDark],[0.70, TH.leaf]], K, AMB);
}
// пол: в hard — toon (жёсткая тень), в soft — белый ламберт с мягкой тенью (дизер даст ffmpeg paletteuse=bayer)
if (MODE === 'hard') MFloor = toon('M_Floor', [[0, TH.floorShadow], [0.5, TH.floorLight]], K, AMB);
else { MFloor = diffMat('M_Floor', PAL.white); TH.floorLight = PAL.white; }
MSpark = sparkMat();
floor.data.materials.clear(); floor.data.materials.append(MFloor);

// ---------- contribution-сетка 53×7 ----------
const H = [0.10, 0.45, 0.80, 1.15, 1.50];
const WD = [0.35, 0.95, 1.0, 0.9, 1.0, 0.85, 0.45];
function level(c, r) {
  const col = 0.64 + 0.22*Math.sin(c*0.42 + 0.8) + 0.12*Math.sin(c*0.13 + 2.0);
  const u = hash(c, r); const s = col * WD[r] * (0.45 + 0.55*u);
  return s > 0.80 ? 4 : s > 0.62 ? 3 : s > 0.46 ? 2 : s > 0.28 ? 1 : 0;
}
const GV = [], GF = [], GM = []; const hist = [0,0,0,0,0]; const hot = [];
for (let c = 0; c < 53; c++) for (let r = 0; r < 7; r++) {
  const L = level(c, r); hist[L]++;
  const x = c - 26, y = 6 - r, g = 0.39;
  box(GV, GF, GM, x-g, y-g, 0, x+g, y+g, H[L], L);
  if (L >= 3) hot.push([x, y, H[L]]);
}
const grid = meshObj('Grid', GV, GF, MGh, GM);

// ---------- «НЕ МАНДАРИН» кубиками (шрифт mini5 из движка) ----------
const BM = ['#..#.###....#...#..#..#..#..###...#..##..#..#.#..#',
            '#..#.#......##.##.#.#.#..#...#...#.#.#.#.#.##.#..#',
            '####.##.....#.#.#.###.####...#...###.##..##.#.####',
            '#..#.#......#...#.#.#.#..#..#.#..#.#.#...#..#.#..#',
            '#..#.###....#...#.#.#.#..#.#...#.#.#...#..#.#..#'];
const TV = [], TF = [], TM = []; let cells = 0;
for (let row = 0; row < 5; row++) for (let col = 0; col < 49; col++) {
  if (BM[row][col] !== '#') continue; cells++;
  const x = col - 24, y = -1.5 - row, g = 0.39, mi = col <= 6 ? 0 : 1;
  box(TV, TF, TM, x-g, y-g, 0, x+g, y+g, 0.55, mi);
}
const text = meshObj('Text', TV, TF, [MText.lem, MText.man], TM);

// ---------- лимон (вытянутый, с носиками) ----------
const LA = 5.0, LB = 3.3, LC = 3.1, TILT = 10*Math.PI/180;
function lemonPt(x, y, z) {
  const ax = Math.abs(x);
  const nose = Math.pow(Math.max(0, (ax - 0.76) / 0.24), 2) * (x > 0 ? 0.30 : 0.15);
  const X = x*LA*(1+nose), Y = y*LB*(1 + 0.05*(1-ax)), Z = z*LC;
  return [X*Math.cos(TILT) + Z*Math.sin(TILT), Y, -X*Math.sin(TILT) + Z*Math.cos(TILT)];
}
const lg = sphereGeo(14, 9, lemonPt);
let minZ = Infinity; for (const v of lg.V) minZ = Math.min(minZ, v[2]);
const lemon = meshObj('Lemon', lg.V.map(v => [v[0], v[1], v[2]-minZ]), lg.F, [MLemon]);
lemon.location = [-7.2, -14.6, 0];

// ---------- мандарин (сплюснутый шар + листик + черешок) ----------
const MR = 3.7, MSZ = 0.86;
const mg = sphereGeo(14, 9, (x,y,z) => [x*MR, y*MR, z*MR*MSZ]);
const MV = mg.V.map(v => [v[0], v[1], v[2]+MR*MSZ]), MFc = mg.F.map(f => f.slice()), MM = mg.F.map(()=>0);
const T = [0.15, 0, 2*MR*MSZ - 0.15];
const d = [1, 0.25, 0.55], dl = Math.hypot(...d); for (let i=0;i<3;i++) d[i]/=dl;
const w = [-0.243, 0.970, 0], LL = 2.7, WW = 1.05;
const p0 = T, p1 = [T[0]+0.45*LL*d[0]+0.5*WW*w[0], T[1]+0.45*LL*d[1]+0.5*WW*w[1], T[2]+0.45*LL*d[2]+0.5*WW*w[2]];
const p2 = [T[0]+LL*d[0], T[1]+LL*d[1], T[2]+LL*d[2]];
const p3 = [T[0]+0.45*LL*d[0]-0.5*WW*w[0], T[1]+0.45*LL*d[1]-0.5*WW*w[1], T[2]+0.45*LL*d[2]-0.5*WW*w[2]];
const b0 = MV.length; MV.push(p0, p1, p2, p3);
MFc.push([b0, b0+3, b0+2], [b0, b0+2, b0+1]); MM.push(1, 1);
box(MV, MFc, MM, -0.25, -0.25, 2*MR*MSZ - 0.35, 0.35, 0.25, 2*MR*MSZ + 0.25, 2);  // черешок
const mandarin = meshObj('Mandarin', MV, MFc, [MMand, MLeaf, MLeaf], MM);
mandarin.location = [6.4, -14.2, 0];

// ---------- огоньки: 12 эмиссивных кубиков над «горячими» клетками ----------
const sparks = [];
for (let i = 0; i < 12; i++) {
  const cell = hot[Math.floor(hash(i, 77) * hot.length) % hot.length];
  const V = [], F = [], M = []; box(V, F, M, -0.28, -0.28, -0.28, 0.28, 0.28, 0.28, 0);
  const ob = meshObj('Spark' + i, V, F, [MSpark], M);
  ob.location = [cell[0], cell[1], -3];
  ob.color = rgba(TH.sparks[0]);
  sparks.push({ ob, bx: cell[0], by: cell[1], bz: cell[2], ph: (i*0.618034) % 1, dx: Math.sin(i*2.3), dy: Math.cos(i*1.7) });
}

// ---------- анимация (периоды кратны 48 кадрам → бесшовный луп) ----------
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x-a)/(b-a))); return x*x*(3-2*x); };
function jump(ob, p, h, stretch) {
  const s1 = ss(0, 0.10, p) * (1 - ss(0.10, 0.17, p));
  const s2 = ss(0.72, 0.76, p) * (1 - ss(0.80, 0.96, p));
  const q = Math.min(1, Math.max(0, (p - 0.12) / 0.60));
  const air = p > 0.12 && p < 0.72;
  const e = ss(0.12, 0.2, p) * (1 - ss(0.58, 0.72, p));
  ob.location = [ob['base_x'], ob['base_y'], air ? h * 4*q*(1-q) : 0];
  const sq = s1 + s2;
  ob.scale = [1 + 0.10*sq - stretch*0.5*e, 1 + 0.10*sq - stretch*0.5*e, 1 - 0.18*sq + stretch*e];
}
lemon['base_x'] = lemon.location[0]; lemon['base_y'] = lemon.location[1];
mandarin['base_x'] = mandarin.location[0]; mandarin['base_y'] = mandarin.location[1];
const SPARKC = TH.sparks;
for (let f = 1; f <= 49; f++) {           // 49-й ключ = 1-й (для проверки лупа), рендерим 1..48
  const p = ((f - 1) % 48) / 48;
  jump(lemon, p, 3.4, 0.10);
  lemon.keyframe_insert('location', {frame: f}); lemon.keyframe_insert('scale', {frame: f});
  jump(mandarin, (p + 0.5) % 1, 1.5, 0.06);
  mandarin.keyframe_insert('location', {frame: f}); mandarin.keyframe_insert('scale', {frame: f});
  for (const s of sparks) {
    const u = (((f - 1) % 24) + s.ph * 24) % 24 / 24;
    if (u < 0.85) {
      const rise = u * 4.2;
      s.ob.location = [s.bx + s.dx * u * 0.9, s.by + s.dy * u * 0.9, s.bz + 0.3 + rise];
      s.ob.color = rgba(SPARKC[u < 0.22 ? 0 : u < 0.5 ? 1 : 2]);
    } else { s.ob.location = [s.bx, s.by, -3]; s.ob.color = rgba(SPARKC[2]); }
    s.ob.keyframe_insert('location', {frame: f}); s.ob.keyframe_insert('color', {frame: f});
  }
}
// ---------- (опция) камера медленно объезжает: params.orbit = амплитуда азимута, град ----------
const ORB = Number(P.orbit ?? 0);
if (ORB > 0) {
  for (let f = 1; f <= 48; f++) {
    const az = ORB * Math.sin(2 * Math.PI * (f - 1) / 48);
    camFront.location = orbit(TGT, az, 50, 90);
    camFront.rotation_euler = Vector(TGT).sub(camFront.location).to_track_quat('-Z', 'Y').to_euler();
    camFront.keyframe_insert('location', {frame: f}); camFront.keyframe_insert('rotation_euler', {frame: f});
  }
}
sc.frame_set(1);

// ---------- пробные кадры ----------
const shots = {};
for (const [nm, cam] of [['front', camFront], ['turn', camTurn], ['persp', camPersp], ['close', camClose]]) {
  sc.camera = cam;
  const r = await ba.render.frame({ path: OUT + '/E4_' + TAG + '_' + nm + '.png', attach: 'none' });
  shots[nm] = { ms: r.render_ms, path: r.path, warnings: r.warnings ?? r.degraded_warnings ?? null };
}
sc.camera = camFront;
const loopShot = await ba.render.frame({ path: OUT + '/E4_' + TAG + '_loop49.png', attach: 'none', frame: 49 });
sc.frame_set(1);
sc.camera = camFront;
const sv = await ba.session.save({ path: OUT + '/E4_' + TAG + '.blend' });
return {
  tag: TAG, build_ms: Date.now() - T_RESET, total_ms: Date.now() - T0, reset_ms: T_RESET - T0,
  K, calibInfo, samples: SAMPLES, shots, loop49: loopShot.path, blend: { path: sv.path, bytes: sv.bytes },
  objects: Array.from(D.objects).length,
  counts: { gridCells: 53*7, hist, textCells: cells, lemonFaces: lg.F.length, hot: hot.length },
};
