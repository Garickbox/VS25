# VS25 — интерактивные 3D-фильмы-уроки для школы

Офлайн-first Android-приложение: **React 19 + TypeScript 5.8 + Vite 8 + Capacitor 6 + Three.js 0.188 + Zod 4 + Vitest 5**.
Озвучка — **системный Android TTS** (`android.speech.tts.TextToSpeech`): RuVoice, Silero, RHVoice, Google Offline, Vocalizer. Sherpa-ONNX/Piper в сборке нет.

В APK **нет встроенных `.glb`-моделей**: все 3D-модели внешние (облачные URL из `lesson.assets[]` / каталога `VS25-assets` либо локальный кэш в `Download/vs25/models/`). Поэтому APK лёгкий, а уроки могут использовать тысячи моделей.

---

## Как всё работает (от запуска до фильма)

### 1. Точка входа и экраны

`src/main.tsx` → `src/App.tsx`. Экраны в `src/screens/`:

| Экран | Назначение |
|---|---|
| `CatalogScreen` | Список уроков (`getAllLessons()`), импорт `.json/.zip`, подключение папки `Download/vs25`, запуск плеера. |
| `GenerateScreen` | Генерация урока через LLM: план + слайд-урок (`generateLessonMulti`) или **интерактивный 3D-фильм** (`generateVideoLesson`). |
| `ProfilesScreen` | Профили учеников/учителя, PIN (SHA-256 с солью), выбор роли. |
| `ProgressScreen` | Попытки, оценки, журнал, экспорт CSV, синк в PocketBase. |
| `SettingsScreen` | Провайдеры LLM и ключи, системный голос TTS, база моделей (`syncRemoteAssetIndex`). |

Уроки бывают двух форматов:

- **`vs25-video-v1`** — современный «фильм»: `cues` (реплики), `chapters`, `assets`, 3D-сцены, интерактив. Плеер — `MoviePlayer.tsx`.
- **`schemaVersion: 1`** — классический слайд-урок (OpenMAIC): `slides[].actions[]`, `scene3d`. Плеер — `Player.tsx` + `src/engine/core/*`.

`CatalogScreen` сам выбирает плеер: `isVideoLesson(json)` → `MoviePlayer`, иначе `Player`.

### 2. Плеер видеоурока (`src/engine/video/`)

`MoviePlayer.tsx` — ядро интерактивного фильма:

1. Текущее время `timeMs` → `findActiveCue` находит активную реплику (`cue`) и `findActiveChapter` — главу.
2. Озвучка: `ttsService.speakAndAwait(text, voiceId, speed, genId, …, onProgress)` → системный TTS; `sliceCueAtTime` режет фразу по словам при перемотке; прогресс речи двигает `timeMs` и подсветку слов.
3. `computeFxPhase(cue, timeMs)` → `phaseRef` (0..1) и `variantRef = cue.fxVariant` → `VideoStage3D` каждый кадр вызывает `current.update(phase, variant)` и `rig.applyShot(...)`.
4. `VideoStage3D` монтирует сцену по `cue.scene` + `asset` (для `glb` это `lesson.assets.find(a => a.id === cue.assetId)`, иначе `assets[0]`).
5. Оверлеи интерактива: `SubtitleAndHud` (субтитры, KaTeX-формула, telemetry), `BoardProblemOverlay`, `NotebookPauseOverlay`, `NotebookDrawer`, `OhmTriangleOverlay`, `OhmLabOverlay` / `CollisionLabOverlay`, `QuizPauseOverlay`, `CinemaHud`.

Время реплик — оценочное (`estimateSpeechMs(text) = max(3200, words × 465)`), при генерации пересчитывается автоматически.

### 3. Шесть 3D-сцен (`src/engine/video/fx3d/`)

Реестр сцен и допустимых `fxVariant` — `src/engine/video/videoScenes.ts`.

