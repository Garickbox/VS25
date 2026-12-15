import { useEffect, useState } from 'react';
import {
  loadSettings, saveSettings, PROVIDERS, providerMeta,
  activeModel, withActiveModel, withActiveKey, activeKey, hasKey,
  hydrateSecureSettings, loadTtsSettings, saveTtsSettings,
  type LlmSettings, type LlmProvider, type TtsSettings, type TtsVoiceId,
} from '../services/settings';
import { testLlm } from '../services/llmClient';
import { ttsService } from '../services/ttsService';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [s, setS] = useState<LlmSettings>(() => loadSettings());
  const [tts, setTts] = useState<TtsSettings>(() => loadTtsSettings());
  const [status, setStatus] = useState('');

  // On Android keys live in the encrypted store — refresh once hydrated.
  useEffect(() => {
    let alive = true;
    void hydrateSecureSettings().then(() => {
      if (alive) setS(loadSettings());
    });
    return () => {
      alive = false;
    };
  }, []);

  function setVoice(voiceId: TtsVoiceId) {
    setTts((prev) => ({ ...prev, voiceId }));
  }

  function setProvider(p: LlmProvider) {
    setS((prev) => ({ ...prev, provider: p }));
  }

  async function test() {
    setStatus('Проверяем...');
    try { setStatus(`OK: ${await testLlm(s)}`); }
    catch (e) { setStatus(`Ошибка: ${e instanceof Error ? e.message : String(e)}`); }
  }

  const meta = providerMeta(s.provider);

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <button onClick={onBack} style={ghost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0' }}>Настройки LLM</h1>

        <label style={lbl}>Провайдер</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6, marginBottom: 10 }}>
          {PROVIDERS.map((p) => (
            <button key={p.id} onClick={() => setProvider(p.id)} style={{
              padding: '10px 6px', borderRadius: 10, cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: s.provider === p.id ? 'rgba(34,211,238,.15)' : 'rgba(255,255,255,.04)',
              border: `1px solid ${s.provider === p.id ? '#22d3ee' : 'rgba(99,116,168,.3)'}`,
              color: s.provider === p.id ? '#22d3ee' : '#e2e8f0',
            }}>{p.title}</button>
          ))}
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10 }}>
          {meta.desc} · <a href={meta.keyUrl} target="_blank" rel="noreferrer" style={{ color: '#22d3ee' }}>ключ</a>
        </div>

        <label style={lbl}>API-ключ</label>
        <input value={activeKey(s)} onChange={(e) => setS((prev) => withActiveKey(prev, e.target.value))} style={inp} type="password" placeholder={meta.keyHint} />

        {s.provider === 'custom' && (<>
          <label style={lbl}>Base URL (OpenAI-совместимый, полный endpoint)</label>
          <input value={s.customBaseUrl} onChange={(e) => setS({ ...s, customBaseUrl: e.target.value })} style={inp} placeholder="https://api.proxyapi.ru/v1/chat/completions" />
        </>)}

        <label style={lbl}>Модель (вводится вручную)</label>
        <input
          value={activeModel(s)}
          onChange={(e) => setS((prev) => withActiveModel(prev, e.target.value))}
          style={inp}
          placeholder={s.provider === 'gemini' ? 'gemini-4-hydrogen' : s.provider === 'custom' ? 'deepseek/deepseek-v4.1-flash-1017' : 'deepseek-chat'}
        />

        <label style={lbl}>Температура ({s.temperature})</label>
        <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })} style={{ width: '100%' }} />

        <label style={lbl}>Max tokens</label>
        <input type="number" value={s.maxTokens} onChange={(e) => setS({ ...s, maxTokens: Number(e.target.value) })} style={inp} />

        <label style={lbl}>System prompt</label>
        <textarea value={s.systemPrompt} onChange={(e) => setS({ ...s, systemPrompt: e.target.value })} style={{ ...inp, minHeight: 80, resize: 'vertical' }} />

        <h2 style={{ fontSize: 17, fontWeight: 800, margin: '22px 0 8px' }}>Озвучка (TTS)</h2>

        <label style={lbl}>Голос</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 6, marginBottom: 10 }}>
          {([['irina', 'Ирина'], ['ruslan', 'Руслан']] as Array<[TtsVoiceId, string]>).map(([id, title]) => (
            <button key={id} onClick={() => setVoice(id)} style={{
              padding: '10px 6px', borderRadius: 10, cursor: 'pointer', fontSize: 12, fontWeight: 700,
              background: tts.voiceId === id ? 'rgba(34,211,238,.15)' : 'rgba(255,255,255,.04)',
              border: `1px solid ${tts.voiceId === id ? '#22d3ee' : 'rgba(99,116,168,.3)'}`,
              color: tts.voiceId === id ? '#22d3ee' : '#e2e8f0',
            }}>{title}</button>
          ))}
        </div>

        <label style={lbl}>Скорость речи ({tts.speed.toFixed(2)}×)</label>
        <input type="range" min={0.8} max={1.5} step={0.01} value={tts.speed} onChange={(e) => setTts({ ...tts, speed: Number(e.target.value) })} style={{ width: '100%' }} />

        <label style={lbl}>Высота голоса ({tts.pitchSemitones > 0 ? '+' : ''}{tts.pitchSemitones} полутона)</label>
        <input type="range" min={-4} max={4} step={0.5} value={tts.pitchSemitones} onChange={(e) => setTts({ ...tts, pitchSemitones: Number(e.target.value) })} style={{ width: '100%' }} />

        <label style={lbl}>Тембр ({tts.timbre < 0 ? 'теплее' : tts.timbre > 0 ? 'ярче' : 'нейтрально'})</label>
        <input type="range" min={-5} max={5} step={0.5} value={tts.timbre} onChange={(e) => setTts({ ...tts, timbre: Number(e.target.value) })} style={{ width: '100%' }} />

        <label style={{ ...lbl, display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <input type="checkbox" checked={tts.deHiss} onChange={(e) => setTts({ ...tts, deHiss: e.target.checked })} />
          Убрать шипение (deHiss)
        </label>

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={() => { saveSettings(s); saveTtsSettings(tts); void ttsService.warmup(tts.voiceId, tts.deHiss); setStatus('Сохранено'); }} style={primary}>Сохранить</button>
          <button onClick={() => void test()} disabled={!hasKey(s)} style={ghost}>Проверить</button>
        </div>
        {status && <div style={{ marginTop: 12, fontSize: 12, color: status.startsWith('OK') ? '#34d399' : '#f87171', whiteSpace: 'pre-wrap' }}>{status}</div>}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 11, marginBottom: 10, borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 14, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const primary: React.CSSProperties = { flex: 1, padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const ghost: React.CSSProperties = { flex: 1, padding: 11, borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer' };
