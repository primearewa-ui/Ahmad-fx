import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://fixture.example.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-service-key';
process.env.VTU_MODE = 'sandbox';
const {admin} = await import('../lib/db.js');
const {default:handler} = await import('../api/admin.js');

test('catalogue administration rejects customers and suspended admins before making changes', async () => {
  const originalFrom=admin.from, originalGet=admin.auth.getUser;
  let profile, writes=0;
  admin.auth.getUser = async () => ({data:{user:{id:'fixture'}}});
  admin.from = table => {
    if (table !== 'profiles') { writes++; throw new Error('unexpected write'); }
    return {select:()=>({eq:()=>({single:async()=>({data:profile})})})};
  };
  try {
    for (const p of [{role:'user',suspended:false},{role:'admin',suspended:true}]) {
      profile=p;
      for (const action of ['vtuSync','vtuPlan']) {
        const result={};
        const res={status(code){result.status=code;return this;},json(body){result.body=body;return this;}};
        await handler({method:'POST',headers:{authorization:'Bearer fixture'},body:{action}},res);
        assert.equal(result.status,403);
      }
    }
    assert.equal(writes,0);
  } finally { admin.from=originalFrom; admin.auth.getUser=originalGet; }
});
