# Claimia

**Paste the claim. Watch the agent buy the evidence. Keep the receipt.**

Claimia takes one loud crypto claim, splits it into smaller claims,
decides what evidence each part needs, shows an evidence shopping list
with prices, buys only the useful evidence through
[x402](https://www.x402.org) from the
[Blockchain IQ](https://www.blockchainiq.co) catalog, and returns a
stamped verdict for every part with the full payment receipt.

The strong part is the shopping moment. The agent must decide what proof
it needs, what that proof is worth, and what it should refuse to buy.
Predictions and opinions are refused in the open. The receipt shows the
refusals next to the purchases, because an agent that will buy anything
proves nothing.

## Quick start

You need Node 22 or newer. Check with `node --version`. No wallet and
no model key are needed for the mock demo.

```bash
npm ci
npm run demo
```

`npm ci` installs the exact versions in `package-lock.json`. If your
npm is too old for `npm ci`, `npm install` works too.

> **Judges, please note:** mock mode makes **no paid call** and moves
> no money. It is a free preview only. To complete a paid Blockchain IQ
> x402 call, you must run a live command below. The simplest paid path
> is `npm run demo -- --live`. It needs only a dedicated wallet
> environment variable and no model key.

That runs the prepared demo claim in mock mode:

> Solana activity is collapsing, Bitcoin is already crashing, and a
> major event will shake the market this week.

You will see the shopping list first, then the stamped receipt in your
terminal. A shareable page is written to `receipt.html`, and a plain
text copy to `receipt.txt`.

Test your own claim:

```bash
npm run check -- "Circle has paused USDC"
npm run check -- "Bitcoin will reach one million dollars next year"
```

The second claim is a prediction. Watch Claimia refuse to buy.

## Live demo with real x402 payments

**This is the simplest paid path for judges.** It needs the wallet
environment variable only. It needs no model key.

Live mode pays real USDC on Base to Blockchain IQ through the x402
exact scheme. The demo evidence costs nine cents in total: one cent for
the market brief, three cents for Solana network activity and five cents
for event risk, inside a hard ten cent budget.

Use a **dedicated wallet** holding a tiny amount of USDC on Base. Never
use a main wallet. Set the key in your environment only. Never commit
it and never paste it into chat.

```bash
export CLAIMIA_WALLET_PRIVATE_KEY="your dedicated wallet key"
npm run demo -- --live
```

The receipt prints the settlement transaction hash for every purchase.
Mock mode is the default. Live mode is always an explicit flag, never an
accident of configuration.

On the public website, the evidence preview calls `POST /api/plan`,
which runs the engine claim analysis and evidence planning on the server,
so the browser never routes claims itself. Confirming a mock investigation
calls `POST /api/investigate`. That serverless route runs the same engine with
`MockPaymentClient` and returns the generated `Receipt` object to the
receipt page. It accepts only a claim, a budget and mock mode, holds no
wallet, and rejects live mode and client supplied payment proof. Opening
the receipt page without a completed investigation shows an empty state.
The historical live proof receipt is a separate recorded receipt.

Before signing, live mode asks the price without paying and verifies
the network, the USDC asset, the receiving address and the exact
amount against the catalog. If the terms differ, it refuses and no
money moves. If a paid request times out, Claimia does not retry on
its own, because the payment may already have settled. It tells you to
check the wallet first, and the purchase still appears on the receipt.

Troubleshooting:

1. `Claimia needs Node 22 or newer` means your Node is too old.
   Install a current Node and run the command again.
2. `Live mode needs CLAIMIA_WALLET_PRIVATE_KEY` means the variable is
   not set in the shell running the command. Set it in that shell.
3. A refusal before signing means the seller terms did not match the
   catalog. No money moved. Do not work around the refusal.
4. A payment that did not complete cleanly means you should check the
   dedicated wallet on Base before any retry, so you never pay twice.

## Agent path with the Vercel AI SDK

The agent path uses the Vercel AI SDK with evidence tools and structured
output. The model plans and explains. It cannot widen the budget, the
purchase limit or the evidence shelf, and it cannot override a stamp.
Those rules live in the policy gate underneath the tools.

Without `--live`, every agent command below runs in mock mode and makes
no paid call. To make the agent path pay for evidence, set both the
wallet key and one model key, then add `--live`:

```bash
export CLAIMIA_WALLET_PRIVATE_KEY="your dedicated wallet key"
export GOOGLE_GENERATIVE_AI_API_KEY="your model key"
npm run agent -- "Solana activity is collapsing and Bitcoin is crashing" --live
```

That combined command is the paid Vercel AI SDK path. Judges who only
need the simplest paid call should use `npm run demo -- --live` above,
which needs no model key.

```bash
export AI_GATEWAY_API_KEY="your gateway key"
npm run agent -- "Solana activity is collapsing and Bitcoin is crashing"
```

Direct OpenAI works too:

```bash
export OPENAI_API_KEY="your key"
npm run agent -- "Circle blacklisted more USDC wallets this month"
```

The cheapest route is the Gemini free tier. A Google AI Studio key
needs no payment method, and the default model is a Flash Lite model
with generous free limits. Exact free limits are shown per project in
AI Studio, and free tier content may be used to improve Google
products outside some regions, so send claims only, never secrets.

```bash
export GOOGLE_GENERATIVE_AI_API_KEY="your AI Studio key"
npm run agent -- "Solana activity is collapsing"
```

Vercel AI Gateway also offers monthly free credit for eligible
models, but a payment method must be added to the team before the
free credit can be used, and buying credits ends the free credit.

Set `CLAIMIA_MODEL` to choose a model. Gateway model names look like
`creator/model`. Direct OpenAI names have no creator prefix. The demo
and check commands never need a model key.

## What Claimia can test

| Claim family | Evidence bought | Price |
| --- | --- | --- |
| Market movement for BTC, ETH, SOL, XRP | Market brief | $0.01 |
| Network activity for 21 chains | Network activity | $0.03 |
| Scheduled market events | Event risk, seven days | $0.05 |
| Circle USDC and EURC control facts | Stablecoin snapshot | $0.02 |
| Blacklist and freeze history | Stablecoin control events | $0.02 |
| Coin research questions | Coin research brief | $0.05 |

Anything else, and every prediction or opinion, receives a plain
**not enough evidence** stamp with the reason on the receipt. Negated
claims such as "Bitcoin is not crashing" are judged against the same
numbers read in reverse. Claims that name a size, such as "down 10
percent", are judged on size as well as direction. Claims naming one
release, such as CPI, are judged against that release, not against
whatever else is on the calendar.

Stamps are `supported`, `contradicted`, `mixed` and
`not enough evidence`. Verdict rules are deterministic and written in
`src/verdicts.ts`, so anyone can read exactly why a stamp was given.
Confidence drops when evidence is missing or stale. Every explanation
names its evidence.

## Safety limits

These rules run before any wallet is asked to sign:

1. **Hard budget.** Ten cents by default. The command line can lower it,
   and the hard maximum is one dollar.
2. **Purchase limit.** At most three purchases for one claim.
3. **Approved shelf only.** Six Blockchain IQ endpoints are allowlisted
   in `src/catalog.ts` with their catalog prices. Anything else is
   refused.
4. **Price verification before signing.** Live mode first asks the price
   without paying, decodes the `PAYMENT-REQUIRED` header, and verifies
   the network, the USDC asset, the receiving address and the exact
   amount. A payment policy inside the x402 client repeats the check at
   signing time, so a price change between the check and the signature
   is still refused.
5. **No double buying.** The same evidence cannot be bought twice in
   one run.
6. **Failure stays honest.** A failed purchase becomes a
   not enough evidence stamp with the reason, never a guessed verdict.
7. **No secrets in the repository.** Keys come from environment
   variables only. See `.env.example` for names.

Payment facts, verified against the official catalog at
`https://www.blockchainiq.co/api/x402/v1` on 16 December 2026: x402
version 2, USDC on Base (`eip155:8453`), exact scheme. The buyer signs
an authorisation and the facilitator settles it, so the buying wallet
needs USDC and no ETH for the payment itself.

## Architecture

```text
src/claims.ts    Split one claim and route each part. Deterministic.
src/catalog.ts   The approved evidence shelf, prices and payment facts.
src/policy.ts    Shopping list planning and the hard purchase gate.
src/payments.ts  Mock payments and live x402 payments with preflight.
src/evidence.ts  Evidence dates and freshness checks.
src/verdicts.ts  Deterministic stamps with written thresholds.
src/engine.ts    One full run from claim to receipt.
src/receipt.ts   Terminal receipt and shareable HTML receipt.
src/agent.ts     Vercel AI SDK tools and structured output.
src/cli.ts       Demo, check and agent commands.
src/fixtures.ts  Mock evidence shaped like the catalog examples.
api/plan.ts         Public mock evidence plan route using the engine planner.
api/investigate.ts  Public mock investigation route returning a Receipt.
```

## Environment variables

| Name | Needed for | Notes |
| --- | --- | --- |
| `CLAIMIA_WALLET_PRIVATE_KEY` | Live mode | Dedicated wallet with tiny USDC on Base |
| `AI_GATEWAY_API_KEY` | Agent path | Vercel AI Gateway route |
| `OPENAI_API_KEY` | Agent path | Direct OpenAI route |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Agent path | Gemini free tier route |
| `CLAIMIA_MODEL` | Agent path | Optional model choice |

## Tests

```bash
npm test
npm run typecheck
npm run build
```

Tests cover claim routing, the shopping list, budget refusal, unapproved
endpoint refusal, price mismatch refusal, duplicate prevention, the
purchase limit, payment failure, stale evidence, every stamp family,
and the live payment client against a simulated x402 seller, including
refusal before signing when price or receiving address is wrong.

## Contest fit

Built for the Blockchain IQ Happy Holidays Build Contest, Vercel AI SDK
slot. The entry is a public repository with an MIT licence, this README,
and a paid x402 integration. Judges can clone the repository, run
`npm ci`, preview everything for free with `npm run demo`, then run
`npm run demo -- --live` with a dedicated wallet to complete the paid
calls and see the transaction hashes on the receipt. Mock mode alone
makes no paid call, so judges must use a live command for the paid
call check. The paid agent alternative is
`npm run agent -- "claim" --live` with both wallet and model keys set.

Evidence by Blockchain IQ through x402. Market data and analysis, not
investment advice. Claimia gives verdicts on claims, never trade
recommendations.

## Licence

MIT. See `LICENSE`.


## Coverage map

Claimia can test major market movement claims, supported chain activity claims, scheduled event claims, stablecoin control claims and coin research claims where Blockchain IQ has evidence.

If a claim is only about one token, Claimia buys only proof relevant to that token. If a claim is about an upcoming token with no reliable Blockchain IQ brief, Claimia stamps that part not enough evidence and spends nothing on it.

Budget modes are simple: Quick check uses ten cents, Deep check uses fifty cents, Research check uses one dollar. One dollar is the hard cap for this contest version.


## Model rule

Gemini 3.5 Flash Lite is the recommended model for the agent path because it is fast, low cost and built for scoped tool work. The model helps with language and explanation. Code controls the budget, approved evidence shelf, purchase limit, price checks and numeric verdicts. If the model and the evidence disagree, the evidence wins.
