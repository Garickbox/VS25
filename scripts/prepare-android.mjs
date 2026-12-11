import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = path.resolve(import.meta.dirname, '..');
const androidDir = path.join(rootDir, 'android');

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: rootDir, stdio: 'inherit' });
}

if (!fs.existsSync(androidDir)) {
  run('npx cap add android');
}

const pkgDir = path.join(androidDir, 'app/src/main/java/ru/vs25/school');
fs.mkdirSync(path.join(androidDir, 'app/libs'), { recursive: true });
fs.mkdirSync(path.join(androidDir, 'app/src/main/assets/tts'), { recursive: true });
fs.mkdirSync(pkgDir, { recursive: true });

// Replace Java MainActivity with our modular Kotlin plugin stack
const nativeSrcDir = path.join(rootDir, 'android-native');
for (const file of fs.readdirSync(nativeSrcDir)) {
  if (file.endsWith('.kt')) {
    fs.copyFileSync(path.join(nativeSrcDir, file), path.join(pkgDir, file));
  }
}
const javaMain = path.join(pkgDir, 'MainActivity.java');
if (fs.existsSync(javaMain)) fs.unlinkSync(javaMain);

// 1. Patch root android/build.gradle (Kotlin plugin + JitPack repo)
const rootGradlePath = path.join(androidDir, 'build.gradle');
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('kotlin-gradle-plugin')) {
  rootGradle = rootGradle.replace(
    "classpath 'com.android.tools.build:gradle:8.2.1'",
    "classpath 'com.android.tools.build:gradle:8.2.1'\n        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.24'"
  );
}
if (!rootGradle.includes('https://jitpack.io')) {
  rootGradle = rootGradle.replace(
    'allprojects {\n    repositories {',
    "allprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }"
  );
}
fs.writeFileSync(rootGradlePath, rootGradle);

// 2. Patch android/app/build.gradle (kotlin-android, abiFilters, noCompress, signingConfig, Sherpa-ONNX deps)
const appGradlePath = path.join(androidDir, 'app/build.gradle');
let appGradle = fs.readFileSync(appGradlePath, 'utf8');

if (!appGradle.includes("apply plugin: 'kotlin-android'")) {
  appGradle = appGradle.replace(
    "apply plugin: 'com.android.application'",
    "apply plugin: 'com.android.application'\napply plugin: 'kotlin-android'"
  );
}

if (!appGradle.includes('abiFilters "arm64-v8a"')) {
  appGradle = appGradle.replace(
    'versionName "1.0"',
    `versionName "1.0"\n        ndk {\n            abiFilters "arm64-v8a"\n        }`
  );
}

if (!appGradle.includes('androidResources {')) {
  appGradle = appGradle.replace(
    'buildTypes {',
    `androidResources {\n        noCompress += ["onnx", "bin", "json", "txt"]\n    }\n    compileOptions {\n        sourceCompatibility JavaVersion.VERSION_17\n        targetCompatibility JavaVersion.VERSION_17\n    }\n    kotlinOptions {\n        jvmTarget = '17'\n    }\n    signingConfigs {\n        release {\n            def ksPath = System.getenv("VS25_KEYSTORE_PATH")\n            if (ksPath) {\n                storeFile file(ksPath)\n                storePassword System.getenv("VS25_KEYSTORE_PASSWORD")\n                keyAlias System.getenv("VS25_KEY_ALIAS")\n                keyPassword System.getenv("VS25_KEY_PASSWORD")\n            }\n        }\n    }\n    buildTypes {`
  );
}

if (!appGradle.includes('signingConfig signingConfigs.release')) {
  appGradle = appGradle.replace(
    'minifyEnabled false',
    'minifyEnabled false\n            signingConfig signingConfigs.release'
  );
}

if (!appGradle.includes('sherpa-onnx-static-link-onnxruntime-2.0.4.aar')) {
  appGradle = appGradle.replace(
    'dependencies {',
    `dependencies {\n    implementation files("libs/sherpa-onnx-static-link-onnxruntime-2.0.4.aar")\n    implementation "com.github.csukuangfj.piper-phonemize:piper-phonemize:v1.6.1"\n    implementation "androidx.security:security-crypto:1.1.0-alpha06"\n    implementation "org.nanohttpd:nanohttpd:2.3.1"`
  );
}

fs.writeFileSync(appGradlePath, appGradle);

// 3. Patch AndroidManifest.xml with INTERNET permission for GitHub sync
const manifestPath = path.join(androidDir, 'app/src/main/AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('android.permission.INTERNET')) {
  manifest = manifest.replace(
    '<application',
    '<uses-permission android:name="android.permission.INTERNET" />\n    <application'
  );
}
fs.writeFileSync(manifestPath, manifest);

run('npx cap sync android');
const bundledScript = path.join(androidDir, 'app/src/main/assets/public/create_vs25.sh');
if (fs.existsSync(bundledScript)) {
  fs.unlinkSync(bundledScript);
}
console.log('VS25 Android project prepared cleanly.');
