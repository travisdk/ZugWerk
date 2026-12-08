import type { MoveSource } from '../core/types';
import type { Key } from '../i18n';

/** Moves of imported openings and the moves leading into a built one say nothing about their source. */
export const SOURCE_KEY: Partial<Record<MoveSource, Key>> = {
  study: 'sourceStudy',
  masters: 'sourceMasters',
  lichess: 'sourceLichess',
  user: 'sourceUser',
  engine: 'sourceEngine',
};
