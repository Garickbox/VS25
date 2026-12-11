import { useState } from 'react';
import {
  loadSettings, saveSettings, PROVIDERS, modelsFor, providerMeta,
  activeModel, withActiveModel, withActiveKey, activeKey, hasKey,
  type LlmSettings, type LlmProvider,
} from '../services/settings';
import { testLlm } from '../services/llmClient';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [s, setS] = useState<LlmSettings>(() => loadSettings());
  const [status, setStatus] = useState('');

  function setProvider(p: LlmProvider) {
    setS((prev) => {
      const first = modelsFor(p)[0]?.id ?? '';
      return { ...prev, provider: p, ...(p === 'custom' ? { customModel: first } : p === 'gemini' ? { geminiModel: first } : { model: first }) };
    });
  }

  async function test() {
    setStatus('Проверяем...');
    try { setStatus(`OK: ${await testLlm(s)}`); }
    catch (e) { setStatus(`Ошибка: ${e instanceof Error ? e.message : String(e)}`); }
  }

  const models = modelsFor(s.provider);
  const meta = providerMeta(s.provider);

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <button onClick={onBack} style={btnGhost}>← Назад</button>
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
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10, lineHeight: 1.5 }}>
          {meta.desc} · <a href={meta.keyUrl} target="_blank" rel="noreferrer" style={{ color: '#22d3ee' }}>получить ключ</a>
        </div>

        <label style={lbl}>API-ключ ({meta.title})</label>
        <input value={activeKey(s)} onChange={(e) => setS((prev) => withActiveKey(prev, e.target.value))} style={inp} type="password" placeholder={meta.keyHint} />

        {s.provider === 'custom' && (
          <>
            <label style={lbl}>Base URL (OpenAI-совместимый)</label>
            <input value={s.customBaseUrl} onChange={(e) => setS({ ...s, customBaseUrl: e.target.value })} style={inp} />
          </>
        )}

        <label style={lbl}>Модель</label>
        <select value={activeModel(s)} onChange={(e) => setS((prev) => withActiveModel(prev, e.target.value))} style={inp}>
          {models.map((m) => (<option key={m.id} value={m.id}>{m.id} · {m.tag}</option>))}
        </select>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10 }}>{models.find((m) => m.id === activeModel(s))?.fitsFor}</div>

        <label style={lbl}>Температура ({s.temperature})</label>
        <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })} style={{ width: '100%' }} />

        <label style={lbl}>Max tokens</label>
        <input type="number" value={s.maxTokens} onChange={(e) => setS({ ...s, maxTokens: Number(e.target.value) })} style={inp} />

        <label style={lbl}>System prompt</label>
        <textarea value={s.systemPrompt} onChange={(e) => setS({ ...s, systemPrompt: e.target.value })} style={{ ...inp, minHeight: 80, resize: 'vertical' }} />

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={() => { saveSettings(s); setStatus('Сохранено'); }} style={btnPrimary}>Сохранить</button>
          <button onClick={() => void test()} disabled={!hasKey(s)} style={btnGhost}>Проверить</button>
        </div>
        {status && <div style={{ marginTop: 12, fontSize: 12, color: status.startsWith('OK') ? '#34d399' : '#f87171', whiteSpace: 'pre-wrap' }}>{status}</div>}
      </div>
    </div>
  );
}

const inp: React.CSSProperties = { width: '100%', padding: 11, marginBottom: 10, borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 14, boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 };
const btnPrimary: React.CSSProperties = { flex: 1, padding: 13, borderRadius: 10, background: 'linear-gradient(135deg,#22d3ee,#a78bfa)', border: 'none', color: '#04101e', fontWeight: 800, cursor: 'pointer' };
const btnGhost: React.CSSProperties = { flex: 1, padding: 11, borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer' };
