import { AddPage } from './Add';
import { DrillPage } from './Drill';
import { GroupPage } from './Group';
import { Home } from './Home';
import { LearnPage } from './Learn';
import { OpeningPage } from './OpeningPage';
import { ProblemsPage } from './Problems';
import type { Route } from './routes';
import { SettingsPage } from './Settings';

/** Maps the current route to its screen. */
export function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'group':
      return <GroupPage key={route.path.join('|')} path={route.path} />;
    case 'opening':
      return <OpeningPage id={route.id} />;
    case 'add':
      return <AddPage prefill={route.prefill} />;
    case 'learn':
      return <LearnPage id={route.id} focusNode={route.focusNode} />;
    case 'drill':
      return <DrillPage key={route.ids?.join(',') ?? 'all'} ids={route.ids} />;
    case 'problems':
      return <ProblemsPage />;
    case 'settings':
      return <SettingsPage />;
  }
}
