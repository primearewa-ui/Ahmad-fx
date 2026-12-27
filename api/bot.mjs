import bot from '../netlify/functions/bot.js';
import { post } from '../server/vercel-adapter.mjs';

export default post(bot.handler);
