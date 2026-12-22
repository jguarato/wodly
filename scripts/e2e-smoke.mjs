// Smoke test E2E do FORJA (PWA web) com Playwright/Chromium.
// Uso: com `npm run preview` rodando em http://127.0.0.1:4173:
//   node scripts/e2e-smoke.mjs
// Opcional: E2E_URL, E2E_SHOTS=/caminho/para/screenshots, PLAYWRIGHT_CHROMIUM_EXECUTABLE.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const BASE = (process.env.E2E_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const SHOTS_DIR = process.env.E2E_SHOTS || '';
if (SHOTS_DIR) await mkdir(SHOTS_DIR, { recursive: true });

async function findChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    const dirs = await readdir(cache);
    const candidates = [
      ...dirs.filter((d) => d.startsWith('chromium-')).sort().reverse().map((d) => path.join(cache, d, 'chrome-linux64', 'chrome')),
      ...dirs.filter((d) => d.startsWith('chromium-')).sort().reverse().map((d) => path.join(cache, d, 'chrome-linux', 'chrome')),
      ...dirs.filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse().map((d) => path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell')),
    ];
    return candidates.find((p) => existsSync(p));
  } catch {
    return undefined;
  }
}

/* --------------------------------- Helpers -------------------------------- */

function assert(cond, message) {
  if (!cond) throw new Error(`ASSERT: ${message}`);
}

async function txt(locator) {
  // textContent (em vez de innerText) para não depender de text-transform: uppercase do CSS.
  const raw = await locator.textContent();
  return (raw ?? '').replace(/\s+/g, ' ').trim();
}

async function aria(locator) {
  return ((await locator.getAttribute('aria-label')) ?? '').replace(/\s+/g, ' ').trim();
}

function assertIncludes(haystack, needle, label) {
  assert(
    haystack.includes(needle),
    `${label}: esperava conter "${needle}", veio "${haystack.slice(0, 240).replace(/\n/g, ' ')}"`,
  );
}

