import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor CLI загружает этот конфиг в Node (CommonJS-транспиляция),
// поэтому import.meta.env здесь недоступен. Для локальной отладки WebView
// запускайте cap sync/run с VS25_WEBVIEW_DEBUG=1; по умолчанию — выключено (release).
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const webViewDebug = env.VS25_WEBVIEW_DEBUG === '1' || env.VS25_WEBVIEW_DEBUG === 'true';

const config: CapacitorConfig = {
  appId: 'ru.vs25.school',
  appName: 'VS25',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: webViewDebug,
  },
};

export default config;
