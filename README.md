# Krikbuzz Live

An always-on simulated India vs Australia T20. All players and events are fictional. Python 3.12, aiohttp, SQLite WAL and native browser WebSockets. No frontend build.

[Open the live demo](https://krikbuzz-live-2lb4.onrender.com) · [Health](https://krikbuzz-live-2lb4.onrender.com/api/health) · [Architecture](ARCHITECTURE.md)

## AI modes and storage

Docker bundles [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) using [bartowski’s Q4_K_M GGUF](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF). No paid API credential is required. The initial Docker build compiles llama.cpp and downloads weights. Plain Python without a model runs in stats mode. Check aiMode in GET /api/matches.

* local — The language model ranks event-specific commentary options, classifies chat after keyword screening and chooses a concise or contextual answer style. Server code recognizes supported questions and supplies all facts. The model cannot add numbers. Highlights are computed. The last 128 decisions are cached. The small model can miss abuse or block legitimate messages. A timeout leaves the keyword filter and factual templates in place.
* remote — LLM_KEY takes precedence over local inference. The optional provider flow is described below.
* stats — No model. Rules and templates only.

The free Render demo can sleep and reset accounts, predictions, chat and sequence numbers on restart. Only a persistent volume or external database can protect that history across deployments. Use disposable test credentials. For persistent local testing use the Docker volume below.

## Start

Extract the archive, open a terminal in its root and run

```sh
python -m pip install -r requirements.txt
python server.py
```

Open http://localhost:8000 in two tabs. Sign up from Sign in → Create account. Use an eight-character or longer password. Watch a delivery, predict an over, send a message and ask “Who is the top scorer?”. A correctly predicted over earns 10, the adjacent bucket earns 3. The leaderboard accumulates across demo games. The first ball is immediate on a new installation, subsequent balls arrive every 2.5 seconds. Restart resumes from the last committed ball.

## Deployment

Use one always-on Docker service with WebSocket upgrades enabled, HTTPS, and a writable persistent disk mounted at /data. Set PORT to the host's assigned port. Disable sleep, replicas and overlapping deployments. A static host cannot run the simulator. Example local deployment

```sh
docker build -t krikbuzz .
docker run --rm -p 8000:8000 -v krik-data:/data krikbuzz
```

Set LLM_KEY in server secrets to enable remote model calls. Optionally set LLM_MODEL (default gpt-4o-mini) and LLM_URL (complete OpenAI-compatible chat completions URL). Pass these to Docker with -e LLM_KEY -e LLM_MODEL -e LLM_URL if exported. Never put a key in the web directory. A provider sees message text, questions and fictional delivery facts. Budget roughly 1,440 commentary requests per hour plus fan interactions. Verify provider access and configure ingress quotas before a public launch. AI ENABLED indicates a loaded local model or configured remote key. Individual calls may still fall back.

## API and access

GET /api/health and /api/matches are public. POST /api/auth/signup takes email, password and name. POST /api/auth/login takes email and password. Both return token and user. Use Authorization: Bearer TOKEN for predictions, chat writes and simulate. Sessions expire after 24 hours. Sign out clears this tab's session. Passwords use salted scrypt and only token digests are persisted.

All signups are fans. To promote an existing trusted account locally, run the following with the same DB environment as the server. Role checks read the database on every write.

```sh
python -c "import server as s; s.db.execute(\"update users set role='admin' where email=?\", ('admin@example.org',)); s.db.commit()"
```

Under /api/matches/demo, use GET /balls?since=0, GET /leaderboard, GET /chat, POST /ask with question, POST /chat with text, POST /simulate for one immediate admin delivery and POST /predictions with innings, over and bucket. Example body for the second over of the first innings

```json
{"innings":1,"over":2,"bucket":"6-10"}
```

Use the latest ball's innings and over + 1. At end=true use innings + 1 and over 1. Innings IDs increase forever, odd for India and even for Australia. Predictions for over 21 are unavailable. A wide is a delivery and locks its over. Unfinished overs at the end of a chase or all-out are void. SQLite enforces one pick per account, innings and over. The final ball and point updates commit together. Wide runs count towards the score and over bucket, never towards batter runs or legal balls. The demo models wides, wickets and ordinary runs, without no-balls, byes, reviews or super overs.

## Walkthrough

**How does reconnect work?** Connect to /ws?matchId=demo&since=17 for every ball strictly after 17. In one event-loop turn the server captures the committed high sequence and registers a bounded FIFO for new events. A single writer sends historical rows through that high sequence in batches before draining the FIFO. There is no await between capturing the boundary and registration. Slow connections close on overflow and can resume. Only type=ball advances the cursor. Commentary patches reference their original seq. Types chat and board update the other panels. The browser retains the latest 20 balls and requests fresh chat and leaderboard snapshots on reconnect.

**How is AI grounded?** The database stores complete running totals and per-batter counts. In remote mode the model checks the recognized intent. Only server code formats numbers. Unknown requests receive a refusal. Commentary starts with a deterministic line on the live event. An asynchronous model call composes a sentence from event-specific phrases. The server accepts only allowed sentences, persists the result and broadcasts a patch. A five-second provider timeout cannot delay a delivery. Stats mode uses templates, limited English question patterns and a basic abuse filter. With a key, moderation also uses the model and fails closed on provider errors. The five-message rolling window is checked again after moderation. Model misclassification and filter bypass remain possible.

**What breaks at 100,000 fans?** A single process hits socket limits, memory pressure, network egress and event-loop latency. Large since=0 HTTP reads and leaderboard scans also compete with writes. Move the event log to partitioned Postgres, elect one simulator, use a transactional outbox and Redis Streams or pub/sub with sequence-gap repair, and shard sockets across gateways. Cache score snapshots, bound replay pages, maintain incremental rankings, centralize rate limits and separate model workers. Track commit-to-receipt percentiles, queue depth and reconnect storms. Redis scaling is a design proposal only.

## Checks

Run python test_live.py for isolated rules, API, model stub, replay and 50-socket tests. Run python probe.py http://127.0.0.1:8000 against a running server for three automatic deliveries to 50 clients. The probe checks ordering from the initial cursor and measures the three balls after all clients are ready. Clocks must be synchronized for remote measurements.

For offline testing, load over HTTPS or localhost, wait for a delivery and reload offline. The cached score and feed remain visible. Live actions require connectivity. Speech input appears on browsers supporting SpeechRecognition and requires microphone permission. Three end-of-innings highlights use calculated facts. No push notifications. No external model credential is bundled.

## Test logins and configuration

Create a fresh fan via Sign in → Create account. For a local test use fan@example.test, name Fan, and a unique disposable password. Log in again with that email and password. No shared passwords or seeded users. For admin tests register a separate account you control and promote its verified row locally as described above. Never promote an unverified public signup.

For optional environment settings copy .env.example to .env and run `set -a; . ./.env; set +a` in a POSIX shell before starting Python. On Docker keep DB=/data/live.db. Check /api/health and run probe.py against the public HTTPS origin after deployment.

## Feature status and AI usage log

Implemented for demo: roles, persistent scoring, ordered replay, predictions, live ranks, chat, typed questions, cached score and browser-dependent voice input. Redis and background push are absent. With credentials the model also ranks three innings highlights from computed candidates. Invalid rankings keep the default three. Ask accepts a limited set of English questions and refuses conflicting classifications.

Development used ChatGPT/Codex assistance for implementation, review, tests and documentation. This revision added query indexes, stricter question validation, constrained highlight selection and client patch caching. Local checks used simulated data and mocked model responses. Codex also helped add and deploy the local model and document its limitations. No hosted 50-client latency result is claimed.
