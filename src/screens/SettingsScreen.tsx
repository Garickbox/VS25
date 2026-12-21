import { useEffect, useState } from 'react';
import {
  loadSettings, saveSettings, PROVIDERS, providerMeta,
  activeModel, withActiveModel, withActiveKey, activeKey, hasKey,
  hydrateSecureSettings, loadTtsSettings, saveTtsSettings,
  loadSystemVoicePref, saveSystemVoicePref,
  type LlmSettings, type LlmProvider, type TtsSettings,
} from '../services/settings';
import { testLlm } from '../services/llmClient';
import { fetchDeepSeekBalance, fetchProviderModels, loadCachedModels, type DiscoveredModel } from '../services/aiCatalog';
import { ttsService } from '../services/ttsService';
import type { SystemTtsEngine, SystemTtsVoice } from '../services/nativeBridge';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [s, setS] = useState<LlmSettings>(() => loadSettings());
  const [tts, setTts] = useState<TtsSettings>(() => loadTtsSettings());
  const [sysPref, setSysPref] = useState(() => loadSystemVoicePref());
  const [engines, setEngines] = useState<SystemTtsEngine[]>([]);
  const [voices, setVoices] = useState<SystemTtsVoice[]>([]);
  const [models, setModels] = useState<DiscoveredModel[]>(() => loadCachedModels(loadSettings().provider));
  const [balance, setBalance] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let alive = true;
    void hydrateSecureSettings().then(() => { if (alive) setS(loadSettings()); });
    void ttsService.listEngines().then((list) => { if (alive) setEngines(list); });
    void ttsService.listVoices(sysPref.enginePackage || undefined).then((list) => { if (alive) setVoices(list); });
    return () => { alive = false; };
  }, []);

  async function onEngineChange(pkg: string) {
    setSysPref({ enginePackage: pkg, voiceName: '' });
    setVoices(await ttsService.listVoices(pkg || undefined));
  }

  function setProvider(p: LlmProvider) {
    setS((prev) => ({ ...prev, provider: p }));
    setModels(loadCachedModels(p));
    setBalance('');
  }

  async function refreshModels() {
    setStatus('Загружаю список моделей…');
    try {
      const list = await fetchProviderModels(s);
      setModels(list);
      setStatus(`Найдено моделей: ${list.length}`);
    } catch (e) { setStatus(`Ошибка /models: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function checkBalance() {
    try { setBalance(await fetchDeepSeekBalance(s.apiKey)); }
    catch (e) { setBalance(`ошибка: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function test() {
    setStatus('Проверяем связь с ИИ…');
    try { setStatus(`OK: ${await testLlm(s)}`); }
    catch (e) { setStatus(`Ошибка: ${e instanceof Error ? e.message : String(e)}`); }
  }

  async function testVoice() {
    saveSystemVoicePref(sysPref);
    saveTtsSettings(tts);
    await ttsService.stop();
    await ttsService.speakAndAwait('Здравствуйте! Проверяем системный голос VS25. Звучание чистое и естественное.', tts.voiceId, tts.speed, Date.now());
  }

  const meta = providerMeta(s.provider);

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 20, overflowY: 'auto' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', paddingBottom: 48 }}>
        <button onClick={onBack} style={ghost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0' }}>ИИ (DeepApk) и системный голос</h1>

        <label style={lbl}>Провайдер ИИ</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginBottom: 10 }}>
          {PROVIDERS.map((p) => (
            <button key={p.id} onClick={() => setProvider(p.id)} style={{
              padding: '9px 4px', borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 700,
              background: s.provider === p.id ? 'rgba(34,211,238,.15)' : 'rgba(255,255,255,.04)',
              border: `1px solid ${s.provider === p.id ? '#22d3ee' : 'rgba(99,116,168,.3)'}`,
              color: s.provider === p.id ? '#22d3ee' : '#e2e8f0',
            }}>{p.title}</button>
          ))}
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10 }}>
          {meta.desc} · <a href={meta.keyUrl} target="_blank" rel="noreferrer" style={{ color: '#22d3ee' }}>ключ</a>
        </div>

        <label style={lbl}>API-ключ {s.provider === 'kilo' ? '(можно anonymous)' : ''}</label>
        <input value={activeKey(s)} onChange={(e) => setS((prev) => withActiveKey(prev, e.target.value))} style={inp} type="password" placeholder={meta.keyHint} />

        {s.provider === 'custom' && (
          <>
            <label style={lbl}>Base URL (OpenAI-совместимый)</label>
            <input value={s.customBaseUrl} onChange={(e) => setS({ ...s, customBaseUrl: e.target.value })} style={inp} />
          </>
        )}

        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
          <label style={{ ...lbl, marginBottom: 0, flex: 1 }}>Модель</label>
          <button onClick={() => void refreshModels()} style={smallBtn}>Обновить /models</button>
          {s.provider === 'deepseek' && s.apiKey && (
            <button onClick={() => void checkBalance()} style={smallBtn}>Баланс</button>
          )}
        </div>
        {balance && <div style={{ fontSize: 11, color: '#34d399', marginBottom: 6 }}>Баланс DeepSeek: {balance}</div>}
        <input value={activeModel(s)} onChange={(e) => setS((prev) => withActiveModel(prev, e.target.value))} style={inp} list="vs25-models-list" />
        <datalist id="vs25-models-list">
          {models.map((m) => <option key={m.id} value={m.id}>{m.isFree ? 'FREE · ' : ''}{m.label}</option>)}
        </datalist>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <label style={lbl}>Температура ({s.temperature})</label>
            <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })} style={{ width: '100%' }} />
          </div>
          <div>
            <label style={lbl}>Max tokens</label>
            <input type="number" value={s.maxTokens} onChange={(e) => setS({ ...s, maxTokens: Number(e.target.value) })} style={inp} />
          </div>
        </div>

        <label style={lbl}>URL PocketBase (электронный журнал, необязательно)</label>
        <input value={s.pocketBaseUrl ?? ''} onChange={(e) => setS({ ...s, pocketBaseUrl: e.target.value })} style={inp} placeholder="https://your-pocketbase.example" />

        <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 8px' }}>Системный голос (@Voice / RuVoice / RHVoice)</h2>
        <label style={lbl}>Движок синтеза речи Android</label>
        <select value={sysPref.enginePackage} onChange={(e) => void onEngineChange(e.target.value)} style={inp}>
          <option value="">По умолчанию в системе</option>
          {engines.map((en) => <option key={en.packageName} value={en.packageName}>{en.label}{en.isDefault ? ' (основной)' : ''}</option>)}
        </select>

        <label style={lbl}>Голос ({voices.length} найдено)</label>
        <select value={sysPref.voiceName} onChange={(e) => setSysPref((p) => ({ ...p, voiceName: e.target.value }))} style={inp}>
          <option value="">Автоматический русский голос</option>
          {voices.map((v) => <option key={`${v.enginePackage}-${v.name}`} value={v.name}>{v.name} · {v.locale}{v.isNetwork ? ' (сеть)' : ' (офлайн)'}</option>)}
        </select>

        <label style={lbl}>Скорость речи ({tts.speed.toFixed(2)}×)</label>
        <input type="range" min={0.8} max={1.5} step={0.01} value={tts.speed} onChange={(e) => setTts({ ...tts, speed: Number(e.target.value) })} style={{ width: '100%' }} />
        <label style={lbl}>Высота ({tts.pitchSemitones > 0 ? '+' : ''}{tts.pitchSemitones} пт)</label>
        <input type="range" min={-4} max={4} step={0.5} value={tts.pitchSemitones} onChange={(e) => setTts({ ...tts, pitchSemitones: Number(e.target.value) })} style={{ width: '100%' }} />

        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button onClick={() => { saveSettings(s); saveTtsSettings(tts); saveSystemVoicePref(sysPref); void ttsService.warmup(tts.voiceId, false); setStatus('Сохранено'); }} style={primary}>Сохранить</button>
          <button onClick={() => void testVoice()} style={ghost}>Проба голоса</button>
          <button onClick={() => void test()} disabled={!hasKey(s)} style={ghost}>Тест ИИ</button>
        </div>
        {status && <div style={{ marginTop: 12, fontSize: 12, color: status.startsWith('OK') || status === 'Сохранено' ? '#34d399' : '#a5f3fc', whiteSpace: 'pre-wrap' }}>{status}</div>}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 10, marginBottom: 10, borderRadius: 10, background: '#0f172a', border: '1px solid rgba(99,116,168,.35)', color: '#fff', fontSize: 13, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const smallBtn: React.CSSProperties = { padding: '4px 9px', borderRadius: 8, background: 'rgba(34,211,238,.12)', border: '1px solid rgba(34,211,238,.35)', color: '#22d3ee', fontSize: 11, cursor: 'pointer' };
const primary: React.CSSProperties = { flex: 1, minWidth: 120, padding: 12, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const ghost: React.CSSProperties = { padding: '10px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.35)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 };
