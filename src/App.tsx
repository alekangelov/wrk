import { CalendarDays, ChartLine, Dumbbell, Utensils } from 'lucide-react';
import { href, useRoute } from './router';
import { Log } from './screens/Log';
import { Progress } from './screens/Progress';
import { Settings } from './screens/Settings';
import { Today } from './screens/Today';
import { Train } from './screens/Train';

const TABS = [
  { path: '', label: 'Today', Icon: CalendarDays },
  { path: 'train', label: 'Train', Icon: Dumbbell },
  { path: 'progress', label: 'Progress', Icon: ChartLine },
  { path: 'log', label: 'Log', Icon: Utensils },
] as const;

export function App() {
  const route = useRoute();
  const [top = '', ...rest] = route;

  let screen;
  switch (top) {
    case 'train': screen = <Train />; break;
    case 'progress': screen = <Progress />; break;
    case 'log': screen = <Log path={rest} />; break;
    case 'settings': screen = <Settings path={rest} />; break;
    default: screen = <Today />;
  }

  const activeTab = top === 'settings' ? '' : top;

  return (
    <>
      <main>{screen}</main>
      <nav className="tabs" aria-label="Main">
        {TABS.map(({ path, label, Icon }) => (
          <a key={label} className="tab" href={href(path)} aria-current={activeTab === path ? 'page' : undefined}>
            <Icon aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>
    </>
  );
}
