import { validateLesson, type Lesson } from '../engine/core/schema';

/**
 * Фильм-урок VS25 «Аврора: падение мимо Земли».
 * Сцены-шоты как в кино: establishing shot, dolly-in, tracking, whip-pan,
 * iris, крановый откат в финале. Актёры — готовые .glb из баз (Poly Pizza
 * CC0: астронавт, звездолёт) и собственные научные модели VS25 (планетная
 * система, ракета, антенна, чёрная дыра), лежат локально в public/models/.
 * Физика сюжета: орбита = свободное падение с боковой скоростью.
 */

type Obj = Record<string, unknown>;

const el = (id: string, kind: string, attrs: Record<string, string | number>, parentId?: string) => ({
  id, kind, attrs, ...(parentId ? { parentId } : {}),
});
const wbText = (x: number, y: number, text: string, size = 15, color = '#e2e8f0', blocking = true) => ({
  type: 'wb_text', x, y, text, size, color, blocking,
});
const sp = (text: string, cues?: Array<{ at: number; actionId: string }>) => ({
  type: 'speech', text, blocking: true, ...(cues ? { cues } : {}),
});
const cam = (zoom: number, panX: number, panY: number, durationMs: number, blocking = false, rotate = 0, pitch = 0) => ({
  type: 'camera', zoom, panX, panY, panZ: 0, rotate, pitch, durationMs, ease: 'easeInOutCubic', blocking,
});
const cam3d = (position: [number, number, number], lookAt: [number, number, number], durationMs: number, fov = 48) => ({
  type: 'scene3d_camera', position, lookAt, fov, durationMs, ease: 'easeInOutCubic',
});
const quiz = (question: string, options: string[], correctIndex: number, hint: string, explanation: string) => ({
  type: 'wait_user', prompt: question, blocking: true,
  quiz: { question, options: options.map((text, i) => ({ text, correct: i === correctIndex })), hint, explanation },
});
const gltf = (id: string, url: string, radius: number, position: [number, number, number], extra: Obj = {}): Obj => ({
  id, kind: 'gltf', url, radius, position, rotation: [0, 0, 0], scale: 1, label: id, ...extra,
});
const proc = (id: string, kind: string, extra: Obj = {}): Obj => ({ id, kind, ...extra });

