import { callAll } from './store.js';

/** What went wrong, for code that wants to tell problems apart. */
export type ProblemCode =
  | 'unknown-page'
  | 'bad-name'
  | 'bad-action'
  | 'duplicate-action'
  | 'duplicate-shows'
  | 'bad-schema'
  | 'not-json'
  | 'too-big';

/** A mistake in how the app describes itself. It is for the developer, never for people. */
export type Problem = {
  code: ProblemCode;
  message: string;
  /** The page it is about, or `app` for the actions of no page. */
  page?: string;
  /** The action or the `shows` key it is about. */
  name?: string;
};

declare const process: { env: { NODE_ENV?: string } };

/** Whether this is a development build. A browser with no bundler has no process at all. */
function inDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return false;
  }
}

/**
 * Tells the developer about each problem once, since a page describes itself again on every
 * redraw. The console hears them in development, and `onProblem` always.
 */
export function problemReporter(onProblem: ((problem: Problem) => void) | undefined) {
  const told = new Set<string>();
  return (problem: Problem): void => {
    const key = [problem.code, problem.page, problem.name].join(' ');
    if (told.has(key)) return;
    told.add(key);
    if (inDevelopment()) console.warn(`askorclick: ${problem.message}`);
    if (onProblem) callAll([onProblem], problem);
  };
}

/** Where the core sends a problem. */
export type Report = ReturnType<typeof problemReporter>;
