export type Role = 'student' | 'teacher';
export interface Profile { id: string; name: string; role: Role; grade?: number; pinHash: string; salt: string; createdAt: number; }

const KEY = 'vs25_profiles';
const CURRENT = 'vs25_current_profile';

function uid(): string { return crypto.randomUUID(); }

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function listProfiles(): Profile[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}
function saveAll(p: Profile[]): void { localStorage.setItem(KEY, JSON.stringify(p)); }

export async function createProfile(input: { name: string; role: Role; grade?: number; pin: string }): Promise<Profile> {
  if (!/^\d{4}$/.test(input.pin)) throw new Error('PIN должен быть 4 цифры');
  const salt = uid();
  const pinHash = await hashPin(input.pin, salt);
  const p: Profile = { id: uid(), name: input.name.trim() || 'Без имени', role: input.role, grade: input.grade, pinHash, salt, createdAt: Date.now() };
  saveAll([...listProfiles(), p]);
  return p;
}
export async function verifyPin(p: Profile, pin: string): Promise<boolean> { return (await hashPin(pin, p.salt)) === p.pinHash; }
export function setCurrentProfile(id: string): void { localStorage.setItem(CURRENT, id); }
export function getCurrentProfile(): Profile | null {
  const id = localStorage.getItem(CURRENT);
  return id ? (listProfiles().find((p) => p.id === id) ?? null) : null;
}
export function logout(): void { localStorage.removeItem(CURRENT); }
