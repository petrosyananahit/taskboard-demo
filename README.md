# Taskboard

A task board with a dashboard and an AI assistant that answers questions about the tasks. Visitors try it with sample data, without signing up.

- **Frontend:** React, TypeScript, Tailwind CSS
- **Backend:** Hono on Cloudflare Workers
- **Database:** Cloudflare D1 (SQLite)
- **AI:** Workers AI, streamed answers

Every visitor gets a private copy of the board, deleted after 3 days. Daily limits in `worker/index.ts` keep the demo inside the free plan.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev       # everything except AI answers
npm run dev:ai    # with AI answers, after `npx wrangler login`
npm test
```
