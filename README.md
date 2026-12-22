# VS25 — интерактивные 3D-фильмы-уроки для школы

Офлайн-first Android-приложение: **React 19 + TypeScript 5.8 + Vite 8 + Capacitor 6 + Three.js 0.188 + Zod 4 + Vitest 5**.
Озвучка — **системный Android TTS** (`android.speech.tts.TextToSpeech`): RuVoice, Silero, RHVoice, Google Offline, Vocalizer. Sherpa-ONNX/Piper в сборке нет.

**В приложении нет встроенных сцен и вшитых 3D-моделей.** Единственная 3D-сцена — `glb`: она показывает внешнюю `.glb`-модель, которую ИИ выбирает по паспортам каталога и записывает в `lesson.assets[]` (облачный URL). В APK моделей нет; при желании скрипт скачивает выбранные модели в локальную папку `Download/vs25/models/<id>.glb` для офлайна.

---

## Как всё работает

### 1. Точка входа и экраны

`src/main.tsx` → `src/App.tsx`. Экраны в `src/screens/`:

| Экран | Назначение |
|---|---|
| `CatalogScreen` | Список уроков (`getAllLessons()`), импорт `.json/.zip`, подключение папки `Download/vs25`, запуск плеера. |
| `GenerateScreen` | Генерация урока через LLM: план + слайд-урок (`generateLessonMulti`) или **интерактивный 3D-фильм** (`generateVideoLesson`). |
| `ProfilesScreen` | Профили учеников/учителя, PIN (SHA-256 с солью), роли. |
| `ProgressScreen` | Попытки, оценки, журнал, экспорт CSV, синк в PocketBase. |
| `SettingsScreen` | Провайдеры LLM и ключи, системный голос TTS, база моделей (`syncRemoteAssetIndex`). |

Уроки двух форматов: **`vs25-video-v1`** (видеоурок-фильм, плеер `MoviePlayer.tsx`) и **`schemaVersion: 1`** (классический слайд-урок, плеер `Player.tsx` + `src/engine/core/*`). `CatalogScreen` выбирает плеер по `isVideoLesson(json)`.

### 2. Плеер видеоурока (`src/engine/video/`)

`MoviePlayer.tsx`:

1. `timeMs` → `findActiveCue` / `findActiveChapter` находят активную реплику и главу.
2. Озвучка: `ttsService.speakAndAwait(...)` → системный TTS; `sliceCueAtTime` режет фразу по словам при перемотке; прогресс речи двигает `timeMs` и подсветку слов.
3. `computeFxPhase(cue, timeMs)` → `phaseRef` (0..1) → `VideoStage3D` каждый кадр вызывает `glbScene.update(phase)` и `rig.applyShot(...)`.
4. `VideoStage3D` монтирует `buildGlbScene(scene, asset)` по `assetId` активной реплики (`lesson.assets.find(a => a.id === cue.assetId)`; если `assetId` нет — первый asset).
5. Интерактивные оверлеи: `SubtitleAndHud` (субтитры, KaTeX-формула, telemetry), `BoardProblemOverlay`, `NotebookPauseOverlay` / `NotebookDrawer`, `QuizPauseOverlay`, `CinemaHud`.

Время реплик — оценочное (`estimateSpeechMs(text) = max(3200, words × 465)`), при генерации пересчитывается автоматически.

### 3. Единственная 3D-сцена — `glb` (`src/engine/video/fx3d/glbScene.ts`)

Это не «выставка моделей», а постановочная сцена:

- Загружает героя (`assetId`) и до 5 реквизитов (`props`: `assetId`, `position [x,y,z]`, `rotation`, `scale`, `spin` рад/с, `bob`) — всё это внешние облачные `.glb` из `lesson.assets[]`.
- Автоматически центрирует и масштабирует каждую модель по bounding box (герой `3.2 / maxDim`, реквизит `2.0 / maxDim`), ставит на пол (`min.y → 0`), учитывает `asset.position` и `asset.yGroundOffset`.
- Процедурные эффекты сцены (`effect`): `steam` (пар), `embers` (искры костра), `sparks`, `cold` (снежная дымка), `heat` (тепловая рябь) — частицы на CanvasTexture, без вшитых моделей.
- **Живой фон (`timeOfDay`, `weather`):** процедурное небо (рассвет/день/закат/сумерки/ночь), солнце/луна, звёзды (Points), облака-спрайты с дрейфом, силуэты хвойного леса, туман, снег/дождь — всё рисуется кодом, без файлов.
- **События-взаимодействия (`actions`):** до 8 действий на реплику с фазой `at` (0..1), целью `hero`/`prop-0`…/`all`, видом `move`/`rotate`/`scale`/`pulse`/`glow`/`shake`, параметрами `to`/`amplitude`/`duration`; модели реагируют на происходящее (пульс, свечение, подъём, дрожь).
- Планы камеры (`cameraPreset`): `orbit`, `wide`, `closeup`, `low`, `top`; движение задаёт фаза `fxFrom → fxTo` (0..1).
- Подиум сцены, сетка, туман, HemisphereLight + key/rim свет (без Bloom).
- **Zero-Glare:** рендер напрямую (`renderer.render(scene, camera)`), без Bloom и EffectComposer; `toneMappingExposure = 0.90`, `scene.environmentIntensity = 0.34`; у материалов `envMapIntensity = 0.28`, `roughness >= 0.48`, `metalness <= 0.45`.
- Камера (`cameraRig.ts`): `ShotSpec` (не `CameraShot`), pinch/колесо/орбита/двойной тап, `freeDist >= 1.6` (минимальная дистанция 1.4).
- `dispose()` освобождает геометрии, материалы, текстуры и удаляет дерево из сцены.