const consoleErrors = [];
function attachErrorCollectors(p, label = 'p') {
  p.on('pageerror', (err) => consoleErrors.push(`[${label}] pageerror: ${err.message}`));
  p.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[${label}] console: ${msg.text()}`);
  });
  p.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText ?? 'failed';
    if (/ERR_ABORTED/.test(failure)) return;
    consoleErrors.push(`[${label}] requestfailed: ${req.method()} ${req.url()} (${failure})`);
  });
}

async function shot(p, name, { fullPage = false } = {}) {
  if (!SHOTS_DIR) return;
  await p.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage });
}

async function shotLocator(p, locator, name) {
  if (!SHOTS_DIR) return;
  await locator.scrollIntoViewIfNeeded();
  await locator.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
}

async function assertNoOverflow(p, label) {
  const m = await p.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    bodyW: document.body.scrollWidth,
  }));
  assert(m.scrollW <= m.clientW + 1, `${label}: overflow horizontal (${m.scrollW} > ${m.clientW})`);
}

async function assertInViewport(p, locator, label) {
  const box = await locator.boundingBox();
  assert(box, `${label}: sem bounding box (não visível?)`);
  const vp = p.viewportSize();
  const ok = box.x >= -1 && box.y >= -1 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1;
  assert(ok, `${label}: fora do viewport ${JSON.stringify(vp)} — box ${JSON.stringify(box)}`);
}

async function sideNav(p, label) {
  await p.locator('.sidebar-nav a').filter({ hasText: label }).click();
}

async function bottomNav(p, label) {
  await p.locator('.bottom-nav a').filter({ hasText: label }).click();
}

async function tapRound(p) {
  await p.locator('.tap-zone').click();
}

async function holdLocator(p, locator, durationMs = 2300) {
  await locator.scrollIntoViewIfNeeded();
  await locator.hover();
  await p.mouse.down();
  await p.waitForTimeout(400);
  const mid = ((await locator.textContent()) ?? '').replace(/\s+/g, ' ').trim();
  await p.waitForTimeout(Math.max(0, durationMs - 400));
  await p.mouse.up();
  return mid;
}

async function holdFinish(p) {
  const btn = p.locator('.workout-foot .hold-btn');
  const before = await txt(btn);
  assert(before.includes('Segure para'), `botão de finalizar inesperado: "${before}"`);
  const mid = await holdLocator(p, btn, 2350);
  assert(mid.includes('Segure…'), `hold não iniciou (texto: "${mid}")`);
  await p.locator('.summary-workout').waitFor({ timeout: 3500 });
}

async function startWorkout(p) {
  await p.locator('.summary-card button.btn-primary').click();
  await p.locator('.workout').waitFor();
}

async function saveSummary(p, { tag = 'RX', notes = '', extraReps = 0 } = {}) {
  if (extraReps > 0) {
    const plus = p.locator('.extra-reps-row [role="group"][aria-label="Repetições extras"] button[aria-label="Aumentar"]');
    for (let i = 0; i < extraReps; i++) await plus.click();
  }
  await p.locator('.tag-option').filter({ hasText: tag }).click();
  if (notes) await p.fill('#summary-notes', notes);
  await p.getByRole('button', { name: /Salvar no diário/ }).click();
  await p.waitForURL(/#\/diario\/[^/]+$/);
  await p.locator('.saved-banner').waitFor();
}

async function openSettings(p, mobile = false) {
  if (mobile) await p.locator('.topbar .icon-btn[aria-label="Abrir ajustes"]').click();
  else await p.locator('.side-settings').click();
  await p.locator('.sheet[role="dialog"]').waitFor();
}

async function closeSheet(p) {
  await p.locator('.sheet button[aria-label="Fechar"]').click();
  await p.locator('.sheet').waitFor({ state: 'detached' });
}

async function waitWodCount(p, n) {
  await p.waitForFunction((expected) => document.querySelectorAll('.wod-card').length === expected, n);
}

function wodCard(p, name) {
  return p.locator('.wod-card').filter({ has: p.locator('.wod-card-name', { hasText: new RegExp(`^${name}$`) }) });
}

function segBtn(p, groupLabel, text) {
  return p.locator(`[role="group"][aria-label="${groupLabel}"] button`).filter({ hasText: text });
}

/* ---------------------------------- Runs ---------------------------------- */

async function runDesktop(browser) {
  console.log('\n=== Contexto desktop 1366×900 ===');
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
  const p = await context.newPage();
  attachErrorCollectors(p, 'desktop');
  let errorMark = consoleErrors.length;
  let stepNo = 0;

  const step = async (name, fn) => {
    stepNo += 1;
    const t0 = Date.now();
    console.log(`\n[${String(stepNo).padStart(2, '0')}] ${name}`);
    await fn();
    const fresh = consoleErrors.slice(errorMark);
    assert(fresh.length === 0, `erros de console/rede em "${name}":\n${fresh.join('\n')}`);
    errorMark = consoleErrors.length;
    console.log(`     ✓ ok (${Date.now() - t0} ms)`);
  };

  await step('Home + PWA (manifest, ícones, service worker)', async () => {
    await p.goto(`${BASE}/`, { waitUntil: 'load' });
    await p.locator('.home-page').waitFor();
    const sw = await p.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 10000)),
      ]);
      return { supported: true, active: !!reg?.active, controller: !!navigator.serviceWorker.controller };
    });
    assert(sw.supported, 'serviceWorker não suportado');
    assert(sw.active, 'service worker não ativou em 10 s');
    await p.reload({ waitUntil: 'networkidle' });
    await p.locator('.home-page').waitFor();
    assert(await p.evaluate(() => !!navigator.serviceWorker.controller), 'página não controlada pelo SW após reload');
    const sw2 = await p.evaluate(async () => ({
      keys: await caches.keys(),
      manifest: await fetch('./manifest.webmanifest').then(async (r) => ({ status: r.status, json: await r.json() })),
    }));
    assert(sw2.keys.length > 0, 'nenhum cache do Workbox criado');
    assert(sw2.manifest.status === 200, `manifest status ${sw2.manifest.status}`);
    assertIncludes(sw2.manifest.json.name, 'WODly', 'manifest.name');
    assert(sw2.manifest.json.display === 'standalone', 'manifest.display deve ser standalone');
    assert(sw2.manifest.json.icons.length >= 3, 'manifest deve ter ao menos 3 ícones');
    const iconStatuses = await p.evaluate(async (icons) =>
      Promise.all(icons.map(async (i) => ({ src: i.src, status: (await fetch(i.src)).status }))),
      sw2.manifest.json.icons,
    );
    for (const ic of iconStatuses) assert(ic.status === 200, `ícone ${ic.src} respondeu ${ic.status}`);

    assert(await p.locator('.quick-card').count() === 4, '4 inícios rápidos');
    assertIncludes(await txt(p.locator('.home-page .empty-panel')), 'Seu diário está esperando o primeiro WOD', 'home vazia');
    assertIncludes(await txt(p.locator('.week-card .pill')), '0 treinos', 'semana vazia');
    assert(!(await p.locator('.sidebar').isHidden()), 'sidebar visível no desktop');
    await assertNoOverflow(p, 'home desktop vazia');
    await shot(p, 'desktop-01-home-vazia', { fullPage: true });
  });

  await step('Biblioteca de WODs: contagem, filtros por categoria e pontuação, busca', async () => {
    await sideNav(p, 'WODs');
    await p.locator('.wods-page').waitFor();
    await waitWodCount(p, 116);
    await p.locator('.filter-chips button').filter({ hasText: 'Heroes' }).click();
    await waitWodCount(p, 48);
    await p.locator('.filter-chips button').filter({ hasText: 'Open' }).click();
    await waitWodCount(p, 19);
    await p.locator('.filter-chips button').filter({ hasText: 'Força' }).click();
    await waitWodCount(p, 5);
    await p.locator('.filter-chips button').filter({ hasText: 'The Girls' }).click();
    await waitWodCount(p, 43);
    await p.locator('.filter-chips button').filter({ hasText: 'Todos' }).click();
    await waitWodCount(p, 116);

    await p.locator('select[aria-label="Filtrar por tipo de pontuação"]').selectOption('time');
    await waitWodCount(p, 81);
    await p.locator('select[aria-label="Filtrar por tipo de pontuação"]').selectOption('rounds_reps');
    await waitWodCount(p, 28);
    await p.locator('select[aria-label="Filtrar por tipo de pontuação"]').selectOption('max_load');
    await waitWodCount(p, 6);
    await p.locator('select[aria-label="Filtrar por tipo de pontuação"]').selectOption('all');
    await waitWodCount(p, 116);
    await assertNoOverflow(p, 'WODs desktop');
    await shot(p, 'desktop-02-wods', { fullPage: false });
  });

  let franTime1 = '';
  await step('Fran: iniciar pelo WOD, completar 3 rounds no alvo, salvar no diário', async () => {
    await p.fill('input[aria-label="Buscar benchmarks"]', 'Fran');
    // "Fran" também aparece na descrição do Open 19.5 ("Fran dobrada"): busca textual traz 2.
    await waitWodCount(p, 2);
    const franCard = wodCard(p, 'Fran');
    const card = await txt(franCard);
    assertIncludes(card, 'Fran', 'card Fran');
    assertIncludes(card, 'Sem registro ainda', 'Fran sem registro');
    await franCard.click();
    await p.locator('.wod-detail-page').waitFor();
    assert((await txt(p.locator('.wod-detail-name'))) === 'Fran', 'título do detalhe deve ser Fran');
    assertIncludes(await txt(p.locator('.wod-description-card')), '21-15-9', 'descrição do Fran');
    assertIncludes(await txt(p.locator('.wods-history-card')), 'Você ainda não registrou este WOD', 'histórico vazio');
    await assertNoOverflow(p, 'detalhe WOD Fran');
    await p.getByRole('link', { name: /Iniciar no timer/ }).click();
    await p.locator('.timer-page').waitFor();
    assertIncludes(await txt(p.locator('.mode-tile[aria-selected="true"]')), 'For Time', 'modo pré-selecionado');
    assert((await p.inputValue('input[aria-label="Time cap: minutos"]')) === '12', 'time cap 12 min');
    assert((await p.inputValue('input[aria-label="Time cap: segundos"]')) === '0', 'time cap 0 s');
    assertIncludes(await txt(p.locator('.ghost-preview.is-empty')), 'Sem Fantasma ainda', 'sem fantasma antes do 1º registro');

    await segBtn(p, 'Tempo de preparação', 'Sem prep').click();
    await shot(p, 'desktop-03-timer-setup-fortime');

    await startWorkout(p);
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await tapRound(p);
    await p.waitForTimeout(160);
    await tapRound(p);
    await p.waitForTimeout(160);
    assertIncludes(await txt(p.locator('.tap-count')), '2 de 3 rounds', 'contador 2 de 3');
    await tapRound(p);
    await p.locator('.summary-workout').waitFor({ timeout: 3000 });
    assertIncludes(await txt(p.locator('.summary-top .pill-lime')), 'Rounds alvo concluídos', 'motivo do encerramento');
    assertIncludes(await txt(p.locator('.summary-result-head')), 'Tempo final', 'score de tempo');
    const score = await txt(p.locator('.summary-score'));
    const m = score.match(/\d{2}:\d{2}/);
    assert(m, `tempo final inválido: "${score}"`);
    franTime1 = m[0];
    assert(await p.locator('.summary-splits .split-chip').count() === 3, '3 splits no resumo');
    await shot(p, 'desktop-04-summary-fortime', { fullPage: true });

    await saveSummary(p, { tag: 'RX', notes: 'Fran E2E — primeira marca' });
    assertIncludes(await txt(p.locator('.detail-head')), 'Fran', 'detalhe salvo');
    assertIncludes(await txt(p.locator('.diary-card-badges')), 'RX', 'tag RX');
    assertIncludes(await txt(p.locator('.notes-quote')), 'Fran E2E — primeira marca', 'notas salvas');
    assertIncludes(await txt(p.locator('.detail-score-card')), franTime1, 'tempo no detalhe');
    assert(await p.locator('.splits-table .splits-row').count() === 4, 'cabeçalho + 3 splits');
    assert(!(await p.locator('.detail-ghost-card').count()), 'primeiro treino não deve ter comparação fantasma');
    await shot(p, 'desktop-05-diary-detail', { fullPage: true });
  });

  await step('Repetir Fran: Fantasma disponível, barra em tempo real, resumo e histórico', async () => {
    await p.getByRole('link', { name: /Repetir este treino/ }).click();
    await p.locator('.timer-page').waitFor();
    assertIncludes(await txt(p.locator('.mode-tile[aria-selected="true"]')), 'For Time', 'modo repetido');
    assert((await p.inputValue('input[aria-label="Time cap: minutos"]')) === '12', 'cap repetido');
    const ghost = p.locator('.ghost-preview:not(.is-empty)');
    await ghost.waitFor();
    assertIncludes(await txt(ghost), 'Fantasma disponível', 'fantasma disponível');
    assertIncludes(await txt(ghost.locator('.ghost-label')), franTime1, 'fantasma com tempo anterior');
    assert((await p.getByRole('switch', { name: /Correr contra o Fantasma/ }).getAttribute('aria-checked')) === 'true', 'switch do fantasma ligado');

    await startWorkout(p);
    await p.locator('.workout .ghost-bar').waitFor();
    assertIncludes(await txt(p.locator('.workout .ghost-bar')), 'FANTASMA', 'barra fantasma');
    await p.waitForTimeout(500);
    await shot(p, 'desktop-06-workout-fortime-ghost');
    await tapRound(p);
    await p.waitForTimeout(150);
    await tapRound(p);
    await p.waitForTimeout(150);
    await tapRound(p);
    await p.locator('.summary-workout').waitFor({ timeout: 3000 });
    const ghostCard = p.locator('.summary-ghost:not(.is-empty)');
    await ghostCard.waitFor();
    assertIncludes(await txt(ghostCard), 'Fantasma', 'card do fantasma no resumo');
    await shot(p, 'desktop-07-summary-fantasma', { fullPage: true });
    await saveSummary(p, { tag: 'Scaled', notes: 'Fran E2E — com fantasma' });
    assertIncludes(await txt(p.locator('.detail-ghost-card')), 'Contra o Fantasma', 'comparação no detalhe');
    await p.getByRole('link', { name: /Ver WOD na biblioteca/ }).click();
    await p.locator('.wod-detail-page').waitFor();
    assert(await p.locator('.wods-history-card .history-row').count() === 2, 'histórico do Fran com 2 registros');
    assert((await txt(p.locator('.wod-best-block'))).length > 0, 'melhor marca exibida no WOD');
    await assertNoOverflow(p, 'detalhe Fran com histórico');
  });

  await step('AMRAP: pausa congela relógio, retomada, finalizar segurando, reps extras e Fantasma', async () => {
    await p.goto(`${BASE}/#/timer?mode=amrap&minutes=1&prep=0&name=AMRAP%20E2E`, { waitUntil: 'domcontentloaded' });
    await p.locator('.timer-page').waitFor();
    assert((await txt(p.locator('.summary-mode'))) === 'AMRAP', 'resumo do setup AMRAP');
    assert((await p.inputValue('input[aria-label="Duração do AMRAP: minutos"]')) === '1', 'duração 1 min');
    await startWorkout(p);
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await p.waitForTimeout(350);
    await tapRound(p);
    assert((await txt(p.locator('.tap-count strong'))) === '1', '1 round marcado');
    await p.waitForTimeout(350);
    await p.keyboard.press('p');
    await p.locator('.paused-chip').waitFor();
    assertIncludes(await txt(p.locator('.stage-eyebrow')), 'TREINO PAUSADO', 'eyebrow pausado');
    const frozen1 = await txt(p.locator('.giant-time'));
    await p.waitForTimeout(700);
    const frozen2 = await txt(p.locator('.giant-time'));
    assert(frozen1 === frozen2, `relógio deveria congelar na pausa (${frozen1} → ${frozen2})`);
    assert(await p.locator('.tap-zone').isDisabled(), 'zona de toque bloqueada na pausa');
    await shot(p, 'desktop-08-workout-pausado');
    await p.getByRole('button', { name: /Continuar treino/ }).click();
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await p.waitForTimeout(350);
    await holdFinish(p);
    assertIncludes(await txt(p.locator('.summary-result-head')), 'Rounds completos', 'resumo AMRAP');
    assertIncludes(await txt(p.locator('.extra-reps-row')), 'Reps extras no round final', 'stepper de reps extras');
    await saveSummary(p, { tag: 'Scaled', notes: 'Pausa e retomada E2E', extraReps: 3 });
    assertIncludes(await txt(p.locator('.detail-metrics')), '+ 3 reps extras', 'reps extras no detalhe');
    assertIncludes(await txt(p.locator('.detail-score-card')), '1 round + 3 reps', 'score AMRAP com reps extras');

    await p.getByRole('link', { name: /Repetir este treino/ }).click();
    await p.locator('.timer-page').waitFor();
    assert((await txt(p.locator('.summary-mode'))) === 'AMRAP', 'modo AMRAP repetido');
    const ghost = p.locator('.ghost-preview:not(.is-empty)');
    await ghost.waitFor();
    assertIncludes(await txt(ghost.locator('.ghost-label')), '1 round + 3 reps', 'fantasma AMRAP com rounds + reps');
    await startWorkout(p);
    await p.locator('.workout .ghost-bar').waitFor();
    await p.waitForTimeout(400);
    await tapRound(p);
    await p.waitForTimeout(150);
    await holdFinish(p);
    const ghostCard = p.locator('.summary-ghost:not(.is-empty)');
    await ghostCard.waitFor();
    assertIncludes(await txt(ghostCard), '3 reps a menos', 'comparação AMRAP contra fantasma');
    await p.getByRole('button', { name: /Descartar treino/ }).click();
    await p.locator('.discard-confirm').waitFor();
    await p.getByRole('button', { name: 'Descartar mesmo' }).click();
    await p.locator('.home-page').waitFor();
    assert(!(await p.locator('.mini-bar').count()), 'sem treino ativo após descartar');
  });

  await step('Tabata: rounds automáticos, descanso, encerramento sozinho, salvar e excluir', async () => {
    await p.goto(`${BASE}/#/timer?mode=tabata&rounds=1&work=5&rest=5&prep=0&name=Tabata%20E2E`, { waitUntil: 'domcontentloaded' });
    await p.locator('.timer-page').waitFor();
    assert((await txt(p.locator('.summary-mode'))) === 'Tabata', 'setup Tabata');
    await startWorkout(p);
    await p.locator('.auto-zone.auto-tabata').waitFor();
    assertIncludes(await txt(p.locator('.auto-zone')), 'TRABALHO', 'fase de trabalho');
    await p.locator('.stage-eyebrow').filter({ hasText: 'DESCANSO' }).waitFor({ timeout: 7000 });
    assertIncludes(await txt(p.locator('.auto-zone')), 'DESCANSO', 'zona de descanso');
    assert((await p.locator('.auto-zone').getAttribute('class'))?.includes('is-rest'), 'classe is-rest no descanso');
    assertIncludes(await txt(p.locator('.auto-main')), 'ROUND 1', 'round 1 no auto-main');
    assertIncludes(await txt(p.locator('.auto-main')), 'de 1', 'total de 1 round');
    await p.waitForTimeout(250);
    await shot(p, 'desktop-09-workout-tabata-descanso');
    await p.locator('.summary-workout').waitFor({ timeout: 7000 });
    assertIncludes(await txt(p.locator('.summary-top .pill-lime')), 'Tempo completo', 'motivo automático');
    assertIncludes(await txt(p.locator('.summary-score')), 'de 1', 'rounds automáticos no resumo');
    await saveSummary(p, { tag: 'Foundations', notes: 'Tabata automático E2E' });
    assertIncludes(await txt(p.locator('.diary-card-badges')), 'Foundations', 'tag Foundations');
    assertIncludes(await txt(p.locator('.diary-card-badges')), 'Tabata', 'modo Tabata');
    assertIncludes(await txt(p.locator('.detail-score-card strong')), '1 round', '1 round no detalhe');
  });

  await step('Preparação do EMOM: segurar 2s cancela e volta para a Home', async () => {
    await p.goto(`${BASE}/#/timer?mode=emom&rounds=2&interval=60&prep=5&name=EMOM%20Prep`, { waitUntil: 'domcontentloaded' });
    await p.locator('.timer-page').waitFor();
    assert((await txt(p.locator('.summary-mode'))) === 'EMOM', 'setup EMOM');
    assertIncludes(await txt(p.locator('.ghost-preview.is-empty')), 'Sem Fantasma neste formato', 'EMOM sem fantasma');
    await startWorkout(p);
    await p.locator('.workout.phase-prep').waitFor();
    assertIncludes(await txt(p.locator('.stage-eyebrow')), 'PREPARAÇÃO', 'fase de preparação');
    assert(/^[1-5]$/.test(await txt(p.locator('.giant-time'))), `contagem de preparação visível (${await txt(p.locator('.giant-time'))})`);
    assertIncludes(await txt(p.locator('.workout-foot .hold-btn')), 'Segure para cancelar a preparação', 'botão de cancelar preparação');
    await holdLocator(p, p.locator('.workout-foot .hold-btn'), 2300);
    await p.locator('.home-page').waitFor();
    assert(!(await p.locator('.mini-bar').count()), 'sessão descartada ao cancelar preparação');
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('forja:v1') || '{}')?.state?.activeSession ?? null);
    assert(stored == null, 'activeSession deve ser null após cancelar preparação');
  });

  await step('Cargas: PRs 1RM/3RM/5RM, tabela 50–105%, unidade kg/lb, calculadora e exclusão de PR', async () => {
    await sideNav(p, 'Cargas');
    await p.waitForURL(/#\/cargas\/snatch$/);
    await p.locator('.cargas-page').waitFor();
    assert((await txt(p.locator('.lift-hero h2'))) === 'Snatch', 'lift padrão Snatch');
    assertIncludes(await txt(p.locator('.percent-empty')), 'Registre um PR de 1RM', 'tabela bloqueada sem PR');
    await assertNoOverflow(p, 'Cargas desktop');

    // Conversão instantânea no formulário: 90 kg ↔ lb
    await p.fill('#pr-weight', '90');
    await p.locator('.pr-form-card .inline-unit-toggle button').filter({ hasText: /^lb$/ }).click();
    await p.waitForFunction(() => document.querySelector('#pr-weight')?.value === '198');
    await p.locator('.pr-form-card .inline-unit-toggle button').filter({ hasText: /^kg$/ }).click();
    await p.waitForFunction(() => document.querySelector('#pr-weight')?.value === '89.8');
    await p.fill('#pr-weight', '');

    // 1RM = 100 kg
    await p.fill('#pr-weight', '100');
    await p.fill('#pr-notes', 'PR E2E');
    await p.getByRole('button', { name: /Salvar PR de Snatch/ }).click();
    await p.locator('.form-success').waitFor();
    await p.locator('.percent-table').waitFor();
    assert(await p.locator('.percent-table .percent-row:not(.percent-head)').count() === 12, '12 linhas de 50% a 105%');
    const rowsText = await txt(p.locator('.percent-table'));
    assertIncludes(rowsText, '50%', 'linha 50%');
    assertIncludes(rowsText, '105%', 'linha 105%');
    assertIncludes(rowsText, '100%', 'linha 100%');
    const topRow = await txt(p.locator('.percent-row.is-top'));
    assertIncludes(topRow, '100%', 'topo é 100%');
    assertIncludes(topRow, '100', '100 kg em 100%');
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 100 kg · 1RM', 'base 100 kg');
    let hist = await txt(p.locator('.pr-history-row'));
    assertIncludes(hist, '100 kg', 'PR no histórico');
    assertIncludes(hist, 'PR E2E', 'nota do PR');
    assertIncludes(hist, 'Melhor', 'selo melhor PR');
    assertIncludes(hist, '1RM', 'badge 1RM');
    await shotLocator(p, p.locator('.percent-card'), 'desktop-10-cargas-tabela');

    // Exibir em lb e voltar para kg
    await segBtn(p, 'Unidade de exibição das cargas', 'Exibir em lb').click();
    await p.waitForFunction(() => document.querySelector('.percent-card .pill-dark')?.textContent?.includes('lb'));
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 220 lb · 1RM', 'base convertida para lb');
    const topLb = await txt(p.locator('.percent-row.is-top'));
    assertIncludes(topLb, '220', '100% em lb');
    assertIncludes(topLb, 'lb', 'unidade lb na tabela');
    assertIncludes(await txt(p.locator('.lift-item.is-active .lift-item-value')), '220', 'lista de lifts em lb');
    assertIncludes(await txt(p.locator('.lift-item.is-active .lift-item-value')), 'lb', 'unidade lb na lista de lifts');
    await segBtn(p, 'Unidade de exibição das cargas', 'Exibir em kg').click();
    await p.waitForFunction(() => document.querySelector('.percent-card .pill-dark')?.textContent?.includes('100 kg'));

    // 3RM = 110 kg
    await segBtn(p, 'Repetição máxima', '3RM').click();
    assertIncludes(await txt(p.locator('.percent-empty')), '3RM', 'tabela 3RM bloqueada');
    await p.fill('#pr-weight', '110');
    await p.fill('#pr-notes', '3RM E2E');
    await p.getByRole('button', { name: /Salvar PR de Snatch/ }).click();
    await p.locator('.percent-table').waitFor();
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 110 kg · 3RM', 'base 110 kg 3RM');
    assert((await txt(p.locator('.rm-readout strong'))) === '110', 'melhor 3RM em kg');
    assertIncludes(await txt(p.locator('.rm-readout span')), 'kg · seu melhor 3RM', 'rótulo melhor 3RM');

    // 5RM = 90 kg
    await segBtn(p, 'Repetição máxima', '5RM').click();
    assertIncludes(await txt(p.locator('.percent-empty')), '5RM', 'tabela 5RM bloqueada');
    await p.fill('#pr-weight', '90');
    await p.getByRole('button', { name: /Salvar PR de Snatch/ }).click();
    await p.locator('.percent-table').waitFor();
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 90 kg · 5RM', 'base 90 kg 5RM');

    // Novo 1RM = 105 kg (vira o melhor; 100 kg deixa de ser "Melhor")
    await segBtn(p, 'Repetição máxima', '1RM').click();
    await p.fill('#pr-weight', '105');
    await p.fill('#pr-notes', 'PR novo');
    await p.getByRole('button', { name: /Salvar PR de Snatch/ }).click();
    await p.locator('.percent-table').waitFor();
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 105 kg · 1RM', 'base atualizada para 105 kg');
    assert(await p.locator('.pr-history-row').count() === 4, '4 PRs no histórico');
    assert(await p.locator('.pr-history-row .pr-best-pill').count() === 3, 'um selo Melhor por repetição máxima');
    const row100 = p.locator('.pr-history-row').filter({ hasText: '100 kg' });
    const row105 = p.locator('.pr-history-row').filter({ hasText: '105 kg' });
    assert(await row100.locator('.pr-best-pill').count() === 0, 'PR de 100 kg não é mais o melhor');
    assert(await row105.locator('.pr-best-pill').count() === 1, 'PR de 105 kg é o melhor 1RM');

    // Excluir PR de 100 kg
    await p.getByRole('button', { name: 'Excluir PR de 100 kg em 1RM' }).click();
    await p.locator('.sheet[role="dialog"]').waitFor();
    assertIncludes(await txt(p.locator('.sheet')), 'Excluir este PR?', 'diálogo de exclusão de PR');
    await p.locator('.sheet .confirm-actions button').filter({ hasText: 'Excluir PR' }).click();
    await p.locator('.sheet').waitFor({ state: 'detached' });
    assert(await p.locator('.pr-history-row').count() === 3, '3 PRs após exclusão');
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 105 kg · 1RM', 'tabela mantém 105 kg');

    // Calculadora de anilhas (o alvo digitado não deve mudar ao alternar apenas a exibição das cargas)
    await p.locator('.calc-card').scrollIntoViewIfNeeded();
    assert((await p.inputValue('#calc-target')) === '60', 'alvo da calculadora permanece 60 kg após alternar exibição');
    assertIncludes(await aria(p.locator('.barbell')), 'Barra masculina com 20 por lado', '60 kg = 1×20 por lado');
    assertIncludes(await txt(p.locator('.bb-legend')), '60 kg no total', 'total 60 kg');
    assertIncludes(await txt(p.locator('.calc-summary-main')), 'Carga exata', '60 kg exato');

    await p.locator('.calc-target .chip-row button').filter({ hasText: /Usar 1RM/ }).click();
    assert((await p.inputValue('#calc-target')) === '105', 'chip Usar 1RM preenche 105');
    assertIncludes(await aria(p.locator('.barbell')), 'Barra masculina com 25 + 15 + 2,5 por lado', '105 kg masculina');
    assertIncludes(await txt(p.locator('.bb-legend')), '105 kg no total', 'total 105 kg');

    await segBtn(p, 'Tipo de barra', 'Feminina').click();
    assertIncludes(await aria(p.locator('.barbell')), 'Barra feminina com 25 + 20 por lado', '105 kg feminina');
    assertIncludes(await txt(p.locator('.bb-legend')), '105 kg no total', 'total 105 kg feminina');
    await segBtn(p, 'Tipo de barra', 'Masculina').click();

    // Jogo de anilhas lb + alvo em lb
    await segBtn(p, 'Jogo de anilhas', 'Anilhas lb').click();
    await p.locator('.calc-controls .inline-unit-toggle button').filter({ hasText: /^lb$/ }).click();
    await p.fill('#calc-target', '225');
    assertIncludes(await aria(p.locator('.barbell')), 'Barra masculina com 2× 45 por lado', '225 lb = 2×45 por lado');
    assertIncludes(await txt(p.locator('.bb-legend')), '225 lb no total', 'total 225 lb');
    assertIncludes(await txt(p.locator('.calc-summary-main')), 'Carga exata', '225 lb exato');

    await p.fill('#calc-target', '222');
    assertIncludes(await aria(p.locator('.barbell')), 'Barra masculina com 45 + 35 + 5 + 2,5 por lado', '222 lb → 87,5 por lado');
    assertIncludes(await txt(p.locator('.bb-legend')), '220 lb no total', '222 lb monta 220 lb');
    assertIncludes(await txt(p.locator('.calc-summary-main')), '2 lb abaixo do alvo', 'delta de 2 lb');
    await shotLocator(p, p.locator('.calc-card'), 'desktop-11-cargas-calculadora-lb');
    await p.getByRole('button', { name: /Arredondar alvo para o total montado/ }).click();
    assert((await p.inputValue('#calc-target')) === '220', 'arredondar alvo para 220');
    assertIncludes(await txt(p.locator('.calc-summary-main')), 'Carga exata', '220 lb exato');

    // Volta para anilhas kg e exibição kg (mantém padrões para os próximos passos)
    await segBtn(p, 'Jogo de anilhas', 'Anilhas kg').click();
    await p.locator('.calc-controls .inline-unit-toggle button').filter({ hasText: /^kg$/ }).click();
    await p.waitForFunction(() => document.querySelector('#calc-target')?.value === '99.8');
    assert((await p.inputValue('#calc-target')) === '99.8', '220 lb convertido para 99,8 kg');

    // Navegação entre lifts
    await p.locator('.lift-list a').filter({ hasText: 'Clean & Jerk' }).click();
    await p.locator('.lift-hero h2').filter({ hasText: 'Clean & Jerk' }).waitFor();
    assertIncludes(await txt(p.locator('.percent-empty')), 'Registre um PR de 1RM', 'Clean & Jerk sem PR');
    await p.locator('.lift-list a').filter({ hasText: 'Snatch' }).click();
    await p.locator('.lift-hero h2').filter({ hasText: 'Snatch' }).waitFor();
    await p.locator('.percent-table').waitFor();
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 105 kg · 1RM', 'dados preservados ao voltar');
    await shotLocator(p, p.locator('.lift-hero'), 'desktop-12-cargas-hero');
  });

  await step('Diário: busca, filtros, detalhe, exclusão, semana e PR na Home', async () => {
    await sideNav(p, 'Diário');
    await p.locator('.diary-page').waitFor();
    assert(await p.locator('.diary-card').count() === 4, '4 registros no diário');
    assert((await txt(p.locator('.diary-stats .stat-card').first().locator('strong'))) === '4', 'stat total 4');
    await assertNoOverflow(p, 'diário desktop');
    await shot(p, 'desktop-13-diario', { fullPage: true });

    await p.fill('input[aria-label="Buscar no diário"]', 'Pausa e retomada');
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 1);
    assertIncludes(await txt(p.locator('.diary-card')), 'AMRAP E2E', 'busca por nota encontra AMRAP');
    await p.fill('input[aria-label="Buscar no diário"]', '');
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 4);

    await segBtn(p, 'Filtrar por tag', 'Foundations').click();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 1);
    assertIncludes(await txt(p.locator('.diary-card')), 'Tabata E2E', 'filtro Foundations');
    await segBtn(p, 'Filtrar por tag', 'RX').click();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 1);
    assertIncludes(await txt(p.locator('.diary-card')), 'Fran', 'filtro RX');
    await segBtn(p, 'Filtrar por tag', 'Todas').click();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 4);
    await segBtn(p, 'Filtrar por formato', 'For Time').click();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 2);
    await p.locator('.diary-result-head button').filter({ hasText: 'Limpar filtros' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 4);

    // Excluir Tabata pelo detalhe
    await p.fill('input[aria-label="Buscar no diário"]', 'Tabata E2E');
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 1);
    await p.locator('.diary-card').click();
    await p.locator('.diary-detail-page').waitFor();
    await p.getByRole('button', { name: /Excluir registro/ }).click();
    await p.locator('.sheet[role="dialog"]').waitFor();
    await p.locator('.sheet .confirm-actions button').filter({ hasText: 'Excluir do diário' }).click();
    await p.waitForURL(/#\/diario$/);
    await p.locator('.diary-page').waitFor();
    await p.waitForFunction(() => document.querySelectorAll('.diary-card').length === 3);
    assertIncludes(await txt(p.locator('.diary-stats .stat-card').first().locator('strong')), '3', 'stat total 3 após exclusão');

    // Home atualizada
    await sideNav(p, 'Início');
    await p.locator('.home-page').waitFor();
    assert(await p.locator('.recent-card').count() === 3, '3 treinos recentes na Home');
    assertIncludes(await txt(p.locator('.week-card .pill')), '3 treinos', 'semana com 3 treinos');
    assert((await txt(p.locator('.week-metrics > div').first().locator('strong'))) === '7', '7 rounds na semana');
    assertIncludes(await txt(p.locator('.week-metrics > div').first()), 'rounds na semana', 'rótulo rounds na semana');
    const prMini = await txt(p.locator('.pr-mini-card'));
    assertIncludes(prMini, 'Snatch', 'último PR é Snatch');
    assertIncludes(prMini, '105 kg', 'último PR é 105 kg');
    assertIncludes(prMini, '1RM', 'último PR é 1RM');
    await assertNoOverflow(p, 'home preenchida');
    await shot(p, 'desktop-14-home-preenchida', { fullPage: true });
  });

  await step('Ajustes: persistência após reload', async () => {
    await openSettings(p);
    const spoken = p.getByRole('switch', { name: 'Contagem falada' });
    assert((await spoken.getAttribute('aria-checked')) === 'false', 'contagem falada inicia desligada');
    await shot(p, 'desktop-15-ajustes');
    await spoken.click();
    assert((await spoken.getAttribute('aria-checked')) === 'true', 'contagem falada ligada');
    await closeSheet(p);
    await p.reload({ waitUntil: 'networkidle' });
    await p.locator('.home-page').waitFor();
    assert(await p.locator('.recent-card').count() === 3, 'registros persistem após reload');
    assertIncludes(await txt(p.locator('.pr-mini-card')), '105 kg', 'PR persiste após reload');
    await openSettings(p);
    assert((await p.getByRole('switch', { name: 'Contagem falada' }).getAttribute('aria-checked')) === 'true', 'ajuste persiste após reload');
    await closeSheet(p);
  });

  let offlineMark = 0;
  await step('PWA offline: recarrega e navega com dados locais sem rede', async () => {
    offlineMark = consoleErrors.length;
    await context.setOffline(true);
    try {
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.locator('.home-page').waitFor({ timeout: 8000 });
      assert(await p.locator('.recent-card').count() === 3, 'dados locais disponíveis offline');
      await p.goto(`${BASE}/#/cargas/snatch`, { waitUntil: 'domcontentloaded' });
      await p.locator('.cargas-page').waitFor({ timeout: 8000 });
      await p.locator('.percent-table').waitFor();
      assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 105 kg · 1RM', 'PRs disponíveis offline');
      assert(await p.evaluate(() => !!navigator.serviceWorker.controller), 'SW controla a página offline');
    } finally {
      await context.setOffline(false);
    }
    const offlineErrors = consoleErrors.slice(offlineMark);
    if (offlineErrors.length) {
      console.log(`     ℹ avisos de rede durante o modo offline (esperados em parte):\n       ${offlineErrors.join('\n       ')}`);
    }
    offlineMark = consoleErrors.length;
    await p.goto(`${BASE}/#/`, { waitUntil: 'domcontentloaded' });
    await p.locator('.home-page').waitFor();
  });

  await step('Apagar todos os dados (segurar 2s) e verificar reset persistido', async () => {
    await openSettings(p);
    const resetBtn = p.locator('.sheet .hold-btn');
    assertIncludes(await txt(resetBtn), 'Segure para apagar todos os dados', 'botão de reset');
    const mid = await holdLocator(p, resetBtn, 2350);
    assert(mid.includes('Segure…'), 'hold do reset iniciou');
    await p.locator('.settings-wiped').waitFor();
    assertIncludes(await txt(p.locator('.settings-wiped')), 'Dados apagados', 'confirmação de reset');
    await closeSheet(p);

    const state = await p.evaluate(() => JSON.parse(localStorage.getItem('forja:v1') || '{}')?.state);
    assert(Array.isArray(state?.records) && state.records.length === 0, 'records zerados');
    assert(Array.isArray(state?.prs) && state.prs.length === 0, 'PRs zerados');
    assert(state?.activeSession == null, 'sessão ativa zerada');
    assert(state?.settings?.spokenCues === false && state?.settings?.unit === 'kg' && state?.settings?.bar === 'male' && state?.settings?.plateUnit === 'kg', 'ajustes voltaram ao padrão');

    assertIncludes(await txt(p.locator('.home-page .empty-panel')), 'Seu diário está esperando o primeiro WOD', 'home vazia após reset');
    assertIncludes(await txt(p.locator('.pr-mini-card')), 'Seu primeiro PR merece lugar de destaque', 'PR vazio após reset');
    await sideNav(p, 'Cargas');
    await p.locator('.cargas-page').waitFor();
    assertIncludes(await txt(p.locator('.percent-empty')), 'Registre um PR de 1RM', 'tabela bloqueada após reset');
    assert(await p.locator('.percent-table').count() === 0, 'sem tabela após reset');
    assertIncludes(await txt(p.locator('.pr-history-card')), 'Nenhum PR registrado', 'histórico vazio após reset');
    await sideNav(p, 'Diário');
    await p.locator('.diary-page').waitFor();
    assert(await p.locator('.diary-card').count() === 0, 'sem registros após reset');
    assertIncludes(await txt(p.locator('.diary-page')), 'O diário ainda está em branco', 'diário vazio após reset');
    await p.reload({ waitUntil: 'networkidle' });
    await p.locator('.diary-page').waitFor();
    assert(await p.locator('.diary-card').count() === 0, 'reset persiste após reload');
  });

  await context.close();
}

