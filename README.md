# askorclick

Anything you can click in your app, you can ask the chat for, and the same function runs.

```tsx
const { cancel } = usePage('orders', {
  shows: { status, openOrder: id },
  actions: {
    cancel: action({
      description: 'Cancel an order',
      input: z.object({ id: z.string() }),
      confirm: true,
      run: ({ id }) => api.cancelOrder(id),
    }),
  },
});

<button onClick={() => cancel({ id })}>Cancel order</button>
```

Thats a whole feature. The button calls it right away. The chat can ask for it too, and because of `confirm` it has to wait for a tap first.

> **Its not on npm yet.** The code works and its tested, but names can still change before the first release. You can try the examples below!

## Why

I wanted an app where the chat sits next to the pages, really knows whats on the screen, and can do what the buttons do. Most of what i found wanted its own server, or came with a whole chat UI, or read the page and clicked around by guessing...

So this is a small frontend library that only does the connecting part. Your chat, your design, your backend, your model.

## What you get

- **The chat knows the page.** `bridge.describe()` gives everything on the screen as plain JSON, to send with the message.
- **The chat can do things.** `bridge.run(call)` runs what the model picked, one call at a time, and it never throws. It can open a page that isnt on the screen and then use whats on it.
- **It asks first when it should.** Draw your own card from `useWaiting()`.
- **Three views:** the chat alone, the page alone, or both side by side. Phones, the keyboard, the focus and the last view are taken care of.
- **No look at all.** No CSS, no icons, no words for people. You put the props on your own elements.

The core is about 4.5 KB gzipped and the React side about 1.3 KB. Inputs work with Zod, ArkType and Valibot.

## See it

The same shop, the same actions, and no shared CSS:

| Greenhouse | Herbarium |
|---|---|
| ![A green app with the chat on the left. The chat asks to cancel an order and waits for a yes.](docs/images/greenhouse.png) | ![A lilac app in a book font with the chat on the right, asking the same thing.](docs/images/herbarium.png) |

```bash
git clone https://github.com/alekoako2/askorclick.git
cd askorclick
pnpm install
pnpm examples
```

A small script plays the model in them, so you need no key and it costs nothing. Try "Cancel order 2104", from the plants page too.

## Docs

- [Quick start](docs/quick-start.md): from nothing to an action that works from both sides.
- [Connect a model](docs/connect-a-model.md): the loop, with OpenAI's and Anthropic's formats.
- [The design](docs/design.md): how it behaves and why, and what else is out there.

## What it leaves to you

The chat UI, calling the model, and the server. It makes no network requests, and your server still has to check what each person is allowed to do, the same way it does for your buttons.

## Where its going

React 18 and 19 for now. The core has no React in it, so other frameworks can come later.

Did you try to build something like this already? Open an issue and tell me what hurt, i would really appreciate it! 🙏

## License

[MIT](LICENSE)
