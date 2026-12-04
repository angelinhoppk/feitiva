// Execute na raiz. Requer embedded-postgres disponível em FEITIVA_POSTGRES_MODULE
// ou na resolução Node, além de pg_ctl da mesma distribuição em FEITIVA_PG_CTL
// ou no PATH. Abre apenas PostgreSQL descartável em 127.0.0.1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const externalModule = process.env.FEITIVA_POSTGRES_MODULE;
const { default: EmbeddedPostgres } = await import(
  externalModule ? pathToFileURL(resolve(externalModule)).href : 'embedded-postgres'
);
const fixtureAdmin = '00000000-0000-0000-0000-000000001001';
const workspace = await mkdtemp(join(tmpdir(), 'maison-r1-pg-'));
const migrations = (await readdir('supabase/migrations')).filter((file) => file.endsWith('.sql')).sort();
const base = '20261201005401_financial_management.sql';
const suites = ['10_rules', '40_p0_regression', '50_tracking_secret', '60_manual_orders', '70_inventory', '80_finance', '30_parity'];
const clients = [];

async function allocatePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((done) => listener.close(done));
  return port;
}

const password = randomUUID();
const port = await allocatePort();
const options = {
  port, user:'postgres', password, persistent:true, autoRehydrateSymlinks:true,
  initdbFlags:['--encoding=UTF8', '--locale=C'],
  onLog:() => {}, onError:() => {},
};
const liveDir = join(workspace, 'live');
const backupDir = join(workspace, 'recovered');
const pgCtl = process.env.FEITIVA_PG_CTL || 'pg_ctl';
const server = new EmbeddedPostgres({ ...options, databaseDir:liveDir });
let runningDirectory;

async function connect(database = 'postgres') {
  const client = server.getPgClient(database);
  await client.connect();
  clients.push(client);
  await client.query("set statement_timeout='12s'");
  return client;
}

async function stop() {
  await Promise.all(clients.splice(0).map((client) => client.end()));
  if (!runningDirectory) return;
  execFileSync(pgCtl, ['stop', '-D', runningDirectory, '-m', 'fast', '-w', '-t', '12'], { windowsHide:true, stdio:'ignore' });
  runningDirectory = null;
}

function start(directory) {
  execFileSync(pgCtl, [
    'start', '-D', directory, '-l', join(workspace, 'postgres.log'), '-w', '-t', '12',
    '-o', `-p ${port} -c listen_addresses=127.0.0.1`,
  ], { windowsHide:true, stdio:'ignore' });
  runningDirectory = directory;
}

const sql = async (client, file) => client.query((await readFile('supabase/' + file, 'utf8')).replace(/^\\set .*$/gm, ''));
const scalar = async (client, query, args) => (await client.query(query, args)).rows[0].value;
async function initializeDatabase(client, files) {
  await sql(client, 'tests/00_local_auth_shim.sql');
  await client.query('set search_path=public,extensions');
  for (const file of files) await sql(client, 'migrations/' + file);
  await sql(client, 'seed.sql');
}

async function asAdmin(client) {
  await client.query('set role authenticated');
  await client.query("select set_config('request.jwt.claim.sub',$1,false)", [fixtureAdmin]);
}

async function historicalState(client, orderId, accountId) {
  return (await client.query(`select
    (select to_jsonb(o) from orders o where id=$1) as pedido,
    (select to_jsonb(c) from customers c join orders o on o.customer_id=c.id where o.id=$1) as cliente,
    (select jsonb_agg(to_jsonb(e) order by e.id) from order_events e where e.order_id=$1) as eventos,
    (select to_jsonb(o) from finance_obligations o where o.id=$2) as obrigacao,
    (select jsonb_agg(to_jsonb(t) order by t.id) from finance_transactions t where t.obligation_id=$2) as caixa,
    (select jsonb_agg(to_jsonb(m) order by m.id) from inventory_movements m) as estoque`, [orderId, accountId])).rows[0];
}

const inventory = (client, command, payload, key = randomUUID()) =>
  scalar(client, 'select public.admin_inventory($1,$2,$3) as value', [command, payload, key]);
