# VS25 — Декларативный видео- и 3D-плеер уроков

Офлайн-first Android-приложение (React 19 + TypeScript + Vite + Capacitor 6 + Three.js + Sherpa-ONNX Piper TTS).

## Новые возможности JSON-сцены (`schemaVersion: 1`)

### 1. Видеорежим (`actions`)
- `camera`: `{ zoom, panX, panY, panZ, rotate, pitch, fov, durationMs, ease }` — работает и на 2D SVG+Canvas (анимация `viewBox`, поворот сцены и параллакс слоёв `attrs.layer: "bg" | "mid" | "fg"`), и на 3D WebGL-сценах.
- `filter`: `{ invert, hue, saturate, brightness, contrast, blur, durationMs }` — CSS-фильтры с плавным переходом (без покадровой перерисовки).
- `transition`: `{ kind: "fade-black" | "whip-pan" | "dolly-zoom" | "iris", durationMs, color }`.

### 2. Three.js 3D-сцены (`background: "webgl"` + `scene3d`)
- Пресеты 3D-объектов (`scene3d.objects[].kind`): `planetSystem`, `blackhole`, `atom`, `gravityWell`, `dna`, `prism`, `pendulum`.
- Примитивы и кривые: `sphere`, `box`, `cylinder`, `cone`, `torus`, `torusKnot`, `ring`, `plane`, `icosahedron`, `octahedron`, `tube`, `particles`, `group` (поддержка `parentId`, `spin`, `orbit`, `pulse`, `label`).
- 3D-действия: `scene3d_camera` (ключевой кадр `position`, `lookAt`, `fov`) и `scene3d_prop` (изменение `position`, `rotation`, `scale`, `color`, `emissive`, `visible`, `spin`).
- SVG-формулы (`wb_draw`, `wb_text`, `spotlight`, `laser`) и 2D `<canvas>` эффекты (`canvas_glow`, `canvas_particles`, `canvas_wave`) рисуются поверх 3D-сцены.

### 3. Доступность и производительность
- Учитывается `prefers-reduced-motion: reduce` (все длительности анимаций обнуляются).
- `pixelRatio` ограничен `2` (`1` на программном WebGL), используется `RoomEnvironment` и корректный `dispose()` при смене слайда.
