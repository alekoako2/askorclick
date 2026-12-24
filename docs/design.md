# The design for phase one

Status: written on 2026-12-24, and built the way it says. Its not on npm yet. If something here looks wrong to you, please open an issue!

## Why

I wanted an app where a person picks the chat, a page, or both side by side, and where the chat knows whats on the page and can do what its buttons do. Adding a feature should be one thing to write, and then both the app and the chat know about it.

**Who its for:** a developer with a web app who has, or is building, an AI chat inside it. Phase one is only the frontend, the backend is yours.

## Goals

1. **Add a feature once.** One object describes an action. The button calls it, and the chat can too.
2. **The chat knows the page.** Each page says what its showing, and the chat gets that as plain JSON.
3. **Three views.** Chat alone, page alone, and both side by side, with the phone case handled.
4. **React now, any framework later.** All the logic is in a core with no React in it, so another framework needs only a thin wrapper.
5. **Any look.** The library ships no styles, no icons and no words.
6. **Any backend, any model.** The library never makes a network request.

## Non goals in phase one

- A chat UI: messages, streaming, history, the text box.
- Calling a model, or a server package in any language.
- Approvals kept on a server, or given later or by someone else.
- Undo.
- Vue, Svelte, Solid and Angular. They come later, on the same core.
- WebMCP. Its a natural addition once browsers settle it, since the actions already have the right shape.
- Dragging to resize the split.

## Anti goals

It has failed if any of these is true, even when it works:

- It needs a server or an account from us.
- Someone has to fight its styles or its words.
- A page or an action goes missing without the developer being told.
- The chat can run something risky without a tap, because a developer forgot a detail that wasnt documented.

## What exists already

