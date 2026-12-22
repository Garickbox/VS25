import {
  CAMERA_PRESETS,
  CUE_ACTION_KINDS,
  CUE_EFFECTS,
  TIME_OF_DAY,
  WEATHERS,
  estimateSpeechMs,
  validateVideoLesson,
  type VideoAsset,
  type VideoLesson,
} from '../engine/video/videoSchema';
import { isFx3dSceneId } from '../engine/video/videoScenes';
import type { Fx3dSceneId } from '../engine/video/videoSchema';

type Obj = Record<string, unknown>;

export interface VideoRepairParams {
  topic: string;
  subject: string;
  grade: number;
}

export interface VideoRepairResult {
  lesson: VideoLesson;
  repairs: string[];
}

const BOARD_HIGHLIGHTS = new Set(['normal', 'given', 'si', 'hint', 'key', 'warn']);
const STOP_WORDS = new Set([
  'это', 'как', 'для', 'что', 'или', 'при', 'над', 'под', 'без', 'через', 'после', 'перед', 'между',
  'который', 'которая', 'которые', 'наши', 'наш', 'ваши', 'ваш', 'есть', 'были', 'было', 'будет',
  'можно', 'нужно', 'только', 'очень', 'прямо', 'сюда', 'туда', 'здесь', 'там', 'вот', 'ещё', 'еще',
  'уже', 'если', 'когда', 'потому', 'затем', 'потом', 'сейчас', 'вместе', 'около', 'более', 'менее',
  'самый', 'свои', 'свой', 'своя', 'всех', 'всем', 'все', 'всё', 'чтобы', 'того', 'этого', 'этой',
]);

function isObj(v: unknown): v is Obj {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function text(v: unknown): string {
  if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function tuple3(v: unknown): [number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const a = num(v[0]);
  const b = num(v[1]);
  const c = num(v[2]);
  if (a === undefined || b === undefined || c === undefined) return undefined;
  return [a, b, c];
}

function slugId(v: string): string {
  return v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

/**
 * Достаёт JSON-объект из ответа LLM: снимает markdown-обёртку, при необходимости
 * вырезает от первой { до последней } и убирает висячие запятые.
 */
export function extractJsonObject(raw: string): unknown {
  const trimmed = (raw ?? '').trim();
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const candidates = [cleaned];
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(cleaned.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch { /* попробуем следующий вариант */ }
    try {
      return JSON.parse(candidate.replace(/,\s*([}\]])/g, '$1'));
    } catch { /* попробуем следующий вариант */ }
  }
  throw new Error('ИИ вернул не-JSON (не удалось разобрать сценарий)');
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9]+/i)
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
}

function pickAssetForText(cueText: string, assets: VideoAsset[], used: Set<string>): VideoAsset | null {
  const words = new Set(tokenize(cueText));
  const hay = ` ${cueText.toLowerCase().replace(/ё/g, 'е')} `;
  let best: VideoAsset | null = null;
  let bestScore = 0;
  for (const asset of assets) {
    const candidates = new Set([...tokenize(asset.title ?? ''), ...tokenize(asset.id)]);
    let score = 0;
    for (const token of candidates) {
      const stem = token.slice(0, Math.min(taskStemLength(token), token.length));
      if (words.has(token) || hay.includes(` ${token}`) || (stem.length >= 4 && hay.includes(stem))) {
        score += token.length >= 8 ? 3 : token.length >= 5 ? 2 : 1;
      }
    }
    if (score > 0 && used.has(asset.id)) score -= 1;
    if (score > bestScore) {
      bestScore = score;
      best = asset;
    }
  }
  return bestScore > 0 ? best : null;
}

function taskStemLength(token: string): number {
  return token.length >= 8 ? 6 : 5;
}

