# Krikbuzz Live architecture

```mermaid
flowchart TD
  Fan[Mobile browser] -->|HTTP and Bearer token| API[aiohttp API]
  Clock[2.5 second timer] --> Tick[Delivery reducer]
  API -->|Admin simulation| Tick
  Tick -->|Atomic score and points| DB[(SQLite WAL)]
  API <--> DB
  Tick -->|After commit| Hub[WebSocket hub]
  DB -->|Ordered replay| Hub
  Hub -->|One FIFO per fan| Fan
  Tick -->|Background task| AI[Model and output validation]
  API -->|Ask and moderation| AI
  AI -->|Commentary and highlights| Hub
  AI -->|Persist patch| DB
```

## One stream per installation

Only demo exists. A global sequence survives innings changes and restarts. Odd innings set a target and even innings chase it. Each ball stores its resulting score, batting pair and batter totals so recovery needs one row. Wides add one run without advancing the legal count. The simulator omits no-balls, byes and other dismissal types.

| Table | Identity | Purpose |
| --- | --- | --- |
| users | email | Display name, salted scrypt hash, role |
| sessions | token digest | Email and 24-hour expiry |
| balls | seq | Innings and JSON snapshot |
| picks | email, innings, over | Bucket and nullable points |
| chat | id | Author, text, server timestamp |

## Consistency and limits

A single event loop serializes writes. Prediction validation and insertion have no intervening await. The first delivery including a wide locks its over. The sixth legal delivery settles points in the delivery transaction. Incomplete overs at innings end are void. A crash after commit but before broadcast is recoverable by replay.

Registration and replay cutoff capture happen together. One socket writer reads chunks of 128 through that cutoff, then drains up to 512 queued events. Overflow disconnects a slow reader. Commentary updates use the original sequence and never move the client cursor.

SQLite keeps setup simple but synchronous reads and fan-out share the simulator thread. At high concurrency, shard connections across gateways, keep one authoritative match writer and repair gaps from a durable log. See README for the scale plan and model safeguards.

## Local inference

The Docker build packages a quantized SmolLM2 model. One asyncio lock serializes native inference on a worker thread. A constrained next-token decision compares logits only for valid labels. The model selects a commentary option or answer style, or casts an allow/block vote. The server owns score calculation, query matching and rendering. This trades expressive range for predictable output. An LRU cache reduces repeated inference. Slow calls may delay patches and chat, while the live ball is broadcast first. A configured remote key selects the alternative HTTP path.
