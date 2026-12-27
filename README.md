# PromptBoard

A canvas for Gemini. You connect text, pictures and video frames to prompts, send one answer into the next, and run the whole board with one click.

![A board where one block of notes feeds two Gemini prompts, and a third prompt picks the better answer](public/board.png)

## What it does

There are six blocks:

| Block | What it gives |
| --- | --- |
| Text | The text you type |
| Image | A picture from your device |
| Video | A video from your device (it is never uploaded) |
| Ask Gemini | Gemini's answer to a prompt, with any connected text and pictures |
| Crop | Part of a picture, chosen by dragging over it |
| Video frame | The picture at one moment of a video |

- Wires are checked while you draw them. A picture can't go into a text input, and a board can't contain a loop. If a wire is refused, the board says why.
- Branches run at the same time. If a block fails, only the blocks that need it are skipped.
- You can run a single block. Earlier blocks that have not changed keep their last answer, so Gemini isn't asked twice.
- Saved boards keep their last 50 runs, with the answer and time of every block.
- A board can be shared with a link. People who open it get their own copy and don't see your runs.
- If the same board is open in two tabs, the older tab can't overwrite the newer one. It can save its version as a copy.
- You can build without an account. The board is kept in the browser and is still there after you log in.
- Undo, redo, multi-select, zoom, dark mode and phone screens work.

Shortcuts: `Ctrl`/`⌘` with `Enter` runs the board, `S` saves, `Z` undoes and `Shift+Z` redoes. `Delete` or `Backspace` removes what is selected.

## Run it on your computer

You need Node.js 24.

```sh
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000. Everything except Ask Gemini works right away. For that block, put a free key from [Google AI Studio](https://aistudio.google.com/apikey) in `.env` as `GEMINI_API_KEY`.

Without `DATABASE_URL`, data is kept in memory and is lost when the server stops. Set it to a PostgreSQL address to keep it. The tables are created on first use.

## How it is built

Next.js, React, TypeScript, [React Flow](https://reactflow.dev) for the canvas, Zustand for the editor's state, Zod for checking input, and PostgreSQL.

| Where | What |
| --- | --- |
| `lib/blocks.ts` | Every kind of block: its settings, inputs and output |
| `lib/graph.ts` | The rules for connecting blocks |
| `lib/run.ts` | The engine that runs a board |
| `lib/store.ts` | The editor's state: undo, drafts, saving, running |
| `lib/runners.ts`, `lib/media.ts` | What each block does. Cropping and frames happen in the browser |
| `lib/server/` | Accounts, boards, run history and the call to Gemini |
| `components/editor/` | The canvas, blocks and run history |

The engine gives every block one promise. A block waits for the promises of the blocks before it and then starts, so separate branches overlap without any scheduling code. Because the wires can't form a loop, no block ends up waiting for itself.

The Gemini key stays on the server, and only people who are logged in can use it. Passwords are hashed with scrypt, session tokens are stored only as hashes, and 10 failed logins lock an email for 15 minutes.

## Tests

```sh
npm test
```

The tests cover the engine, the connection rules, accounts, access between users, save conflicts and the Gemini retries. They use an in-memory PostgreSQL and a stand-in for Gemini, so they need no keys. To run them against a real server, set `TEST_DATABASE_URL` to a database whose name ends in `_test`. GitHub Actions does that on every push.

## Put it online

On Vercel, import the repository and set `DATABASE_URL` and `GEMINI_API_KEY`. For "Continue with Google", also set the two Google values and `PUBLIC_URL` (see `.env.example`).

There is no limit on how much one person can ask, so anyone who signs up uses your Gemini quota. A key from the free tier is the safest choice: when its limit is reached, it stops answering instead of costing money.

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to start, and how to add a new block.

## License

[MIT](LICENSE)
