# askorclick

Anything you can click in your app, you can ask the chat for, and the same function runs.

> **Nothing to install yet!** For now theres only the [design](docs/design.md). The code comes next, React first.

## Why

I wanted an app where the chat sits next to the pages, really knows whats on the screen, and can do what the buttons do. Most of what i found wanted its own server, or came with a whole chat UI, or read the page and clicked around by guessing...

So this is a small frontend library that only does the connecting part. Your chat, your design, your backend, your model.

## How it will look

```tsx
const { cancelOrder } = usePage('orders', {
  shows: { status, selected: id },
  actions: {
    cancelOrder: action({
      description: 'Cancel an order',
      input: z.object({ id: z.string() }),
      confirm: true,
      run: ({ id }) => api.cancelOrder(id),
    }),
  },
});

<button onClick={() => cancelOrder({ id })}>Cancel</button>
```

Thats the whole feature. The button calls it, the chat can call it too, and because of `confirm` the chat has to wait for a tap first. Names can still change.

## What you get

- Every page tells the chat what its showing, as plain JSON.
- One object per action, for both the button and the chat.
- Three views: the chat alone, the page alone, or both side by side (phones included).
- No styles, no icons and no words from us, so it looks like your app.

## What it leaves to you

The chat UI, calling the model, and the server. It never makes a network request on its own, and your server still has to check what each person is allowed to do.

## Where its going

React is first. The core has no React in it, so other frameworks can come later.

Did you try to build something like this already? Open an issue and tell me what hurt, i would really appreciate it! 🙏

## License

[MIT](LICENSE)
