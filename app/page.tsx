import { Header } from '@/components/header';
import { EXAMPLES } from '@/lib/examples';

export default function Home() {
  return (
    <>
      <Header />
      <main className="home">
        <h1>Lay out a prompt like a diagram, then run it</h1>
        <p className="lead">
          PromptBoard is a canvas for Gemini. Connect text, pictures and video frames to a prompt, and send one answer into
          the next.
        </p>
        <p className="actions">
          <a className="button primary" href="/board">
            Open a blank board
          </a>
          <span>You can build without an account. Log in to run prompts and save.</span>
        </p>
        <picture>
          <source srcSet="/board-dark.png" media="(prefers-color-scheme: dark)" />
          <img
            src="/board.png"
            width={1440}
            height={860}
            alt="A board where one block of notes feeds two Gemini prompts, and a third prompt picks the better answer"
          />
        </picture>

        <h2>Start from an example</h2>
        <ul className="examples">
          {Object.entries(EXAMPLES).map(([key, { name, about }]) => (
            <li key={key}>
              <a href={`/board?example=${key}`}>{name}</a>
              <p>{about}</p>
            </li>
          ))}
        </ul>

        <h2>What happens when you press Run</h2>
        <dl className="facts">
          <div>
            <dt>Branches run together</dt>
            <dd>Each block starts as soon as the blocks before it finish. Three prompts take as long as the slowest one.</dd>
          </div>
          <div>
            <dt>One failure stays small</dt>
            <dd>Only the blocks that needed the failed one are skipped. The rest still finish.</dd>
          </div>
          <div>
            <dt>You can run one block</dt>
            <dd>Blocks that have not changed keep their last answer, so you don&apos;t ask Gemini twice.</dd>
          </div>
          <div>
            <dt>Every run is kept</dt>
            <dd>Open the history of a saved board to see what each block answered and how long it took.</dd>
          </div>
        </dl>
      </main>
    </>
  );
}
