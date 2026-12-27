import ai from '../netlify/functions/ai.js';
import { post } from '../server/vercel-adapter.mjs';

export default post(ai.handler);
