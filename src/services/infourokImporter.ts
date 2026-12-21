export interface InfourokMaterial {
  title: string;
  sourceUrl?: string;
  keyPoints: string[];
  rawText: string;
}

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, nav, footer, header, noscript').forEach((el) => el.remove());
  return (doc.body?.textContent ?? '').replace(/\s+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}

export function parseInfourokText(input: string, sourceUrl?: string): InfourokMaterial {
  const text = /<[a-z][\s\S]*>/i.test(input) ? stripHtml(input) : input.trim();
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 18);
  const title = lines[0]?.slice(0, 120) || 'Материал с Инфоурока';
  const keyPoints = lines
    .slice(1)
    .filter((l) => l.length <= 280)
    .slice(0, 12);
  return {
    title,
    sourceUrl,
    keyPoints: keyPoints.length ? keyPoints : lines.slice(0, 8),
    rawText: text.slice(0, 6000),
  };
}

/** Пытается загрузить страницу напрямую; если CORS мешает, просит вставить текст вручную. */
export async function fetchInfourokMaterial(url: string): Promise<InfourokMaterial> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Укажите ссылку, начинающуюся с https://');
  }
  let res: Response;
  try {
    res = await fetch(trimmed);
  } catch {
    throw new Error('Сайт заблокировал прямой запрос из WebView (CORS). Скопируйте текст конспекта со страницы Инфоурока и вставьте в поле ниже.');
  }
  if (!res.ok) throw new Error(`Сервер вернул HTTP ${res.status}. Вставьте текст вручную.`);
  const html = await res.text();
  return parseInfourokText(html, trimmed);
}
