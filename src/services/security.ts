import { db, getOrCreateSettings, updateSettings } from './db';
import { getNativePlugin } from './nativeBridge';

const PAT_SECRET_KEY = 'vs25_github_pat';
const WEB_PAT_SESSION_KEY = 'vs25_web_pat_session';
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export async function hashPin(pin: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = existingSalt
    ? hexToBytes(existingSalt)
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(saltBytes);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 120_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToHex(new Uint8Array(bits)),
    salt: saltHex,
  };
}

export async function hasTeacherPinConfigured(): Promise<boolean> {
  const settings = await getOrCreateSettings();
  return Boolean(settings.pinHash && settings.pinSalt);
}

export async function setTeacherPin(pin: string): Promise<void> {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN должен состоять ровно из 4 цифр.');
  }
  const { hash, salt } = await hashPin(pin);
  await updateSettings({
    pinHash: hash,
    pinSalt: salt,
    pinFailedAttempts: 0,
    pinLockedUntil: 0,
  });
}

export async function verifyTeacherPin(pin: string): Promise<{
  ok: boolean;
  lockedRemainingSec?: number;
  attemptsLeft?: number;
  error?: string;
}> {
  const settings = await getOrCreateSettings();
  const now = Date.now();
  if (settings.pinLockedUntil > now) {
    return {
      ok: false,
      lockedRemainingSec: Math.ceil((settings.pinLockedUntil - now) / 1000),
      error: 'Слишком много неверных попыток.',
    };
  }
  if (!settings.pinHash || !settings.pinSalt) {
    return { ok: false, error: 'PIN учителя ещё не задан.' };
  }
  if (!isValidPinFormat(pin)) {
    return { ok: false, error: 'Введите 4 цифры.' };
  }

  const candidate = await hashPin(pin, settings.pinSalt);
  if (constantTimeEqual(candidate.hash, settings.pinHash)) {
    await updateSettings({ pinFailedAttempts: 0, pinLockedUntil: 0 });
    return { ok: true };
  }

  const nextAttempts = (settings.pinFailedAttempts || 0) + 1;
  if (nextAttempts >= MAX_PIN_ATTEMPTS) {
    await updateSettings({
      pinFailedAttempts: 0,
      pinLockedUntil: now + LOCKOUT_MS,
    });
    return {
      ok: false,
      lockedRemainingSec: Math.ceil(LOCKOUT_MS / 1000),
      error: 'Превышен лимит попыток. Блокировка на 60 сек.',
    };
  }

  await updateSettings({ pinFailedAttempts: nextAttempts });
  return {
    ok: false,
    attemptsLeft: MAX_PIN_ATTEMPTS - nextAttempts,
    error: `Неверный PIN. Осталось попыток: ${MAX_PIN_ATTEMPTS - nextAttempts}.`,
  };
}

export async function saveGithubPat(token: string): Promise<void> {
  const clean = token.trim();
  const native = getNativePlugin();
  if (native) {
    if (!clean) {
      await native.removeSecret({ key: PAT_SECRET_KEY });
    } else {
      await native.setSecret({ key: PAT_SECRET_KEY, value: clean });
    }
    return;
  }
  if (typeof sessionStorage !== 'undefined') {
    if (!clean) sessionStorage.removeItem(WEB_PAT_SESSION_KEY);
    else sessionStorage.setItem(WEB_PAT_SESSION_KEY, clean);
  }
}

export async function loadGithubPat(): Promise<string> {
  const native = getNativePlugin();
  if (native) {
    const res = await native.getSecret({ key: PAT_SECRET_KEY });
    return res.value ?? '';
  }
  if (typeof sessionStorage !== 'undefined') {
    return sessionStorage.getItem(WEB_PAT_SESSION_KEY) ?? '';
  }
  return '';
}

export async function resetTeacherAccess(): Promise<void> {
  await db.settings.update('default', {
    pinHash: undefined,
    pinSalt: undefined,
    pinFailedAttempts: 0,
    pinLockedUntil: 0,
  });
  await saveGithubPat('');
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i += 1) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
