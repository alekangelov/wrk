import { Check } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { describeQuickLog, hashQuery, parseQuickLog } from '../domain/quicklog';
import { toISODate } from '../domain/week';
import { href } from '../router';
import { repo } from '../store';
import { Card, Empty, Header } from '../ui/kit';
import '../ui/goals.css';
import { fmtDay } from './insights';

interface Result {
  parts: string[];
  errors: string[];
  date: string;
  today: string;
}

/**
 * The link being applied. Module-level so a remount (StrictMode, re-render after the hash is
 * replaced) picks up the same write instead of applying it twice.
 */
let inflight: Promise<Result> | undefined;

async function apply(query: string): Promise<Result> {
  const today = toISODate(new Date());
  const { log, errors, any } = parseQuickLog(query, today);
  if (any) await repo.quickLog(log);
  return { parts: any ? describeQuickLog(log) : [], errors, date: log.date, today };
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

/** `#/add?weight=81.2&kcal=650&protein=40&ride=75&type=z2&date=YYYY-MM-DD` — for iOS Shortcuts. */
export function QuickAdd() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [result, setResult] = useState<Result | null | undefined>();

  useEffect(() => {
    let alive = true;
    // Read the live URL, not the rendered `hash`: after the first run strips the query, a second
    // effect run (StrictMode, re-render) must not see it again.
    const q = hashQuery(window.location.hash);
    if (q) {
      // Drop the query first so a reload (or going back) never logs it again.
      history.replaceState(history.state, '', `${location.pathname}${location.search}#/add`);
      inflight = apply(q);
    }
    const p = inflight;
    if (!p) {
      setResult(null);
      return;
    }
    p.then((r) => alive && setResult(r)).catch((e: unknown) => {
      if (alive) setResult({ parts: [], errors: [`Couldn't save: ${(e as Error).message}`], date: '', today: '' });
    });
    return () => {
      alive = false;
    };
  }, [hash]);

  if (result === undefined) return null;

  if (result === null) {
    return (
      <div className="screen">
        <Header backTo="" backLabel="Today" eyebrow="Shortcuts" title="Nothing to log" />
        <Card>
          <Empty title="No new data in this link" text="This screen logs weight, calories, protein and rides from iOS Shortcuts links." />
        </Card>
        <a className="btn secondary block" href={href('settings/shortcuts')}>See link formats</a>
        <a className="btn primary block" href={href('')}>Go to Today</a>
      </div>
    );
  }

  const ok = result.parts.length > 0;
  const day = result.date && result.date !== result.today ? ` for ${fmtDay(result.date)}` : '';
  return (
    <div className="screen">
      <Header eyebrow="Shortcuts" title={ok ? 'Logged' : 'Nothing logged'} />
      {ok && (
        <Card className="qa-done">
          <span className="g-ic" aria-hidden="true"><Check /></span>
          <div className="grow" role="status">
            <div className="h3">Logged{day}</div>
            <ul className="qa-list">
              {result.parts.map((p) => <li key={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</li>)}
            </ul>
          </div>
        </Card>
      )}
      {result.errors.length > 0 && (
        <Card>
          <div className="h3 warn-text">{ok ? 'Skipped' : 'Check the link'}</div>
          <ul className="qa-list small muted">
            {result.errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        </Card>
      )}
      <a className="btn primary block" href={href('')}>Go to Today</a>
    </div>
  );
}
