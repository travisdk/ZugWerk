import type { LoginProblem } from '../core/auth';
import type { Key } from '../i18n';

export const PROBLEM_TEXT: Record<LoginProblem, Key> = {
  timeout: 'loginTimeout',
  denied: 'loginDenied',
  failed: 'loginFailed',
  unsupported: 'loginUnsupported',
  invalidToken: 'tokenInvalid',
};
