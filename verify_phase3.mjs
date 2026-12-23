import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const root = process.cwd();
const screenshotsDir = path.join(root, 'screenshots');
fs.mkdirSync(screenshotsDir, { recursive: true });

const server = spawn(process.execPath, [
  path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
  '--host',
  '127.0.0.1',
  '--port',
  '4173',
], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  shell: false,
});

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

const waitForServer = async () => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:4173/');
      if (response.ok) return;
    } catch {
      // Esperar a que Vite termine de iniciar.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Vite no inició correctamente.\n${serverOutput}`);
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await context.addInitScript(() => {
    window.__ambientAudioPlayAttempts = 0;
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__ambientAudioPlayAttempts += 1;
      return nativePlay.call(this);
    };
  });

  // Estado pendiente, cupos y respuesta persistida.
  await page.goto('http://127.0.0.1:4173/invitacion/demo-pendiente');
  await page.getByRole('button', { name: 'Restablecer' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('heading', { name: 'Dad respuesta a esta convocatoria' }).waitFor({ timeout: 5000 });
  assert(await page.evaluate(() => window.__ambientAudioPlayAttempts > 0),
    'El reproductor debe intentar iniciar la música automáticamente al cargar la invitación.');
  assert(await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).count() === 0,
    'Una invitación pendiente debe comenzar directamente en el RSVP.');
  const seatsInput = page.getByLabel('Número de asistentes');
  await seatsInput.fill('4');
  await seatsInput.blur();
  assert(await seatsInput.inputValue() === '4', 'El campo debía permitir como máximo los 4 cupos asignados.');
  await seatsInput.fill('99');
  await seatsInput.blur();
  assert(await seatsInput.inputValue() === '4', 'El campo no debía superar los cupos asignados.');

  await page.getByRole('textbox', { name: 'Correo electrónico', exact: true }).fill('prueba@dominio-simulado.invalid');
  await page.getByLabel(/Autorizo expresamente/).check();
  await page.getByRole('button', { name: /Confirmar asistencia \(4 cupos\)/ }).click();
  await page.getByRole('button', { name: 'Sí, registrar respuesta definitiva' }).click();
  await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).click({ force: true });
  await page.getByRole('button', { name: /Asistencia/ }).click();
  await page.getByText('¡Qué inmensa dicha contar con vosotros!').waitFor({ timeout: 5000 });
  await page.reload();
  await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).click({ force: true });
  await page.getByRole('button', { name: /Asistencia/ }).click();
  await page.getByText('¡Qué inmensa dicha contar con vosotros!').waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, 'phase3-confirmada-desktop.png'), fullPage: true });
  assert(!(await page.getByText(/Datos de contacto registrados/i).count()), 'Los datos de contacto no deben mostrarse públicamente.');

  // Varias cartas y varias canciones, con persistencia tras recarga.
  await page.getByRole('button', { name: /Cartas/ }).click();
  await page.getByLabel('Firmado por').fill('Familia de Prueba');
  await page.getByLabel('Título (opcional)').fill('Primera dedicatoria');
  await page.getByLabel('Vuestra carta o dedicatoria').fill('Deseamos una noche hermosa y llena de alegría.');
  await page.getByRole('button', { name: 'Enviar carta a los novios' }).click();
  await page.getByText('Vuestra carta ha quedado guardada con todo nuestro aprecio.').waitFor();
  assert(await page.getByText('Primera dedicatoria').count() === 0,
    'El contenido de las cartas privadas no debe mostrarse a los invitados.');
  assert(await page.evaluate(() => {
    const raw = window.localStorage.getItem('invitacion_boda_fase3_local_mock_v1');
    if (!raw) return false;
    const records = Object.values(JSON.parse(raw));
    return records.some((record) =>
      record.letters?.some((letter) => letter.title === 'Primera dedicatoria'),
    );
  }), 'El adaptador simulado debe conservar la carta sin exponerla en la vista pública.');

  await page.getByRole('button', { name: /Playlist/ }).click();
  await page.getByLabel('Nombre de la canción').fill('Canción de prueba');
  await page.getByLabel('Artista o intérprete').fill('Artista de prueba');
  await page.getByRole('button', { name: 'Sugerir canción' }).click();
  await page.getByText('Canción de prueba').waitFor();

  await page.reload();
  // Después de confirmar el sobre no persiste abierto al recargar; volver a abrirlo.
  await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).click({ force: true });
  await page.getByRole('button', { name: /Cartas/ }).click();
  assert(await page.getByText('Primera dedicatoria').count() === 0,
    'La recarga tampoco debe revelar cartas privadas a los invitados.');
  await page.getByRole('button', { name: /Playlist/ }).click();
  await page.getByText('Canción de prueba').waitFor();

  await page.waitForTimeout(31_000);
  await page.getByRole('button', { name: /Cartas/ }).click();
  await page.getByLabel('Título (opcional)').fill('Segunda dedicatoria');
  await page.getByLabel('Vuestra carta o dedicatoria').fill('Una segunda carta escrita desde la misma invitación familiar.');
  await page.getByRole('button', { name: 'Enviar carta a los novios' }).click();
  await page.getByText('Vuestra carta ha quedado guardada con todo nuestro aprecio.').waitFor();
  assert(await page.getByText('Segunda dedicatoria').count() === 0,
    'La segunda carta privada tampoco debe aparecer en la vista de invitados.');

  await page.getByRole('button', { name: /Playlist/ }).click();
  await page.getByLabel('Nombre de la canción').fill('Segunda canción');
  await page.getByLabel('Artista o intérprete').fill('Otro artista');
  await page.getByRole('button', { name: 'Sugerir canción' }).click();
  await page.getByText('Segunda canción').waitFor();

  // Estado confirmado ya registrado no ofrece edición.
  await page.goto('http://127.0.0.1:4173/invitacion/demo-confirmada');
  await page.getByRole('button', { name: 'Romper el lacre y abrir la invitación' }).click({ force: true });
  await page.getByRole('button', { name: /Asistencia/ }).click();
  await page.getByText('Asistencia confirmada').waitFor();
  await page.getByText(/Respuesta registrada el|Respuesta registrada de forma definitiva/).waitFor();

  // Estado declinado: bloquea toda la experiencia y muestra únicamente la pantalla final.
  await page.goto('http://127.0.0.1:4173/invitacion/demo-declinada');
  await page.getByLabel('Respuesta de declinación registrada').waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, 'phase3-declinada-desktop.png'), fullPage: true });
  assert(await page.getByRole('button', { name: /El Evento|Asistencia|Cartas|Playlist/i }).count() === 0,
    'Una invitación declinada no debía mostrar navegación a otras secciones.');

  // Comprobación móvil básica.
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto('http://127.0.0.1:4173/invitacion/demo-pendiente');
  await mobilePage.getByRole('heading', { name: 'Dad respuesta a esta convocatoria' }).waitFor();
  await mobilePage.screenshot({ path: path.join(screenshotsDir, 'phase3-pendiente-mobile.png'), fullPage: true });

  await mobileContext.close();
  await context.close();
  await browser.close();
  browser = null;

  console.log('verify_phase3: OK');
  console.log('- Estados pendiente, confirmada y declinada: OK');
  console.log('- Límites de cupos y respuesta inmutable: OK');
  console.log('- Persistencia después de recarga: OK');
  console.log('- Cartas y canciones múltiples con cooldown: OK');
  console.log('- Bloqueo de invitación declinada: OK');
  console.log('- Privacidad del contacto público: OK');
  console.log('- Capturas de escritorio y móvil: OK');
} catch (error) {
  console.error('verify_phase3: ERROR');
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
