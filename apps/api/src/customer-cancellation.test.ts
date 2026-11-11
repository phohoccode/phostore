import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerRepository } from '@sumistore/customer';
import { CatalogRepository } from '@sumistore/catalog';
import { SyntheticQrProvider } from '@sumistore/payos';
import { PaymentEngine } from '@sumistore/payments';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';
import { createApi } from './server.js';

test('Admin Orders/Payments filters and fulfillment guards agree with pending and confirmed customer cancellation',async()=>{
  const db=await isolatedTestDatabase();
  const customer={callbackSecret:'admin-cancellation-test-secret-at-least-32-characters',maxAgeSeconds:3600};
  const provider=new SyntheticQrProvider();
  const payments=new PaymentEngine(db.pool,provider,{enabled:true,testMode:true,botTestMode:true,testUserIds:['101'],customer});
  const api=createApi({payments,adminRead:new AdminReadRepository(db.pool),fulfillment:new FulfillmentReadRepository(db.pool),
    verifyAdmin:async request=>request.headers.authorization==='Bearer test-owner'?{subject:'test-owner',role:'owner'}:null});
  try {
    const supplier=(await db.pool.query("INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'Fixture',10000,8,'IN_STOCK',true) RETURNING id",[randomUUID()])).rows[0]!.id;
    const shop=(await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Fixture') RETURNING id",[supplier])).rows[0]!.id;
    await new CatalogRepository(db.pool,{minMarginBps:1000,maxAgeSeconds:3600,lowBalanceVnd:1}).update(shop,{version:1,title:'Fixture',description:'Fixture',salePriceVnd:25000,isPublished:true},'test:admin');
    const product=(await new CustomerRepository(db.pool,customer).products(null,1)).items[0]!.id;
    const payment=await payments.checkout(product,'101','cancel-contract');
    const cancel=provider.cancel.bind(provider);
    provider.cancel=async()=>{throw new Error('ISOLATED_TIMEOUT');};
    await payments.requestCustomerOrderCancellation('101',payment.publicCode);
    const headers={authorization:'Bearer test-owner'};
    assert.equal((await api.inject({method:'GET',url:'/admin/orders?status=CANCEL_PENDING'})).statusCode,401);
    const pending=await api.inject({method:'GET',url:'/admin/orders?status=CANCEL_PENDING',headers});
    assert.equal(pending.statusCode,200);
    assert.equal(pending.json().data.items.length,1);
    assert.equal(pending.json().data.items[0].paymentStatus,'CANCEL_PENDING');
    const p=await api.inject({method:'GET',url:'/admin/payments?status=CANCEL_PENDING',headers});
    assert.equal(p.statusCode,200);assert.equal(p.json().data.items[0].status,'CANCEL_PENDING');
    provider.cancel=cancel;
    await db.pool.query("UPDATE payment_intents SET cancellation_lease_until=now()-interval '1 second'");
    await payments.recoverCancellations();
    const done=await api.inject({method:'GET',url:'/admin/orders?status=CANCELED',headers});
    assert.equal(done.statusCode,200);assert.equal(done.json().data.items.length,1);
    assert.equal(done.json().data.items[0].paymentStatus,'CANCELED');
    assert.ok(done.json().data.items[0].canceledAt);
    const detail=await api.inject({method:'GET',url:`/admin/orders/${done.json().data.items[0].id}`,headers});
    assert.equal(detail.json().data.allowedActions.canRetryDelivery,false);
    assert.equal(detail.json().data.allowedActions.canManualReview,false);
    assert.ok(detail.json().data.timeline.some((event:{kind:string})=>event.kind==='CUSTOMER_CANCEL_REQUESTED'));
    const canceled=await api.inject({method:'GET',url:'/admin/payments?status=CANCELED',headers});
    assert.equal(canceled.json().data.items.length,1);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM worker_jobs')).rows[0]!.n,0);
  } finally {await api.close();await db.close();}
});
