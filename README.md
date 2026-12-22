# VS25 — 3D-видеоплеер и интерактивная платформа уроков

Офлайн-first Android-приложение (React 19 + TypeScript + Vite 8 + Capacitor 6 + Three.js 0.188 + Sherpa-ONNX Piper TTS).

В APK **нет встроенных `.glb`-моделей** — весь каталог 3D-ассетов хранится отдельно (локально на устройстве или онлайн по ссылкам), поэтому приложение остаётся лёгким, а уроки могут свободно использовать тысячи моделей.

## Возможности (v6)

### 1. Кинематографичный видеорежим (`format: "vs25-video-v1"`)
Единый JSON-файл урока превращается в озвученный 3D-фильм (`src/engine/video/MoviePlayer.tsx`):
- **5 режимов 3D-сцены** (`scene`):
  - `sound` — **акустическая студия** (`src/engine/video/fx3d/soundWavesScene.ts`): 4 реальные `.glb`-модели **в одном кадре одновременно** (акустическая гитара с 6 анимированными струнами и медиатором, студийный динамик, альт-саксофон, осциллограф с живым CRT-экраном). Режиссёрские планы (`fxVariant`): `wide`, `pluck`, `standing`, `harmonic`, `airwave`, `speaker`, `sax`, `oscilloscope`, `wavelength`, `chord`, `finale`.
  - `glb` — загрузка любой одиночной `.glb`-модели из `lesson.assets[]` (`src/engine/video/fx3d/glbScene.ts`).
  - `rocket` — процедурный старт ракеты с шейдерным пламенем и орбитальным выходом (`rocketScene.ts`).
  - `collision` — упругий/неупругий удар тележек, сохранение импульса (`collisionScene.ts`).
  - `field` — 3D-поле импульса силы `F(t)` со сканером и вектором (`fieldScene.ts`).
- **Рендер без засвета (v6):** на сценах `sound` и `glb` отключён `UnrealBloomPass`, снижена экспозиция (`0.90`) и интенсивность окружения (`0.34`), ограничено `envMapIntensity` на материалах GLB — текстуры выглядят чётко и естественно.
- **Камера (`cameraRig.ts`):** жесты pinch-to-zoom, орбита, свободный режим, двойной тап (сброс), поддержка макро-подлётов вплотную к объекту (минимальная дистанция `1.4`).
- **Двухголосая озвучка:** чередование `teacher` / `student`, синхронная подсветка слов, паузы на задачи у доски (`boardProblem`), тесты (`quiz`), конспект (`notebook`) и интерактивную лабораторию (`pauseForLab`).
- **Формулы и телеметрия:** KaTeX-формулы и карточки физических величин поверх кадра.

### 2. Внешний каталог 3D-моделей (`assetCatalogService.ts`)
Порядок поиска каждой модели (`resolveModelSource`):
1. **Локально (офлайн):** `/storage/emulated/0/Download/vs25/models/<id>.glb` (если пользователь синхронизировал папку уроков).
2. **Онлайн-репозиторий ассетов:** базовый URL `VS25-assets`, задаваемый в Настройках.
3. **Прямой URL из `lesson.assets[].url`** (например, CDN Mint CC0 / Polyfork CC BY 4.0).

При генерации видеоурока ИИ получает компактную сводку **до 24 паспортов** моделей, подходящих под тему урока, чтобы не выдумывать несуществующие `id`.

### 3. Импорт и папки уроков
- Готовые JSON-уроки кладутся в `/storage/emulated/0/Download/vs25/lessons/` и импортируются в приложении (`folderPackService.ts`).
- Локальные `.glb` для офлайн-просмотра кладутся в `/storage/emulated/0/Download/vs25/models/`.
- Поддерживается также прежний слайд-формат уроков (`schemaVersion: 1`, `src/engine/Player.tsx`, `threeStage.ts`).

### 4. Совместимость со слайд-форматом (`schemaVersion: 1`)
- `actions`: `camera` (параллакс `bg`/`mid`/`fg` и 3D), `filter`, `transition` (`fade-black`, `whip-pan`, `dolly-zoom`, `iris`).
- `background: "webgl"` + `scene3d`: пресеты `planetSystem`, `blackhole`, `atom`, `gravityWell`, `dna`, `prism`, `pendulum` и базовые примитивы.
- `prefers-reduced-motion: reduce`, `pixelRatio <= 2`, `RoomEnvironment` и полный `dispose()` при смене сцены.

## Структура проекта

```text
src/
  screens/                  # Экраны: Каталог, Генерация, Профили, Прогресс, Настройки
  services/
    assetCatalogService.ts  # Индекс 3D-моделей, офлайн/онлайн-резолвер, промпт паспортов для ИИ
    folderPackService.ts    # Импорт папок уроков и локальное сканирование моделей
    lessonGenerator.ts      # Генерация JSON-видеоуроков (vs25-video-v1) и слайд-уроков
    ttsService.ts           # Офлайн-озвучка (Piper / системный TTS)
  engine/
    video/
      videoSchema.ts        # Zod-схема формата vs25-video-v1 и оценка длительности речи
      videoClock.ts         # Таймлайн, маркеры, главы, срезы фраз
      MoviePlayer.tsx       # Плеер видеоуроков
      fx3d/
        VideoStage3D.tsx    # WebGL-сцена, профили света (zero-glare для GLB/sound), bloom для симуляций
        cameraRig.ts        # Риг кинокамеры (авто/свободная, pinch-to-zoom, макро до 1.4)
        soundWavesScene.ts  # 4 GLB-модели в одной акустической студии + анимация струн и CRT
        glbScene.ts         # Универсальная сцена для одиночной внешней GLB-модели
        rocketScene.ts      # Ракета и реактивный импульс
        collisionScene.ts   # Столкновения тележек
        fieldScene.ts       # Поле импульса силы F(t)
        ohmCircuitScene.ts  # 3D-лаборатория «Закон Ома» (источник, ключ, лампа, реостат, A/V)
    core/                   # Движок классических слайд-уроков (schemaVersion: 1)
```

## Разработка и проверка

```bash
npm install
npm run dev          # локальный сервер на порту 3000
npm run lint         # проверка типов: tsc --noEmit
npm test             # юнит-тесты: vitest run
npm run build        # продакшн-сборка: vite build
```

Сборка Android APK запускается автоматически через GitHub Actions при пуше в ветку `main`.