const finance = (client, command, payload, key = randomUUID()) =>
  scalar(client, 'select public.admin_finance($1,$2,$3) as value', [command, payload, key]);

try {
  await server.initialise();
  start(liveDir);
  const fresh = await connect();
  await initializeDatabase(fresh, migrations);
  for (const suite of suites) {
    if (suite === '30_parity') {
      const cases = execFileSync(process.execPath, ['tests/parity-cases.mjs'], { encoding:'utf8' }).trim();
      await fresh.query("select set_config('mr.cases',$1,false)", [cases]);
    }
    await sql(fresh, 'tests/' + suite + '.sql');
    console.log('SQL nativo aprovado · ' + suite);
  }

  await fresh.query('create database r1_upgrade');
  const upgrade = await connect('r1_upgrade');
  await initializeDatabase(upgrade, migrations.filter((file) => file <= base));
  await upgrade.query('insert into auth.users (id,email) values ($1,$2)', [fixtureAdmin, 'admin-r1@example.test']);
  await upgrade.query('insert into public.admin_users (user_id) values ($1)', [fixtureAdmin]);
  const [first, second] = await Promise.all([connect('r1_upgrade'), connect('r1_upgrade')]);
  await Promise.all([asAdmin(first), asAdmin(second)]);
  const productId = await scalar(upgrade, "select id value from products where slug='rose-chantilly'");
  const date = await scalar(upgrade, 'select min(day)::text value from capacity_days where day>=current_date+12 and capacity_units>=2');
  const today = await scalar(upgrade, "select (now() at time zone 'America/Sao_Paulo')::date::text value");
  const fixture = {
    idempotencyKey:randomUUID(), name:'Cliente fictício R1', phone:'11900001001', date,
    fulfillment:'retirada', quotedTotalCents:12345, items:[{ productId, qty:1 }],
  };
  const createOrder = (client, payload) => scalar(client, "select public.admin_create_order($1)->>'code' value", [payload]);
  const code = await createOrder(first, fixture);
  const orderId = await scalar(upgrade, 'select id value from orders where public_code=$1', [code]);
  await first.query("select public.admin_set_order_status($1,'confirmado')", [orderId]);
  const accountId = await scalar(upgrade, 'select id value from finance_obligations where order_id=$1', [orderId]);
  const ingredientId = await scalar(upgrade, 'select id value from ingredients order by id limit 1');
  const unit = await scalar(upgrade, 'select purchase_unit value from ingredients where id=$1', [ingredientId]);
  await inventory(first, 'intake', {
    ingredientId, date:today, quantity:1, unit, totalCents:2500, batchCode:'HIST-R1', reason:'Dados sintéticos',
  });
  const payment = { obligationId:accountId, date:today, amountCents:8000, note:'Pagamento fictício', method:'pix' };
  await finance(first, 'payment', { ...payment, amountCents:1000 });
  const before = await historicalState(upgrade, orderId, accountId);
  for (const file of migrations.filter((name) => name > base)) await sql(upgrade, 'migrations/' + file);
  assert.deepEqual(await historicalState(upgrade, orderId, accountId), before);
  assert.equal(await createOrder(first, fixture), code);
  console.log('Upgrade da fase H preservou pedido, cliente, eventos, estoque, obrigação e pagamento.');

  const concurrentPayload = { ...fixture, idempotencyKey:randomUUID(), phone:'11900001002' };
  const codes = await Promise.all([createOrder(first, concurrentPayload), createOrder(second, concurrentPayload)]);
  assert.equal(codes[0], codes[1]);
  assert.equal(await scalar(upgrade, 'select count(*)::integer value from orders where idempotency_key=$1', [concurrentPayload.idempotencyKey]), 1);
  const customerId = before.pedido.customer_id;
  await Promise.all([first, second].map((client) =>
    createOrder(client, { ...fixture, customerId, idempotencyKey:randomUUID() })));
  assert.equal(await scalar(upgrade, 'select count(*)::integer value from orders where customer_id=$1', [customerId]), 3);
  assert.equal(await scalar(upgrade, 'select count(*)::integer value from customers where phone=$1', [fixture.phone]), 1);
  const paid = await Promise.allSettled([finance(first, 'payment', payment), finance(second, 'payment', payment)]);
  assert.equal(paid.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(paid.find((result) => result.status === 'rejected').reason.message, /excede/i);
  const { transactionId } = paid.find((result) => result.status === 'fulfilled').value;
  const refund = { transactionId:Number(transactionId), amountCents:6000, date:today, note:'Reembolso fictício', method:'pix' };
  const refunded = await Promise.allSettled([finance(first, 'refund', refund), finance(second, 'refund', refund)]);
  assert.equal(refunded.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(refunded.find((result) => result.status === 'rejected').reason.message, /excede/i);

  const supplier = (await inventory(first, 'supplier', { name:'Fornecedor fictício', active:true, leadDays:0 })).id;
  const purchase = (await inventory(first, 'purchase', { supplierId:supplier, date:today,
    freightCents:0, expensesCents:0, discountCents:0, items:[{ ingredientId, quantity:2, unit, unitCents:2500 }],
  })).id;
  await inventory(first, 'order_purchase', { id:purchase });
  const itemId = await scalar(upgrade, 'select id value from purchase_items where purchase_id=$1', [purchase]);
  const receipt = { id:purchase, date:today, items:[{ itemId, quantity:1, unit, batchCode:'CONCORRENTE-R1' }] };
  const receiptKey = randomUUID();
  const receipts = await Promise.all([
    inventory(first, 'receive', receipt, receiptKey), inventory(second, 'receive', receipt, receiptKey),
  ]);
  assert.deepEqual(receipts[0], receipts[1]);
  assert.equal(await scalar(upgrade, 'select count(*)::integer value from inventory_batches where purchase_item_id=$1', [itemId]), 1);
  await assert.rejects(inventory(second, 'receive', receipt), { code:'23505' });

  const lastSlot = await scalar(upgrade, 'select min(day)::text value from capacity_days where day>=current_date+32 and capacity_units>0');
  await upgrade.query('update capacity_days set capacity_units=1 where day=$1', [lastSlot]);
  const competing = await Promise.all([first, second].map((client) =>
    createOrder(client, { ...fixture, idempotencyKey:randomUUID(), date:lastSlot })));
  const competingIds = (await upgrade.query('select id from orders where public_code=any($1::text[]) order by id', [competing])).rows;
  const transitions = await Promise.allSettled([first, second].map((client, index) =>
    client.query("select public.admin_set_order_status($1,'confirmado')", [competingIds[index].id])));
  assert.equal(transitions.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(await scalar(upgrade, 'select used_units value from capacity_days where day=$1', [lastSlot]), 1);
  console.log('Concorrência nativa aprovada · idempotência de pedido e recebimento, última vaga, limite de pagamento e reembolso.');
  const previousMonth = await scalar(upgrade, "select (date_trunc('month',$1::date) - interval '1 month')::date::text value", [today]);
  await finance(first, 'opening', { date:previousMonth, amountCents:10000, direction:'receivable', note:'Abertura fictícia' });
  const close = { month:previousMonth, reconciledCents:10000, direction:'receivable', note:'Fechamento fictício' };
  const closing = await Promise.allSettled([finance(first, 'close', close), finance(second, 'close', close)]);
  assert.equal(closing.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(closing.find((result) => result.status === 'rejected').reason.message, /ordem cronológica/i);
  const categoryId = await scalar(upgrade, "select id value from finance_categories where direction='payable' order by id limit 1");
  await assert.rejects(finance(second, 'manual', {
    date:previousMonth, amountCents:100, direction:'payable', categoryId, note:'Movimento fictício', method:'pix',
  }), /período fechado/i);
  console.log('Concorrência nativa aprovada · reuso do cliente, fechamento único e rejeição de lançamento retroativo.');

  const after = await historicalState(upgrade, orderId, accountId);
  await stop();
  await cp(liveDir, backupDir, { recursive:true, errorOnExist:true, force:false });
  start(backupDir);
  const restored = await connect('r1_upgrade');
  assert.deepEqual(await historicalState(restored, orderId, accountId), after);
  await asAdmin(restored);
  assert.equal(await createOrder(restored, fixture), code);
  console.log('Cópia física a frio restaurada e verificada em outro diretório descartável.');
} finally {
  await stop();
}