| `scene` | Что показывает | `fxVariant` |
|---|---|---|
| `glb` | Одна внешняя `.glb`-модель из `lesson.assets[]` (обязателен `assetId`). | — |
| `sound` | Акустическая студия: 4 модели в одном кадре (гитара + 6 струн, колонка, саксофон, осциллограф с CRT). Офлайн, без `assets`. | `wide`, `pluck`, `standing`, `harmonic`, `airwave`, `speaker`, `sax`, `oscilloscope`, `wavelength`, `chord`, `finale` |
| `ohm` | Лаборатория Закона Ома: источник, ключ, лампа, реостат, амперметр, вольтметр, носители заряда. Офлайн, без `assets`. | `wide`, `wire_section`, `wire_thin`, `wire_thick`, `wire_long`, `wire_material`, `wire_compare`, `switch_open`, `switch_close`, `power`, `ohm_sweep`, `rheostat`, `high_r`, `bulb_dim`, `low_r`, `bulb_bright`, `bulb`, `short_circuit`, `ammeter`, `voltmeter`, `current_flow`, `triangle`, `board` |
| `rocket` | Процедурный старт ракеты, пламя, выход на орбиту. | `separation` |
| `collision` | Упругий/неупругий удар тележек (сохранение импульса). | `elastic`, `inelastic` |
| `field` | 3D-поле импульса силы `F(t)`. | `soft`, `sharp` |

**Zero-Glare:** для `glb`, `sound`, `ohm` рендер идёт напрямую (`renderer.render(scene, camera)` без `EffectComposer`/`UnrealBloomPass`), `toneMappingExposure = 0.90`, `scene.environmentIntensity = 0.34`; у GLB-материалов `envMapIntensity = 0.28`, `roughness >= 0.48`. Bloom оставлен только процедурным сценам (`rocket`, `collision`, `field`).

Камера (`cameraRig.ts`): `ShotSpec` (не `CameraShot`), pinch/колесо/орбита/двойной тап, макро-дистанция `freeDist >= 1.6`. Каждая сцена реализует `dispose()`.

### 4. Интерактив в видеоуроке

Любое из полей можно ставить на реплику `cues[]`:

| Поле | Что делает |
|---|---|
| `quiz: { id, question, options[3–4], correctIndex, explanation, wrongHints? }` | Пауза-тест после озвучки; проверяет понимание. |
| `boardProblem: { id, title, condition, steps[≥2] }` | Пошаговый разбор задачи у доски (`label`, `text`, `tex?`, `highlight?: normal/given/si/hint/key/warn`). |
| `notebook: { id, heading, body, tex? }` + `pauseForNote: true` | Стоп-кадр «Запиши в тетрадь» с ожиданием ученика. |
| `formula: { tex, caption? }` | KaTeX-формула на HUD (если нет `boardProblem`). |
| `telemetry: [{ label, value, unit? }]` | Карточки величин (до 4 на реплику). |
| `ohmTriangle: { mode: overview/findI/findU/findR, caption? }` | Интерактивный треугольник Ома (SVG). |
| `pauseForLab: true` + `labId: "ohm-wire" \| "ohm-circuit"` | Пауза-лаборатория: для уроков с `ohm` — пульт стенда Ома, иначе лаборатория тележек. |
| `fxFrom` / `fxTo` | Фаза анимации сцены 0..1 (плавная перемотка). |

### 5. Модели: облако + локальный кэш

Порядок в `resolveModelSource(assetId, fallbackUrl)` (`src/services/assetCatalogService.ts`):

1. **Локальный кэш:** `Download/vs25/models/<id>.glb` — если папка `vs25` уже подключена и просканирована. Файл читается в base64 → `Blob URL`, который кэшируется в `blobUrlCache`.
2. **URL из урока:** `lesson.assets[].url` (обычно облачный CDN: Mint CC0, Polyfork CC BY 4.0, three.js, model-viewer).
3. **Индекс каталога:** `indexModelsCache` (модели из `VS25-assets` / живого Mint).

Все модели **облачные**: в APK они не лежат. Модель скачивается один раз при первом показе сценой (`GLTFLoader`), повторные/параллельные запросы того же `assetId` дедуплицируются `inFlightCache` в `resolveModelSource`; локальный blob-URL живёт в `blobUrlCache`. Cloud-URL дополнительно кэшируется HTTP-кэшем WebView.

**Как заполняется папка моделей (офлайн-кэш):**

- Пользователь/скрипт кладёт файлы в `/storage/emulated/0/Download/vs25/models/<id>.glb` (имя файла без `.glb` = `id` модели; он должен совпадать с `assetId` в уроке или `id` в индексе).
- В `Download/vs25/assets/` можно положить `catalog_index.json` / `catalog.json` (модели + sections).
- Кнопка подключения папки (`pickVs25Folder`) даёт SAF-доступ; `BackupStorageHelper.scanVs25Folder` рекурсивно (до 3 уровней) собирает `.json`, `.zip`, `.html`, `.glb`; `registerLocalScan` строит `localEntryMap` по именам `.glb`, читает локальный индекс и сохраняет список id в `localStorage` (`vs25.assetCatalog.localModels.v1`).
- В настройках `syncRemoteAssetIndex` тянет индекс `VS25-assets` (до ~13 876 моделей, при недоступности — живой каталог Mint CC0).

