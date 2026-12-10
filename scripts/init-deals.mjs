import { initDeals } from '../lib/deals.mjs';
import { close } from '../lib/mcp.mjs';
try { console.log(await initDeals(process.argv.includes('--reset'))); } finally {await close();}
