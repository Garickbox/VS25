# AGENTS.md — Инструкция для ИИ-разработчиков VS25

Этот файл предназначен для любых ИИ-ассистентов (Gemini, Codex, Claude, Copilot, Cursor), работающих с репозиторием **Garickbox/VS25**.

## 1. Назначение проекта
**VS25** — офлайн-first Android-приложение (React 19 + TypeScript + Vite 8 + Capacitor 6 + Three.js 0.188 + Zod 4 + Vitest 5) для воспроизведения и генерации интерактивных 3D-видеоуроков на русском языке.

## 2. Жёсткие правила (не нарушать)
1. **Ноль встроенных сцен и вшитых моделей.** В приложении нет встроенных 3D-сцен (`sound`, `ohm`, `rocket`, `collision`, `field` удалены) и нет захардкоженных URL моделей. Единственная сцена — **`glb`** (`Fx3dSceneId = 'glb'`): постановочная сцена из героя (`assetId`) и реквизита (`props`, до 5 внешних моделей), с процедурными эффектами (`effect`) и планами камеры (`cameraPreset`). Все модели — внешние `.glb` из `lesson.assets[]` (облачный URL из каталога Mint/VS25-assets или локальный кэш `Download/vs25/models/<id>.glb`). Не вшивать `.glb` / тяжёлые медиа в APK и в `public/`.
2. **Анти-засвет (Zero-Glare) для `glb`:**
   - В `VideoStage3D.tsx` рендерить напрямую (`renderer.render(scene, camera)`) **без** `EffectComposer`/`UnrealBloomPass`; `renderer.toneMappingExposure = 0.90`, `scene.environmentIntensity = 0.34`.
   - В `glbScene.ts` сбрасывать `envMapIntensity = 0.28`, держать `roughness >= 0.48` (если нет `roughnessMap`), `metalness <= 0.45`, эмиссию приглушать.
   - Причина: текстурированные Mint/CC0 модели часто имеют `baseColorFactor: [1,1,1,1]`; bloom и яркое окружение превращают их в белое пятно.
3. **Типы камеры:** в `src/engine/video/fx3d/cameraRig.ts` экспортируется тип **`ShotSpec`** (не `CameraShot`). Минимальная дистанция камеры для макро-планов — `1.4` (`freeDist >= 1.6`). Не поднимать порог обратно до `5.5`.
4. **Не ломать реальный APK-контракт:** при изменении `VideoStage3D.tsx` или `MoviePlayer.tsx` сохранять импорты `src/services/settings.ts` и `src/services/assetCatalogService.ts` (`resolveModelSource`).
5. **Очистка ресурсов WebGL:** `glbScene` обязан реализовывать `dispose()` (геометрии, материалы, текстуры, `CanvasTexture`, GLTF-деревья, удаление из `scene`).
6. **Без `window.alert`/`window.open`** и без жёстко заданных секретов / API-ключей в коде.
7. **Путь на Android/Termux:** загрузки — `/storage/emulated/0/Download`; уроки — `/storage/emulated/0/Download/vs25/lessons/`; локальные модели — `/storage/emulated/0/Download/vs25/models/<id>.glb` (имя файла без `.glb` = `id` модели). В bash-командах использовать `command find`, а не `ls`.
8. **Формат `vs25-video-v1`:** `scene` только `'glb'`; у glb-реплики обязателен `assetId` из `assets[]`; модели — только облачные `https://` из паспортов каталога (или локальный кэш). Удалённые поля встроенных сцен (`fxVariant`, `ohmTriangle`, `pauseForLab`, `labId`) в схеме отсутствуют.

