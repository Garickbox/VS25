# AGENTS.md — Инструкция для ИИ-разработчиков VS25

Этот файл предназначен для любых ИИ-ассистентов (Gemini, Codex, Claude, Copilot, Cursor), работающих с репозиторием **Garickbox/VS25**.

## 1. Назначение проекта
**VS25** — офлайн-first Android-приложение (React 19 + TypeScript + Vite 8 + Capacitor 6 + Three.js 0.188 + Zod 4 + Vitest 5) для воспроизведения и генерации интерактивных 3D-видеоуроков на русском языке.

## 2. Жёсткие правила (не нарушать)
1. **НЕ вшивать `.glb` / тяжёлые медиа в APK и в `public/`!** Все 3D-модели внешние (офлайн `Download/vs25/models/<id>.glb`, репозиторий `VS25-assets` или прямой CDN URL из `lesson.assets[].url`).
2. **Анти-засвет (Zero-Glare) для `.glb`-сцен (`glb`, `sound`, `ohm`):**
   - В `VideoStage3D.tsx` на сценах `'glb'` и `'sound'` **обязательно** обходить `EffectComposer`/`UnrealBloomPass` (`renderer.render(scene, camera)` напрямую), ставить `renderer.toneMappingExposure = 0.90` и `scene.environmentIntensity = 0.34`.
   - Причина: текстурированные Mint/CC0 модели часто имеют `baseColorFactor: [1,1,1,1]`; при включённом bloom (`threshold = 0.72`) и ярком окружении они превращаются в белое пятно.
   - В `glbScene.ts` и `soundWavesScene.ts` сбрасывать `envMapIntensity = 0.28`, держать `roughness >= 0.38` (если нет `roughnessMap`) и не завышать свет (`hemi <= 0.7`, `key <= 1.2`, `rim <= 0.45`).
   - Bloom оставлять только для неоновых процедурных симуляций (`rocket`, `collision`, `field`).
3. **Типы камеры:** в `src/engine/video/fx3d/cameraRig.ts` экспортируется тип **`ShotSpec`** (не `CameraShot`). Минимальная дистанция камеры для макро-планов — `1.4` (`freeDist >= 1.6`). Не поднимать этот порог обратно до `5.5`.
4. **Не ломать реальный APK-контракт:** при изменении `VideoStage3D.tsx` или `MoviePlayer.tsx` сохранять импорты `src/services/settings.ts` и `src/services/assetCatalogService.ts` (`resolveModelSource`).
5. **Очистка ресурсов WebGL:** каждая 3D-сцена обязана реализовывать `dispose()` (геометрии, материалы, текстуры, `CanvasTexture`, загруженные GLTF-деревья, удаление из `scene`).
6. **Без `window.alert`/`window.open`** и без жёстко заданных секретов / API-ключей в коде.
7. **Путь на Android/Termux:** загрузки находятся в **`/storage/emulated/0/Download`**, уроки — в `/storage/emulated/0/Download/vs25/lessons/`, локальные модели — в `/storage/emulated/0/Download/vs25/models/`. В пользовательских bash-командах использовать `command find`, а не `ls` (может быть алиас).

## 3. Карта ключевых файлов
- `src/engine/video/videoSchema.ts` — источник истины для формата **`vs25-video-v1`**:
  - `Fx3dSceneId = 'collision' | 'field' | 'rocket' | 'glb' | 'sound' | 'ohm'`
  - `VideoAssetSchema`: `{ id, title?, url?, section?, scale?, yGroundOffset?, position? }`
  - `VideoCueSchema`: `{ id, startMs, endMs, speaker, text, scene, assetId?, fxFrom?, fxTo?, fxVariant?, formula?, telemetry?, notebook?, boardProblem?, pauseForLab?, labId?, quiz? }`
  - `estimateSpeechMs(text)` — расчёт длительности русской фразы (`max(3200, round(words * 465))`).
- `src/engine/video/MoviePlayer.tsx` — проигрыватель видеоурока (двухголосый TTS, субтитры, задачи у доски, конспект, квизы, перемотка). Передаёт в `VideoStage3D` и `asset` (для `glb`), и `assets={lesson.assets ?? null}` (для многомодельных сцен вроде `sound`).
- `src/engine/video/fx3d/VideoStage3D.tsx` — монтирует сцену по `sceneId`, управляет профилями освещения и `EffectComposer`.
- `src/engine/video/fx3d/soundWavesScene.ts` — эталонная **многомодельная режиссёрская сцена** (`scene: "sound"`):
  - Загружает 4 проверенные модели в один кадр: `mint-acoustic-guitar`, `mint-bookshelf-speaker`, `mint-alto-saxophone`, `pf-oscilloscope-bench-station-495b09`.
  - Накладывает поверх гитары 6 анимированных 3D-струн (стоячие волны, узлы гармоник `n=1,2,3`), медиатор, кольца звукового фронта, облако продольных частиц воздуха и живой `CanvasTexture` CRT-экран осциллографа.
  - Поддерживаемые `fxVariant`: `wide`, `pluck`, `standing`, `harmonic`, `airwave`, `speaker`, `sax`, `oscilloscope`, `wavelength`, `chord`, `finale`.
  - Принимает опциональный `resolveUrl?: (id, fallbackUrl?) => Promise<string | null>` — в APK передаётся `resolveModelSource`.
