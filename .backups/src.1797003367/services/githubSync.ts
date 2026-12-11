import { LessonManifestSchema, validateLessonJson, type Lesson } from '../engine/schema';
import { db } from './db';

export interface SyncLessonsResult {
  syncedCount: number;
  skippedCount: number;
  errors: string[];
}

export async function syncLessonsFromGithub(
  owner: string,
  repo: string,
  branch = 'main'
): Promise<SyncLessonsResult> {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  const cleanBranch = branch.trim() || 'main';

  if (!cleanOwner || !cleanRepo) {
    throw new Error('Укажите владельца и имя репозитория GitHub.');
  }

  const baseRaw = `https://raw.githubusercontent.com/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}/${encodeURIComponent(cleanBranch)}`;
  const manifestRes = await fetch(`${baseRaw}/manifest.json`, { cache: 'no-store' });
  if (!manifestRes.ok) {
    throw new Error(`Не удалось загрузить manifest.json (HTTP ${manifestRes.status}).`);
  }

  const manifestJson = await manifestRes.json();
  const parsedManifest = LessonManifestSchema.safeParse(manifestJson);
  if (!parsedManifest.success) {
    throw new Error('Формат manifest.json не соответствует схеме VS25.');
  }

  let syncedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (const item of parsedManifest.data.lessons) {
    try {
      const normalizedPath = item.path.replace(/^\/+/, '');
      const lessonRes = await fetch(`${baseRaw}/${normalizedPath}`, { cache: 'no-store' });
      if (!lessonRes.ok) {
        skippedCount += 1;
        errors.push(`${item.id}: HTTP ${lessonRes.status}`);
        continue;
      }
      const rawLesson = await lessonRes.json();
      const validated = validateLessonJson(rawLesson);
      if (!validated.ok) {
        skippedCount += 1;
        errors.push(`${item.id}: ${validated.errors[0] ?? 'Ошибка схемы'}`);
        continue;
      }
      await db.lessons.put({
        id: validated.lesson.id,
        source: 'github',
        updatedAt: validated.lesson.updatedAt,
        lesson: validated.lesson,
      });
      syncedCount += 1;
    } catch (err) {
      skippedCount += 1;
      errors.push(`${item.id}: ${err instanceof Error ? err.message : 'Сбой сети'}`);
    }
  }

  return { syncedCount, skippedCount, errors };
}

export async function publishLessonToGithub(params: {
  owner: string;
  repo: string;
  branch?: string;
  token: string;
  lesson: Lesson;
}): Promise<{ htmlUrl: string; commitSha: string }> {
  const { owner, repo, token, lesson } = params;
  const branch = params.branch?.trim() || 'main';
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Введите GitHub Fine-grained PAT в настройках учителя.');
  }

  const filePath = `lessons/${lesson.subject}/${lesson.id}.json`;
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${filePath}`;

  let existingSha: string | undefined;
  const headRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (headRes.ok) {
    const existingData = (await headRes.json()) as { sha?: string };
    existingSha = existingData.sha;
  } else if (headRes.status !== 404) {
    throw new Error(`Ошибка доступа к GitHub API (HTTP ${headRes.status}).`);
  }

  const jsonContent = JSON.stringify(lesson, null, 2);
  const encodedContent = toBase64Utf8(jsonContent);

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `vs25: publish ${lesson.id}`,
      content: encodedContent,
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`Не удалось опубликовать урок (HTTP ${putRes.status}): ${errText.slice(0, 120)}`);
  }

  const result = (await putRes.json()) as {
    content?: { html_url?: string };
    commit?: { sha?: string };
  };

  return {
    htmlUrl: result.content?.html_url ?? '',
    commitSha: result.commit?.sha ?? '',
  };
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
