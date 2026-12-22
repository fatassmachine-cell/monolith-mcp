// Starts the server over stdio like an MCP client would and calls its tools.
// MONOLITH_BASE_URL=http://127.0.0.1:8899 tests every tool against a self-hosted Monolith (no key).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

const env = { ...process.env };
const client = new Client({ name: 'smoke', version: '0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/index.js', import.meta.url))], env }));
const { tools } = await client.listTools();
console.log(`${tools.length} tools: ${tools.map((t) => t.name).join(', ')}`);

const call = async (name, args = {}) => {
  const t0 = Date.now();
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text || '';
  console.log(`${r.isError ? 'ERR' : 'ok '} ${name.padEnd(22)} ${String(Date.now() - t0).padStart(5)}ms ${text.length}ch  ${text.slice(0, 110).replace(/\s+/g, ' ')}`);
  return r.isError ? null : (() => { try { return JSON.parse(text); } catch { return text; } })();
};

const prev = await call('latest_coins_preview');
await call('network_status');
if (process.argv.includes('--all')) {
  const coins = await call('new_coins', { limit: 5 });
  const mint = coins?.[0]?.address;
  const busy = (await call('screen_memecoins', { sort: 'volume', status: 'graduated', filters: { mcap_min: 100000 }, limit: 3 }))?.[0]?.address || mint;
  await call('new_pairs_pulse', { limit: 3 });
  await call('get_token', { chain: 'solana', address: busy });
  await call('search_coins', { query: 'bonk' });
  await call('live_price', { mint: busy, candles: 5, trades: 3 });
  await call('price_candles', { address: busy, limit: 5 });
  await call('major_prices');
  await call('perps_markets', { coins: ['BTC', 'ETH'] });
  await call('safety_check', { mints: [busy, mint].filter(Boolean) });
  const sec = await call('token_security', { mint: busy });
  const trader = (await call('coin_traders', { mint: busy, limit: 3 }))?.traders?.[0]?.wallet;
  if (trader) await call('wallet_portfolio', { wallet: trader });
  const dev = sec?.dev?.wallets?.[0] || coins?.find((c) => c.creator)?.creator;
  if (dev) await call('creator_history', { wallet: typeof dev === 'string' ? dev : dev.address || dev.wallet });
  await call('holder_map', { mint: busy, limit: 10 });
  await call('whale_trades', { limit: 3 });
  await call('rpc_call', { chain: 'solana', method: 'getSlot' });
  await call('rpc_call', { chain: 'base', method: 'eth_blockNumber' });
  await call('build_trade', { wallet: '11111111111111111111111111111111', mint: busy, action: 'buy', amount: 0.01 });
  await call('account_usage');
  await call('get_token', { chain: 'solana', address: 'not-a-real-address-but-long-enough' });
}
await client.close();
