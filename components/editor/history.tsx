'use client';

import { Icon } from '@/components/icon';
import { BLOCKS } from '@/lib/blocks';
import { runTitle } from '@/lib/history';
import { useEditor } from '@/lib/store';
import { seconds } from './block';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function History({ onClose }: { onClose: () => void }) {
  const runs = useEditor((state) => state.runs);
  const saved = useEditor((state) => state.id !== null);
  return (
    <aside className="history" aria-label="Run history">
      <header>
        <h2>Run history</h2>
        <button className="quiet" onClick={onClose} aria-label="Close run history">
          <Icon name="close" />
        </button>
      </header>
      {!saved && <p className="hint">Save this board to keep its next runs.</p>}
      {runs.length === 0 && saved && <p className="hint">Nothing yet. Every run of this board will be listed here.</p>}
      <ol>
        {runs.map((run) => (
          <li key={run.id}>
            <details>
              <summary>
                <strong>{runTitle(run)}</strong>
                <span>
                  {when.format(new Date(run.createdAt))}, {seconds(run.ms)}
                </span>
              </summary>
              <ol>
                {run.steps.map((step) => (
                  <li key={step.block} className={step.status}>
                    <h3>
                      {BLOCKS[step.kind].title}
                      <span className="status">{{ done: 'Done', failed: 'Failed', skipped: 'Skipped' }[step.status]}</span>
                    </h3>
                    {step.error && <p className="error">{step.error}</p>}
                    {step.text && <p className="answer">{step.text}</p>}
                    {step.picture && <img src={step.picture} alt={`Result of ${BLOCKS[step.kind].title}`} />}
                  </li>
                ))}
              </ol>
            </details>
          </li>
        ))}
      </ol>
    </aside>
  );
}