Для генерации ИИ получает **до 24 паспорта** моделей (`buildAssetManifestPrompt`): `id`, название, габариты, `url`, метку `[LOCAL]`, плюс гид по всем 6 сценам и `fxVariant`.

### 6. Генерация интерактивного фильма (LLM)

`GenerateScreen` → `generateVideoLesson(p, s, onProgress)`:

1. `buildAssetManifestPrompt(topic, subject)` — гид по сценам + паспорта моделей.
2. `buildVideoLessonPrompt(p, manifest)` — промпт «режиссёра»: 12–16 реплик, 4–6 глав, минимум 3 сцены, интерактив (quiz/boardProblem/notebook/formula/telemetry/лаборатория), строгий JSON `vs25-video-v1`.
3. `callLlm` (`llmClient.ts`: OpenAI-совместимые провайдеры Custom/DeepSeek/Kilo и Gemini, авто-fallback по моделям, очистка `<think>`).
4. `extractJsonObject(raw)` — снимает markdown-обёртку, вырезает `{…}`, чинит висячие запятые.
5. `sanitizeVideoDraft(obj, {topic, subject, grade})` (`videoLessonRepair.ts`) — **авторемонт**:
   - тайминги `startMs/endMs` пересчитываются по `estimateSpeechMs`;
   - недопустимые сцены (`cartoon` и т.п.) → `glb` с моделью из `assets[]`, подобранной по словам реплики, либо офлайн-сцена по теме (`ohm`/`sound`/`collision`/`field`/`rocket`);
   - `glb` без `assetId` получает модель из `assets[]`; неизвестный `assetId` снимается; `glb` без моделей откатывается в офлайн-сцену;
   - `assets`: битые url отбрасываются, дубликаты удаляются, неиспользуемые модели вычищаются;
   - главы выравниваются по `startMs` реплик (первая всегда 0), при отсутствии — строятся по сменам сцен;
   - `quiz.correctIndex` зажимается в диапазон, `boardProblem` с <2 шагами отбрасывается, `notebook` автоматически включает `pauseForNote`, `telemetry` обрезается до 4, `ohmTriangle.mode` нормализуется, `fxVariant` вне списка сцены убирается;
   - `pauseForLab` для сцены `ohm` получает `labId: "ohm-wire"`.
6. `validateVideoLesson` (Zod). Если JSON не разобрался или реплик нет — **одна повторная попытка**: LLM получает текст ошибки и прошлый ответ с просьбой исправить целиком.
7. Результат: `saveExternalLesson(vid, …)` (локальный список) + `exportLessonToVs25(vid)` (файл в `Download/vs25`).

Пример: `astro-max-ep1.json` со сценой `"cartoon"` раньше не проходил валидацию — после ремонта каждая реплика получает `glb` + подходящую модель из его `assets[]` по словам реплики, либо офлайн-сцену.

### 7. TTS

`ttsService.ts`:

- Нативный путь: `VS25Native.initTts/speak/stop/pause/resume` → `TtsEngineManager.kt` (системный `TextToSpeech`, выбор движка/голоса, `pitchSemitones`, `speed`, `deHiss`). События `started/progress/completed/cancelled/error` приходят через `ttsEvent`.
- Web-путь (браузер): `speechSynthesis` с оценкой длительности.
- Двухголосая озвучка: `resolveVoiceForSpeaker('teacher' | 'student', …)` — разные голос/питч/скорость, настраивается в `Settings → Звук`.
- `preprocessForSpeech`: формулы/сокращения/`[УЧИТЕЛЬ]` → естественная речь.
- `MoviePlayer` останавливает речь при размонтировании (`useEffect(() => () => stopSpeech(), …)`).
- `TtsEngineManager.speak/stop` синхронизированы (`synchronized(this)`), чтобы `speak → stop → speak` не давал двойной голос.

### 8. Android и CI