## 3. Карта ключевых файлов
- `src/engine/video/videoSchema.ts` — источник истины для `vs25-video-v1`: `Fx3dSceneId = 'glb'`, `VideoAssetSchema { id, title?, url?, section?, scale?, yGroundOffset?, position? }`, `VideoCueSchema { id, startMs, endMs, speaker, text, scene:'glb', assetId?, props?, effect?, cameraPreset?, fxFrom?, fxTo?, formula?, boardProblem?, notebook?, pauseForNote?, telemetry?, quiz? }`, `estimateSpeechMs(text)` (`max(3200, round(words * 465))`).
- `src/engine/video/videoScenes.ts` — реестр сцены `glb` (`VIDEO_SCENES`, `buildSceneGuidePrompt`), без встроенных сцен.
- `src/engine/video/videoClock.ts` — таймлайн, главы, маркеры (`quiz`, `problem`, `notebook`), `sliceCueAtTime`, `computeFxPhase`.
- `src/engine/video/interactivityScore.ts` — автооценка интерактива (тесты ×3, числовые задачи ×3, верно/неверно ×2, задачи у доски ×1, конспекты ×1) → `scorePct`, детализация в `progress.ts`, автоматическая оценка 2–5 в `App.tsx`.
- `src/services/sfx.ts` — минимальный процедурный звук (Web Audio): мел по доске `playChalk`, карандаш `playPencil`.
- `src/engine/video/MoviePlayer.tsx` — проигрыватель: двухголосый TTS, субтитры, задачи у доски, конспект с `pauseForNote`, квизы, перемотка. Передаёт в `VideoStage3D` только `asset` (по `cue.assetId`) и `phaseRef`.
- `src/engine/video/fx3d/VideoStage3D.tsx` — WebGL-обвязка: Zero-Glare, облёт камеры; монтирует `glbScene`.
- `src/engine/video/fx3d/glbScene.ts` — единственная сцена: герой + реквизит (`props`), автоцентрирование/масштаб по bounding box (герой `3.2 / maxDim`, реквизит `2.0 / maxDim`), `spin`/`bob`, процедурные эффекты (`steam`/`embers`/`sparks`/`cold`/`heat`), планы камеры (`orbit`/`wide`/`closeup`/`low`/`top`), **живой фон** (`timeOfDay`, `weather`: небо, солнце/луна, звёзды, облака, лес, туман, снег/дождь) и **события** (`actions`: move/rotate/scale/pulse/glow/shake по цели hero/prop-N/all), `resolveModelSource(asset.id, asset.url)`, `dispose()`.
- `src/engine/video/fx3d/cameraRig.ts` — `ShotSpec`, жесты, авто/свободная камера, зум; порог `freeDist >= 1.6`.
- `src/engine/video/overlays/` — `BoardProblemOverlay`, `NotebookPauseOverlay`, `NotebookDrawer`, `SubtitleAndHud`, `CinemaHud`, `QuizPauseOverlay` (`InteractiveLabAndQuiz.tsx`).
- `src/services/assetCatalogService.ts` — индекс, `resolveModelSource(id, fallbackUrl)` (локальный кэш → `lesson.assets[].url` → индекс; `inFlightCache` дедуплицирует параллельные загрузки), `buildAssetManifestPrompt()` (до 24 паспортов + гид по сцене `glb`), `syncRemoteAssetIndex` (Mint CC0).
- `src/services/videoLessonRepair.ts` — авторемонт ответа ИИ (`extractJsonObject`, `sanitizeVideoDraft`): пересчёт таймингов, недопустимые сцены → `glb`, подбор `assetId` по тексту реплики, чистка битых url/дубликатов/неиспользуемых моделей, выравнивание глав, зажим `quiz.correctIndex`, отбрасывание `boardProblem` с <2 шагами, авто-`pauseForNote`, `telemetry <= 4`.
- `src/services/lessonGenerator.ts` — генератор через LLM. `buildVideoLessonPrompt()` — промпт «режиссёра интерактивного 3D-фильма» (12–16 реплик, 4–6 глав, только `glb` + `assetId` из `assets[]`, ≥6 разных моделей, quiz/boardProblem/notebook/formula/telemetry, строгий JSON). `generateVideoLesson()` → `callLlm` → `extractJsonObject` → `sanitizeVideoDraft` → `validateVideoLesson`; при ошибке одна повторная попытка с текстом ошибки.
- `src/services/folderPackService.ts` — импорт папок и сканирование локальных `.glb` (`registerLocalScan`).
- `scripts/download-lesson-models.mjs` — скачивает `assets[]` урока в `Download/vs25/models/<id>.glb` (проверяет сигнатуру `glTF`, поддерживает `--dry-run`, `--force`).
- `scripts/inspect-glb.mjs` — инспектор GLB по URL/файлу: меши, материалы, анимации, вершины/треугольники, габариты (полезно изучить модель до включения в урок).
- `public/lessons/heat-capacity-8kl.json` — флагманский 30-минутный урок «Удельная теплоёмкость» (8 класс, Перышкин): только `glb`, 19 облачных моделей, 11 квизов, 5 верно/неверно, 5 числовых задач, 9 задач у доски, 7 конспектов, 2 таблицы, 125 событий-взаимодействий. Вшит в `src/lessons/index.ts` (`LESSON_REGISTRY`, source `builtin`).

## 4. Как правильно создавать новые видеоуроки (`vs25-video-v1`)
- Перед вставкой URL в `lesson.assets[]` убедиться, что ссылка отвечает HTTP `200`/`206`, заголовок — реальный `glTF` (`b'glTF'`), и есть `Access-Control-Allow-Origin: *`.
- Все модели — облачные, из паспортов `buildAssetManifestPrompt`; не выдумывать id/url и не использовать локальные `data:`/файлы в `public/`.
- Выстраивать `startMs` / `endMs` строго последовательно без перекрытий, используя `estimateSpeechMs(text)`.
- Каждую главу в `chapters[]` начинать с реального `startMs` соответствующей реплики, `scene` главы — `'glb'`.
- У каждой реплики: `scene: "glb"`, `assetId` из `assets[]`, `fxFrom`/`fxTo` (0..1) для движения камеры; минимум 6–8 разных моделей за урок.
- **Это должен быть фильм, а не выставка моделей:** в кадре ставь героя + 1–3 реквизита (`props` с `position`/`scale`/`spin`/`bob`) из тех же `assets[]`, добавляй `effect` (пар/искры/холод/нагрев) и чередуй `cameraPreset` (wide/closeup/low/top/orbit). Каждый реквизит тоже входит в `assets[]`.
- Чередовать `speaker: "teacher"` и `"student"`, добавлять KaTeX `formula`, `telemetry`, `notebook` + `pauseForNote`, `boardProblem` (пошаговое решение, ≥2 шагов, с `tex`) и `quiz` (проверка понимания, `correctIndex` в диапазоне).
- После создания урока: `npx vitest run` (тест валидирует Zod-схемой) и `node scripts/download-lesson-models.mjs --dry-run`.

## 5. Как подключать новые модели
1. Найти модель в каталоге Mint (`https://raw.githubusercontent.com/mintdotgg/free-3d-models/main/catalog.json`) или локально в `Download/vs25/models/<id>.glb`.
2. Проверить URL (HTTP 206 + `glTF` + CORS `*`).
3. Прописать `{ id, title, url }` в `lesson.assets[]` и указать `assetId` у реплики со сценой `glb`. Никаких встроенных сцен и захардкоженных URL в коде.
4. Для офлайна скачать выбранные модели: `node scripts/download-lesson-models.mjs <lesson.json>`.

## 6. Обязательная проверка перед коммитом / пушем
```bash
npx tsc --noEmit
npx vitest run
npm run build
```
Все три команды должны завершаться с кодом `0`. При пуше в `main` GitHub Actions автоматически собирает свежий APK.
