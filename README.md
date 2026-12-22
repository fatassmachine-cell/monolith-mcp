# Monolith MCP server

Live crypto data for Claude, Cursor, Windsurf and any other [Model Context Protocol](https://modelcontextprotocol.io) client, from [Monolith](https://www.ketossystems.com/monolith) by Ketos Systems.

Monolith decodes the chains itself (pump.fun, PumpSwap, Meteora, Raydium, Base and other EVM DEXes) instead of reselling another data provider. With this server an assistant can answer questions like:

- "What's launching on pump.fun right now, and which of those look safe?"
- "Is this coin a rug? Who holds it, and did the dev sell?"
- "What does this wallet hold, and what has it made in the last 30 days?"
- "Show me whale trades over $250k on Hyperliquid."

## Install

Needs Node 18+. Get a key at [ketossystems.com/monolith](https://www.ketossystems.com/monolith#plans).

```json
{
  "mcpServers": {
    "monolith": {
      "command": "npx",
      "args": ["-y", "ketos-monolith-mcp"],
      "env": { "MONOLITH_API_KEY": "mk_…" }
    }
  }
}
```

Claude Code:

```bash
claude mcp add monolith -e MONOLITH_API_KEY=mk_… -- npx -y ketos-monolith-mcp
```

Without a key, `latest_coins_preview` and `network_status` still work. To use a self-hosted Monolith, set `MONOLITH_BASE_URL` (a Monolith on `127.0.0.1` needs no key).

## Tools

| Tool | What it answers |
| --- | --- |
| `latest_coins_preview` | 8 newest Solana coins plus one busy coin's safety figures (no key) |
| `network_status` | State and latest block on all 8 chains (no key) |
| `new_coins` | Newest coins on Solana, Base, Ethereum or BNB Chain |
| `screen_memecoins` | Memecoin screener: sort and filter by market cap, volume, holders, top-10 share, dev, snipers, bundles, age… |
| `new_pairs_pulse` | New / about-to-graduate / migrated columns, like a trading terminal |
| `get_token`, `search_coins` | One coin's details and recent trades; search by name, ticker or address |
| `live_price`, `price_candles` | Price seconds behind the chain; OHLCV candles |
| `major_prices`, `perps_markets` | BTC, ETH, SOL, HYPE, BNB; Hyperliquid perps with funding and open interest |
| `token_security` | Full rug check: risk rating, flags, top holders, dev wallets, bundles, snipers, insider clusters |
| `safety_check` | Quick safety figures for up to 50 coins |
| `creator_history` | Every coin a wallet launched and how they did |
| `coin_traders` | Wallets that traded a coin, with PnL |
| `wallet_portfolio` | A wallet's holdings with realised and unrealised PnL |
| `holder_map` | Holders clustered by funding wallet (bubble map) |
| `whale_trades` | Large trades on Solana, Hyperliquid, Ethereum and Coinbase |
| `rpc_call` | JSON-RPC on Solana, Ethereum, Base, Arbitrum, BNB Chain, HyperEVM, Bitcoin |
| `build_trade` | Unsigned buy/sell transaction; the user signs it in their own wallet |
| `account_usage` | Your plan and usage |

Safety, wallet and holder tools cover Solana. Some tools need the Builder or Pro plan ([limits](https://www.ketossystems.com/docs/plans-and-limits)); each tool call counts as one request.

## Links

- Docs: https://www.ketossystems.com/docs
- OpenAPI spec: https://www.ketossystems.com/openapi.json
- llms.txt: https://www.ketossystems.com/llms.txt

MIT licence.
