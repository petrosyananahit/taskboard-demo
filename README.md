# Taskboard

Project management for a small team and its clients: a board, a timeline, sprints and an AI assistant. Changes appear for everyone at once. Visitors can try it with sample data, without an account.

![Board with tasks in four columns](docs/board.png)

## What it does

- **Teams:** several projects, invite links, and three roles. A client can only view and comment.
- **Tasks:** subtasks, labels, comments with @mentions, time tracking, history, search and saved views.
- **Live updates:** everyone sees changes without a refresh, who is online, and notifications.
- **Timeline:** drag a task and the tasks that wait for it move too.
- **Sprints and dashboard:** progress against an even pace, late tasks, and open work per person.
- **Quick search:** Cmd+K (Ctrl+K) or `/` finds any task by words or number, opens views and projects, and runs actions. `N` adds a task, `1`–`4` switch views.
- **Light and dark theme:** follows the device, or the visitor chooses.
- **AI assistant:** answers questions about the project, writes a client report, and suggests new tasks or changes. Nothing is saved until a person approves it.

![Timeline with dependent tasks](docs/timeline.png)

![Task with labels, subtasks and dependencies](docs/task.png)

## How it is built

| Part | Technology |
|---|---|
| Frontend | React, TypeScript, Tailwind CSS |
| API | Hono on Cloudflare Workers |
| Database | Cloudflare D1 (SQLite) |
| Live updates | Durable Objects with WebSockets, one room per project |
| AI | Workers AI |

- `shared/rules.ts` holds the rules for tasks, dates and dependencies. The browser uses them for previews and the server for saving, so both give the same result.
- Every change to a task, also one suggested by the AI, goes through the same checks in `worker/store.ts`.
- Daily limits in `worker/app.ts` keep the app inside Cloudflare's free plan. Demo teams are deleted after 3 days.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev       # everything except AI answers
npm run dev:ai    # with AI answers, after `npx wrangler login`
npm test          # starts the app with an empty database and tests it
```

Google sign-in is optional. To turn it on, put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.dev.vars` and allow the address `/api/google/callback` in the Google Cloud console. Without them, only the demo is offered.
