import { useState } from 'react';
import { moveGroups, undecidedGroups } from '../core/repertoireRoles';
import type { MoveGroup } from '../core/repertoireRoles';
import type { OpeningTree } from '../core/types';
import { applyRoles } from '../data/builtRepertoire';
import { useApp } from './app';

/**
 * Positions where the user has more than one move: which one is the main move, and which of the others are trained.
 * Undecided positions are asked about first; decided ones stay listed so the choice can be changed.
 */
export function MoveRoles({ id, color, tree }: { id: number; color: 'white' | 'black'; tree: OpeningTree }) {
  const { t, bump } = useApp();
  const groups = moveGroups(tree);
  if (groups.length === 0) return null;
  const undecided = new Set(undecidedGroups(tree).map((g) => g.key));
  const ordered = [...groups].sort((a, b) => Number(undecided.has(b.key)) - Number(undecided.has(a.key)));
  return (
    <section data-testid="move-roles">
      <h3>{undecided.size > 0 ? t('rolesAsk') : t('rolesList')}</h3>
      {ordered.map((g) => (
        <RoleGroup key={g.key} id={id} color={color} group={g} asked={undecided.has(g.key)} onSaved={bump} />
      ))}
    </section>
  );
}

function RoleGroup({ id, color, group, asked, onSaved }: { id: number; color: 'white' | 'black'; group: MoveGroup; asked: boolean; onSaved: () => void }) {
  const { repos, t } = useApp();
  const [main, setMain] = useState(() => group.nodes.find((n) => n.main !== false)?.id ?? group.nodes[0]!.id);
  const [train, setTrain] = useState<Record<number, boolean>>(() => Object.fromEntries(group.nodes.map((n) => [n.id, n.trained !== false])));
  const [saving, setSaving] = useState(false);
  const colorWord = t(color === 'white' ? 'whiteLc' : 'blackLc');
  const sans = group.nodes.map((n) => n.san);
  const last = sans.pop() ?? '';
  const moves = sans.length > 0 ? `${sans.join(', ')} ${t('and')} ${last}` : last;
  const save = async () => {
    setSaving(true);
    await applyRoles(
      repos,
      id,
      group.nodes.map((n) => ({ idx: n.id, main: n.id === main, trained: n.id === main ? true : train[n.id] !== false })),
      Date.now(),
    );
    setSaving(false);
    onSaved();
  };
  return (
    <div className={`role-group ${asked ? 'asked' : ''}`} data-testid="role-group" data-asked={asked ? 'true' : 'false'}>
      <p className="role-question">{t('rolesQuestion', { n: group.nodes.length, color: colorWord, moves })}</p>
      <fieldset>
        <legend className="muted small">{t('rolesMain')}</legend>
        {group.nodes.map((n) => (
          <div key={n.id} className="role-row">
            <label>
              <input type="radio" name={`main-${id}-${group.key}`} checked={main === n.id} onChange={() => setMain(n.id)} data-testid="role-main" />{' '}
              <strong>{n.san}</strong>
            </label>
            {main !== n.id && (
              <div className="role-train" role="radiogroup" aria-label={n.san}>
                <label>
                  <input type="radio" name={`train-${id}-${n.id}`} checked={train[n.id] !== false} onChange={() => setTrain({ ...train, [n.id]: true })} />{' '}
                  {t('rolesTrain')}
                </label>
                <label>
                  <input type="radio" name={`train-${id}-${n.id}`} checked={train[n.id] === false} onChange={() => setTrain({ ...train, [n.id]: false })} />{' '}
                  {t('rolesAcceptOnly')}
                </label>
              </div>
            )}
          </div>
        ))}
      </fieldset>
      <button className="btn primary" onClick={() => void save()} disabled={saving} data-testid="role-save">
        {t('rolesSave')}
      </button>
    </div>
  );
}
