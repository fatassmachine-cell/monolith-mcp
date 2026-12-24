#!/usr/bin/env node
// Monolith MCP server (Ketos Systems): the Monolith crypto data API as tools for AI assistants.
// Runs over stdio. Env: MONOLITH_BASE_URL (your self-hosted Monolith), MONOLITH_API_KEY (mk_…) when it runs on another machine.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createRequire } from 'node:module';

const { version } = createRequire(import.meta.url)('../package.json');
const BASE = (process.env.MONOLITH_BASE_URL || 'https://api.ketossystems.com').replace(/\/+$/, '');
const KEY = process.env.MONOLITH_API_KEY || process.env.MONOLITH_KEY || '';
const SITE = 'https://www.ketossystems.com';
const MAX_CHARS = Number(process.env.MONOLITH_MCP_MAX_CHARS) || 60000;
// A self-hosted Monolith on this machine answers without a key; any other address needs one.
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(BASE);

const NO_KEY = `This tool needs your own Monolith. If it runs on this machine, set MONOLITH_BASE_URL=http://127.0.0.1:8899 in this MCP server's config; no key needed. If it runs elsewhere, set MONOLITH_BASE_URL to its address and MONOLITH_API_KEY to a key created on it (keys start with mk_). Get self-hosted Monolith: ${SITE}/monolith#plans. Without it, latest_coins_preview and network_status still work.`;

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, { params, body, auth = true } = {}) {
  if (auth && !KEY && !LOCAL) throw new ApiError(401, NO_KEY);
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const headers = { accept: 'application/json', 'user-agent': `ketos-monolith-mcp/${version}` };
  if (auth && KEY) headers['x-api-key'] = KEY;
  if (body !== undefined) headers['content-type'] = 'application/json';
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (res.status === 429 && attempt < 2) { await sleep(Math.min(5, Number(res.headers.get('retry-after')) || 1) * 1000); continue; }
    if (res.status >= 500 && attempt < 1) { await sleep(1000); continue; }
    if (!res.ok) {
      const msg = (data && typeof data === 'object' && data.error) || `HTTP ${res.status}`;
      const hint = res.status === 401 ? ` ${NO_KEY}`
        : res.status === 403 ? ' The API key in use may not include this. Create one with the pro plan on your Monolith: monolith keys create "My assistant" pro'
        : res.status === 402 ? ' The API key in use has expired. Renew it or create a new one on your Monolith.' : '';
      throw new ApiError(res.status, msg + hint);
    }
    return data;
  }
}

function out(data) {
  let text = typeof data === 'string' ? data : JSON.stringify(data);
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + `\n…[cut at ${MAX_CHARS} characters; ask for a smaller limit]`;
  return { content: [{ type: 'text', text }] };
}

const server = new McpServer(
  { name: 'monolith', title: 'Monolith crypto data (Ketos Systems)', version, websiteUrl: SITE },
  {
    instructions: [
      'Monolith by Ketos Systems: live on-chain crypto data from its own indexers (pump.fun, PumpSwap, Meteora, Raydium, Base and other EVM DEXes).',
      'Use it for new and trending memecoins, token safety and rug checks, holders and bubble maps, wallet profit and loss, creator history, prices and candles, Hyperliquid perps, whale trades, Solana/EVM JSON-RPC and unsigned swap transactions.',
      'Chains for coin data: solana (default), base, ethereum, bsc. Safety, wallet and holder tools are Solana only.',
      'null in any field means not known yet, never zero. Percentages are 0 to 100 unless a field says otherwise; bondingProgress is 0 to 1.',
      `Docs: ${SITE}/docs. Most tools need the user's own self-hosted Monolith: ${SITE}/monolith#plans.`,
    ].join(' '),
  },
);

const READ = { readOnlyHint: true, openWorldHint: true };
const chain = z.enum(['solana', 'base', 'ethereum', 'bsc']).default('solana').describe('Chain (default solana).');
const limit = (def, max) => z.number().int().min(1).max(max).default(def).describe(`How many (default ${def}, at most ${max}).`);
const addr = (what) => z.string().min(20).max(100).describe(what);

function tool(name, title, description, inputSchema, handler, annotations = READ) {
  server.registerTool(name, { title, description, inputSchema, annotations: { title, ...annotations } }, async (args) => {
    try { return out(await handler(args)); }
    catch (e) { return { isError: true, content: [{ type: 'text', text: e instanceof ApiError ? e.message : `Request failed: ${e.message}` }] }; }
  });
}

// ---- no key needed --------------------------------------------------------------------------------
tool('latest_coins_preview', 'Newest Solana coins (no key)',
  'The 8 newest Solana memecoins and one busy coin with its safety figures. Works without an API key; refreshed every few seconds.',
  {}, () => api('GET', '/public/preview', { auth: false }));

tool('network_status', 'Chain status',
  'Each chain’s state (healthy, degraded, down) and latest block on Solana, Ethereum, Base, Arbitrum, BNB Chain, HyperEVM, Bitcoin and Hyperliquid, plus Solana transactions a second. Works without a key.',
  {}, () => (KEY || LOCAL ? api('GET', '/health') : api('GET', '/public/pulse', { auth: false })));

