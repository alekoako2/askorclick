'use client';

import {
  type CSSProperties,
  type KeyboardEvent,
  type RefCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import type { Region, Shape, View } from '../core/views.js';
import { useBridge } from './BridgeProvider.js';

/** Goes on a region's element. The app's CSS reads the data attributes. */
export type RegionProps = {
  ref: RefCallback<HTMLElement>;
  tabIndex: -1;
  hidden: boolean;
  style: CSSProperties | undefined;
  'data-view': View;
  'data-shape': Shape;
};

/** Goes on the element around the switch's options. */
export type SwitchProps = {
  role: 'radiogroup';
  'aria-label': string;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};

/** Goes on the button of one view. */
export type OptionProps = {
  role: 'radio';
  type: 'button';
  'aria-checked': boolean;
  tabIndex: 0 | -1;
  hidden: boolean;
  style: CSSProperties | undefined;
  onClick: () => void;
};

/** The view on the screen, and the props that make the app's own elements follow it. */
export type ViewsControls = {
  view: View;
  /** Whether the screen is too narrow for Split. */
  narrow: boolean;
  setView: (view: View) => void;
  /** Brings the page in sight from the chat alone, for a menu that opens a page. */
  showPage: () => void;
  regionProps: (region: Region) => RegionProps;
  /** The label is what a screen reader calls the switch, in the person's language. */
  switchProps: (label: string) => SwitchProps;
  optionProps: (view: View) => OptionProps;
};

/** The keys that move through a radio group, and which way. */
const STEPS: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** Hides an element even where the app's CSS sets its display. */
const HIDDEN: CSSProperties = { display: 'none' };

/** A layout effect in the browser, and nothing on a server, which would warn about it. */
const useDrawnEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** Moves to the next option with the arrow keys and picks it, as a radio group does. */
function moveThroughOptions(event: KeyboardEvent<HTMLElement>): void {
  const step = STEPS[event.key];
  if (!step) return;
  const options = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'),
  ].filter((option) => !option.hidden);
  const at = options.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  const next = options[(at + step + options.length) % options.length];
  next?.focus();
  next?.click();
}

/** The three views, as props for the app's own elements. */
export function useViews(): ViewsControls {
  const { views } = useBridge();
  const state = useSyncExternalStore(views.subscribe, views.get, () => views.first);
  useDrawnEffect(() => views.drawn(), [views, state]);
  const refs = useMemo(() => {
    const follow = (region: Region): RefCallback<HTMLElement> => {
      let detach = () => {};
      return (element) => {
        detach();
        detach = element ? views.attach(region, element) : () => {};
      };
    };
    return { chat: follow('chat'), page: follow('page') };
  }, [views]);
  return {
    view: state.view,
    narrow: state.narrow,
    setView: views.setView,
    showPage: views.showPage,
    regionProps: (region) => {
      const { view, shape, hidden } = views.region(region, state);
      return {
        ref: refs[region],
        tabIndex: -1,
        hidden,
        style: hidden ? HIDDEN : undefined,
        'data-view': view,
        'data-shape': shape,
      };
    },
    switchProps: (label) => ({
      role: 'radiogroup',
      'aria-label': label,
      onKeyDown: moveThroughOptions,
    }),
    optionProps: (view) => {
      const hidden = view === 'split' && state.narrow;
      return {
        role: 'radio',
        type: 'button',
        'aria-checked': view === state.view,
        tabIndex: view === state.view ? 0 : -1,
        hidden,
        style: hidden ? HIDDEN : undefined,
        onClick: () => views.setView(view),
      };
    },
  };
}
