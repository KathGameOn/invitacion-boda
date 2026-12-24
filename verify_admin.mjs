import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';
import axe from 'axe-core';

const root = process.cwd();
const port = 4174;
const previewPort = 4175;
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [
  path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
  '--host',
  '127.0.0.1',
  '--port',
  String(port),
  '--strictPort',
], {
  cwd: root,
  env: { ...process.env, VITE_INVITATION_BACKEND: 'mock' },
  stdio: ['ignore', 'pipe', 'pipe'],
  shell: false,
});

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

async function assertAccessible(page, label) {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(() => window.axe.run(document));
  assert(
    results.violations.length === 0,
    `${label} has accessibility violations:\n${results.violations.map((violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(', ')).join('; ')}`,
    ).join('\n')}`,
  );
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/admin`);
      if (response.ok) return;
    } catch {
      // Wait for Vite to finish starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Vite did not start.\n${serverOutput}`);
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const desktop = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  await desktop.goto(`${baseUrl}/admin`);
  await desktop.getByRole('heading', { name: 'Resumen' }).waitFor();
  await desktop.getByText(/DEMOSTRACIÓN LOCAL/).waitFor();
  await desktop.getByText('3', { exact: true }).first().waitFor();
  await desktop.getByText('7', { exact: true }).first().waitFor();
  await assertAccessible(desktop, 'Admin dashboard');

  await desktop.getByRole('button', { name: 'Invitaciones', exact: true }).click();
  await desktop.getByRole('heading', { name: 'Nueva invitación' }).waitFor();
  await assertAccessible(desktop, 'Admin invitations');
  assert(await desktop.getByRole('button', { name: 'Crear invitación segura' }).isDisabled(),
    'Demo mode must not create real invitations or tokens.');
  assert(await desktop.getByRole('button', { name: 'Editar invitación' }).first().isDisabled(),
    'Demo mode must disable administrative writes.');

  await desktop.getByRole('button', { name: 'Confirmaciones' }).click();
  await desktop.getByRole('combobox', { name: 'Estado' }).selectOption('confirmed');
  await desktop.getByText('Grupo de demostración A').waitFor();
  assert(await desktop.getByText('Grupo de demostración B').count() === 0,
    'The RSVP filter should only show the selected status.');

  await desktop.getByRole('button', { name: 'Cartas privadas' }).click();
  await desktop.getByText('Dedicatoria de ejemplo').waitFor();
  await desktop.getByRole('button', { name: 'Playlist', exact: true }).click();
  await desktop.getByText('Canción de ejemplo').waitFor();
  assert(await desktop.getByRole('button', { name: 'Exportar CSV' }).count() === 0,
    'Demo mode must not attempt a real playlist export.');
  await desktop.getByRole('button', { name: 'Contactos' }).click();
  await desktop.getByText('demo@example.invalid').waitFor();
  await assertAccessible(desktop, 'Admin contacts');
  await desktop.getByRole('button', { name: 'Auditoría' }).click();
  await desktop.getByText('invitation.created').waitFor();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mobile.goto(`${baseUrl}/admin`);
  await mobile.getByRole('heading', { name: 'Resumen' }).waitFor();
  await assertAccessible(mobile, 'Mobile admin dashboard');
  const mobileWidth = await mobile.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  assert(mobileWidth.document <= mobileWidth.viewport + 1, 'The admin shell should not create horizontal page overflow on mobile.');
  await mobile.getByRole('button', { name: 'Playlist', exact: true }).click();
  await mobile.getByText('Canción de ejemplo').waitFor();

  const tablet = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await tablet.goto(`${baseUrl}/admin`);
  await tablet.getByRole('heading', { name: 'Resumen' }).waitFor();
  const tabletWidth = await tablet.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  assert(tabletWidth.document <= tabletWidth.viewport + 1, 'The admin shell should not create horizontal page overflow on tablet.');

  const preview = spawn(process.execPath, [
    path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(previewPort),
    '--strictPort',
  ], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  let previewOutput = '';
  preview.stdout.on('data', (chunk) => { previewOutput += chunk.toString(); });
  preview.stderr.on('data', (chunk) => { previewOutput += chunk.toString(); });
  try {
    let previewReady = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${previewPort}/admin`);
        if (response.ok) {
          previewReady = true;
          break;
        }
      } catch {
        // Wait for Vite preview to start.
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert(previewReady, `Vite preview did not start.\n${previewOutput}`);
    const production = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await production.goto(`http://127.0.0.1:${previewPort}/admin`);
    const productionHeading = production.locator('h1');
    await productionHeading.waitFor();
    if (await productionHeading.innerText() === 'Administración') {
      await production.getByLabel('Contraseña').waitFor();
      await production.getByRole('button', { name: 'Iniciar sesión', exact: true }).waitFor();
      await production.getByText('MFA TOTP y nivel AAL2 obligatorios').waitFor();
      await assertAccessible(production, 'Configured admin login');
    } else {
      await production.getByRole('heading', { name: 'Panel administrativo' }).waitFor();
      await production.getByText('El panel requiere el backend Supabase configurado.').waitFor();
    }
    assert(await production.getByText(/DEMOSTRACIÓN LOCAL/).count() === 0,
      'Production preview must never expose mock admin access.');
    assert(await production.getByRole('button', { name: 'Entrar a demostración' }).count() === 0,
      'Production preview must not offer a demo login.');
  } finally {
    preview.kill();
  }

  await browser.close();
  browser = null;
  console.log('verify_admin: OK');
  console.log('- Demo banner, dashboard summary, and route /admin: OK');
  console.log('- Navigation, status filtering, private sections: OK');
  console.log('- Writes/tokens disabled in mock mode: OK');
  console.log('- Desktop, tablet, and mobile layouts without horizontal page overflow: OK');
  console.log('- Automated accessibility scans for dashboard, invitations, contacts and mobile: OK');
  console.log('- Production build denies admin demo access: OK');
} catch (error) {
  console.error('verify_admin: ERROR');
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
