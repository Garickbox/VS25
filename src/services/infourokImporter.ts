export interface ImportedSourceMaterial {
  sourceUrl: string;
  title: string;
  cleanText: string;
  detectedKeyTerms: string[];
  detectedProblemsCount: number;
  importedVia: 'url' | 'paste';
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&laquo;|&raquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function parseSourceMaterialText(rawInput: string, sourceUrl = ''): ImportedSourceMaterial {
  const isHtml = /<(html|body|div|p|h1|h2|article)/i.test(rawInput);
  const cleanText = isHtml ? stripHtml(rawInput) : rawInput.trim();
  const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = lines[0]?.slice(0, 110) || 'Импортированная тема';

  const termMatches = cleanText.match(/[А-ЯЁ][а-яё]+(?:\s+[а-яё]+){0,2}\s+[—–-]\s+[^.\n]{10,80}/g) ?? [];
  const detectedKeyTerms = Array.from(new Set(termMatches.map((m) => m.trim()))).slice(0, 6);
  const problemMatches = cleanText.match(/(?:^|\n)\s*(?:задача|пример|упражнение|дано)[:\s№\d]/gi) ?? [];

  return {
    sourceUrl,
    title,
    cleanText: cleanText.slice(0, 18000),
    detectedKeyTerms,
    detectedProblemsCount: problemMatches.length,
    importedVia: sourceUrl ? 'url' : 'paste',
  };
}

/**
 * Гибридный импорт с Инфоурока (РФ-домен, открывается без VPN).
 * Если браузерный CORS или капча ограничивает прямой fetch,
 * возвращает понятное сообщение для резервной вставки текста/HTML.
 */
export async function tryImportFromInfourokUrl(url: string): Promise<ImportedSourceMaterial> {
  const trimmed = url.trim();
  if (!trimmed.startsWith('http')) {
    throw new Error('Вставьте полную ссылку (начинается с https://infourok.ru/...)');
  }
  try {
    const resp = await fetch(trimmed, { method: 'GET' });
    if (!resp.ok) {
      throw new Error(`Сайт вернул статус ${resp.status}`);
    }
    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const parsed = parseSourceMaterialText(html, trimmed);
    if (titleMatch?.[1]) {
      parsed.title = stripHtml(titleMatch[1]).replace(/\s*[-|].*$/, '').trim();
    }
    return parsed;
  } catch {
    throw new Error(
      'Браузер ограничил прямой доступ к странице (CORS или защита от ботов). Откройте урок на Инфоуроке, скопируйте текст (или Ctrl+S → HTML) и вставьте в поле ниже — парсер сам выделит определения и задачи.'
    );
  }
}
