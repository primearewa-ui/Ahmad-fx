import push from '../netlify/functions/push.js';
import { post } from '../server/vercel-adapter.mjs';

export default post(push.handler, 100_000);
