import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase, createLocalPool } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository, CustomerOrderAccess } from '@sumistore/customer';
import { customerCancellationPolicy } from '@sumistore/contracts';
import { PayosCreateError, type QrPayosPort, type CreateQrRequest, type PayosFact } from '@sumistore/payos';
import { PaymentEngine, type PaymentOptions } from './index.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let now: Date;
let product: string;
let port: Fixture;
let engine: PaymentEngine;
const customer = {callbackSecret:'customer-cancellation-isolated-secret-32-characters',maxAgeSeconds:3600};
const options = (): PaymentOptions => ({enabled:true,mode:'LIVE',testMode:false,botTestMode:false,testUserIds:[],customer,
  now:()=>now,returnUrl:'https://shop.example/return',cancelUrl:'https://shop.example/cancel',
  logger:{info:()=>{},warn:()=>{},error:()=>{}}});
class Fixture implements QrPayosPort {
  readonly mode='LIVE' as const;
  readonly merchantFingerprint='e'.repeat(64);
  creates=0; gets=0; cancels=0;
  request!:CreateQrRequest;
  state:PayosFact['status']='PENDING';
  onGet: (()=>Promise<PayosFact>) | undefined;
  onCancel: (()=>Promise<PayosFact>) | undefined;
  async create(request:CreateQrRequest) {
    this.creates++; this.request=request;
    return {...request,paymentLinkId:`link-${request.orderCode}`,qrCode:'ISOLATED_QR',checkoutUrl:'https://provider.example/checkout'};
  }
  fact(overrides:Partial<PayosFact>={}) : PayosFact {
    return {orderCode:this.request.orderCode,linkAmount:this.request.amount,amount:this.state==='PAID'?this.request.amount:0,
      currency:'VND',linkId:`link-${this.request.orderCode}`,reference:`receipt-${this.request.orderCode}`,
      eventKey:`${overrides.status ?? this.state}-${this.request.orderCode}`,status:this.state,...overrides};
  }
  async get() { this.gets++; return this.onGet ? this.onGet() : this.fact(); }
  async cancel() { this.cancels++; if(this.onCancel) return this.onCancel(); this.state='CANCELED'; return this.fact(); }
  // Test-only port; actual signature validation is covered by payOS SDK tests.
  async verify(body:unknown) { return body as PayosFact; }
}
before(async()=>{db=await isolatedTestDatabase();});
after(async()=>{await db?.close();});
beforeEach(async()=>{
  now=new Date();
  await db.pool.query('TRUNCATE customers,categories,orders,payments,payment_intents,payment_event_inbox,payment_events,payment_notifications,worker_jobs,payos_code_authority,audit_logs CASCADE');
  const supplier=(await db.pool.query("INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'Fixture',10000,8,'IN_STOCK',true) RETURNING id",[randomUUID()])).rows[0]!.id;
  const shop=(await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",[supplier])).rows[0]!.id;
  await new CatalogRepository(db.pool,{minMarginBps:1000,maxAgeSeconds:3600,lowBalanceVnd:1}).update(shop,{version:1,title:'Sản phẩm kiểm thử',description:'Fixture',salePriceVnd:25000,isPublished:true},'test:admin');
  product=(await new CustomerRepository(db.pool,customer).products(null,1)).items[0]!.id;
  port=new Fixture();engine=new PaymentEngine(db.pool,port,options());
});
const checkout=()=>engine.checkout(product,'101',randomUUID());
const row=async()=> (await db.pool.query('SELECT i.*,o.payment_state,o.purchase_state,o.fulfillment_state,o.canceled_at,o.cancellation_reason FROM payment_intents i JOIN orders o ON o.id=i.order_id')).rows[0]!;
async function noWork() {
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n,0);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM supplier_purchases')).rows[0]!.n,0);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM fulfillments')).rows[0]!.n,0);
}
test('shared policy denies all purchase/delivery/refund/expired states and reconciles uncertain creation',()=>{
  const base={payment_state:'PENDING_PAYMENT',purchase_state:'NOT_QUEUED',fulfillment_state:'NOT_READY',refund_state:'NONE',intent_status:'PENDING',provider_status:'PENDING',create_outcome:'LINK_CREATED',cancellation_state:'NONE',payos_payment_link_id:'link',cancellation_blocked:false,payment_expires_at:new Date(now.getTime()+900000)};
  assert.equal(customerCancellationPolicy(base,now),'ALLOW');
  for(const patch of [
    ...['PAID','PAYMENT_EXPIRED','PAYMENT_CANCELED'].map(payment_state=>({payment_state})),
    ...['QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED'].map(purchase_state=>({purchase_state})),
    ...['DELIVERED','DELIVERING','DELIVERY_UNCERTAIN','DELIVERY_FAILED'].map(fulfillment_state=>({fulfillment_state})),
    ...['REFUND_PENDING','REFUNDED'].map(refund_state=>({refund_state})),
    {cancellation_blocked:true},{provider_transaction_id:'receipt'},
    {payment_expires_at:new Date(now.getTime()-1)},
  ]) assert.equal(customerCancellationPolicy({...base,...patch},now),'DENY',JSON.stringify(patch));
  for(const patch of [{intent_status:'CREATE_PENDING'},{intent_status:'CREATE_UNKNOWN'},{create_outcome:'UNKNOWN'},
    {payment_state:'PAYMENT_RECONCILING'},{payos_payment_link_id:null},{cancellation_state:'UNKNOWN'}])
    assert.equal(customerCancellationPolicy({...base,...patch},now),'RECONCILE');
});
test('successful cancel is owner-bound, terminal, visible to bot/web and hides the old QR without a new code',async()=>{
  const view=await checkout();const original=await row();
  const repo=new CustomerRepository(db.pool,customer);
  assert.equal((await repo.orderResolution('101',view.publicCode)).canCancel,true);
  const access=new CustomerOrderAccess(db.pool,'https://shop.example');
  const links=await access.issueLinks('101',[view.publicCode]);
  const session=await access.redeem(new URL(links[view.publicCode]!).hash.slice(7),undefined,'test');
  assert.equal((await access.detail(session.sessionToken,view.publicCode)).canCancel,true);
  assert.deepEqual(await engine.requestCustomerOrderCancellation('101',view.publicCode),{outcome:'CANCELED'});
  assert.equal(port.cancels,1);assert.equal(port.state,'CANCELED');
  assert.equal((await row()).payment_state,'PAYMENT_CANCELED');
  assert.equal((await row()).cancellation_reason,'CUSTOMER_REQUEST');
  assert.equal((await row()).order_code,original.order_code);
  assert.equal((await row()).id,original.id);
  assert.equal((await repo.orders('101'))[0]!.state,'CANCELED');
  assert.equal((await repo.orderResolution('101',view.publicCode)).canCancel,false);
  const web=await access.detail(session.sessionToken,view.publicCode);
  assert.equal(web.statusLabel,'Đã hủy');assert.equal(web.canCancel,false);assert.ok(web.canceledAt);
  assert.equal(await engine.qr(view.token,'101'),null);
  await engine.requestCustomerOrderCancellation('101',view.publicCode);
  assert.equal(port.cancels,1);assert.equal(port.creates,1);
  assert.equal((await db.pool.query("SELECT count(*)::int n FROM payment_events WHERE kind='CUSTOMER_CANCEL_REQUESTED'")).rows[0]!.n,1);
  await noWork();
});
test('cross-user, invalid code and forged payment callback never read or mutate another order',async()=>{
  const view=await checkout();
  await assert.rejects(engine.requestCustomerOrderCancellation('202',view.publicCode),/ORDER_NOT_FOUND/);
  await assert.rejects(engine.requestCustomerOrderCancellation('101',`${view.publicCode}:extra`),/ORDER_NOT_FOUND/);
  await assert.rejects(engine.cancel(view.token,'202'),/PAYMENT_NOT_FOUND/);
  await assert.rejects(new CustomerRepository(db.pool,customer).orderResolution('202',view.publicCode),/ORDER_NOT_FOUND/);
  assert.equal((await row()).cancellation_state,'NONE');assert.equal(port.gets,0);assert.equal(port.cancels,0);
});
test('two runtime pools, double clicks and stale confirms share one lease and one cancellation',async()=>{
  const view=await checkout();
  const other=createLocalPool(process.env,{options:`-c search_path=${db.schema},public`});
  let release!:()=>void;let entered!:()=>void;
  const gate=new Promise<void>(r=>{release=r;});const started=new Promise<void>(r=>{entered=r;});
  port.onCancel=async()=>{entered();await gate;port.state='CANCELED';return port.fact();};
  try {
    const first=engine.requestCustomerOrderCancellation('101',view.publicCode);await started;
    const b=new PaymentEngine(other,port,options());
    const repeats=await Promise.all(Array.from({length:10},()=>b.requestCustomerOrderCancellation('101',view.publicCode)));
    assert.ok(repeats.every(r=>r.outcome==='RECONCILE'));assert.equal(port.cancels,1);
    release();assert.equal((await first).outcome,'CANCELED');
    assert.equal((await b.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'CANCELED');
    assert.equal(port.cancels,1);await noWork();
  } finally {release();await other.end();}
});
for(const failure of ['timeout','401','429','malformed','NOT_FOUND','UNKNOWN','binding','partial-paid']) {
  test(`provider ${failure} never reports canceled; persists recovery and prevents replacement after TTL`,async()=>{
    const view=await checkout();
    if(failure==='UNKNOWN') port.onGet=async()=>port.fact({status:'PAYMENT_REVIEW'});
    else if(failure==='binding') port.onGet=async()=>port.fact({linkId:'different'});
    else if(failure==='partial-paid') port.onGet=async()=>port.fact({amount:1});
    else port.onCancel=async()=>{throw new Error(`ISOLATED_${failure}`);};
    assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'RECONCILE');
    assert.equal((await row()).payment_state,'PAYMENT_CANCELING');
    assert.equal((await row()).cancellation_state,'UNKNOWN');
    assert.equal((await engine.status(view.token,'101')).status,'CANCEL_PENDING');
    assert.equal(await engine.qr(view.token,'101'),null);
    now=new Date(now.getTime()+901000);await engine.expireDue();
    await assert.rejects(engine.checkout(product,'101','different-after-ttl'),/PAYMENT_RECONCILIATION_REQUIRED/);assert.equal(port.creates,1);
    assert.equal((await row()).payment_state,'PAYMENT_CANCELING');await noWork();
  });
}
test('provider canceled but DB commit fails: restart GET/inbox replay restores exactly one terminal event',async()=>{
  const view=await checkout();
  await db.pool.query(`CREATE FUNCTION fail_cancel_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.payment_state='PAYMENT_CANCELED' THEN RAISE EXCEPTION 'ISOLATED_STORAGE_FAILURE'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_cancel_commit BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION fail_cancel_commit()`);
  try {
    assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'RECONCILE');
    assert.equal(port.state,'CANCELED');assert.equal(port.cancels,1);
    assert.equal((await row()).payment_state,'PAYMENT_CANCELING');
  } finally {await db.pool.query('DROP TRIGGER fail_cancel_commit ON orders; DROP FUNCTION fail_cancel_commit()');}
  now=new Date(now.getTime()+31000);
  await new PaymentEngine(db.pool,port,options()).recoverCancellations();
  assert.equal((await row()).payment_state,'PAYMENT_CANCELED');assert.equal(port.cancels,1);
  assert.equal((await db.pool.query("SELECT count(*)::int n FROM payment_events WHERE kind='RECONCILE_CANCELED'")).rows[0]!.n,1);
  await noWork();
});
test('GET sees PAID: no cancel, waits for signed receipt, one capture/job despite 20 webhook retries',async()=>{
  const view=await checkout();port.state='PAID';
  assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'RECONCILE');
  assert.equal(port.cancels,0);await noWork();
  await Promise.all(Array.from({length:20},()=>engine.webhook(port.fact())));
  assert.equal((await row()).payment_state,'PAID');assert.equal((await row()).status,'PAID');
  assert.equal((await row()).canceled_at,null);
  assert.equal((await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!.n,1);
  assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'PAID');
});
test('webhook during remote cancellation wins; a confirmed cancel can also be overtaken by an on-time signed receipt',async()=>{
  const view=await checkout();
  port.onCancel=async()=>{await engine.webhook(port.fact({status:'PAID',amount:25000}));return port.fact({status:'CANCELED'});};
  assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'PAID');
  assert.equal((await row()).cancellation_state,'REJECTED');assert.equal((await row()).canceled_at,null);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n,1);
});
test('signed receipt arriving after terminal cancellation before expiry takes precedence; late receipt enters review',async()=>{
  const view=await checkout();await engine.requestCustomerOrderCancellation('101',view.publicCode);
  await engine.webhook(port.fact({status:'PAID',amount:25000}));
  assert.equal((await row()).payment_state,'PAID');assert.equal((await row()).canceled_at,null);
  const second=await checkout();await engine.requestCustomerOrderCancellation('101',second.publicCode);
  now=new Date(now.getTime()+901000);await engine.webhook(port.fact({status:'PAID',amount:25000}));
  const rows=(await db.pool.query('SELECT status FROM payment_intents ORDER BY created_at')).rows;
  assert.deepEqual(rows.map(r=>r.status),['PAID','PAYMENT_REVIEW']);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n,1);
});
test('expiry is distinct, terminal and never invokes remote customer cancellation',async()=>{
  const view=await checkout();now=new Date(now.getTime()+901000);await engine.expireDue();
  assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'EXPIRED');
  assert.equal((await row()).payment_state,'PAYMENT_EXPIRED');assert.equal((await row()).canceled_at,null);
  assert.equal(port.cancels,0);assert.equal(port.gets,0);
});
test('create 231 while ownership unknown reconciles without cancel or a replacement code',async()=>{
  port.create=async request=>{port.creates++;port.request=request;throw new PayosCreateError('PROVIDER_REQUEST',{
    failureCategory:'PROVIDER_BUSINESS_REJECTED',providerCode:'231',providerDescSafe:'Đơn thanh toán đã tồn tại',httpStatus:200,
    networkCauseCode:null,phase:'request',outcome:'rejected',reconciliationNeeded:true,isOutcomeAmbiguous:true,sdkErrorName:null});};
  const view=await checkout();const original=await row();
  now=new Date(now.getTime()+61000);
  assert.equal((await engine.requestCustomerOrderCancellation('101',view.publicCode)).outcome,'RECONCILE');
  assert.equal(port.cancels,0);assert.equal(port.creates,1);assert.equal((await row()).order_code,original.order_code);
  assert.equal((await row()).cancellation_state,'NONE');await noWork();
});
test('recovery budget exhausts safely, keeps QR blocked and does not repeat remote attempts forever',async()=>{
  const view=await checkout();port.onCancel=async()=>{throw new Error('ISOLATED_TIMEOUT');};
  await engine.requestCustomerOrderCancellation('101',view.publicCode);
  for(let attempt=0;attempt<12;attempt++){now=new Date(now.getTime()+91000);await engine.recoverCancellations();}
  assert.equal((await row()).cancellation_attempts,10);assert.equal(port.cancels,10);
  assert.equal((await row()).cancellation_state,'REJECTED');assert.equal((await row()).payment_state,'PAYMENT_RECONCILING');
  assert.equal(await engine.qr(view.token,'101'),null);await noWork();
});