Встроенных сцен `sound`, `ohm`, `rocket`, `collision`, `field` и их оверлеев (`OhmLabOverlay`, `OhmTriangleOverlay`, `CollisionLabOverlay`) больше нет.

### 4. Интерактив в видеоуроке

Поля реплики `cues[]`:

| Поле | Что делает |
|---|---|
| `quiz: { id, question, options[3–4], correctIndex, explanation, wrongHints? }` | Пауза-тест после озвучки. |
| `boardProblem: { id, title, condition, steps[≥2] }` | Пошаговый разбор задачи у доски (`label`, `text`, `tex?`, `highlight?: normal/given/si/hint/key/warn`). |
| `notebook: { id, heading, body, tex? }` + `pauseForNote: true` | Стоп-кадр «Запиши в тетрадь» с ожиданием ученика. |
| `formula: { tex, caption? }` | KaTeX-формула на HUD (если нет `boardProblem`). |
| `telemetry: [{ label, value, unit? }]` | Карточки величин (до 4 на реплику). |
| `trueFalse: { id, statement, isTrue, explanation, hint? }` | Контрольное утверждение «верно/неверно» с объяснением. |
| `numeric: { id, question, unit?, answer, tolerance?, hint?, solution? }` | Задача с вводом числового ответа (допуск, подсказка, разбор). |
| `table: { title?, columns, rows, highlightRow?, note? }` | Таблица в кадре: строки кликабельны — работа с табличными данными. |
| `actions` / `timeOfDay` / `weather` | События-взаимодействия и атмосфера (см. выше). |
| `props: [{ assetId, position?, rotation?, scale?, spin?, bob? }]` | Реквизит сцены: до 5 внешних моделей рядом с героем. |
| `effect: 'steam' \| 'embers' \| 'sparks' \| 'cold' \| 'heat' \| 'none'` | Процедурный эффект сцены. |
| `cameraPreset: 'orbit' \| 'wide' \| 'closeup' \| 'low' \| 'top'` | Монтажный план камеры. |
| `timeOfDay: 'dawn' \| 'day' \| 'sunset' \| 'dusk' \| 'night'` | Время суток процедурного фона. |
| `weather: 'clear' \| 'clouds' \| 'fog' \| 'snow' \| 'rain'` | Погода/атмосфера фона. |
| `actions: [{ at, target?, kind, to?, amplitude?, duration? }]` | События-взаимодействия моделей: `move`, `rotate`, `scale`, `pulse`, `glow`, `shake`. |
| `fxFrom` / `fxTo` | Фаза движения камеры 0..1. |

### 5. Модели: только облако + локальный кэш

Все `.glb` — внешние. В уроке они перечислены в `assets[]` (`id`, `title`, `url` — обычно `https://cdn.mint.gg/owned-artifacts/...` из открытого каталога Mint CC0).

`resolveModelSource(assetId, fallbackUrl)` (`src/services/assetCatalogService.ts`):

1. **Локальный кэш:** `Download/vs25/models/<id>.glb` (если папка `vs25` подключена и просканирована). Файл читается в base64 → `Blob URL`, кэшируется в `blobUrlCache`.
2. **URL из урока:** `lesson.assets[].url`.
3. **Индекс каталога:** `indexModelsCache` (Mint/VS25-assets).

Параллельные запросы одного `assetId` дедуплицируются `inFlightCache`. Облачная модель скачивается один раз при первом показе сценой, дальше работает HTTP-кэш WebView.

**Скрипт загрузки моделей урока в локальную папку:**

```bash
node scripts/download-lesson-models.mjs                 # public/lessons/heat-capacity-8kl.json → Download/vs25/models
node scripts/download-lesson-models.mjs <lesson.json> [папка] [--force] [--dry-run]
```

