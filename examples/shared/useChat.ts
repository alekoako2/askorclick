import type { Result } from 'askorclick';
import { useBridge } from 'askorclick/react';
import { useEffect, useRef, useState } from 'react';
import { askModel } from './model.js';

/** One line of the chat. */
export type Message = { key: number; from: 'person' | 'assistant'; text: string };

/** The most calls in a row for one message, so nothing goes on forever. */
const MOST_CALLS = 4;

/** Sentences the scripted model knows. */
export const SUGGESTIONS = ['Show late orders', 'Cancel order 2104', 'Water the olive trees'];

const HELLO: Message = {
  key: 0,
  from: 'assistant',
  text: 'Hi! Ask me for anything the buttons do.',
};

/** What to say once a tap decided a card. */
function afterTheTap(result: Result): string | null {
  if (!('id' in result && result.id)) return null;
  if (result.status === 'done') return 'Done, that order is cancelled.';
  if (result.status === 'declined') return 'OK, I left it as it is.';
  if (result.status === 'gone') return 'The page of that card closed, so nothing happened.';
  return result.status === 'failed' ? result.message : null;
}

/** The chat of the examples: a list of messages, and the loop between the model and the bridge. */
export function useChat() {
  const bridge = useBridge();
  const [messages, setMessages] = useState<Message[]>([HELLO]);
  const keys = useRef(0);

  function add(from: Message['from'], text: string): void {
    keys.current += 1;
    const message = { key: keys.current, from, text };
    setMessages((before) => [...before, message]);
  }

  useEffect(() =>
    bridge.onResult((result) => {
      const text = afterTheTap(result);
      if (text) add('assistant', text);
    }),
  );

  async function send(text: string): Promise<void> {
    if (!text.trim()) return;
    add('person', text);
    let last: Result | undefined;
    for (let count = 0; count < MOST_CALLS; count += 1) {
      const { say, calls } = askModel(text, bridge.describe(), last);
      if (say) add('assistant', say);
      const [call] = calls;
      if (!call) return;
      last = await bridge.run(call);
    }
  }

  return { messages, send };
}
