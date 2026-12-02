import { expect, test, type Page } from '@playwright/test';
import { OWNER, SHOTS, br, dbq, goto, login, openDay, watch } from './painel-util';

test.describe.configure({ mode: 'serial' });
const FUT = openDay(10), PAST = openDay(-2);   // FUT: no seed appointments that day
let errs: string[]; let page: Page;
test.beforeAll(async ({ browser }) => { page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); errs = watch(page); });
test.afterAll(async () => { expect(errs, 'no JS errors').toEqual([]); await page.close(); });
const drawer = () => page.locator('dialog[open]');
const card = (name: string) => page.locator(`button.appt[aria-label^="${name}"]`);

test('login: failed state, then owner enters with role-based nav and demo banner', async () => {
  await page.goto('painel/');
  await page.getByLabel('E-mail').fill(OWNER.email); await page.getByLabel('Senha').fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  await page.screenshot({ path: `${SHOTS}/painel-login-falhou-1440.png` });
  await login(page, OWNER);
  await expect(page.getByText('Modo demonstração — dados de exemplo')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  for (const n of ['Visão geral', 'Agenda', 'Clientes', 'Serviços', 'Profissionais e horários', 'Galeria e conteúdo', 'Financeiro', 'Relatórios']) await expect(nav.getByRole('link', { name: n })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Próximo atendimento' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-visao-geral-1440.png` });
});

test('services: create, edit (snapshot notice), reorder, archive', async () => {
  await goto(page, '/servicos');
  await expect(page.getByText('mantêm valor e duração', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Novo serviço' }).click();
  const d = drawer();
  await d.getByRole('button', { name: 'Salvar serviço' }).click();                        // validation first
  await expect(d.getByText('Digite o nome do serviço.')).toBeVisible();
  await d.getByLabel('Nome', { exact: true }).fill('Spa das mãos (teste)'); await d.getByLabel('Preço (R$)').fill('85,00'); await d.getByLabel('Duração (min)').fill('50');
  await d.getByRole('checkbox', { name: 'Ana (exemplo)' }).check();
  await d.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByText('Serviço criado')).toBeVisible();
  const row = page.locator('li[data-svc]').filter({ hasText: 'Spa das mãos (teste)' });
  await expect(row).toContainText('50 min'); await expect(row).toContainText('R$ 85');
  expect((await dbq(`select price_cents, duration_min from rn_services where name='Spa das mãos (teste)'`))[0]).toEqual({ price_cents: 8500, duration_min: 50 });
  await row.getByRole('button', { name: 'Editar' }).click();
  await drawer().getByLabel('Preço (R$)').fill('90'); await drawer().getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByText('Serviço salvo.')).toBeVisible();
  await expect(row).toContainText('R$ 90');
  await row.getByRole('button', { name: /^Subir/ }).click();
  await expect(page.locator('li[data-svc]').filter({ hasText: 'Spa das mãos (teste)' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-servicos-1440.png` });
  await page.locator('li[data-svc]').filter({ hasText: 'Spa das mãos (teste)' }).getByRole('button', { name: 'Arquivar' }).click();
  await expect(page.getByText('Serviço arquivado.')).toBeVisible();
  await expect(page.locator('li[data-svc]').filter({ hasText: 'Spa das mãos (teste)' })).toHaveCount(0);
});

test('agenda: block time, manual booking, overlap conflict, reschedule, cancel', async () => {
  await goto(page, `/agenda?d=${FUT}`);
  await page.getByRole('button', { name: 'Bloquear horário' }).click();
  let d = drawer(); await d.getByLabel('Profissional').selectOption({ label: 'Ana (exemplo)' });
  await d.getByLabel('Início').fill('14:00'); await d.getByLabel('Fim').fill('15:00'); await d.getByLabel('Motivo').selectOption('Compromisso');
  await d.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByText('Horário bloqueado')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Bloqueado: Compromisso, 14:00 a 15:00/ })).toBeVisible();
  // a manual booking over the blocked time is refused with a human message
  await page.getByRole('button', { name: 'Novo agendamento' }).click(); d = drawer();
  await d.getByLabel('Serviço').selectOption({ label: /Manicure simples/ as never }).catch(async () => { await d.getByLabel('Serviço').selectOption({ index: 1 }); });
  await d.getByLabel('Profissional').selectOption({ label: 'Ana (exemplo)' }); await d.getByLabel('Horário', { exact: true }).fill('14:15');
  await d.getByLabel('Nome da cliente').fill('Joana Teste'); await d.getByLabel('WhatsApp').fill('11987654321');
  await d.getByRole('button', { name: 'Agendar' }).click();
  await expect(d.getByRole('alert')).toContainText('Fora do horário de atendimento ou bloqueado');
  // valid booking
  await d.getByLabel('Horário', { exact: true }).fill('10:00'); await d.getByRole('button', { name: 'Agendar' }).click();
  await expect(page.getByText('Agendado: Joana Teste')).toBeVisible();
  await expect(card('Joana Teste')).toBeVisible();
  // overlap conflict with the named customer
  await page.getByRole('button', { name: 'Novo agendamento' }).click(); d = drawer();
  await d.getByLabel('Serviço').selectOption({ index: 1 }); await d.getByLabel('Profissional').selectOption({ label: 'Ana (exemplo)' }); await d.getByLabel('Horário', { exact: true }).fill('10:15');
  await d.getByLabel('Nome da cliente').fill('Maria Conflito'); await d.getByLabel('WhatsApp').fill('11976543210');
  await d.getByRole('button', { name: 'Agendar' }).click();
  await expect(d.getByRole('alert')).toContainText('Esse horário já está ocupado por Joana Teste (10:00)');
  await page.screenshot({ path: `${SHOTS}/painel-conflito-1440.png` });
  await d.getByRole('button', { name: /Ver horários livres de Ana/ }).click();
  await expect(d.getByRole('group', { name: 'Horários livres' }).getByRole('button').first()).toBeVisible();
  await d.getByRole('group', { name: 'Horários livres' }).getByRole('button', { name: '11:00' }).click();
  await expect(d.getByLabel('Horário', { exact: true })).toHaveValue('11:00');
  await d.getByRole('button', { name: 'Voltar' }).click();
  expect(await dbq(`select count(*)::int n from rn_appointments a join rn_customers c on c.id=a.customer_id where c.name='Maria Conflito'`)).toEqual([{ n: 0 }]);
  // reschedule
  await card('Joana Teste').click();
  await expect(drawer().getByRole('heading', { name: 'Joana Teste' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-detalhe-1440.png` });
  await drawer().getByRole('button', { name: 'Remarcar' }).click();
  await drawer().getByLabel('Horário', { exact: true }).fill('11:00'); await drawer().getByRole('button', { name: 'Remarcar', exact: true }).last().click();
  await expect(page.getByText('Atendimento remarcado')).toBeVisible();
  await expect(card('Joana Teste')).toHaveAttribute('aria-label', /11:00 a 11:45/);
  // cancel (with confirmation), canceled hidden by default, visible with the filter
  await card('Joana Teste').click(); await drawer().getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('A cliente não é avisada automaticamente.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar horário' }).click();
  await expect(page.getByText('Agendamento cancelado')).toBeVisible();
  await expect(card('Joana Teste')).toHaveCount(0);
  await goto(page, `/agenda?d=${FUT}&st=all`);
  await expect(card('Joana Teste')).toHaveAttribute('aria-label', /Cancelado/);
  expect((await dbq(`select status from rn_appointments a join rn_customers c on c.id=a.customer_id where c.name='Joana Teste'`))[0].status).toBe('canceled');
  await page.screenshot({ path: `${SHOTS}/painel-agenda-dia-1440.png` });
  // remove the block again
  await page.getByRole('button', { name: /^Bloqueado: Compromisso/ }).click(); await page.getByRole('button', { name: 'Remover' }).click();
  await expect(page.getByRole('button', { name: /^Bloqueado: Compromisso/ })).toHaveCount(0);
});

test('agenda: arrived, undo, complete (past booking) and payment in Financeiro', async () => {
  await goto(page, `/agenda?d=${PAST}`);
  await page.getByRole('button', { name: 'Novo agendamento' }).click(); const d = drawer();
  await d.getByLabel('Serviço').selectOption({ index: 1 }); await d.getByLabel('Profissional').selectOption({ label: 'Bia (exemplo)' }); await d.getByLabel('Horário', { exact: true }).fill('16:00');
  await d.getByLabel('Nome da cliente').fill('Paula Passada'); await d.getByLabel('WhatsApp').fill('(11) 95555-1234');
  await d.getByRole('button', { name: 'Agendar' }).click();
  await expect(card('Paula Passada')).toBeVisible();
  await card('Paula Passada').click();
  await drawer().getByRole('button', { name: 'Marcar chegada' }).click();
  await expect(page.getByText('Chegada marcada')).toBeVisible();
  await expect(card('Paula Passada')).toHaveAttribute('aria-label', /Chegou/);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(card('Paula Passada')).toHaveAttribute('aria-label', /Confirmado/);
  await card('Paula Passada').click(); await drawer().getByRole('button', { name: 'Marcar chegada' }).click();
  await card('Paula Passada').click();
  await expect(drawer().getByRole('button', { name: 'Não compareceu' })).toHaveCount(0);   // no-show impossible after arrival
  await drawer().getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByText('Marcado como concluído')).toBeVisible();
  await expect(card('Paula Passada')).toHaveAttribute('aria-label', /Concluído/);
  expect((await dbq(`select status from rn_appointments a join rn_customers c on c.id=a.customer_id where c.name='Paula Passada'`))[0].status).toBe('completed');
  // finance: quoted vs received
  await goto(page, '/financeiro');
  const row = page.locator('tr', { hasText: 'Paula Passada' }).first();
  await expect(row).toBeVisible(); await expect(page.getByText('nenhum valor é cobrado pelo sistema')).toBeVisible();
  await row.getByRole('button', { name: /Registrar pagamento/ }).click();
  let dd = drawer(); await dd.getByLabel('Valor (R$)').fill('0'); await dd.getByRole('button', { name: 'Registrar' }).click();
  await expect(dd.getByText('Digite um valor maior que zero')).toBeVisible();
  await dd.getByLabel('Valor (R$)').fill('30,50'); await dd.getByLabel('Forma').selectOption('pix'); await dd.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Registrado. Recebido neste atendimento: R$ 30,50')).toBeVisible();
  await expect(page.locator('tr', { hasText: 'Paula Passada' }).first().locator('td.num').last()).toContainText('R$ 30,50');
  // refund bigger than received is refused by the server
  await page.locator('tr', { hasText: 'Paula Passada' }).first().getByRole('button', { name: /Registrar pagamento/ }).click(); dd = drawer();
  await dd.getByLabel('Tipo').selectOption('refund'); await dd.getByLabel('Valor (R$)').fill('99'); await dd.getByRole('button', { name: 'Registrar' }).click();
  await expect(dd.getByRole('alert')).toContainText('O estorno não pode ser maior');
  await dd.getByRole('button', { name: 'Voltar' }).click();
  const pay = await dbq(`select kind, amount_cents, method from rn_payments`); expect(pay).toEqual([{ kind: 'payment', amount_cents: 3050, method: 'pix' }]);
  await page.screenshot({ path: `${SHOTS}/painel-financeiro-1440.png` });
});

test('reports: empty state, filled state and definitions', async () => {
  await goto(page, '/relatorios');
  await page.getByLabel('De').fill('2030-01-01'); await page.getByLabel('Até').fill('2030-01-31');
  await expect(page.getByText('Nenhum atendimento neste período.')).toBeVisible();
  await expect(page.getByText('Como cada número é calculado')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-relatorios-vazio-1440.png` });
  await page.getByLabel('De').fill(PAST.slice(0, 8) + '01'); await page.getByLabel('Até').fill(FUT);
  await expect(page.getByText('Recebido', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.tile', { hasText: 'Recebido' })).toContainText('R$ 30,50');
  await page.screenshot({ path: `${SHOTS}/painel-relatorios-1440.png` });
});

test('team: weekly hours with future-availability notice; studio hours; time off', async () => {
  await goto(page, '/equipe');
  await expect(page.getByText('valem para a disponibilidade futura').first()).toBeVisible();
  const tue = page.locator('.week__d', { hasText: 'Terça' }).first();
  await tue.getByRole('button', { name: '+ Adicionar intervalo' }).click();
  const last = page.locator('.week__d', { hasText: 'Terça' }).first().locator('.week__r').last();   // new rows start after the last interval
  await expect(last.getByLabel('Terça: início')).toHaveValue('18:00'); await last.getByLabel('Terça: fim').fill('17:00');
  await page.getByRole('button', { name: 'Salvar horários' }).click();
  await expect(page.getByText('o fim precisa ser depois do início')).toBeVisible();
  await last.getByRole('button', { name: /Remover intervalo/ }).click();
  await page.getByRole('button', { name: 'Salvar horários' }).click();
  await expect(page.getByText(/Horários salvos\./)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-equipe-1440.png` });
  await page.getByRole('button', { name: 'Adicionar folga ou horário extra' }).click();
  const d = drawer(); await expect(d.getByText('Afeta a disponibilidade futura')).toBeVisible();
  await d.getByLabel('A partir do dia').fill(openDay(20)); await d.getByLabel('Até o dia').fill(openDay(20)); await d.getByLabel('Motivo (opcional)').fill('Curso');
  await d.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(/Folga.*Curso/)).toBeVisible();
});

