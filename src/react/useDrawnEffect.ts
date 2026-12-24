import { useEffect, useLayoutEffect } from 'react';

/** A layout effect in the browser, and nothing on a server, which would warn about it. */
export const useDrawnEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;