function sanitizeAssets(raw: unknown, repairs: string[]): VideoAsset[] {
  if (!Array.isArray(raw)) return [];
  const out: VideoAsset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) continue;
    const id = text(item.id);
    if (!id) {
      repairs.push('Пропущена модель без id');
      continue;
    }
    if (seen.has(id)) {
      repairs.push(`Дубликат модели «${id}» удалён`);
      continue;
    }
    const asset: VideoAsset = { id };
    const title = text(item.title);
    if (title) asset.title = title;
    let url = text(item.url);
    if (url && !/^https?:\/\//i.test(url)) {
      repairs.push(`Модель «${id}»: некорректный url отброшен`);
      url = '';
    }
    if (url) asset.url = url;
    const section = text(item.section);
    if (section) asset.section = section;
    const scale = num(item.scale);
    if (scale !== undefined && scale > 0) asset.scale = scale;
    const y = num(item.yGroundOffset);
    if (y !== undefined) asset.yGroundOffset = y;
    if (
      Array.isArray(item.position) &&
      item.position.length === 3 &&
      item.position.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      asset.position = [item.position[0], item.position[1], item.position[2]];
    }
    seen.add(id);
    out.push(asset);
  }
  return out;
}

function sanitizeChapters(
  rawChapters: unknown,
  cues: Array<Record<string, unknown>>,
  topic: string,
  repairs: string[],
): Array<{ id: string; title: string; startMs: number; scene: Fx3dSceneId }> {
  const cueStarts = cues.map((c) => Number(c.startMs));
  const cueScenes = cues.map((c) => c.scene as Fx3dSceneId);
  const sceneAt = (ms: number): Fx3dSceneId => {
    let pick = cueScenes[0] ?? 'glb';
    for (let i = 0; i < cues.length; i++) {
      if (Number(cues[i].startMs) <= ms) pick = cueScenes[i];
      else break;
    }
    return pick;
  };
  const raw = Array.isArray(rawChapters) ? rawChapters.filter(isObj) : [];
  let out: Array<{ id: string; title: string; startMs: number; scene: Fx3dSceneId }> = [];

  if (raw.length === 0) {
    let prev: Fx3dSceneId | null = null;
    let idx = 0;
    for (let i = 0; i < cues.length; i++) {
      const sc = cueScenes[i];
      if (i === 0 || sc !== prev) {
        idx++;
        out.push({ id: `ch${idx}`, title: `Глава ${idx}`, startMs: cueStarts[i], scene: sc });
        prev = sc;
      }
    }
    repairs.push('Главы восстановлены по сменам сцен');
  } else {
    const usedIds = new Set<string>();
    let prevStart = 0;
    raw.forEach((ch, i) => {
      const rawStart = num(ch.startMs) ?? 0;
      let startMs = 0;
      if (i > 0) {
        let nearest = cueStarts[cueStarts.length - 1] ?? 0;
        let bestDiff = Infinity;
        for (const s of cueStarts) {
          if (s < prevStart) continue;
          const d = Math.abs(s - rawStart);
          if (d < bestDiff) {
            bestDiff = d;
            nearest = s;
          }
        }
        startMs = Math.max(prevStart, nearest);
      }
      const scRaw = ch.scene;
      const scene = isFx3dSceneId(scRaw) ? scRaw : sceneAt(startMs);
      if (!isFx3dSceneId(scRaw)) repairs.push(`Глава ${i + 1}: сцена заменена на "${scene}"`);
      if (i > 0 && startMs !== rawStart) repairs.push(`Глава ${i + 1}: startMs выровнен по реплике (${rawStart} → ${startMs})`);
      let id = text(ch.id) || `ch${i + 1}`;
      if (usedIds.has(id)) id = `${id}-${i + 1}`;
      usedIds.add(id);
      out.push({ id, title: text(ch.title) || `Глава ${i + 1}`, startMs, scene });
      prevStart = startMs;
    });
    out.sort((a, b) => a.startMs - b.startMs);
    const dedup: typeof out = [];
    for (const ch of out) {
      if (dedup.length === 0) {
        dedup.push({ ...ch, startMs: 0 });
        continue;
      }
      if (ch.startMs <= dedup[dedup.length - 1].startMs) continue;
      dedup.push(ch);
    }
    out = dedup;
  }

  if (out.length === 0) {
    out = [{ id: 'ch1', title: topic || 'Глава 1', startMs: 0, scene: cueScenes[0] ?? 'glb' }];
  }
  return out;
}

