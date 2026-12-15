# Dollar Test

**Can it reach $1?** One box, one honest answer.

Type a coin, or paste a Solana token address. Dollar Test works out how big the whole coin would have to be if one coin cost a dollar, and sets that next to sizes people know: a mid-size coin, Solana, Ethereum, Bitcoin, all crypto together, all the gold ever mined, all the money in the world. The answer is arithmetic. It is never a forecast and never advice.

Built for the CoinGecko x Superteam Long Tail hackathon, Consumer track.

Data by CoinGecko API.

<!-- LEAD: fill these two lines before submitting
Live site: (link)
Video, 3 minutes: (link)
-->

![Can Bonk reach $1? It would have to be bigger than all the gold ever mined](docs/answer.png)

| The ladder, each step ten times bigger | The picture people share |
|---|---|
| ![Ladder](docs/ladder.png) | ![Share picture](docs/share.png) |

## Who it is for

Someone new to crypto who holds or is eyeing a coin priced at a fraction of a cent, and believes "it's cheap, so it can go to $1." The page says, in plain words, what that would take. A price on its own says nothing about size. Price times the number of coins does.

A coin with 88 trillion units does not need to "move a little" to reach $1. It needs to be worth about 88 trillion dollars, which is more than all the gold ever mined.

## Try it in 90 seconds

1. Open the page and type **Bonk** (or pick it from the list). A stamp lands on the answer: *Bigger than all gold*. Read the one-sentence verdict under it.
2. Look at **the ladder**. The two green bars are the coin today and the coin at $1. The outlined bars are the things to compare with. Each step along the scale is 10 times bigger.
3. Drag **Name your price**. The verdict, ladder and every tool below follow it. Change the currency to INR, type **100**, and you have asked "can it hit ₹100?"
4. **Priced like**: pick Bitcoin. See what one coin would cost if the whole coin were as big as Bitcoin.
5. **Not out yet**, **Burn math**, **Time math**: how many coins are still to come, how much would have to be destroyed, how many years at your chosen monthly growth, and the coin's best 30 days ever.
6. **Wallet check**: paste a public Solana address and see every token in it, closest to the target first. (Public address only. Seed phrases and private keys are refused and cleared.)
7. **Share this answer**: copy the link (the URL always holds the coin, price and currency) or save the picture.

## The tools

| Tool | What it does |
| --- | --- |
| The test | Name or Solana token address in, verdict out: one stamp, one sentence, one big number, one ladder. Target defaults to 1 unit of your currency, or the next power of ten if the coin is already above it. |
| Name your price | Log slider and number field. Everything follows it live. |
| Priced like | "If A were as big as B, one A would cost X." |
| Not out yet | Coins in circulation against all that will exist, and the test redone counting all of them. One click makes the whole page use that count. |
| Burn math | What share of the coins would have to be destroyed for one coin to cost the target, at today's size. |
| Time math | "Growing X% a month it takes N years", plus the coin's best 30 days ever from its price history and how many such months in a row it would take. |
| Wallet check | Native SOL first, then every token in a public Solana wallet, each run through the test, sorted by distance from the target. Every row links to its full test. |
| Currency | USD, INR, NGN, EUR, GBP, BRL, IDR, PHP, TRY, VND. |
| Share | State lives in the URL. A share card is drawn on a canvas and saved as PNG on your device. |
| [Methods page](public/methods.html) | Every formula, source and estimate with its date, and the limits. |

## How CoinGecko data drives it

Every number on the page except two labelled estimates comes from CoinGecko. All calls go through our own server function, which holds the key.

| CoinGecko endpoint | Used for |
| --- | --- |
| `/search?query=` | Finding a coin by name as you type |
| `/coins/{id}` | Price and market size in every currency, circulating, total and maximum supply, rank, Solana address |
| `/coins/{id}/market_chart?days=max` | Daily price history for the best 30 days ever |
| `/coins/markets` | Top 250 coins in your currency (Solana, Ethereum, Bitcoin, the mid-size coin, "about the size of" neighbours), PAX Gold for the gold price, and the second coin in Priced like |
| `/global` | Size of all crypto together in every currency; also the dollar-to-currency rate |
| `/onchain/networks/solana/trending_pools` | The "Trading on Solana right now" row on the first screen (a fixed list of Solana tokens if the call fails) |
| `/onchain/networks/solana/tokens/{address}` and `/tokens/multi/{addresses}` | Price, size and supply for Solana tokens by address, including tokens not on the coin list, and every token in a wallet |

The proxy (`api/cg.js`) allows exactly these paths and nothing else. See the allowlist in `api/_allow.js`.

## How Solana is used

- **Token addresses are first class.** Paste any Solana mint. If CoinGecko lists it, we use the full coin record. If it does not (most new launches), we still run the test from CoinGecko's onchain data and say so on the page.
- **Wallet check** reads a public wallet's token accounts straight from Solana, for both token programs (Token and Token-2022), with read-only RPC calls (`getTokenAccountsByOwner` and `getBalance`, nothing else), then prices them in batches of 30 through CoinGecko's onchain data. No wallet connection, no signing, no keys.
- Solana is also the first big reference on the ladder, because most readers of this page are staring at a Solana coin that costs a fraction of a cent.

## Run it

Needs Node 20 or newer. No install step: there are no dependencies.

```sh
# with a CoinGecko API key (fast, full price history)
COINGECKO_API_KEY=your-key npm run dev

# without a key (public CoinGecko and GeckoTerminal hosts, slower)
npm run dev
```

Then open <http://localhost:8802>.

Without a key the proxy falls back to CoinGecko's public host and GeckoTerminal for onchain paths. That works but is rate limited and shows only one year of price history, and the page says "in the last year" when that is the case.

Environment variables:

| Name | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Optional. Pro key, sent server side only. Never reaches the browser. |
| `SOLANA_RPC_URL` | Optional. Defaults to the public mainnet-beta node, which is rate limited. Set your own for heavy use. |
| `PORT` | Dev server port. Default 8802. |

Run the tests:

```sh
npm test
```

Deploy on Vercel: import the folder, set `COINGECKO_API_KEY` (and optionally `SOLANA_RPC_URL`) as environment variables. `public/` is served as the site and `api/*.js` become functions. `vercel.json` sets the security headers.

## Layout

```
api/cg.js        CoinGecko proxy: GET only, allowlist, cache, rate guard
api/wallet.js    Solana wallet token accounts, one RPC method
api/_allow.js    The allowlist
server.mjs       Local dev server (Node built-ins only), mounts api/*.js
public/          The site: plain HTML, CSS and ES modules. No framework, no build.
public/js/       format, verdict, mathx, classify, urlstate, model: pure logic with tests
test/            node --test
```

No framework, no bundler, no CSS library, no analytics, no third-party scripts. Fonts (Bodoni Moda and Public Sans, SIL Open Font License) are self-hosted from the `@fontsource` packages.

## Limits, honestly

- Market size is price times supply, not money put in. You could not sell a whole coin at its last price.
- Supply figures can be wrong for small tokens, and a wrong coin count gives a wrong size.
- Gold and all the money in the world are labelled estimates, with their year. Gold is the live PAX Gold price times about 6.95 billion troy ounces. Money is a fixed round figure of about 110 trillion dollars for 2024.
- Tokens that CoinGecko does not list may only have a fully diluted value, which counts every coin that exists. The page says so when it happens.
- The wallet check shows native SOL plus up to 240 tokens per wallet.
- The public Solana RPC can be slow or busy for very large wallets. Set `SOLANA_RPC_URL` for better results.
- Nothing here is a forecast or advice.

Data by CoinGecko API.