Скрипт берёт `assets[]`, проверяет сигнатуру `glTF` и сохраняет файлы как `<id>.glb`. После этого в приложении подключите папку `Download/vs25` (SAF), `registerLocalScan` проиндексирует модели, и урок пойдёт офлайн.

**Как заполняется папка моделей:** вручную/скриптом в `/storage/emulated/0/Download/vs25/models/<id>.glb` (имя файла = `id` модели), каталог `Download/vs25/assets/catalog_index.json` — по желанию. `pickVs25Folder` даёт SAF-доступ; `BackupStorageHelper.scanVs25Folder` рекурсивно (до 3 уровней) собирает `.json`, `.zip`, `.html`, `.glb`; `registerLocalScan` строит `localEntryMap`. В настройках `syncRemoteAssetIndex` тянет каталог Mint (`LIVE_MINT_URL`).

### 6. Генерация интерактивного фильма (LLM)

`GenerateScreen` → `generateVideoLesson(p, s, onProgress)`:

1. `buildAssetManifestPrompt(topic, subject)` — гид по сцене `glb` + до 24 паспорта моделей (`id`, название, габариты, `url`, `[LOCAL]`).
2. `buildVideoLessonPrompt(p, manifest)` — промпт «режиссёра»: 12–16 реплик, 4–6 глав, только `scene: "glb"` с `assetId` из `assets[]`, постановочные сцены (`props` 1–3 реквизита, `effect`, `cameraPreset`, `timeOfDay`, `weather`, `actions` 1–3 события на реплику), минимум 6 разных моделей, обязательный интерактив (quiz/boardProblem/notebook/formula/telemetry), строгий JSON.
3. `callLlm` (Custom/DeepSeek/Kilo/Gemini, авто-fallback, очистка `<think>`).
4. `extractJsonObject` — снимает markdown, вырезает `{…}`, чинит висячие запятые.
5. `sanitizeVideoDraft` (`videoLessonRepair.ts`) — авторемонт: тайминги по `estimateSpeechMs`; недопустимые сцены → `glb`; подбор `assetId` из `assets[]` по тексту реплики; чистка `props`; валидация `effect`, `cameraPreset`, `timeOfDay`, `weather` и `actions` (неизвестные виды и `at` вне 0..1 убираются, координаты — в `[x,y,z]`); битые url/дубликаты/неиспользуемые модели вычищаются; главы выравниваются по `startMs` реплик; `quiz.correctIndex` зажимается; `boardProblem` с <2 шагами отбрасывается; `notebook` включает `pauseForNote`; `telemetry` ≤4.
6. `validateVideoLesson` (Zod). При ошибке парсинга/пустых `cues` — одна повторная попытка с текстом ошибки.
7. `saveExternalLesson` + `exportLessonToVs25` (файл в `Download/vs25`).

Готовый пример: [public/lessons/heat-capacity-8kl.json](public/lessons/heat-capacity-8kl.json) — «Удельная теплоёмкость: почему вода греется медленно», физика 8 класс (Перышкин): 47 реплик, 8 глав, 29,8 мин, 19 облачных моделей, 56 реквизитов в постановке, эффекты `steam`/`embers`/`heat`, 4 плана камеры, 11 квизов, 9 задач у доски, 7 конспектов с `pauseForNote`.

### 6.1. Автооценка за интерактив

После просмотра видеоурока `MoviePlayer` сам считает результат (`src/engine/video/interactivityScore.ts`): тесты — вес 3, числовые задачи — 3, «верно/неверно» — 2, просмотренные задачи у доски — 1, конспекты с паузой — 1. `scorePct` и детализация (тесты, верно/неверно, задачи-ввод, доска, конспекты) сохраняются в попытке (`progress.ts`), оценка 2–5 ставится автоматически в `App.tsx`, отображается в журнале `ProgressScreen` и уходит в PocketBase (`journalSyncService.ts`). Учитель по-прежнему может переставить оценку вручную.

### 6.2. Звуки и встроенный урок

- Минимальные процедурные звуки (`src/services/sfx.ts`, Web Audio без файлов): мел по доске при появлении задачи у доски, карандаш по бумаге при паузе «запиши в тетрадь».
- Флагманский урок «Удельная теплоёмкость» вшит в приложение (`src/lessons/index.ts` → `LESSON_REGISTRY`), его JSON лежит в `public/lessons/heat-capacity-8kl.json`; 3D-модели по-прежнему облачные из `assets[]` (или локальный кэш). Внешние/сгенерированные уроки с тем же `id` перекрывают встроенный.

### 7. TTS