/**
 * Превращает сырой (часто «кривой») ответ ИИ в валидный видеоурок vs25-video-v1:
 * - пересчитывает тайминги реплик по реальной длине озвучки;
 * - чинит сцены, assetId, главы, quiz, boardProblem, notebook, telemetry, formula;
 * - убирает выдуманные/некорректные url моделей;
 * - возвращает список автоправок для отчёта.
 */
export function sanitizeVideoDraft(raw: unknown, p: VideoRepairParams): VideoRepairResult {
  const repairs: string[] = [];
  const obj: Obj = isObj(raw) ? raw : {};
  if (!isObj(raw)) repairs.push('Ответ ИИ не был JSON-объектом');

  const assets = sanitizeAssets(obj.assets, repairs);
  const assetMap = new Map(assets.map((a) => [a.id, a]));

  const rawCues = Array.isArray(obj.cues) ? obj.cues.filter(isObj) : [];
  if (rawCues.length === 0) {
    throw new Error('ИИ не вернул ни одной реплики сценария (cues)');
  }

  const usedAssetIds = new Set<string>();
  const usedCueIds = new Set<string>();
  let cursor = 0;
  const cues: Array<Record<string, unknown>> = [];

  rawCues.forEach((c, i) => {
    const label = `Реплика ${i + 1}`;
    const cueText = text(c.text) || 'Разберём этот шаг подробнее.';
    if (!text(c.text)) repairs.push(`${label}: пустой текст заменён заготовкой`);
    const dur = estimateSpeechMs(cueText);
    const startMs = cursor;
    const endMs = cursor + dur;
    cursor = endMs;

    const speaker = text(c.speaker).toLowerCase() === 'student' ? 'student' : 'teacher';

    let cueId = text(c.id) || `c${i + 1}`;
    if (usedCueIds.has(cueId)) cueId = `${cueId}-${i + 1}`;
    usedCueIds.add(cueId);

    const rawScene = c.scene;
    const sceneValid = isFx3dSceneId(rawScene);
    const scene: Fx3dSceneId = sceneValid ? (rawScene as Fx3dSceneId) : 'glb';
    if (!sceneValid) {
      repairs.push(`${label}: недопустимая сцена «${text(rawScene) || '—'}» → "glb"`);
    }
    let assetId = text(c.assetId);

    if (assetId) {
      const exact = assetMap.get(assetId);
      if (exact) {
        assetId = exact.id;
      } else {
        const ci = assets.find((a) => a.id.toLowerCase() === assetId.toLowerCase());
        if (ci) {
          repairs.push(`${label}: assetId «${assetId}» исправлен на «${ci.id}»`);
          assetId = ci.id;
        } else {
          const byTitle = assets.find((a) => (a.title ?? '').toLowerCase() === assetId.toLowerCase());
          if (byTitle) {
            repairs.push(`${label}: assetId «${assetId}» найден по названию → «${byTitle.id}»`);
            assetId = byTitle.id;
          } else {
            repairs.push(`${label}: модель «${assetId}» не найдена в assets — ссылка снята`);
            assetId = '';
          }
        }
      }
    }

    // Единственная сцена — glb: если модель не указана, подбираем из assets[] по тексту реплики.
    if (!assetId && assets.length > 0) {
      const picked = pickAssetForText(cueText, assets, usedAssetIds)
        ?? assets.find((a) => !usedAssetIds.has(a.id))
        ?? assets[0];
      if (picked) {
        assetId = picked.id;
        repairs.push(`${label}: у сцены glb не было assetId — подставлена модель «${picked.id}»`);
      }
    }
    if (assetId) usedAssetIds.add(assetId);

    // Реквизит сцены: ещё 1–5 внешних моделей из assets[] (постановка кадра).
    const props: Array<Record<string, unknown>> = [];
    if (Array.isArray(c.props)) {
      for (const rawProp of c.props) {
        if (!isObj(rawProp) || props.length >= 5) continue;
        const pid = text(rawProp.assetId);
        const resolved = pid
          ? assets.find((a) => a.id === pid || a.id.toLowerCase() === pid.toLowerCase())
          : undefined;
        if (!resolved) {
          if (pid) repairs.push(`${label}: реквизит «${pid}» не найден в assets — убран`);
          continue;
        }
        const prop: Record<string, unknown> = { assetId: resolved.id };
        const pos = tuple3(rawProp.position);
        if (pos) prop.position = pos;
        const rot = tuple3(rawProp.rotation);
        if (rot) prop.rotation = rot;
        const sc = num(rawProp.scale);
        if (sc !== undefined && sc > 0) prop.scale = sc;
        const spin = num(rawProp.spin);
        if (spin !== undefined) prop.spin = spin;
        const bob = num(rawProp.bob);
        if (bob !== undefined) prop.bob = bob;
        props.push(prop);
        usedAssetIds.add(resolved.id);
      }
    }

    const effectRaw = text(c.effect);
    const effect = (CUE_EFFECTS as readonly string[]).includes(effectRaw) ? effectRaw : undefined;
    if (effectRaw && !effect) repairs.push(`${label}: эффект «${effectRaw}» недопустим — убран`);
    const presetRaw = text(c.cameraPreset);
    const cameraPreset = (CAMERA_PRESETS as readonly string[]).includes(presetRaw) ? presetRaw : undefined;
    if (presetRaw && !cameraPreset) repairs.push(`${label}: план камеры «${presetRaw}» недопустим — убран`);
    const todRaw = text(c.timeOfDay);
    const timeOfDay = (TIME_OF_DAY as readonly string[]).includes(todRaw) ? todRaw : undefined;
    if (todRaw && !timeOfDay) repairs.push(`${label}: время суток «${todRaw}» недопустимо — убрано`);
    const weatherRaw = text(c.weather);
    const weather = (WEATHERS as readonly string[]).includes(weatherRaw) ? weatherRaw : undefined;
    if (weatherRaw && !weather) repairs.push(`${label}: погода «${weatherRaw}» недопустима — убрана`);

    const actions: Array<Record<string, unknown>> = [];
    if (Array.isArray(c.actions)) {
      for (const rawAct of c.actions) {
        if (!isObj(rawAct) || actions.length >= 8) continue;
        const kind = text(rawAct.kind);
        if (!(CUE_ACTION_KINDS as readonly string[]).includes(kind)) {
          if (kind) repairs.push(`${label}: действие «${kind}» недопустимо — убрано`);
          continue;
        }
        const at = num(rawAct.at);
        if (at === undefined || at < 0 || at > 1) {
          if (at !== undefined) repairs.push(`${label}: действие «${kind}» с at=${at} вне 0..1 — убрано`);
          continue;
        }
        const action: Record<string, unknown> = { at: clamp01(at), kind };
        const target = text(rawAct.target);
        if (target) action.target = target;
        const toNum = num(rawAct.to);
        if (toNum !== undefined) action.to = toNum;
        else {
          const t3 = tuple3(rawAct.to);
          if (t3) action.to = t3;
        }
        const amp = num(rawAct.amplitude);
        if (amp !== undefined) action.amplitude = amp;
        const dur = num(rawAct.duration);
        if (dur !== undefined) action.duration = clamp01(dur);
        actions.push(action);
      }
    }

    const cue: Record<string, unknown> = {
      id: cueId,
      startMs,
      endMs,
      speaker,
      text: cueText,
      scene,
    };
    if (assetId) cue.assetId = assetId;
    if (props.length > 0) cue.props = props;
    if (effect) cue.effect = effect;
    if (cameraPreset) cue.cameraPreset = cameraPreset;
    if (timeOfDay) cue.timeOfDay = timeOfDay;
    if (weather) cue.weather = weather;
    if (actions.length > 0) cue.actions = actions;

    const fxFrom = num(c.fxFrom);
    const fxTo = num(c.fxTo);
    if (fxFrom !== undefined) cue.fxFrom = clamp01(fxFrom);
    if (fxTo !== undefined) cue.fxTo = clamp01(fxTo);

    if (isObj(c.formula)) {
      const tex = text(c.formula.tex);
      if (tex) {
        const formula: Record<string, unknown> = { tex };
        const caption = text(c.formula.caption);
        if (caption) formula.caption = caption;
        cue.formula = formula;
      }
    }

    if (Array.isArray(c.telemetry)) {
      const telemetry = c.telemetry
        .filter(isObj)
        .map((t) => {
          const lab = text(t.label);
          const val = text(t.value);
          if (!lab || !val) return null;
          const item: Record<string, unknown> = { label: lab, value: val };
          const unit = text(t.unit);
          if (unit) item.unit = unit;
          return item;
        })
        .filter((x): x is Record<string, unknown> => x !== null);
      if (telemetry.length > 0) {
        if (telemetry.length > 4) repairs.push(`${label}: telemetry обрезана до 4 показателей`);
        cue.telemetry = telemetry.slice(0, 4);
      }
    }

    if (isObj(c.boardProblem)) {
      const stepsRaw = Array.isArray(c.boardProblem.steps) ? c.boardProblem.steps.filter(isObj) : [];
      const steps: Array<Record<string, unknown>> = [];
      for (const st of stepsRaw) {
        const stepLabel = text(st.label);
        const stepText = text(st.text);
        if (!stepLabel && !stepText) continue;
        const step: Record<string, unknown> = { label: stepLabel, text: stepText };
        const tex = text(st.tex);
        if (tex) step.tex = tex;
        const hl = text(st.highlight);
        if (hl && BOARD_HIGHLIGHTS.has(hl)) step.highlight = hl;
        steps.push(step);
      }
      if (steps.length >= 2) {
        cue.boardProblem = {
          id: text(c.boardProblem.id) || `bp-${cueId}`,
          title: text(c.boardProblem.title) || 'Разбор задачи',
          condition: text(c.boardProblem.condition),
          steps,
        };
      } else {
        repairs.push(`${label}: boardProblem отброшен (меньше 2 шагов)`);
      }
    }

    if (isObj(c.quiz)) {
      const options = (Array.isArray(c.quiz.options) ? c.quiz.options : [])
        .map(text)
        .filter(Boolean);
      if (options.length < 2) {
        repairs.push(`${label}: quiz отброшен (меньше 2 вариантов ответа)`);
      } else {
        const rawIdx = num(c.quiz.correctIndex);
        let correctIndex = rawIdx !== undefined ? Math.trunc(rawIdx) : 0;
        if (!Number.isFinite(correctIndex)) correctIndex = 0;
        const clamped = Math.min(options.length - 1, Math.max(0, correctIndex));
        if (clamped !== correctIndex) {
          repairs.push(`${label}: correctIndex исправлен (${correctIndex} → ${clamped})`);
        }
        const quiz: Record<string, unknown> = {
          id: text(c.quiz.id) || `q-${cueId}`,
          question: text(c.quiz.question) || 'Проверьте понимание',
          options,
          correctIndex: clamped,
          explanation: text(c.quiz.explanation),
        };
        if (Array.isArray(c.quiz.wrongHints)) {
          const hints = c.quiz.wrongHints.map(text).filter(Boolean);
          if (hints.length > 0) quiz.wrongHints = hints;
        }
        cue.quiz = quiz;
      }
    }

    if (isObj(c.trueFalse)) {
      const statement = text(c.trueFalse.statement);
      if (statement && typeof c.trueFalse.isTrue === 'boolean') {
        const tf: Record<string, unknown> = {
          id: text(c.trueFalse.id) || `tf-${cueId}`,
          statement,
          isTrue: c.trueFalse.isTrue,
          explanation: text(c.trueFalse.explanation),
        };
        const hint = text(c.trueFalse.hint);
        if (hint) tf.hint = hint;
        cue.trueFalse = tf;
      } else {
        repairs.push(`${label}: trueFalse отброшен (нет statement/isTrue)`);
      }
    }

    if (isObj(c.numeric)) {
      const question = text(c.numeric.question);
      const answer = num(c.numeric.answer);
      if (question && answer !== undefined) {
        const nt: Record<string, unknown> = {
          id: text(c.numeric.id) || `num-${cueId}`,
          question,
          answer,
        };
        const unit = text(c.numeric.unit);
        if (unit) nt.unit = unit;
        const tol = num(c.numeric.tolerance);
        if (tol !== undefined && tol > 0) nt.tolerance = tol;
        const hint = text(c.numeric.hint);
        if (hint) nt.hint = hint;
        const solution = text(c.numeric.solution);
        if (solution) nt.solution = solution;
        cue.numeric = nt;
      } else {
        repairs.push(`${label}: numeric отброшен (нет question/answer)`);
      }
    }

    if (isObj(c.table)) {
      const columns = (Array.isArray(c.table.columns) ? c.table.columns : []).map(text).filter(Boolean).slice(0, 4);
      const rowsRaw = Array.isArray(c.table.rows) ? c.table.rows : [];
      const rows: string[][] = [];
      if (columns.length >= 2) {
        for (const rawRow of rowsRaw.slice(0, 14)) {
          if (!Array.isArray(rawRow)) continue;
          const row = rawRow.slice(0, columns.length).map(text);
          while (row.length < columns.length) row.push('');
          if (row.some(Boolean)) rows.push(row);
        }
      }
      if (columns.length >= 2 && rows.length > 0) {
        const table: Record<string, unknown> = { columns, rows };
        const title = text(c.table.title);
        if (title) table.title = title;
        const note = text(c.table.note);
        if (note) table.note = note;
        const hr = num(c.table.highlightRow);
        if (hr !== undefined) {
          const idx = Math.min(rows.length - 1, Math.max(0, Math.trunc(hr)));
          if (idx !== Math.trunc(hr)) repairs.push(`${label}: highlightRow исправлен (${hr} → ${idx})`);
          table.highlightRow = idx;
        }
        cue.table = table;
      } else if (columns.length || rowsRaw.length) {
        repairs.push(`${label}: table отброшена (нужны ≥2 столбца и строки)`);
      }
    }

    let notebook: Record<string, unknown> | undefined;
    if (isObj(c.notebook)) {
      const heading = text(c.notebook.heading);
      const body = text(c.notebook.body);
      if (heading || body) {
        notebook = {
          id: text(c.notebook.id) || `nb-${cueId}`,
          heading: heading || 'Конспект',
          body,
        };
        const tex = text(c.notebook.tex);
        if (tex) notebook.tex = tex;
      }
    }
    if (notebook) {
      cue.notebook = notebook;
      if (c.pauseForNote !== false) {
        cue.pauseForNote = true;
      }
    } else if (c.pauseForNote === true) {
      repairs.push(`${label}: pauseForNote без notebook убран`);
    }

    cues.push(cue);
  });

  const usedAssets = usedAssetIds.size > 0
    ? assets.filter((a) => usedAssetIds.has(a.id))
    : [];
  const removedAssets = assets.length - usedAssets.length;
  if (removedAssets > 0) repairs.push(`Убраны неиспользуемые модели: ${removedAssets}`);

  const chapters = sanitizeChapters(obj.chapters, cues, text(obj.title) || p.topic, repairs);

  const title = text(obj.title) || p.topic || 'Интерактивный видеоурок';
  const id = slugId(text(obj.id)) || `video-${Date.now()}`;
  const grade = Math.min(11, Math.max(1, Math.round(Number.isFinite(p.grade) ? p.grade : 8)));
  const draft: Record<string, unknown> = {
    format: 'vs25-video-v1',
    id,
    title,
    subject: text(p.subject) || 'extra',
    grade,
    durationMs: Math.max(1000, cursor),
    chapters,
    cues,
  };
  const subtitle = text(obj.subtitle);
  if (subtitle) draft.subtitle = subtitle;
  const fgosNote = text(obj.fgosNote);
  if (fgosNote) draft.fgosNote = fgosNote;
  if (usedAssets.length > 0) draft.assets = usedAssets;

  try {
    const lesson = validateVideoLesson(draft);
    return { lesson, repairs };
  } catch (e) {
    throw new Error(`Не удалось собрать валидный видеоурок: ${e instanceof Error ? e.message : String(e)}`);
  }
}
