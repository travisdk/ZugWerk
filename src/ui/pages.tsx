import { AddPage } from './Add';
import { AnalysisPage } from './Analysis';
import { GameViewPage } from './GameView';
import { LibraryGamePage, MasterGamePage, MastersPage } from './Masters';
import { GamesPage } from './Games';
import { PlayPage } from './Play';
import { ExtendPage } from './Extend';
import { BuildPage } from './BuildGuide';
import { DrillPage } from './Drill';
import { GroupPage } from './Group';
import { Home } from './Home';
import { LearnPage } from './Learn';
import { OpeningPage } from './OpeningPage';
import { ProblemsPage } from './Problems';
import { RepertoirePage } from './Repertoire';
import { CleanUpPage } from './CleanUp';
import { TacticsPage } from './Tactics';
import type { Route } from './routes';
import { SettingsPage } from './Settings';

/** Maps the current route to its screen. */
export function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home key={route.color ?? 'all'} />;
    case 'repertoire':
      return <RepertoirePage />;
    case 'tactics':
      return <TacticsPage key={`${route.openingId ?? ''}|${route.path?.join('|') ?? ''}|${route.color ?? ''}`} route={route} />;
    case 'group':
      return <GroupPage key={route.path.join('|')} path={route.path} />;
    case 'opening':
      return <OpeningPage key={`${route.id}|${route.switchColor ?? ''}`} id={route.id} switchColor={route.switchColor} />;
    case 'add':
      return <AddPage key={route.kind ?? 'repertoire'} prefill={route.prefill} kind={route.kind} />;
    case 'learn':
      return <LearnPage id={route.id} focusNode={route.focusNode} />;
    case 'drill':
      return <DrillPage key={`${route.ids?.join(',') ?? 'all'}${route.free ? '-free' : ''}`} ids={route.ids} free={route.free} />;
    case 'build':
      return <BuildPage key={`${route.path?.join('|') ?? ''}|${route.color ?? ''}`} path={route.path} color={route.color} />;
    case 'extend':
      return <ExtendPage key={`${route.id}|${route.node}`} id={route.id} node={route.node} />;
    case 'cleanup':
      return <CleanUpPage key={route.id ?? 'all'} id={route.id} />;
    case 'analysis':
      return <AnalysisPage key={`${route.id ?? ''}|${route.fen ?? ''}|${route.ucis?.join(' ') ?? ''}|${route.pgn?.length ?? ''}|${route.review ?? ''}`} route={route} />;
    case 'play':
      return <PlayPage key={`${route.fen ?? ''}|${route.ucis?.join(' ') ?? ''}|${route.openingId ?? ''}|${route.resumeId ?? ''}`} route={route} />;
    case 'games':
      return <GamesPage key={route.tab ?? ''} tab={route.tab} />;
    case 'game':
      return <GameViewPage key={route.id} id={route.id} />;
    case 'masters':
      return <MastersPage key={route.fen} fen={route.fen} />;
    case 'masterGame':
      return <MasterGamePage key={`${route.id}|${route.fen ?? ''}`} id={route.id} fen={route.fen} color={route.color} modelLine={route.modelLine} />;
    case 'libraryGame':
      return <LibraryGamePage key={`${route.id}|${route.fen ?? ''}`} id={route.id} fen={route.fen} />;
    case 'problems':
      return <ProblemsPage />;
    case 'settings':
      return <SettingsPage />;
  }
}
