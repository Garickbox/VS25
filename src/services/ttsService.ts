import { getNativePlugin, type TtsVoiceId } from './nativeBridge';

class TtsService {
  private activeGenId = 0;

  public async speak(
    text: string,
    voiceId: TtsVoiceId,
    speed: number,
    generationId: number
  ): Promise<void> {
    this.activeGenId = generationId;
    const native = getNativePlugin();
    if (native) {
      try {
        await native.speak({
          text,
          voiceId,
          speed: Math.max(0.7, Math.min(1.5, speed)),
          generationId,
        });
      } catch {
        // Fallback silently so lesson master clock never stalls
      }
      return;
    }

    // Web preview fallback using browser SpeechSynthesis (ru-RU)
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      if (this.activeGenId !== generationId) return;

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ru-RU';
      utterance.rate = Math.max(0.7, Math.min(1.5, speed));
      utterance.pitch = voiceId === 'irina' ? 1.06 : 0.88;

      const voices = window.speechSynthesis.getVoices();
      const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ru'));
      if (ruVoices.length > 0) {
        const preferred =
          voiceId === 'ruslan'
            ? ruVoices.find((v) => /pavel|dmitr|yuri|male|муж/i.test(v.name))
            : ruVoices.find((v) => /irina|milena|svetlana|female|жен/i.test(v.name));
        utterance.voice = preferred ?? ruVoices[0];
      }

      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore browser autoplay or synthesis blocks; subtitles & master clock stay active
    }
  }

  public async stop(): Promise<void> {
    this.activeGenId += 1;
    const native = getNativePlugin();
    if (native) {
      try {
        await native.stopTts();
      } catch {
        // Ignore
      }
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }
}

export const ttsService = new TtsService();