async function runMobile(browser) {
  console.log('\n=== Contexto mobile 390×844 (toque) + paisagem 844×390 ===');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
  });
  const p = await context.newPage();
  attachErrorCollectors(p, 'mobile');
  let errorMark = consoleErrors.length;
  let stepNo = 0;

  const step = async (name, fn) => {
    stepNo += 1;
    const t0 = Date.now();
    console.log(`\n[M${stepNo}] ${name}`);
    await fn();
    const fresh = consoleErrors.slice(errorMark);
    assert(fresh.length === 0, `erros de console/rede em "${name}":\n${fresh.join('\n')}`);
    errorMark = consoleErrors.length;
    console.log(`     ✓ ok (${Date.now() - t0} ms)`);
  };

  await step('Home mobile: bottom nav, sem overflow', async () => {
    await p.goto(`${BASE}/`, { waitUntil: 'load' });
    await p.locator('.home-page').waitFor();
    assert(await p.locator('.bottom-nav').isVisible(), 'bottom nav visível');
    assert(await p.locator('.sidebar').isHidden(), 'sidebar oculta no mobile');
    assert(await p.locator('.topbar').isVisible(), 'topbar visível no mobile');
    await assertNoOverflow(p, 'home mobile');
    await shot(p, 'mobile-01-home', { fullPage: true });
  });

  await step('AMRAP mobile: iniciar por atalho, +1 round, pausa, retomar, segurar, salvar', async () => {
    await p.locator('.quick-card').filter({ hasText: 'AMRAP' }).click();
    await p.locator('.timer-page').waitFor();
    assertIncludes(await txt(p.locator('.mode-tile[aria-selected="true"]')), 'AMRAP', 'modo AMRAP');
    assert((await p.inputValue('input[aria-label="Duração do AMRAP: minutos"]')) === '10', 'AMRAP 10 min do atalho');
    assertIncludes(await txt(p.locator('.setup-side')), 'toque na tela', 'info de rounds manuais');
    await assertNoOverflow(p, 'timer setup mobile');
    await segBtn(p, 'Tempo de preparação', 'Sem prep').click();
    await shot(p, 'mobile-02-timer-setup', { fullPage: true });

    await startWorkout(p);
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await p.waitForTimeout(500);
    await assertNoOverflow(p, 'workout mobile');
    await assertInViewport(p, p.locator('.giant-time'), 'relógio gigante mobile');
    await assertInViewport(p, p.locator('.tap-zone'), 'zona de toque mobile');
    await shot(p, 'mobile-03-workout');

    await tapRound(p);
    await p.waitForTimeout(450);
    await p.getByRole('button', { name: 'Pausar treino' }).click();
    await p.locator('.paused-chip').waitFor();
    assert(await p.getByRole('button', { name: /Continuar treino/ }).isVisible(), 'botão continuar visível');
    await assertInViewport(p, p.getByRole('button', { name: /Continuar treino/ }), 'botão continuar no viewport');
    await shot(p, 'mobile-04-workout-pausado');
    await p.getByRole('button', { name: /Continuar treino/ }).click();
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await p.waitForTimeout(300);
    await holdFinish(p);
    await assertNoOverflow(p, 'resumo mobile');
    await shot(p, 'mobile-05-resumo', { fullPage: true });
    await saveSummary(p, { tag: 'RX', notes: 'Mobile E2E' });
    await assertNoOverflow(p, 'detalhe mobile');
    assert(await p.locator('.splits-table .splits-row').count() === 2, 'cabeçalho + 1 split');
  });

  await step('Cargas mobile: registrar PR, tabela e calculadora sem overflow', async () => {
    await bottomNav(p, 'Cargas');
    await p.waitForURL(/#\/cargas\/snatch$/);
    await p.locator('.cargas-page').waitFor();
    await assertNoOverflow(p, 'Cargas mobile');
    await p.fill('#pr-weight', '80');
    await p.getByRole('button', { name: /Salvar PR de Snatch/ }).click();
    await p.locator('.percent-table').waitFor();
    assertIncludes(await txt(p.locator('.percent-card .pill-dark')), 'base 80 kg · 1RM', 'PR mobile salvo');
    await assertNoOverflow(p, 'Cargas mobile com tabela');
    await p.locator('.calc-card').scrollIntoViewIfNeeded();
    assertIncludes(await aria(p.locator('.barbell')), 'Barra masculina com 20 por lado', '60 kg no mobile');
    await assertNoOverflow(p, 'calculadora mobile');
    await shotLocator(p, p.locator('.calc-card'), 'mobile-06-cargas-calculadora');
    await shot(p, 'mobile-07-cargas-topo');
  });

  await step('WODs e Diário mobile: navegação, detalhe e sem overflow', async () => {
    await bottomNav(p, 'WODs');
    await p.locator('.wods-page').waitFor();
    await waitWodCount(p, 116);
    await assertNoOverflow(p, 'WODs mobile');
    await p.locator('.filter-chips button').filter({ hasText: 'The Girls' }).click();
    await waitWodCount(p, 43);
    await wodCard(p, 'Fran').click();
    await p.locator('.wod-detail-page').waitFor();
    await assertNoOverflow(p, 'detalhe WOD mobile');
    assertIncludes(await txt(p.locator('.wods-history-card')), 'Você ainda não registrou este WOD', 'histórico vazio no Fran mobile');
    await shot(p, 'mobile-08-wod-detalhe', { fullPage: true });

    await bottomNav(p, 'Diário');
    await p.locator('.diary-page').waitFor();
    assert(await p.locator('.diary-card').count() === 1, '1 registro no diário mobile');
    await assertNoOverflow(p, 'diário mobile');
    await p.locator('.diary-card').click();
    await p.locator('.diary-detail-page').waitFor();
    assertIncludes(await txt(p.locator('.notes-quote')), 'Mobile E2E', 'nota no detalhe mobile');
    await assertNoOverflow(p, 'detalhe diário mobile');
    await sideNavHiddenCheck(p);
    await bottomNav(p, 'Início');
    await p.locator('.home-page').waitFor();
    assertIncludes(await txt(p.locator('.pr-mini-card')), 'Snatch', 'PR aparece na Home mobile');
  });

  await step('Treino em paisagem 844×390: relógio, zona de toque e segurar visíveis', async () => {
    await p.setViewportSize({ width: 844, height: 390 });
    await p.goto(`${BASE}/#/timer?mode=amrap&minutes=1&prep=0&name=Paisagem%20E2E`, { waitUntil: 'domcontentloaded' });
    await p.locator('.timer-page').waitFor();
    await startWorkout(p);
    await p.locator('.tap-zone:not([disabled])').waitFor();
    await p.waitForTimeout(450);
    await assertNoOverflow(p, 'workout paisagem');
    await assertInViewport(p, p.locator('.giant-time'), 'relógio gigante paisagem');
    await assertInViewport(p, p.locator('.tap-zone'), 'zona de toque paisagem');
    await assertInViewport(p, p.locator('.workout-foot .hold-btn'), 'segurar para finalizar paisagem');
    await shot(p, 'mobile-09-workout-paisagem');
    await tapRound(p);
    await p.waitForTimeout(250);
    await holdFinish(p);
    assertIncludes(await txt(p.locator('.summary-result-head')), 'Rounds completos', 'resumo em paisagem');
    await assertNoOverflow(p, 'resumo paisagem');
    await shot(p, 'mobile-10-resumo-paisagem');
    await saveSummary(p, { tag: 'Scaled', notes: 'Paisagem E2E' });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.diary-detail-page').waitFor();
    await assertNoOverflow(p, 'detalhe mobile após paisagem');
  });

  await context.close();
}

async function sideNavHiddenCheck(p) {
  // Sanidade: sidebar realmente oculta em viewport mobile.
  const visible = await p.locator('.sidebar').isVisible();
  assert(!visible, 'sidebar não deveria estar visível no mobile');
}

/* ---------------------------------- Main ---------------------------------- */

const executablePath = await findChromium();
assert(executablePath, 'Chromium do Playwright não encontrado (defina PLAYWRIGHT_CHROMIUM_EXECUTABLE)');
const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
let failure = null;
try {
  await runDesktop(browser);
  await runMobile(browser);
} catch (err) {
  failure = err;
  console.error(`\n✗ FALHOU: ${err?.stack || err}`);
} finally {
  await browser.close();
}

if (failure) process.exit(1);
console.log(`\n✓ E2E concluído sem falhas. Erros de console acumulados: ${consoleErrors.length}`);
if (consoleErrors.length) {
  console.log(consoleErrors.join('\n'));
  process.exit(1);
}