- `capacitor.config.ts`: `appId ru.vs25.school`, `webDir dist`, `androidScheme https`, `allowMixedContent false`. `webContentsDebuggingEnabled` = `false` по умолчанию; для отладки: `VS25_WEBVIEW_DEBUG=1 npx cap sync android`.
- `android-native/`: `MainActivity.kt`, `VS25NativePlugin.kt` (мост TTS/SAF/секреты/логи/отладочный сервер), `TtsEngineManager.kt`, `BackupStorageHelper.kt` (SAF `Download/vs25`, сохранение), `SecurePrefsHelper.kt` (`EncryptedSharedPreferences` AES256_GCM), `Vs25Logger.kt`, `DebugHttpServer.kt` (порт 17342, стартует **только в debug**).
- `scripts/prepare-android.mjs`: `cap add android` при необходимости, копирует `android-native/*.kt` в пакет, патчит `build.gradle` (Kotlin, signingConfig из env, documentfile/security-crypto/nanohttpd) и `AndroidManifest.xml` (INTERNET, TTS queries), затем `cap sync`.
- `.github/workflows/build-apk.yml`: Node 22 + Java 17 + Android 34; `npm ci` → `npm test` → `npm run lint` → `npm run build` → `prepare-android.mjs` → keystore из GitHub Secrets (`VS25_KEYSTORE_BASE64`, `VS25_KEYSTORE_PASSWORD`, `VS25_KEY_ALIAS`, `VS25_KEY_PASSWORD`) → `gradlew assembleRelease` → `apksigner verify` → артефакт и GitHub Release (`latest`).

### 9. Хранение ключей LLM

- **Android:** `apiKey`, `customApiKey`, `kiloApiKey`, `geminiApiKey` пишутся через `VS25Native.setSecret` в `EncryptedSharedPreferences`; в `localStorage` — с пустыми ключами. Гидратация — `hydrateSecureSettings()` при старте (`App.tsx`).
- **Web (браузер):** ключи лежат в `localStorage` в открытом виде (ограничение браузера; не запускать на общих устройствах).

---

## Структура проекта

```text
src/
  screens/                  # Каталог, Генерация, Профили, Прогресс, Настройки
  services/
    assetCatalogService.ts  # Индекс моделей, resolveModelSource, промпт паспортов + гид сцен
    videoLessonRepair.ts    # Авторемонт сырого ответа ИИ → валидный vs25-video-v1
    folderPackService.ts    # Импорт папок/архивов уроков, локальное сканирование .glb
    lessonGenerator.ts      # Промпты и генерация видеоуроков (vs25-video-v1) и слайд-уроков
    ttsService.ts           # Системный TTS (натив + Web Speech)
    settings.ts             # Настройки LLM/TTS, секреты через VS25Native
    llmClient.ts            # Вызовы Custom/DeepSeek/Kilo/Gemini + авто-fallback
    progress.ts / profiles.ts / journalSyncService.ts
    infourokImporter.ts     # Импорт текста со страницы Инфоурока
    logger.ts / nativeBridge.ts / speechPreprocessor.ts / lessonCompiler.ts / aiCatalog.ts
  engine/
    video/
      videoSchema.ts        # Zod-схема vs25-video-v1, estimateSpeechMs
      videoScenes.ts        # Реестр 6 сцен и fxVariant (для промпта и авторемонта)
      videoClock.ts         # Таймлайн, маркеры, главы, срезы фраз
      MoviePlayer.tsx       # Плеер интерактивного видеоурока
      fx3d/
        VideoStage3D.tsx    # WebGL, профили света (zero-glare), bloom только для симуляций
        cameraRig.ts        # ShotSpec, авто/свободная камера, pinch/колесо, макро >= 1.6
        glbScene.ts         # Одиночная внешняя GLB-модель
        soundWavesScene.ts  # 4 модели в акустической студии
        ohmCircuitScene.ts  # 3D-лаборатория Закона Ома
        rocketScene.ts / collisionScene.ts / fieldScene.ts
    core/                   # Движок классических слайд-уроков (schemaVersion: 1)
  lessons/index.ts          # Объединение external + generated уроков
android-native/             # Kotlin-плагин и хелперы (копируются prepare-android.mjs)
public/lessons/             # Уроки-примеры: energy-that-sounds-9kl.json (флагманский 30-мин фильм), impulse-rocket-10kl.json
```

## Разработка и проверка

```bash
npm install
npm run dev          # локальный сервер (порт 3000)
npm run lint         # tsc --noEmit
npm test             # vitest run (в т.ч. videoLessonRepair.test.ts)
npm run build        # vite build
```

Тесты покрывают: движок слайдов (`engine.test.ts`), компилятор DSL (`lessonCompiler.test.ts`), видеоурок (`videoEngine.test.ts`), настройки TTS (`ttsSettings.test.ts`) и авторемонт сценария ИИ (`videoLessonRepair.test.ts`).

Сборка Android APK запускается GitHub Actions при пуше в `main`.
