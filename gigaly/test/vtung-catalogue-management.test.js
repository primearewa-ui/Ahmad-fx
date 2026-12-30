import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSupplierPlans, retailPrice, syncSupplierPlans } from '../lib/vtung-catalogue.js';

test('supplier catalogue preserves codes, metadata and distinct plans', () => {
  const plans = parseSupplierPlans({data:[
    {name:'1 GB',variation_code:'a&1',amount:123.45,fixed_price:true,validity:'7 days',data_size:'1 GB',popular:true},
    {name:'1 GB',variation_code:'a<1',amount:100,fixed_price:false,available:false}
  ]});
  assert.equal(plans[0].code,'a&1');
  assert.notEqual(plans[0].name,plans[1].name);
  assert.equal(plans[0].validity,'7 days');
  assert.equal(plans[0].badges.popular,true);
  assert.equal(plans[1].available,false);
  for (const data of [[{name:'broken',variation_code:'x'}],[{name:'a',variation_code:'x',amount:1},{name:'b',variation_code:'x',amount:1}]])
    assert.throws(() => parseSupplierPlans({data}));
});

test('pricing supports fixed, percentage and manual overrides in kobo', () => {
  assert.equal(retailPrice({supplier_cost:'100.01',markup_value:'0.50',markup_type:'fixed'}),100.51);
  assert.equal(retailPrice({supplier_cost:'100.01',markup_value:'10.00',markup_type:'percentage'}),110.01);
  assert.equal(retailPrice({supplier_cost:'100',markup_value:'10',markup_type:'fixed',manual_price:'75.25'}),75.25);
});

test('sync saves successful networks and retains data for malformed or failed responses', async () => {
  const previous = { mode:process.env.VTU_MODE, base:process.env.VTU_BASE_URL, key:process.env.VTU_SECRET_KEY, webhook:process.env.VTU_WEBHOOK_SECRET, fetch:globalThis.fetch };
  Object.assign(process.env,{VTU_MODE:'sandbox',VTU_BASE_URL:'https://sandbox.vtu.ng/v1',VTU_SECRET_KEY:'vtu_sk_test_fixture',VTU_WEBHOOK_SECRET:'fixture'});
  const saved = [], paths = [];
  const db = {rpc:async (name,args) => {
    if (name === 'claim_vtu_sync' || name === 'reserve_vtu_requests') return {data:true};
    if (name === 'sync_vtu_data_plans') { saved.push(args); return {data:{count:args.entries.length,added:args.entries.length,changed:0,unavailable:0}}; }
    throw new Error('Unexpected RPC');
  }};
  globalThis.fetch = async url => {
    paths.push(url);
    if (url.endsWith('/bills/catalog')) return Response.json({data:[{type:'data',providers:[]}]});
    if (url.endsWith('network=mtn')) return Response.json({data:[{name:'1 GB',variation_code:'mtn-one',amount:500,fixed_price:true}]});
    if (url.endsWith('network=airtel')) return Response.json({data:[{name:'broken'}]});
    if (url.endsWith('network=glo')) return new Response('{}',{status:429});
    return Response.json({data:[]});
  };
  try {
    const result = await syncSupplierPlans(db);
    assert.deepEqual(result.MTN,{ok:true,count:1,added:1,changed:0,unavailable:0}); assert.deepEqual(result.Airtel,{ok:false});
    assert.deepEqual(result.Glo,{ok:false}); assert.deepEqual(result['9mobile'],{ok:true,count:0,added:0,changed:0,unavailable:0});
    assert.deepEqual(saved.map(x=>x.grp),['MTN','9mobile']);
    assert.equal(paths.length,5);
  } finally {
    globalThis.fetch = previous.fetch;
    for (const [name,value] of Object.entries({VTU_MODE:previous.mode,VTU_BASE_URL:previous.base,VTU_SECRET_KEY:previous.key,VTU_WEBHOOK_SECRET:previous.webhook}))
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});