// ---- market data ----------------------------------------------------------------------------------
tool('new_coins', 'Newest coins',
  'The newest coins on a chain, newest first, with price, market cap, volume, bonding-curve progress and safety fields.',
  { chain, limit: limit(20, 300) },
  ({ chain, limit }) => api('GET', '/market/launches', { params: { chain, limit } }));

const FILTER_FIELDS = 'age (minutes), mcap, liquidity, volume, volume1h (USD), txns, buys, sells, progress, top10, dev, snipers, insiders, bundle (percent), holders, pro, pro_pct';
tool('screen_memecoins', 'Screen memecoins',
  `Memecoins Monolith tracks, sorted and filtered, like a screener. Filters are optional keys like "mcap_min" or "top10_max" over: ${FILTER_FIELDS}.`,
  {
    chain,
    sort: z.enum(['volume', 'volume1h', 'trending', 'new', 'mcap', 'liquidity', 'change', 'progress']).default('volume'),
    status: z.enum(['all', 'bonding', 'graduated']).default('all').describe('bonding = still on its launch curve; graduated = moved to a pool.'),
    venue: z.string().optional().describe('Comma-separated venues, e.g. "pump,pumpswap".'),
    filters: z.record(z.string().regex(/^[a-z0-9_]+_(min|max)$/), z.number()).optional().describe('e.g. {"mcap_min":20000,"top10_max":30}'),
    limit: limit(20, 100),
  },
  ({ filters, ...p }) => api('GET', '/market/memecoins', { params: { ...p, ...filters } }));

tool('new_pairs_pulse', 'New-pairs pulse (Solana)',
  'Solana coins in three columns like a trading terminal: new (just launched), stretch (50%+ along the bonding curve, still trading) and migrated (graduated to a pool).',
  { limit: limit(10, 100), venue: z.string().optional() },
  ({ limit, venue }) => api('GET', '/market/pulse', { params: { limit, venue } }));

tool('get_token', 'One coin',
  'One coin by address: price, market cap, liquidity, volume, changes, safety fields and recent trades. Works for any coin with a market.',
  { chain, address: addr('Coin (mint/contract) address.') },
  ({ chain, address }) => api('GET', `/market/token/${chain}/${encodeURIComponent(address)}`));

tool('search_coins', 'Search coins',
  'Find coins on any chain by name, ticker or address.',
  { query: z.string().min(1).max(100) },
  ({ query }) => api('GET', '/market/search', { params: { q: query } }));

tool('live_price', 'Live Solana price',
  'A Solana coin’s price from its latest trade, seconds behind the chain, with USD candles and recent trades.',
  { mint: addr('Coin mint or pool address.'), tf: z.number().int().min(1).max(86400).default(60).describe('Candle size in seconds.'), candles: limit(60, 300), trades: limit(20, 100) },
  ({ mint, tf, candles, trades }) => api('GET', `/market/live/solana/${encodeURIComponent(mint)}`, { params: { tf, limit: candles, trades } }));

tool('price_candles', 'Price candles',
  'OHLCV candles in the chain’s own coin (SOL on Solana); t is Unix seconds. Minute candles go back 7 days.',
  { address: addr('Coin address.'), chain, tf: z.number().int().min(60).max(86400).default(300).describe('Candle size in seconds, 60 to 86400.'), limit: limit(100, 1000) },
  ({ address, ...p }) => api('GET', `/market/candles/${encodeURIComponent(address)}`, { params: p }));

tool('major_prices', 'Major prices', 'USD prices of BTC, ETH, SOL, HYPE and BNB.', {}, () => api('GET', '/market/prices'));

tool('perps_markets', 'Hyperliquid perps',
  'Hyperliquid perpetual markets with mark price, 24h change, hourly funding, open interest, volume and max leverage, biggest volume first.',
  { coins: z.array(z.string()).max(50).optional().describe('Only these, e.g. ["BTC","ETH"].'), limit: limit(25, 300) },
  async ({ coins, limit }) => {
    let rows = await api('GET', '/market/perps');
    if (!Array.isArray(rows)) return rows;
    if (coins?.length) { const want = new Set(coins.map((c) => c.toUpperCase())); rows = rows.filter((r) => want.has(String(r.coin).toUpperCase())); }
    return rows.sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0)).slice(0, limit);
  });

// ---- safety (Solana) -----------------------------------------------------------------------------
tool('safety_check', 'Quick safety check (many coins)',
  'Quick safety figures for up to 50 Solana coins: holder count, top-10 share, dev holding and whether the dev sold, bundles, snipers, insiders, pro traders, mint/freeze authority revoked, dex paid.',
  { mints: z.array(addr('Mint')).min(1).max(50) },
  ({ mints }) => api('GET', '/market/safety/solana', { params: { mints: mints.join(',') } }));