- `src/engine/video/fx3d/ohmCircuitScene.ts` — процедурная 3D-лаборатория постоянного тока (`scene: "ohm"`, Закон Ома, 8 класс ФГОС): источник питания с живым табло, ключ, лампа накаливания, реостат, амперметр, вольтметр и замкнутая цепь с носителями заряда строго внутри провода.
- `src/engine/video/overlays/BoardProblemOverlay.tsx` — пошаговый разбор задач у доски (`given`/`si`/`hint`/`key`/`warn`, авто-показ по озвучке + ручные кнопки шагов).
- `src/engine/video/overlays/OhmTriangleOverlay.tsx` — интерактивный SVG треугольник Ома (`ohmTriangle: { mode }`).
- `src/engine/video/overlays/NotebookPauseOverlay.tsx` — стоп-кадр «Запиши в тетрадь» (`pauseForNote: true`).
- `src/engine/video/overlays/OhmLabOverlay.tsx` — живой пульт управления 3D-стендом `ohm` (реостат/ключ/напряжение и сечение кабеля `S, l, ρ`).
- `src/engine/video/fx3d/glbScene.ts` — одиночная внешняя `.glb`-модель.
- `src/services/assetCatalogService.ts` — хранение индекса, `resolveModelSource(id, fallbackUrl)` (локальный кэш → `lesson.assets[].url` → индекс; `inFlightCache` дедуплицирует параллельные загрузки) и `buildAssetManifestPrompt()` (до 24 паспортов + гид по 6 сценам и `fxVariant`).
- `src/engine/video/videoScenes.ts` — **единый реестр сцен и `fxVariant`** (`VIDEO_SCENES`, `FX_VARIANTS_BY_SCENE`, `buildSceneGuidePrompt`). Используется промптом генератора и авторемонтом. При добавлении сцены обновляй и его.
- `src/services/videoLessonRepair.ts` — **авторемонт ответа ИИ** (`extractJsonObject`, `sanitizeVideoDraft`): пересчёт таймингов по `estimateSpeechMs`, починка недопустимых сцен (например `cartoon` → `glb` с моделью по тексту реплики или офлайн-сцена), подстановка `assetId`, выравнивание глав по репликам, чистка битых url/дубликатов/неиспользуемых моделей, зажим `quiz.correctIndex`, отбрасывание `boardProblem` с <2 шагами, авто-`pauseForNote`, нормализация `ohmTriangle`, `telemetry <= 4`, отбрасывание неизвестных `fxVariant`.
- `src/services/lessonGenerator.ts` — генератор уроков через LLM. `buildVideoLessonPrompt()` — промпт «режиссёра интерактивного 3D-фильма» (12–16 реплик, 4–6 глав, ≥3 сцены, quiz/boardProblem/notebook/formula/telemetry/лаборатория, строгий JSON). `generateVideoLesson()` → `callLlm` → `extractJsonObject` → `sanitizeVideoDraft` → `validateVideoLesson`; при ошибке — одна повторная попытка с текстом ошибки.
- `src/services/folderPackService.ts` — импорт папок и сканирование локальных `.glb` (`registerLocalScan` в `assetCatalogService`).

## 4. Как правильно создавать новые видеоуроки (`vs25-video-v1`)
- Перед вставкой URL в `lesson.assets[]` убедиться, что ссылка отвечает HTTP `200`/`206`, заголовок — реальный `glTF` (`b'glTF'`), и есть `Access-Control-Allow-Origin: *`.
- Выстраивать `startMs` / `endMs` строго последовательно без перекрытий, используя `estimateSpeechMs(text)`.
- Каждую главу в `chapters[]` начинать с реального `startMs` соответствующей реплики.
- **Не делать слайд-шоу «одна статичная модель на реплику»**, если пользователь просит фильм: лучше собирать несколько моделей в одной режиссёрской сцене и добавлять реальную физическую анимацию + смену планов через `fxVariant`.
- Чередовать `speaker: "teacher"` и `"student"`, добавлять KaTeX `formula`, `telemetry`, `notebook`, `boardProblem` (пошаговое решение) и `quiz` (проверка понимания).

## 5. Как создавать новые многомодельные 3D-сцены
1. Измерь реальные `min`/`max`/ориентацию вершин каждой `.glb`-модели перед позиционированием дочерних элементов (струны, раструб, диффузор, экран).
2. Создай `src/engine/video/fx3d/<name>Scene.ts`, экспортирующий `build<Name>Scene(scene, assets?, resolveUrl?, maxAnisotropy?): ActiveDirectorScene`.
3. Добавь id сцены в:
   - `src/engine/video/videoSchema.ts` (`Fx3dSceneId` + `z.enum(...)`)
   - `src/engine/video/videoScenes.ts` (`VIDEO_SCENES` + `fxVariants` → `buildSceneGuidePrompt` и авторемонт подхватят автоматически)
   - `src/engine/video/fx3d/VideoStage3D.tsx` (`isGlbStudioScene` + `mountScene`).
4. Поставь контактные тени, приглуши свет и материалы (без bloom), реализуй `dispose()`.
5. Для многомодельной сцены общие `.glb` остаются облачными: загрузчик сцены получает `resolveUrl` (`resolveModelSource`) и не вшивает модели в APK.

## 6. Обязательная проверка перед коммитом / пушем
```bash
npx tsc --noEmit
npx vitest run
npm run build
```
Все три команды должны завершаться с кодом `0`. При пуше в `main` GitHub Actions автоматически собирает свежий APK.
