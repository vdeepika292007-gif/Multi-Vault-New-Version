# Multi Vault

[Open the live Multi Vault website](https://multi-vault-woad.vercel.app/)

Multi Vault is a personal workspace for notes, tags, and a daily journal. The Knowledge Graph connects notes through links, mentions, shared tags, and shared source URLs. Search by title or tag, switch between Map and List, or use 3D mode to rotate the map. Select a note to preview it and inspect the reasons for each connection.

## Local review

Use Node.js 24 and npm. From the repository root, open two PowerShell terminals.

In the first terminal:

```powershell
cd backend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm start
```

Set `JWT_SECRET` in `backend/.env` to a random value of at least 32 characters. The API uses MongoDB when available and supports embedded file storage for local development. Set `MONGODB_URI` to select a specific MongoDB database.

In the second terminal:

```powershell
cd frontend-react
npm ci
npm run dev
```

Open [the local workspace](http://127.0.0.1:5173). Select **Explore the demo vault** to try the graph with sample notes. Demo edits stay in the current browser. Create an account to use the backend instead.

## API

Requests to `GET /api/graph` require the vault account’s bearer token. `GET /api/graph?compact=true` returns note metadata, relationship counts, and typed connection reasons. Use `GET /api/notes/:id` for the selected note’s body. The graph accepts the Boolean query parameters `explicit`, `contentMentions`, `sharedTags`, and `sharedResources`.

`GET /api/health` reports API and storage status.

## AI connection suggestions

Sign in to a vault account, open Knowledge Graph, select a note, and choose **Suggest connections**. The vault sends the selected note and up to 12 candidate excerpts to OpenAI when you click the button. Suggested notes open in the inspector so you can review the reason before creating a link in the editor.

For local use, add `OPENAI_API_KEY` to the git-ignored `backend/.env` and restart the API. You can [create a project key in the OpenAI Platform](https://platform.openai.com/api-keys). For Vercel, set `OPENAI_API_KEY` in the project environment variables. The optional `OPENAI_MODEL` can override the default. Set `VAULT_AI_ALLOWED_EMAILS` to a comma-separated list of account emails if you want to limit AI access on a shared deployment.

## Verification

From `frontend-react`, run `npm run build`. From `backend`, run `npm test` and `node test/e2e-workflow.test.js`. These tests use temporary embedded storage by default. To exercise MongoDB, set `MONGODB_URI` in your shell to a dedicated test database before running them.

## Vercel

Use the repository root as the project root. The checked-in configuration builds the React frontend and routes same-origin API calls to the Express handler. Set a random `JWT_SECRET` and a persistent `MONGODB_URI` in Vercel before deploying. Database outages in the hosted API return an error to the client, so edits cannot silently redirect to browser storage.