const slides: unknown[] = [
  // 1 — Титул. Fade-in из чёрного, частицы, дрейф камеры, планета с кольцом.
  {
    id: 'film-1', title: 'Аврора', subtitle: 'Фильм-урок VS25 · падение мимо Земли', background: 'sky',
    content: { width: 400, height: 300, elements: [
      el('f1-star1', 'circle', { cx: 60, cy: 70, r: 3, fill: '#e2e8f0' }),
      el('f1-star2', 'circle', { cx: 330, cy: 52, r: 2.5, fill: '#bae6fd' }),
      el('f1-star3', 'circle', { cx: 205, cy: 40, r: 2, fill: '#fde68a' }),
      el('f1-planet', 'circle', { cx: 318, cy: 200, r: 27, fill: '#38bdf8' }),
      el('f1-ring', 'ellipse', { cx: 318, cy: 200, rx: 46, ry: 12, fill: 'none', stroke: '#a5f3fc', 'stroke-width': 2 }),
      el('f1-moon', 'circle', { cx: 60, cy: 232, r: 12, fill: '#e2e8f0' }),
    ]},
    actions: [
      { type: 'transition', kind: 'fade-black', durationMs: 900, color: '#000000' },
      { type: 'canvas_particles', path: [[16, 36], [200, 96], [384, 36]], count: 34, color: '#bae6fd', size: 2.6, cycleMs: 5000 },
      { type: 'ambient_twinkle', targetId: 'f1-star1', baseOpacity: 0.35, amplitude: 0.55, periodMs: 2400 },
      { type: 'ambient_orbit', targetId: 'f1-moon', cx: 150, cy: 190, rx: 130, ry: 62, periodMs: 17000 },
      cam(1.16, -16, 8, 4600),
      wbText(200, 122, 'АВРОРА', 34, '#f1f5f9', false),
      wbText(200, 152, 'падение мимо Земли', 16, '#a5f3fc', false),
      sp('Наш фильм невелик: один корабль, один космонавт и одна планета. Но в нём спрятана главная тайна механики — почему тела, которые падают, никогда не долетают до Земли.'),
      { type: 'laser', id: 'f1-laser', x: 318, y: 200, blocking: false },
      wbText(318, 252, 'планета с кольцом', 14, '#7dd3fc'),
      sp('Смотрите внимательно: всё, что вы увидите дальше, — не трюки и не монтажные склейки. Камера, свет и движение честно исполняет движок урока, а физику мы разберём по ходу полёта — кадр за кадром.'),
      sp('Имена в титрах в конце: режиссёр — вы, потому что именно ваш палец ведёт камеру. А теперь — отрыв от Земли.'),
    ],
  },
  // 2 — Establishing shot: вся Солнечная система (своя модель), dolly-in.
  {
    id: 'film-2', title: 'Вся система', subtitle: 'Кадр 2 · широкий план', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 700,
      cameraPos: [15, 8, 17], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        gltf('system', './models/vs25-planetary.glb', 5.2, [0, 0, 0], { label: 'Солнечная система' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'iris', durationMs: 1100, color: '#000000' },
      cam3d([12, 6, 14], [0, 0, 0], 6200, 50),
      wbText(200, 48, 'широкий план: дом, в котором мы живём', 16, '#a5f3fc', false),
      sp('Общий план. В центре — Солнце, вокруг по орбитам расходятся восемь планет. Обратите внимание: каждая планета несётся со своей скоростью, и ни одна не похожа на соседку по ритму.'),
      sp('Это не художественная условность: чем ближе планета к Солнцу, тем быстрее она мчится. Меркурий обгоняет всех, Нептун ползёт медленнее в сотни раз — так велит закон, который мы скоро увидим в действии.'),
      { type: 'scene3d_camera', id: 'f2-push', position: [7.5, 3.6, 10], lookAt: [0, 0, 0], fov: 46, durationMs: 4200, ease: 'easeInOutCubic' },
      sp('Камера приближается, и герои нашей истории выходят из тени: впереди — старт. Но сначала посмотрите, как вообще можно улететь отсюда, не упав обратно.'),
    ],
  },
  // 3 — Старт: ракета (своя модель) уходит вверх, камера снизу-вверх, launch по cue.
  {
    id: 'film-3', title: 'Старт', subtitle: 'Кадр 3 · нижний ракурс', background: 'webgl',
    scene3d: {
      clearColor: '#071022', starfieldCount: 300, fogDensity: 0.012,
      cameraPos: [6.5, 0.4, 8.5], cameraLookAt: [0, 0.6, 0], fov: 50,
      objects: [
        proc('ground', 'sphere', { position: [0, -13.5, 0], radius: 12, color: '#1e3a5f', roughness: 0.9, label: 'Земля' }),
        gltf('rocket', './models/vs25-rocket.glb', 1.7, [0, -0.6, 0], { label: 'Ракета «Аврора»' }),
      ],
    },
    content: { width: 400, height: 300, elements: [] },
    actions: [
      { type: 'transition', kind: 'fade-black', durationMs: 700, color: '#000000' },
      cam3d([4.4, 0.9, 6.2], [0, 1.2, 0], 3800, 52),
      wbText(200, 44, 'СТАРТ', 20, '#f1f5f9', false),
      sp('Три. Два. Один. Двигатели ракеты «Аврора» выходят на полную тягу, и корабль отрывается от стартового стола — колонна огня уносит его вверх быстрее, чем успевает сработать секундомер у космодрома.', [{ at: 0.78, actionId: 'snd-launch' }]),
      { type: 'play_sound', id: 'snd-launch', sound: 'launch' },
      { type: 'scene3d_prop', id: 'rocket-up', targetId: 'rocket', position: [0, 4.2, 0], durationMs: 5200 },
      sp('Смотрите, как ракета набирает высоту: сначала медленно, потом всё быстрее. Топливо сгорает, масса падает, тяга тащит корабль против земного притяжения — и счётчик скорости на борту уже показывает километры в секунду.'),
      { type: 'play_sound', id: 'snd-whoosh1', sound: 'whoosh' },
      sp('На высоте ста километров корабль ещё летит на двигателях. Но дальше начинается главное: двигатель замолчит, а полёт продолжится. Как — об этом следующий кадр.'),
    ],
  },
  // 4 — Орбита: корабль (Poly Pizza) летит вбок мимо Земли (tracking shot).
  {
    id: 'film-4', title: 'Боковая скорость', subtitle: 'Кадр 4 · следящий план', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 600,
      cameraPos: [7, 3.4, 9], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        proc('earth', 'sphere', { position: [0, 0, 0], radius: 2.1, color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.35, label: 'Земля' }),
        proc('moon4', 'sphere', { position: [4.4, 1.2, -1], radius: 0.45, color: '#cbd5e1', label: 'Луна', orbit: { center: [0, 0, 0], rx: 4.4, ry: 0.9, rz: 3.6, periodMs: 30000 } }),
        gltf('spaceship', './models/spaceship.glb', 0.95, [-4.8, 1.1, 0.5], { label: 'Корабль «Аврора»' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'whip-pan', durationMs: 650, color: '#000000' },
      cam3d([5.6, 2.8, 7.8], [0, 0.2, 0], 3400, 50),
      wbText(200, 46, 'орбита: падение вбок', 17, '#a5f3fc', false),
      sp('Вот ключевой момент фильма. Двигатель отключён, корабль больше никто не толкает. Единственная сила, которая на него действует, — притяжение Земли, направленное вниз, к центру планеты.', [{ at: 0.55, actionId: 'ship-fly' }]),
      { type: 'scene3d_prop', id: 'ship-fly', targetId: 'spaceship', position: [4.9, 1.9, -0.8], rotation: [0, -38, 0], durationMs: 6400 },
      sp('Но скорость у корабля огромная — почти восемь километров в секунду, и направлена она вбок, по касательной. Пока корабль «падает» вниз, он одновременно улетает вбок — и планета под ним успевает изогнуться прочь.'),
      { type: 'laser', id: 'f4-laser', x: 220, y: 130, anchorId: 'spaceship', blocking: false },
      sp('Поэтому Луна тоже не падает: Луна — такой же корабль без двигателя, она падает на Землю уже миллионы лет и всё время промахивается. Орбита — это вечное падение с постоянным промахом.'),
    ],
  },
  // 5 — Герой: астронавт (Poly Pizza, анимирован) в открытом космосе, dolly-in.
  {
    id: 'film-5', title: 'Невесомость', subtitle: 'Кадр 5 · герой крупным планом', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 500,
      cameraPos: [5.5, 2.4, 7.5], cameraLookAt: [0, 0, 0], fov: 48,
      objects: [
        proc('earth5', 'sphere', { position: [6.5, 2.2, -6.5], radius: 1.7, color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.35, label: 'Земля' }),
        proc('ring5', 'torus', { position: [0, 0, -2.2], radius: 2.7, tubeRadius: 0.12, color: '#64748b', metalness: 0.8, roughness: 0.3, rotation: [18, 0, 0] }),
        gltf('astronaut', './models/astronaut.glb', 1.45, [0, 0, 0], { rotation: [0, 24, 0], label: 'Космонавт' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'fade-black', durationMs: 800, color: '#000000' },
      cam3d([3.1, 1.4, 4.4], [0, 0, 0], 5200, 46),
      wbText(200, 46, 'невесомость — это падение', 17, '#a5f3fc', false),
      sp('Знакомьтесь, герой фильма. Он парит в невесомости не потому, что притяжение здесь выключилось: на орбите оно почти такое же сильное, как на поверхности Земли.'),
      { type: 'scene3d_prop', id: 'astro-drift', targetId: 'astronaut', position: [0.55, 0.35, 0.2], rotation: [0, 52, 0], durationMs: 5200 },
      sp('Космонавт, станция и все вещи вокруг падают на Землю с одинаковым ускорением — падают вместе, как пассажир и его чемодан в свободно падающем лифте. Поэтому внутри корабля всё висит в воздухе.'),
      sp('Анимированные жесты героя — не украшение: реальный astronaut на настоящей орбите точно так же разворачивается толчком от стены и планирует к иллюминатору.'),
    ],
  },
  // 6 — Диаграмма разбора: 2D-полёт, вектор скорости, формула первой космической.
  {
    id: 'film-6', title: 'Разбор полёта', subtitle: 'Кадр 6 · схема крупно', background: 'grid',
    content: { width: 400, height: 300, elements: [
      el('f6-hdr', 'text', { x: 200, y: 24, text: 'ОРБИТА = ПАДЕНИЕ ВБОК', fill: '#22d3ee', 'font-size': 13, 'font-weight': 800, 'text-anchor': 'middle' }),
      el('f6-earth', 'circle', { cx: 82, cy: 218, r: 40, fill: '#1d4ed8', stroke: '#93c5fd', 'stroke-width': 2 }),
      el('f6-tangent', 'line', { x1: 82, y1: 150, x2: 330, y2: 150, stroke: '#475569', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }),
      el('f6-down', 'line', { x1: 150, y1: 120, x2: 150, y2: 178, stroke: '#f87171', 'stroke-width': 2.5 }),
      el('f6-orbit', 'path', { d: 'M 150 120 Q 235 92 318 132', fill: 'none', stroke: '#34d399', 'stroke-width': 2, 'stroke-dasharray': '6 4', opacity: 0.8 }),
      el('f6-vec', 'path', { d: 'M 150 120 L 150 120', fill: 'none', stroke: '#a78bfa', 'stroke-width': 3 }),
      el('f6-shot', 'circle', { cx: 150, cy: 120, r: 8, fill: '#fb923c', stroke: '#ffedd5', 'stroke-width': 1.5 }),
      el('f6-moon', 'circle', { cx: 318, cy: 132, r: 10, fill: '#e2e8f0' }),
    ]},
    actions: [
      { type: 'transition', kind: 'whip-pan', durationMs: 600, color: '#000000' },
      cam(1.1, -8, 6, 3200),
      wbText(200, 52, 'разложим движение на две составляющие', 16, '#f1f5f9', false),
      sp('Стоп кадр. Остановим фильм и разберём полёт на составляющие: скорость корабля горизонтальна — это касательная стрелка, — а ускорение свободного падения направлено вниз, к центру Земли.'),
      { type: 'motion_projectile', id: 'f6-proj', targetId: 'f6-shot', angle: 0, speed: 17, g: 9.81, startX: 150, startY: 120, scaleX: 3.1, scaleY: 3.1, durationMs: 3400, blocking: true },
      { type: 'motion_vector', targetId: 'f6-vec', followId: 'f6-shot', kind: 'vy', scale: 0.9 },
      sp('Горизонтальная составляющая скорости не меняется: её никто не толкает. Вертикальная же каждую секунду растёт, потому что корабль непрерывно падает. Итог — дуга орбиты: падение вниз плюс унос вбок.'),
      { type: 'wb_formula', tex: 'v_1 = \\sqrt{\\frac{GM}{r}}', x: 200, y: 252, size: 30, color: '#fde68a', blocking: true },
      sp('Если боковая скорость ровно такая, траектория замкнётся в круг. Посчитайте на досуге: для высоты орбиты станции это почти восемь километров в секунду — быстрее пули в десять раз.'),
    ],
  },
  // 7 — Квиз зрителя.
  {
    id: 'film-7', title: 'Выбор зрителя', subtitle: 'Кадр 7 · пауза', background: 'stars',
    content: { width: 400, height: 300, elements: [
      el('f7-earth', 'circle', { cx: 200, cy: 190, r: 52, fill: '#1d4ed8', stroke: '#93c5fd', 'stroke-width': 2 }),
      el('f7-moon', 'circle', { cx: 200, cy: 78, r: 13, fill: '#e2e8f0' }),
      el('f7-orbit', 'ellipse', { cx: 200, cy: 190, rx: 130, ry: 112, fill: 'none', stroke: '#34d399', 'stroke-width': 1.8, 'stroke-dasharray': '6 4', opacity: 0.7 }),
    ]},
    actions: [
      { type: 'transition', kind: 'iris', durationMs: 900, color: '#000000' },
      cam(1.08, 0, -6, 3600),
      wbText(200, 40, 'пауза: ваше решение', 18, '#f1f5f9', false),
      sp('Фильм останавливается, и выбор теперь за вами. Луна обращается вокруг Земли уже четыре миллиарда лет. Что с ней происходит на самом деле — выберите ответ.'),
      quiz('Почему Луна не падает на Землю?', ['Она слишком далеко, притяжение там не работает', 'Она летит вбок так быстро, что всё время промахивается мимо Земли', 'Её удерживает золотое кольцо орбиты'], 1, 'Вспомните кадр с кораблём: падение плюс боковая скорость.', 'Луна — как наш корабль: она падает на Землю каждую секунду, но её боковая скорость уносит её ровно настолько, насколько Земля успевает изогнуться прочь. Поэтому падение никогда не заканчивается.'),
      sp('Верный ответ — второй. Притяжение Луны к Земле ничуть не слабее земного к Луне: они тянут друг друга одинаково, просто Земля тяжелее в восемьдесят один раз и почти неподвижна.'),
    ],
  },
  // 8 — Станция на эллиптической орбите: обмен энергией (своя процедурная группа).
  {
    id: 'film-8', title: 'Энергия на орбите', subtitle: 'Кадр 8 · эллиптика', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 550,
      cameraPos: [8, 4, 10], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        proc('earth8', 'sphere', { position: [0, 0, 0], radius: 1.6, color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.35, label: 'Земля' }),
        proc('station', 'group', { position: [0, 0, 0], orbit: { center: [0, 0, 0], rx: 3.6, ry: 0.8, rz: 2.6, periodMs: 20000 } }),
        proc('stationBody', 'cylinder', { parentId: 'station', position: [3.6, 0, 0], radius: 0.22, height: 1.5, rotation: [0, 0, 90], color: '#cbd5e1', metalness: 0.7, roughness: 0.35 }),
        proc('panelA', 'box', { parentId: 'station', position: [3.6, 0, 1.15], width: 2.0, height: 0.05, depth: 0.7, color: '#2563eb', metalness: 0.8, roughness: 0.3 }),
        proc('panelB', 'box', { parentId: 'station', position: [3.6, 0, -1.15], width: 2.0, height: 0.05, depth: 0.7, color: '#2563eb', metalness: 0.8, roughness: 0.3 }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'fade-black', durationMs: 750, color: '#000000' },
      cam3d([6.8, 3.2, 8.8], [0, 0, 0], 3600, 50),
      wbText(200, 46, 'перигей — быстро и низко · апогей — медленно и высоко', 15, '#a5f3fc', false),
      sp('Теперь орбита не круг, а эллипс — обычный случай. Когда станция ближе к Земле, скорость максимальна: запас кинетической энергии велик, потенциальной — мал.'),
      { type: 'scene3d_camera', id: 'cam-apogee', position: [4.6, 1.4, 6.4], lookAt: [1.6, 0, 0], fov: 46, durationMs: 3200, ease: 'easeInOutCubic' },
      sp('Когда станция уходит в апогей, картина обратная: скорость мала, а потенциальная энергия максимальна. Станция как будто поднялась на холм и вот-вот покатится обратно — и сумма двух энергий при этом постоянна.', [{ at: 0.35, actionId: 'cam-apogee' }]),
      sp('Этот вечный обмен энергиями — двигатель без двигателя: ракета один раз подняла станцию, а дальше гравитация сама меняет скорость без единого литра топлива.'),
    ],
  },
  // 9 — Радиотелескоп (своя модель): парабола собирает сигнал, задержка света.
  {
    id: 'film-9', title: 'Сигнал домой', subtitle: 'Кадр 9 · наземный план', background: 'webgl',
    scene3d: {
      clearColor: '#081426', starfieldCount: 350, fogDensity: 0.014,
      cameraPos: [7.5, 4.5, 9], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        proc('earth9', 'sphere', { position: [6.5, 2.5, -4], radius: 1.25, color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.35, label: 'Земля' }),
        gltf('antenna', './models/vs25-antenna.glb', 1.9, [-1.7, -1.1, 0], { label: 'Радиотелескоп' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'dolly-zoom', durationMs: 900, color: '#000000' },
      cam3d([4.6, 3.4, 6.8], [-0.6, 0, 0], 4600, 48),
      wbText(200, 46, 'парабола собирает сигнал в фокус', 16, '#a5f3fc', false),
      sp('Наземный план. Гигантское зеркало радиотелескопа — та же парабола, что в школьной задаче: волны, параллельные оси, сходятся точно в фокусе, где стоит приёмник. Геометрия здесь — буквально антенна.'),
      { type: 'filter', id: 'f9-dim', invert: 0, hue: 0, saturate: 1.15, brightness: 0.72, contrast: 1.1, blur: 0, durationMs: 1600 },
      sp('Фильтр приглушает кадр, как будто наступила ночь и экипаж спит. Сигнал от корабля до Земли летит не мгновенно: радиоволна идёт со скоростью света, и в зависимости от расстояния ожидание — от трёх до двадцати двух минут в одну сторону.', [{ at: 0.3, actionId: 'f9-dim' }]),
      { type: 'filter', invert: 0, hue: 0, saturate: 1, brightness: 1, contrast: 1, blur: 0, durationMs: 1400 },
      sp('Свет возвращает кадр в норму — рассвет следующего дня на орбите. Корабль уже на посадочной траектории, и гравитация снова забирает своё.'),
    ],
  },
  // 10 — Торможение: звездолёт (Poly Pizza) снижается к Земле, whoosh, тепло.
  {
    id: 'film-10', title: 'Возвращение', subtitle: 'Кадр 10 · посадка', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 550,
      cameraPos: [7.5, 3.6, 9.5], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        proc('earth10', 'sphere', { position: [0, 0, 0], radius: 2.3, color: '#2563eb', emissive: '#1d4ed8', emissiveIntensity: 0.3, label: 'Земля' }),
        gltf('spaceship', './models/spaceship.glb', 0.95, [5.2, 2.8, 0.4], { label: 'Корабль «Аврора»' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'whip-pan', durationMs: 650, color: '#000000' },
      cam3d([6.2, 3, 8.2], [0.6, 0.4, 0], 3400, 50),
      wbText(200, 46, 'тормозной импульс', 17, '#f1f5f9', false),
      sp('Финальный манёвр: корабль разворачивает двигатель против скорости и тормозит. Скорость падает ниже первой космической, и орбита перестаёт быть кругом — корабль начинает снижаться.', [{ at: 0.45, actionId: 'ship-descend' }]),
      { type: 'scene3d_prop', id: 'ship-descend', targetId: 'spaceship', position: [2.3, 1.0, 0], rotation: [0, -45, 0], durationMs: 5600 },
      { type: 'play_sound', id: 'snd-whoosh2', sound: 'whoosh' },
      sp('Вход в атмосферу: воздух на скорости восьми километров в секунду работает тормозом мощнее любого двигателя. Кинетическая энергия превращается в тепло — сотни миллионов джоулей на каждом килограмме обшивки.', [{ at: 0.25, actionId: 'snd-whoosh2' }]),
      { type: 'filter', hue: 24, saturate: 1.25, brightness: 1.05, durationMs: 1800 },
      sp('Кадр теплеет не от фильтра ради красоты: обшивка раскаляется именно так, как показывает тепловая съёмка настоящих возвращений. Парашюты раскроются на скорости звука — это уже другая сцена.'),
    ],
  },
  // 11 — Чёрная дыра (своя модель): вторая космическая скорость, квиз.
  {
    id: 'film-11', title: 'Точка невозврата', subtitle: 'Кадр 11 · глубокий космос', background: 'webgl',
    scene3d: {
      clearColor: '#02030a', starfieldCount: 800, fogDensity: 0.01,
      cameraPos: [11, 5.5, 13], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        gltf('blackhole', './models/vs25-blackhole.glb', 2.7, [0, 0, 0], { label: 'Чёрная дыра' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'iris', durationMs: 1200, color: '#000000' },
      cam3d([4.8, 2.4, 6.6], [0, 0, 0], 6600, 46),
      wbText(200, 46, 'если скорость больше второй космической', 17, '#f1f5f9', false),
      sp('Бонусная сцена после титров почти состоялась: а что, если разогнаться ещё сильнее? Тогда кинетической энергии хватит, чтобы догнать убегающую Землю и уйти навсегда. Порог называется второй космической скоростью.'),
      { type: 'wb_formula', tex: 'v_2 = \\sqrt{\\frac{2GM}{r}} = \\sqrt{2}\\,v_1', x: 200, y: 252, size: 28, color: '#fde68a', blocking: true },
      sp('Заметьте: вторая космическая ровно в корень из двух раз больше первой. У Земли это одиннадцать километров в секунду — быстрее орбитальной почти в полтора раза.'),
      quiz('Что будет с кораблём, если его скорость превысит вторую космическую у Земли?', ['Он упадёт на Землю быстрее обычного', 'Он навсегда улетит от Земли по разомкнутой траектории', 'Он остановится и повиснет в невесомости'], 1, 'Вспомните формулу: энергии хватает на уход в бесконечность.', 'Кинетической энергии хватит на всю потенциальную энергию притяжения до бесконечности — корабль уйдёт навсегда, и Земля его больше не удержит.'),
      sp('А у чёрной дыры вторая космическая скорость на её поверхности равняется скорости света — поэтому оттуда не возвращается даже свет. Наша модель честно показывает эту границу: фотонное кольцо на полутора радиусах Шварцшильда.'),
    ],
  },
  // 12 — Финал: крановый откат, вся труппа в кадре, титры.
  {
    id: 'film-12', title: 'Титры', subtitle: 'Кадр 12 · финал', background: 'webgl',
    scene3d: {
      clearColor: '#040716', starfieldCount: 650,
      cameraPos: [9, 4.5, 11], cameraLookAt: [0, 0, 0], fov: 50,
      objects: [
        gltf('system', './models/vs25-planetary.glb', 4.6, [0, 0, 0], { label: 'Солнечная система' }),
        gltf('astronaut', './models/astronaut.glb', 0.85, [3.1, 1.3, 1.2], { label: 'Космонавт' }),
        gltf('spaceship', './models/spaceship.glb', 0.8, [-3.2, -1.0, 1.0], { label: 'Корабль «Аврора»' }),
      ],
    },
    actions: [
      { type: 'transition', kind: 'fade-black', durationMs: 900, color: '#000000' },
      cam3d([13, 7, 16], [0, 0, 0], 6800, 50),
      wbText(200, 96, 'АВРОРА', 26, '#f1f5f9', false),
      wbText(200, 128, 'падение мимо Земли', 15, '#a5f3fc', false),
      sp('Камера уходит вверх и назад, и вся труппа остаётся в кадре: система, корабль и космонавт. Запомните главную мысль фильма одной формулой — она сейчас появится на экране.'),
      { type: 'wb_formula', tex: 'F = G\\frac{mM}{r^2}', x: 200, y: 176, size: 32, color: '#fde68a', blocking: true },
      { type: 'play_sound', id: 'snd-ding', sound: 'ding' },
      sp('Сила тяготения зависит от масс и квадрата расстояния. А орбита — это красивый способ падать вечно: вниз — гравитация, вбок — скорость, и итог — круг, который никогда не заканчивается.', [{ at: 0.2, actionId: 'snd-ding' }]),
      wbText(200, 222, 'режиссёр — движок VS25 · камера — ваш палец', 13, '#94a3b8', false),
      wbText(200, 244, 'актёры: Poly Pizza (CC0) и модели VS25', 13, '#94a3b8', false),
      sp('Спасибо за просмотр. Если захотите продолжить — откройте конспект в уроке «Механика: всё сразу», там каждый кадр этого фильма разобран на формулы и лабораторные эксперименты. До новых орбит!'),
    ],
  },
];

export const filmLesson: Lesson = validateLesson({
  schemaVersion: 1,
  id: 'film-aurora',
  title: 'Аврора: падение мимо Земли — фильм-урок VS25',
  subject: 'physics',
  grade: 9,
  slides,
});