| Tool | How close it is | Whats different here |
|---|---|---|
| [Page Agent](https://github.com/alibaba/page-agent) | Frontend only, any site, bring your own model | It reads the page's HTML as text and works the page through it. Here the app says exactly what can be done, so nothing is guessed |
| [Hashbrown](https://github.com/liveloveapp/hashbrown) | Headless, tools run in the browser, any provider | React and Angular, and it covers the model and the chat too |
| [CopilotKit](https://github.com/CopilotKit/CopilotKit) | Pages register context and actions while theyre on screen | Its production setup needs its own server runtime |
| [assistant-ui](https://github.com/assistant-ui/assistant-ui) | Page context and actions, headless parts | Its a chat library first, and the page side comes with it |
| [vue-ai-hooks](https://github.com/hexinmiao96/vue-ai-hooks) | Shares app state with a chat, with no provider | Vue first, and mostly about chat streaming |

I didnt see the three views in any of them. This is from reading their docs and not from using them, so tell me if i got something wrong. **About Page Agent:** for someone who wants an assistant on an existing site today, with no changes to its code, its the better choice. This library is for people willing to declare their actions to get exact ones.

## Approaches

**What comes in the box.** The second one is picked.

1. Only the connection between pages and chat. Smallest, but people build the views themselves.
2. **The connection and the three views.** The part that sets it apart, with their own chat and styling.
3. A ready chat too. The fastest start, and the most to maintain, against tools that already do it well.

**How its built.** The first one is picked.

- **A. A plain TypeScript core with a thin wrapper per framework.** People put the library's props on their own elements. Each framework needs a wrapper.
- B. Web components. No wrappers, but the library owns part of the HTML, which works against "fully customizable" and makes server rendering harder.
- C. The core alone. Least to maintain, but everyone writes the same connecting code.

## How it works

Names can still change before the first release.

### Describe the app once

```ts
// app.ts: plain TypeScript, no React
import { defineApp, page } from 'askorclick';

export const app = defineApp({
  pages: {
    orders: page({
      description: 'Every incoming order, newest first',
      input: z.object({ status: z.enum(['new', 'late']).optional() }),
      url: ({ status }) => (status ? `/orders?status=${status}` : '/orders'),
    }),
  },
});
```

```tsx
// The layout, where React and the router are
<BridgeProvider app={app} navigate={(url) => router.push(url)} firstView="split">
```

`app` only describes. Everything that changes lives in the bridge, which the provider makes, one per provider. That way a router that comes from a hook works, like Next's, and two people's requests on one server never share anything. Without React its `createBridge(app, { navigate })`.

`pages` lists every page the chat may open, so the chat knows about pages that arent on screen. Each one gives a url, so filters live in the url, and Back, a reload and a shared link keep working.

### On a page

```tsx
const { openOrder } = usePage('orders', {
  shows: { status, openOrder: selectedId },
  actions: {
    openOrder: action({
      description: 'Open one order beside the list',
      input: z.object({ id: z.string() }),
      run: ({ id }) => setSelectedId(id),
    }),
    cancelOrder: action({
      description: 'Cancel an order',
      input: z.object({ id: z.string() }),
      confirm: true,
      run: ({ id }) => api.cancelOrder(id),
    }),
  },
});

<button onClick={() => openOrder({ id: order.id })}>Open</button>
```

- **The button and the chat run the same function.** `usePage` gives the actions back for the buttons. A button calls the function directly, right away, and an error reaches the button's code as usual. Its input is typed as what `run` receives, so a default or a conversion in the schema is the button's own job.
- **It lasts as long as the component does.** When the page closes, its actions and what it showed go with it.
- **More than one page can be open,** like a list with one order's page beside it. The chat gets all of them, and all their actions, because theyre all on the screen. Theres no "current" page to guess.
- **Several components can add to one page.** A side panel calls `usePage` with the same id, and the library merges them. The same name twice is a mistake: the first one counts, the developer is told, and the second takes over if the first closes.
- **An action can come and go.** `cancel: canCancel ? action({ ... }) : undefined` is fine, and its button is undefined too when its not there.
- **Actions that belong to no page** go in `useAppActions`, in the layout, like creating an order from anywhere.

### In the chat

```ts
const bridge = useBridge();
const context = bridge.describe();                  // send this with the person's message
const result = await bridge.run({ name, input });   // run what the model picked
```

`describe()` gives plain JSON, with a version number so its shape can change safely:

```json
{
  "version": 1,
  "view": "split",
  "open": [{ "page": "orders", "shows": { "status": "late", "openOrder": "2104" } }],
  "actions": [
    { "name": "orders_openOrder", "description": "Open one order beside the list",
      "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } } },
      "confirm": false },
    { "name": "openPage", "description": "Open a page",
      "inputSchema": { "type": "object", "properties": {
        "page": { "enum": ["orders"] }, "input": { "type": "object" } } },
      "confirm": false }
  ],
  "pages": [{ "id": "orders", "description": "Every incoming order, newest first",
              "inputSchema": { "type": "object", "properties": { "status": { "enum": ["new", "late"] } } } }]
}
```

- **Two actions are built in:** `openPage` and `showView`. Either can be turned off. `openPage` takes a page and its input, and checks the input against that page's own schema.
- **Names fit the models' rules.** Page ids and action names are letters and digits, joined with an underscore, because model tool names dont allow dots or spaces.
- **Schemas come from the developer's own library.** Inputs use [Standard Schema](https://standardschema.dev/) to check values and [Standard JSON Schema](https://standardschema.dev/json-schema) to describe them, which Zod 4.2, ArkType 2.1.28 and Valibot 1.2 (through its own package) support. An action with no input leaves `input` out.

**Calls run one at a time, in order.** So "open Orders, then open 2104" works when a model sends both at once: the second is looked up only when its turn comes.

- **A call is finished** when `run` has settled and its page has redrawn, or after a short wait (100 ms) when nothing changed. So the next call sees what the last one did. A page that reads from a store can redraw before the wait starts, and then a call takes those 100 ms, which only costs time.
- **Every `done` carries a fresh `describe()`,** because any action can bring up new ones.
- **`openPage` is finished** when the page is there, or has redrawn if it was open already with another filter. After 5 seconds it fails and says so.
- **An action has 30 seconds.** `run` gets an abort signal as its second argument, for work it can stop. After that the call fails, saying it may still finish, and the next one starts. All three times can be changed (`pageTimeout`, `actionTimeout` and `redrawTimeout`).
- **An action never calls `bridge.run` itself.** It would wait for its own turn until the time is up. It calls the other function directly.

`run` never throws. It always gives one of these back, as plain JSON the app can pass to the model:

| Status | Meaning |
|---|---|
| `done` | It ran, with whatever `run` returned |
| `waiting` | It needs a tap first (below), with an id |
| `declined` | The person said no |
| `invalid` | The input didnt match, with what was wrong |
| `unknown` | No such action is available now, with the names that are |
| `gone` | Its page closed before it was approved, and nothing ran |
| `failed` | `run` threw or took too long. An error's own words are passed on only if the app threw the library's `ActionError`, so internals dont reach the model by accident |

A result that comes after a tap also has the `id` of what waited, so the app knows which card it was.

What `run` returns goes to the model, so it should return only what the model may see. A value that isnt JSON is left out and reported.

### Asking first

An action with `confirm: true`, or a function of its input that says true, doesnt run when the chat asks for it. If that function throws, it asks.

1. `run` answers `waiting` at once, and the calls behind it go on. It isnt a promise left hanging in the tab.
2. The app draws its own card from `useWaiting()`, which lists whats waiting with its exact, checked input. The card gets a copy, so nothing done to it reaches the action. Ids are never used twice, so an old card from before a reload can not approve something new.
3. The person's tap calls `approve(id)` or `decline(id)`, which gives the final result. Each works once. An approved action joins the same line as other calls, and the app can listen for every final result to tell the model.

**What an approval covers:** that action, with the input that was shown, using the function as it was when the chat asked. So if the person selects another order before tapping, the approval doesnt move to it. If the action has left the page, the answer is `gone`. The docs also say that a confirmed action takes what it acts on as input, so the card can show it.

A button skips all this, because the tap is already the person's yes. Whats waiting is lost on a reload, and the docs say so.

**This protects against a model acting on its own. It isnt security.** The app's server must still check what each person may do, exactly as it does for its buttons.

### The three views

```tsx
const { view, setView, regionProps, switchProps, optionProps } = useViews();

<div {...switchProps('View')}>
  <button {...optionProps('chat')}>Chat</button>
  <button {...optionProps('page')}>Page</button>
  <button {...optionProps('split')}>Split</button>
</div>
<main>
  <section aria-label="Chat" {...regionProps('chat')}><MyChat /></section>
  <section aria-label="Page" {...regionProps('page')}><Outlet /></section>
</main>
```

| View | Page region | Chat region |
|---|---|---|
| Chat | hidden | full |
| Page | full | a strip, or hidden, as the app chooses |
| Split | beside the chat | beside the page |

- **Styling hangs on attributes.** Each region gets `data-view` and `data-shape` (`full`, `side`, `strip` or `hidden`), and the app's CSS does the rest. The only thing the library does to the look is hide a region that isnt showing, with `hidden` and an inline `display: none`, so the app's own CSS cant bring it back by accident.
- **Nothing is unmounted.** Switching views keeps a half written message. It keeps the scroll place too when each region scrolls on its own, which the docs ask for, and not when the whole window scrolls.
- **A page thats mounted but hidden,** in the Chat view, still counts as open, so the chat can go on working with it.
- **Opening a page from the chat** shows it in Page or Split, whichever was used last, and in Split the first time.
- **On a narrow screen theres no Split.** It shows as Page and comes back when the screen is wide again. The app sets the width.
- **The last view is remembered** in `localStorage`, or in anything with the same three methods, or not at all. Two apps on one address need a `storageKey` each.
- **With server rendering** the app passes the first view, from a cookie for example. The server cant know the screen's width, so the docs give the one CSS rule that makes Split look like Page on a phone until the scripts run.
- **Accessibility is included.** The switch is a radio group with arrow keys, and when the region with the focus gets hidden, the focus moves to the one that shows. `switchProps` takes the label of the switch, so nobody forgets it. Both regions go inside one `<main>`, because a hidden `<main>` leaves a screen reader with no main part to go to.

The views work without any actions, and the connection works without the views.

### The React side

| What | Name |
|---|---|
| Make and share the bridge | `<BridgeProvider>` |
| A page, or part of one | `usePage` |
| Actions that belong to no page | `useAppActions` |
| The three views | `useViews` |
| Whats waiting for a tap | `useWaiting` |
| The bridge itself, for `describe` and `run` | `useBridge` |

It supports React 18 and 19, with server rendering. The React side only connects the core to a component's lifecycle, and tells it when the page has redrawn. A rule about how pages, actions or views behave belongs in the core. React's strict mode, which mounts everything twice, must leave nothing behind.

**Keeping the core honest.** With one framework, a core can quietly take React's shape. So the core never imports React, a check in CI fails if it does, and its own tests use every feature from plain TypeScript, the way a Vue wrapper would.

### Telling the developer

Nothing goes missing quietly. In development these reach the console, and `onProblem` always gets them: a page that isnt in `pages`, something that isnt an action, a name used twice or too long, a schema that cant be described, something in `shows` or a result that isnt JSON, and `shows` over 4 KB. One bad action is left out and reported. The rest of the page still reaches the chat.

### What the docs must say about safety

- What the model can see is `shows`, the descriptions and schemas, the list of pages, the view, and what an action returns. The library never reads the HTML, forms or storage.
- Return an id or a short answer from an action, never a whole response from the server.
- Prefer ids to text in `shows`. Text other people wrote can carry instructions to the model.
- Use `confirm` for anything that sends, pays or deletes.
- A page thats still loading says so in `shows`, so the model doesnt take an empty list for an answer.

## What ships

- **One package with two entries:** `askorclick` is the core and `askorclick/react` is the React side. A later framework is another entry, like `askorclick/vue`, so nobody has to move. React is an optional peer dependency.
- TypeScript, ES modules, MIT license.
- **The core has no dependencies** apart from Standard Schema's types, and stays under 6 KB gzipped. The React side stays under 2 KB. A check in CI fails above that.
- **Two small React example apps** with the same `app.ts` and pages that look completely different, which is how we show the UI is really theirs. They use a scripted stand in for the model, so they run with no key and cost nothing.
- **Two pages of docs to start:** a quick start that ends with a working action, and a page on connecting it to a model, with an example for OpenAI's and Anthropic's tool formats.

## How its tested

- The core with unit tests in plain TypeScript, with no React and no browser.
- The React side with component tests, strict mode included.
- The example apps in a real browser: keyboard, focus, phone width and reload.
- Importing both entries on a server, with no `window`.

## Done when

1. Adding a feature to an example touches one file, and both the button and the chat can do it.
2. The two examples share no CSS, and the library has none.
3. Every feature works from plain TypeScript, with React not installed.
4. A developer who hasnt seen it gets an action working from the quick start alone.

## Order

1. The core's connection: pages, `shows`, actions, `describe`, `run`.
2. Asking first.
3. The views.
4. The React side, with the first example.
5. The second example, the docs and the size check.

## Open to change

- One package with an entry per framework, not a package for each.
- React 18 and 19.
- No Undo in phase one, since what the screen does is easy to reverse, and undoing data needs the server.
- Calls run one at a time, and each has a time limit.
- Every page on the screen is open to the chat, with no "current" one.
- An approval runs the function as it was when the chat asked.
- The core knows about `confirm`, so a risky action is safe by declaration and not by each app's own code.
- MIT license.

## Decided while building

The build tool, the test runner, the repository's layout, the exact type signatures, the state mechanism inside the core, and the names in the code.
