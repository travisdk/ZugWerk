export type Route =
  | { name: 'home' }
  | { name: 'group'; path: string[] }
  | { name: 'opening'; id: number }
  | { name: 'add'; prefill?: string }
  | { name: 'learn'; id: number; focusNode?: number }
  | { name: 'drill'; ids?: number[] }
  | { name: 'problems' }
  | { name: 'settings' };
