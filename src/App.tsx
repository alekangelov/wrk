import { CalendarDays, ChartLine, Dumbbell, Utensils } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { href, useRoute } from './router';
import { IntervalTimer } from './screens/IntervalTimer';
import { Log } from './screens/Log';
import { Onboarding } from './screens/Onboarding';
import { repo } from './store';
import { Progress } from './screens/Progress';
import { QuickAdd } from './screens/QuickAdd';
import { Settings } from './screens/Settings';
import { Today } from './screens/Today';
import { Train } from './screens/Train';

const TABS = [
  { path: '', label: 'Today', Icon: CalendarDays },
  { path: 'train', label: 'Train', Icon: Dumbbell },
  { path: 'progress', label: 'Stats', Icon: ChartLine },
  { path: 'log', label: 'Log', Icon: Utensils },
] as const;

export function App() {
  // Query strings (deep links like #/add?weight=81) aren't part of the route.
  const route = useRoute().map((seg) => seg.split('?')[0] ?? '').filter(Boolean);
  const [top = '', ...rest] = route;

  let screen;
  switch (top) {
    case 'train': screen = <Train />; break;
    case 'progress': screen = <Progress path={rest} />; break;
    case 'log': screen = <Log path={rest} />; break;
    case 'settings': screen = <Settings path={rest} />; break;
    case 'add': screen = <QuickAdd />; break;
    case 'ride': screen = <IntervalTimer preset={rest[0]} />; break;
    default: screen = <Today />;
  }

  const activeTab = top === 'settings' || top === 'add' ? '' : top;
  const tabIdx = Math.max(0, TABS.findIndex((t) => t.path === activeTab));

  // Direction of travel decides the screen transition: deeper = push, shallower = pop, sideways = fade.
  const routeKey = route.join('/');
  const prev = useRef({ key: routeKey, depth: route.length });
  let motion = 'fade';
  if (prev.current.key !== routeKey) {
    const sameTab = top === (prev.current.key.split('/')[0] ?? '');
    motion = !sameTab ? 'fade' : route.length > prev.current.depth ? 'push' : route.length < prev.current.depth ? 'pop' : 'fade';
  }
  useEffect(() => {
    prev.current = { key: routeKey, depth: route.length };
  }, [routeKey, route.length]);

  const needsSetup = useLiveQuery(() => repo.needsOnboarding());
  if (needsSetup === undefined) return null;
  if (needsSetup) return <Onboarding />;

  return (
    <>
      <main key={routeKey} className={`route route-${motion}`}>{screen}</main>
      {/* The ride timer is full-screen: no tab bar. */}
      {top !== 'ride' && <nav className="tabs" aria-label="Main">
        <span className="tab-lens" aria-hidden="true" style={{ transform: `translateX(${tabIdx * 100}%)` }} />
        {TABS.map(({ path, label, Icon }) => (
          <a key={label} className="tab" href={href(path)} aria-current={activeTab === path ? 'page' : undefined}>
            <Icon aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>}
    </>
  );
}