tool('token_security', 'Full token safety (rug) check',
  'Full safety check of one Solana coin: overall risk (low, medium, high) with readable flags, top holders, creator wallets and what they did, bundles, snipers, insider clusters and fresh wallets. Waits up to ~12 s for the deeper analysis.',
  { mint: addr('Coin mint.') },
  async ({ mint }) => {
    let r;
    for (let i = 0; i < 5; i++) {
      r = await api('GET', `/market/security/solana/${encodeURIComponent(mint)}`);
      if (!r?.analysis?.running) break;
      await sleep(2500);
    }
    return r;
  });

tool('creator_history', 'Creator (dev) history',
  'Every coin a Solana wallet has launched, how many graduated and the best peak: use it to judge a coin’s creator.',
  { wallet: addr('Creator wallet.') },
  ({ wallet }) => api('GET', `/market/dev/solana/${encodeURIComponent(wallet)}`));

// ---- wallets and holders (Solana) ----------------------------------------------------------------
tool('coin_traders', 'Traders of a coin',
  'Wallets that traded a Solana coin with SOL in/out, profit and loss, how much they still hold and tags like "pro".',
  { mint: addr('Coin mint.'), sort: z.enum(['pnl', 'realized', 'holding', 'bought']).default('pnl'), limit: limit(25, 500) },
  ({ mint, ...p }) => api('GET', `/market/traders/solana/${encodeURIComponent(mint)}`, { params: p }));

tool('wallet_portfolio', 'Wallet holdings and PnL',
  'What a Solana wallet holds right now, priced, with realised and unrealised profit and loss per coin over the last 30 days.',
  { wallet: addr('Wallet address.') },
  ({ wallet }) => api('GET', `/market/wallet/solana/${encodeURIComponent(wallet)}`));

tool('holder_map', 'Holder bubble map',
  'Top holders of a Solana coin linked by the wallet that funded them, so groups that are secretly one buyer show up as clusters.',
  { mint: addr('Coin mint.'), limit: limit(30, 100) },
  ({ mint, limit }) => api('GET', `/market/bubbles/solana/${encodeURIComponent(mint)}`, { params: { limit } }));

tool('whale_trades', 'Whale trades',
  'Large trades across Solana, Hyperliquid and Ethereum with who is on the other side, plus the biggest net buyers and sellers.',
  { venue: z.enum(['all', 'solana', 'hyperliquid', 'ethereum', 'indexes']).default('all'), min: z.number().min(0).optional().describe('Smallest trade in USD.'), limit: limit(30, 500) },
  (p) => api('GET', '/market/whales', { params: p }));

// ---- chain access --------------------------------------------------------------------------------
tool('rpc_call', 'Blockchain JSON-RPC',
  'One JSON-RPC call on Solana, Ethereum, Base, Arbitrum, BNB Chain (bsc), HyperEVM or Bitcoin, sent to a healthy node. Solana also answers getPriorityFeeEstimate, getAsset, getAssetBatch, getTokenAccounts and getAssetsByOwner (Helius-compatible).',
  {
    chain: z.enum(['solana', 'ethereum', 'base', 'arbitrum', 'bsc', 'hyperevm', 'bitcoin']),
    method: z.string().min(1).max(80).describe('e.g. getBalance, eth_blockNumber'),
    params: z.array(z.any()).default([]).describe('Positional params as a JSON array.'),
  },
  async ({ chain, method, params }) => {
    const r = await api('POST', `/${chain}`, { body: { jsonrpc: '2.0', id: 1, method, params } });
    if (r?.error) throw new ApiError(400, `RPC error: ${JSON.stringify(r.error)}`);
    return r?.result ?? r;
  }, { readOnlyHint: false, destructiveHint: false, openWorldHint: true });

tool('build_trade', 'Build an unsigned swap',
  'Build an unsigned buy or sell transaction for any coin on Solana, Base, Ethereum, Arbitrum or BNB Chain, with the quote and price impact. Nothing is signed or sent: the user signs it with their own wallet. Includes a 0.3% Ketos fee on the SOL, ETH or BNB side.',
  {
    chain: z.enum(['solana', 'base', 'ethereum', 'arbitrum', 'bsc']).default('solana'),
    wallet: addr('The user’s wallet address (signer and payer).'),
    mint: addr('Coin address.'),
    action: z.enum(['buy', 'sell']),
    amount: z.union([z.number().positive(), z.string().regex(/^\d+(\.\d+)?%$/)]).describe('Buy: SOL/ETH/BNB to spend. Sell: tokens, or a share like "100%".'),
    slippage: z.number().min(0.1).max(50).default(10).describe('Percent.'),
  },
  (body) => api('POST', '/trade/build', { body }),
  { readOnlyHint: true, destructiveHint: false, openWorldHint: true });

tool('account_usage', 'API key usage', 'Limits, requests used this month and the last 31 days for the Monolith API key in use. Needs a key; does not count against its limits.',
  {}, () => api('GET', '/usage'));

await server.connect(new StdioServerTransport());
