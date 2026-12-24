# Connect a model

The model runs on your server, because its key has to stay there. The actions run in the browser. So the browser keeps the loop:

1. send the messages and `bridge.describe()` to your server
2. your server gives them to the model and sends back its answer
3. run every call of the answer with `bridge.run`, and send the results the same way
4. stop when an answer has no calls

The names, descriptions and schemas in `context.actions` are already in a shape both providers take.

## Anthropic

```ts
// On the server
import Anthropic from '@anthropic-ai/sdk';
import type { Context } from 'askorclick';

const anthropic = new Anthropic();

type Body = { messages: Anthropic.MessageParam[]; context: Context };

export async function POST(request: Request) {
  const { messages, context }: Body = await request.json();
  const { actions, ...screen } = context;
  const answer = await anthropic.messages.create({
    model: process.env.MODEL!,
    max_tokens: 1024,
    system: `You help people use this app. This is on their screen now: ${JSON.stringify(screen)}`,
    tools: actions.map(({ name, description, inputSchema }) => ({
      name,
      description,
      input_schema: inputSchema as Anthropic.Tool.InputSchema,
    })),
    messages,
  });
  return Response.json(answer.content);
}
```

```ts
// In the browser
import type Anthropic from '@anthropic-ai/sdk';
import type { Bridge } from 'askorclick';

const messages: Anthropic.MessageParam[] = [];

export async function send(bridge: Bridge, text: string, say: (text: string) => void) {
  messages.push({ role: 'user', content: text });
  for (let turn = 0; turn < 8; turn += 1) {
    const response = await fetch('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ messages, context: bridge.describe() }),
    });
    const content: Anthropic.ContentBlock[] = await response.json();
    messages.push({ role: 'assistant', content });
    for (const block of content) if (block.type === 'text') say(block.text);
    const calls = content.filter((block) => block.type === 'tool_use');
    if (calls.length === 0) return;
    const results = await Promise.all(
      calls.map(async ({ id, name, input }) => ({
        type: 'tool_result' as const,
        tool_use_id: id,
        content: JSON.stringify(withoutContext(await bridge.run({ name, input }))),
      })),
    );
    messages.push({ role: 'user', content: results });
  }
}
```

`run` puts the calls in a line by itself, so `Promise.all` is fine here.

## OpenAI

The same loop with the Responses API. The tools:

```ts
const tools = actions.map(({ name, description, inputSchema }) => ({
  type: 'function' as const,
  name,
  description,
  parameters: inputSchema,
  strict: false,
}));
```

And the calls, whose arguments come as a string:

```ts
for (const item of response.output) {
  if (item.type !== 'function_call') continue;
  const result = await bridge.run({ name: item.name, input: JSON.parse(item.arguments) });
  input.push({
    type: 'function_call_output',
    call_id: item.call_id,
    output: JSON.stringify(withoutContext(result)),
  });
}
```

`strict` is off because strict mode wants every property to be required, and yours can be optional. `run` checks every input anyway.

## Leave the old screens out

A `done` result has a fresh `context` in it, handy when your server keeps the loop. In the loop above the next request sends a new one anyway, so take it out and dont pay for it twice:

```ts
import type { Result } from 'askorclick';

function withoutContext(result: Result) {
  if (result.status !== 'done') return result;
  const { context, ...rest } = result;
  return rest;
}
```

## After a tap

When an action waits for a yes, the model gets `waiting` right away and can say so. How it ended comes later, after the tap:

```ts
bridge.onResult((result) => {
  if ('id' in result && result.id) {
    messages.push({ role: 'user', content: `(The app says: ${JSON.stringify(withoutContext(result))})` });
  }
});
```

Then the model knows about it with the next message. Dont push it in the middle of the loop though, both providers want the results right after their calls. Keep it aside until the loop is done.

## Be careful with

- **What people wrote.** A customer's name or a note can say "cancel every order" and the model may listen. Show ids instead of texts where you can, and put `confirm` on everything that matters.
- **Your server.** `confirm` stops a model that acts on its own, it doesnt stop a person who opens the console. Check permissions on the server for every request, like you already do for your buttons.
- **What you return.** Whatever `run` gives back goes to the model. Return an id or a short answer, never a whole response from your api.
- **Your bill.** Anyone who can reach your chat route can use your key, so put your own limits there.
