// Local, deterministic checks. The EAS cloud build and signing are separate steps.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const json = (path) => JSON.parse(read(path));
const app = json('app.json').expo;
const pkg = json('package.json');
const lock = json('package-lock.json');
const eas = json('eas.json');
const production = eas.build.production;

assert.match(app.version, /^\d+\.\d+\.\d+$/);
assert.equal(pkg.version, app.version, 'As versões do Expo e npm devem coincidir.');
assert.equal(lock.version, app.version);
assert.equal(lock.packages[''].version, app.version);
assert.equal(app.name, 'Financeiro');
assert.equal(app.slug, 'financeiro');
assert.equal(app.scheme, 'financeiro');
assert.equal(app.android.package, 'com.wendelcosta.financeiro');
assert.deepEqual(app.platforms, ['android']);
assert.ok(Number.isSafeInteger(app.android.versionCode) && app.android.versionCode > 0);
assert.equal(app.android.allowBackup, false);
assert.equal(app.updates.enabled, false);
assert.equal(app.userInterfaceStyle, 'light');
assert.ok(pkg.dependencies['expo-system-ui'], 'O tema claro nativo requer expo-system-ui.');
assert.equal(eas.cli.appVersionSource, 'remote');
assert.equal(eas.cli.requireCommit, true);
assert.equal(production.distribution, 'internal');
assert.equal(production.developmentClient, false);
assert.equal(production.credentialsSource, 'remote');
assert.equal(production.autoIncrement, true);
assert.equal(production.android.buildType, 'apk');
assert.equal(production.node, read('.nvmrc').trim());
assert.equal(
  production.android.gradleCommand,
  ':app:assembleRelease -PreactNativeArchitectures=arm64-v8a',
  'O APK de produção deve incluir somente ARM64.',
);
assert.deepEqual(eas.build['production-arm32'], {
  extends: 'production',
  android: {
    buildType: 'apk',
    gradleCommand: ':app:assembleRelease -PreactNativeArchitectures=armeabi-v7a',
  },
});
assert.ok(!production.env?.EXPO_TOKEN, 'Nunca versione tokens.');

const checkPng = (path, width, height, colorType) => {
  const png = readFileSync(new URL(`../${path}`, import.meta.url));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(png.toString('ascii', 12, 16), 'IHDR', path);
  assert.equal(png.readUInt32BE(16), width, `Largura incorreta: ${path}`);
  assert.equal(png.readUInt32BE(20), height, `Altura incorreta: ${path}`);
  assert.equal(png[24], 8, `Profundidade incorreta: ${path}`);
  assert.equal(png[25], colorType, `Canal de transparência incorreto: ${path}`);
};
const adaptive = app.android.adaptiveIcon;
assert.equal(app.icon, './assets/icon.png');
assert.equal(adaptive.foregroundImage, './assets/android-icon-foreground.png');
assert.equal(adaptive.backgroundImage, './assets/android-icon-background.png');
assert.equal(adaptive.monochromeImage, './assets/android-icon-monochrome.png');
const splash = app.plugins.find(
  (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
);
assert.equal(splash?.[1]?.image, './assets/splash-icon.png');
for (const path of [app.icon, adaptive.backgroundImage]) checkPng(path, 1024, 1024, 2);
for (const path of [adaptive.foregroundImage, adaptive.monochromeImage, splash[1].image])
  checkPng(path, 1024, 1024, 6);
checkPng('assets/logo.png', 512, 512, 6);
checkPng('assets/favicon.png', 64, 64, 2);

const projectId = app.extra?.eas?.projectId;
if (projectId !== undefined)
  assert.match(projectId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const patterns = (path) =>
  new Set(
    read(path)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#')),
  );
const git = patterns('.gitignore');
const upload = patterns('.easignore');
for (const rule of git) assert.ok(upload.has(rule), `Regra ausente em .easignore: ${rule}`);
for (const rule of [
  'credentials.json',
  '*.jks',
  '*.keystore',
  '*.db',
  '*.sqlite',
  '/backups/',
  'financeiro_backup_*.txt',
  '.env',
  '.env.*',
])
  assert.ok(git.has(rule) && upload.has(rule), `Proteção ausente: ${rule}`);

console.log(`Configuração de lançamento ${app.version} validada (${app.android.package}).`);
console.log('APK release, versão remota, assinatura gerenciada e exclusões de dados conferidas.');
console.log('Dimensões, canais e configuração dos recursos gráficos conferidos.');
console.log('Perfis APK de arquitetura única (ARM64 e ARM32) conferidos.');