`ttsService.ts`: нативный путь `VS25Native.initTts/speak/stop/pause/resume` → `TtsEngineManager.kt` (системный `TextToSpeech`); web-путь — `speechSynthesis`. Двухголосая озвучка учитель/ученик (`resolveVoiceForSpeaker`), `preprocessForSpeech`, остановка речи при размонтировании `MoviePlayer`, `synchronized(this)` вокруг `speak/stop`.

### 8. Android и CI

- `capacitor.config.ts`: `appId ru.vs25.school`, `webDir dist`, `androidScheme https`, `allowMixedContent false`. `webContentsDebuggingEnabled = false` по умолчанию; для отладки: `VS25_WEBVIEW_DEBUG=1 npx cap sync android`.
- `android-native/`: `MainActivity.kt`, `VS25NativePlugin.kt`, `TtsEngineManager.kt`, `BackupStorageHelper.kt` (SAF `Download/vs25`), `SecurePrefsHelper.kt` (`EncryptedSharedPreferences`), `Vs25Logger.kt`, `DebugHttpServer.kt` (порт 17342, стартует только в debug по `ApplicationInfo.FLAG_DEBUGGABLE`).
- `scripts/prepare-android.mjs`: `cap add android`, копирует `android-native/*.kt`, патчит `build.gradle` и `AndroidManifest.xml`, `cap sync`.
- `.github/workflows/build-apk.yml`: Node 22 + Java 17 + Android 34; `npm ci` → `npm test` → `npm run lint` → `npm run build` → `prepare-android.mjs` → keystore из GitHub Secrets (`VS25_KEYSTORE_BASE64`, `VS25_KEYSTORE_PASSWORD`, `VS25_KEY_ALIAS`, `VS25_KEY_PASSWORD`) → `gradlew assembleRelease` → `apksigner verify` → артефакт и GitHub Release `latest`.

### 9. Хранение ключей LLM

- **Android:** `apiKey`, `customApiKey`, `kiloApiKey`, `geminiApiKey` — в `EncryptedSharedPreferences` через `VS25Native.setSecret`; в `localStorage` — пустые. Гидратация — `hydrateSecureSettings()`.
- **Web:** ключи в `localStorage` в открытом виде.

---

## Структура проекта

```text
src/
  screens/                  # Каталог, Генерация, Профили, Прогресс, Настройки
  services/
    assetCatalogService.ts  # Индекс моделей, resolveModelSource, промпт паспортов
    videoLessonRepair.ts    # Авторемонт ответа ИИ → валидный vs25-video-v1 (только glb)
    folderPackService.ts    # Импорт папок/архивов уроков, локальное сканирование .glb
    lessonGenerator.ts      # Промпты и генерация видеоуроков и слайд-уроков
    ttsService.ts           # Системный TTS (натив + Web Speech)
    settings.ts / llmClient.ts / progress.ts / profiles.ts / journalSyncService.ts / logger.ts / nativeBridge.ts / speechPreprocessor.ts / lessonCompiler.ts / infourokImporter.ts / aiCatalog.ts
  engine/
    video/
      videoSchema.ts        # Zod-схема vs25-video-v1 (scene только 'glb'), estimateSpeechMs
      videoScenes.ts        # Реестр сцены glb (без встроенных сцен)
      videoClock.ts         # Таймлайн, маркеры, главы, срезы фраз
      MoviePlayer.tsx       # Плеер интерактивного видеоурока
      fx3d/
        VideoStage3D.tsx    # WebGL, Zero-Glare (exposure 0.90, env 0.34), без Bloom
        cameraRig.ts        # ShotSpec, авто/свободная камера, pinch/колесо, макро >= 1.6
        glbScene.ts         # Внешняя GLB-модель: авто-fit, облёт камерой, dispose
    core/                   # Движок классических слайд-уроков (schemaVersion: 1)
  lessons/index.ts          # Объединение external + generated уроков
android-native/             # Kotlin-плагин и хелперы
public/lessons/             # heat-capacity-8kl.json — флагманский 30-мин фильм (8 класс)
scripts/download-lesson-models.mjs  # Скачивание моделей урока в Download/vs25/models
scripts/inspect-glb.mjs             # Инспектор GLB: меши, материалы, анимации, габариты (до выбора модели)
```

## Разработка и проверка

```bash
npm install
npm run dev          # локальный сервер (порт 3000)
npm run lint         # tsc --noEmit
npm test             # vitest run
npm run build        # vite build
node scripts/download-lesson-models.mjs --dry-run   # какие модели урока будут скачаны
```

Тесты: движок слайдов, компилятор DSL, видеоурок, настройки TTS, авторемонт сценария ИИ, флагманский урок «Удельная теплоёмкость».

Сборка Android APK запускается GitHub Actions при пуше в `main`.