test('clients: search by name and normalized phone, internal notes', async () => {
  await goto(page, '/clientes');
  await page.getByLabel('Buscar cliente').fill('Exemplo 03');
  await expect(page.locator('.rows li')).toHaveCount(1);
  await page.getByLabel('Buscar cliente').fill('(11) 90000-0005');
  await expect(page.locator('.rows li')).toContainText('Cliente Exemplo 05');
  await page.getByLabel('Buscar cliente').fill('zzzz');
  await expect(page.getByText('Nenhuma cliente encontrada.')).toBeVisible();
  await page.getByLabel('Buscar cliente').fill('Exemplo 05'); await page.locator('.rows button').first().click();
  await drawer().getByLabel(/Só a equipe vê/).fill('Prefere horários de manhã'); await drawer().getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByText('Nota salva')).toBeVisible();
  expect((await dbq(`select notes from rn_customers where name='Cliente Exemplo 05'`))[0].notes).toBe('Prefere horários de manhã');
});

test('content: upload validation (type, size, alt), valid upload, visibility, studio info', async () => {
  await goto(page, '/conteudo');
  const file = page.getByLabel(/Imagem \(JPG/);
  await page.getByRole('button', { name: 'Enviar imagem' }).click();
  await expect(page.getByText('Escolha uma imagem.')).toBeVisible();
  await file.setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') });
  await page.getByLabel(/Texto alternativo \(obrigatório\)/).fill('abc');
  await page.getByRole('button', { name: 'Enviar imagem' }).click();
  await expect(page.getByText('Formato não aceito. Envie JPG, PNG ou WebP.')).toBeVisible();
  await expect(page.getByText('Descreva a imagem em pelo menos 5 caracteres')).toBeVisible();
  await file.setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 10) });
  await page.getByLabel(/Texto alternativo \(obrigatório\)/).fill('Unhas amendoadas na cor terracota');
  await page.getByRole('button', { name: 'Enviar imagem' }).click();
  await expect(page.getByText('A imagem passa de 5 MB')).toBeVisible();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await file.setInputFiles({ name: 'ok.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Enviar imagem' }).click();
  await expect(page.getByText('Imagem enviada.')).toBeVisible();
  const item = page.locator('.gal__i').last();                  // ordered by sort; new items go last
  await expect(item.getByLabel('Texto alternativo')).toHaveValue('Unhas amendoadas na cor terracota');
  await expect(item.locator('img')).toHaveJSProperty('complete', true);
  await item.getByLabel('Visível no site').check(); await item.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Salvo. A imagem aparece no site.')).toBeVisible();
  expect((await dbq(`select visible, width, height from rn_gallery_items where alt='Unhas amendoadas na cor terracota'`))[0]).toEqual({ visible: true, width: 1, height: 1 });
  await page.getByLabel('Instagram (sem @)').fill('nome inválido!'); await page.getByRole('button', { name: 'Salvar informações' }).click();
  await expect(page.getByText('Use só o nome de usuário')).toBeVisible();
  await page.getByLabel('Instagram (sem @)').fill('rosenailstudio'); await page.getByRole('button', { name: 'Salvar informações' }).click();
  await expect(page.getByText('Informações salvas.')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-conteudo-1440.png`, fullPage: true });
});

test('accessibility: dialog focus returns to opener, Esc closes, week view, mobile 390 agenda with 44px targets', async () => {
  await goto(page, `/agenda?d=${FUT}&st=all`);
  const btn = page.getByRole('button', { name: 'Novo agendamento' }); await btn.focus(); await btn.press('Enter');
  await expect(drawer()).toBeVisible(); await page.keyboard.press('Escape'); await expect(drawer()).toHaveCount(0); await expect(btn).toBeFocused();
  await goto(page, `/agenda?d=${FUT}&v=week`); await expect(page.getByRole('group', { name: 'Agenda' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-agenda-semana-1440.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, `/agenda?d=${PAST}`);
  await expect(page.locator('.mlist')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const b of await page.locator('.mlist .row72, .ag__actions .btn, .ag__nav .btn').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await page.screenshot({ path: `${SHOTS}/painel-agenda-lista-390.png` });
  await page.locator('.row72').first().click(); await expect(drawer()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-detalhe-390.png` }); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bloquear horário' }).click(); await expect(drawer().getByLabel('Motivo')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/painel-bloquear-390.png` }); await page.keyboard.press('Escape');
  await goto(page, '/'); await page.screenshot({ path: `${SHOTS}/painel-visao-geral-390.png` });
  expect(br(FUT)).toMatch(/\d\d\/\d\d\/\d{4}/);
});
