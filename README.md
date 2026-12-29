# HappyShipps backend

REST API of the HappyShipps shipping platform: accounts, addresses, orders, shipping rates, labels, tracking and billing.

Node.js 20, Express 4, TypeScript, MongoDB (Mongoose).

## Getting started

You need Node.js 20.19 or newer and a MongoDB **replica set** (the app uses transactions). A single-node replica set is
enough for development; MongoDB Atlas always provides one.

```bash
npm ci
cp .env.example .env   # then fill in the values
npm run dev
```

The API listens on `http://localhost:5000/v1/api`. `GET /v1/api/welcome` answers without a token.

`.env.example` explains every setting. The app does not start without the database address and the two JWT secrets. A
feature whose own settings are missing answers with status 503 and leaves the rest of the app running.

## Commands

| Command             | Purpose                                            |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Start with automatic restart                       |
| `npm run build`     | Compile to `dist/`                                 |
| `npm start`         | Run the compiled app                               |
| `npm run lint`      | Check style, types and layer rules                 |
| `npm run typecheck` | Check types only                                   |
| `npm test`          | Run the tests                                      |
| `npm run check`     | All of the above; must pass before every commit    |

Tests start a temporary MongoDB, which is downloaded on the first run. To use one that is already installed, set
`MONGOMS_SYSTEM_BINARY` to the path of `mongod`. No test contacts an external service.

## Structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Rules for contributors and AI assistants are in [AGENTS.md](AGENTS.md).

## Entry points

| File            | Used by                                            |
| --------------- | -------------------------------------------------- |
| `src/index.ts`  | A long-running server (`npm start` or the Procfile) |
| `src/handler.ts`| AWS Lambda through Serverless Framework            |
| `api/index.ts`  | Vercel                                             |

## Webhooks

Tracking webhooks are refused until their secrets are set:

- **EasyPost:** set the same webhook secret in EasyPost and in `EASYPOST_WEBHOOK_SECRET`.
  Address: `https://<host>/v1/api/webhook/easypost`
- **Shippo:** address: `https://<host>/v1/api/webhook/shippo?token=<SHIPPO_WEBHOOK_TOKEN>`
