# Contributing to PromptBoard

Bug reports, ideas and pull requests are welcome.

## Report a bug

Open an issue and say what you did, what you expected and what happened instead. A list of the blocks and wires on the board helps a lot. Please don't include API keys.

If you find a security problem, please don't open a public issue. Use "Report a vulnerability" on the repository's Security tab.

## Change the code

1. Fork the repository and create a branch.
2. Run `npm install`, then `npm run dev`. You don't need a database. You only need a Gemini key to try the Ask Gemini block.
3. Make one change per pull request. For anything large, open an issue first so we can agree on it.
4. Add a test if you change how something behaves. The tests are in `tests/`.
5. Run `npm run typecheck`, `npm test` and `npm run build` before you open the pull request. GitHub runs them again.

## Add a block

1. Describe it in `lib/blocks.ts`: its settings, inputs and output.
2. Say what it does in `lib/runners.ts`.
3. Draw its settings in `components/editor/block.tsx`, and give it an icon in `components/icon.tsx`.

TypeScript points out what is missing until all three are done. Connecting, running, saving and undo then work for the new block too.

## Good places to start

- A block that joins several texts with a template.
- A way to duplicate the selected blocks.
- Downloading a board as a file, and opening it again.

By contributing, you agree that your work is shared under the [MIT license](LICENSE).
