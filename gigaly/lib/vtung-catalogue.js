import { networks, partnerRequest, isLive } from './vtung.js';

export const environment = () => isLive() ? 'live' : 'sandbox';
const money = n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 9999999999.99 && Math.abs(n * 100 - Math.round(n * 100)) < 0.001;
const safeText = value => value.replace(/[<>&"'|\x00-\x1f]/g, ' ').trim();

// A malformed row invalidates the entire response so it cannot disable valid plans.
export function parseSupplierPlans(body) {
  if (!Array.isArray(body?.data)) throw new Error('Invalid supplier catalogue response.');
  const seen = new Set();
  const plans = body.data.map(p => {
    if (!p || typeof p.name !== 'string' || !safeText(p.name) || safeText(p.name).length > 200 ||
        typeof p.variation_code !== 'string' || !p.variation_code || p.variation_code.length > 200 ||
        /[\x00-\x1f]/.test(p.variation_code) || seen.has(p.variation_code) || !money(p.amount) ||
        (p.fixed_price != null && typeof p.fixed_price !== 'boolean')) throw new Error('Invalid supplier plan.');
    seen.add(p.variation_code);
    for (const key of ['available','is_active']) if (p[key] != null && typeof p[key] !== 'boolean') throw new Error('Invalid availability.');
    const name = safeText(p.name);
    const optional = v => typeof v === 'string' || typeof v === 'number' ? safeText(String(v)).slice(0,120) || null : null;
    const size = optional(p.data_size) || name.match(/\b\d+(?:\.\d+)?\s*(?:GB|MB|TB)\b/i)?.[0] || null;
    const validity = optional(p.validity) || name.match(/\b\d+\s*(?:days?|hrs?|hours?|weeks?|months?)\b/i)?.[0] || null;
    const badges = {};
    for (const key of ['recommended','popular','best_value','featured']) if (typeof p[key] === 'boolean') badges[key] = p[key];
    return { name, code:p.variation_code, cost:p.amount, fixedPrice:p.fixed_price ?? null, size, validity, badges, available:p.available !== false && p.is_active !== false };
  });
  const counts = new Map();
  for (const p of plans) counts.set(p.name, (counts.get(p.name) || 0) + 1);
  return plans.map(p => counts.get(p.name) > 1 ? { ...p, name: `${p.name} (${encodeURIComponent(p.code)})` } : p);
}

export async function readSupplierPlans(group) {
  if (!Object.hasOwn(networks,group)) throw new Error('Unknown network.');
  const result = await partnerRequest('/bills/data-plans?network=' + networks[group]);
  if (result.status !== 200) throw new Error('Supplier catalogue is unavailable.');
  return parseSupplierPlans(result.body);
}

export async function reserveSupplierRequests(db, slots) {
  const result = await db.rpc('reserve_vtu_requests',{env:environment(),slots});
  if (result.error || !result.data) throw new Error('Supplier is busy. Please wait a minute and try again.');
}

export async function syncSupplierPlans(db) {
  const env = environment(), started = new Date().toISOString();
  const claim = await db.rpc('claim_vtu_sync',{env});
  if (claim.error || !claim.data) throw new Error('Please wait a minute before syncing again.');
  await reserveSupplierRequests(db,5);
  const result = await partnerRequest('/bills/catalog');
  if (result.status !== 200 || !Array.isArray(result.body?.data) || !result.body.data.some(x => x?.type === 'data' && Array.isArray(x.providers)))
    throw new Error('Supplier catalogue is unavailable.');
  const groups = {};
  for (const grp of Object.keys(networks)) {
    try {
      const entries = await readSupplierPlans(grp);
      const { data, error } = await db.rpc('sync_vtu_data_plans',{env,grp,started,entries});
      if (error || !data || data.stale) throw new Error('Could not save catalogue.');
      groups[grp] = { count:data.count, added:data.added, changed:data.changed, unavailable:data.unavailable, ok:true };
    } catch { groups[grp] = { ok:false }; }
  }
  return groups;
}

export function retailPrice(p) {
  const cost = Number(p.supplier_cost), markup = Number(p.markup_value);
  if (p.manual_price != null) return Number(p.manual_price);
  const cents = BigInt(Math.round(cost * 100)), units = BigInt(Math.round(markup * 100));
  return Number(p.markup_type === 'percentage' ? (cents * (10000n + units) + 5000n) / 10000n : cents + units) / 100;
}

export async function cachedPlans(db, grp, includeUnavailable = false) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    let q = db.from('vtu_data_plans').select('*').eq('environment',environment()).eq('network',grp);
    if (!includeUnavailable) q = q.eq('available',true).eq('active',true);
    const {data,error} = await q.order('name').order('variation_code').range(offset,offset+999);
    if (error || !data) throw new Error('Data catalogue is unavailable.');
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows.map(p => ({...p,price:retailPrice(p),code:p.variation_code,grp:p.network}));
}
