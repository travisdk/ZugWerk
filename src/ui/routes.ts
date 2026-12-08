import type { Color } from '../core/types';

export type Route =
  /** `color` filters the opening list to openings that are typically played with that colour. */
  | { name: 'home'; color?: Color }
  | { name: 'repertoire' }
  | { name: 'group'; path: string[] }
  /** `switchColor` opens the "switch side" question straight away (from the colour mark in Learn). */
  | { name: 'opening'; id: number; switchColor?: boolean }
  | { name: 'add'; prefill?: string }
  | { name: 'learn'; id: number; focusNode?: number }
  | { name: 'drill'; ids?: number[] }
  /** Tactics puzzles from an opening: a catalog path with a colour, or one of the user's own openings. */
  | { name: 'tactics'; path?: string[]; color?: Color; openingId?: number }
  /** The guide that builds a repertoire from what is played; path and colour prefill the first step. */
  | { name: 'build'; path?: string[]; color?: Color }
  /** Build on from the end of a line of one of the user's openings (`node` is the end position). */
  | { name: 'extend'; id: number; node: number }
  | { name: 'problems' }
  | { name: 'settings' };
