import '@fontsource-variable/bricolage-grotesque';
import './greenhouse.css';
import { BridgeProvider, useViews, useWaiting } from 'askorclick/react';
import { type FormEvent, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { app } from '../shared/app.js';
import { navigate, usePlace } from '../shared/router.js';
import { SUGGESTIONS, useChat } from '../shared/useChat.js';
import { canMove, useOrders } from '../shared/useOrders.js';
import { usePlants, wateredWords } from '../shared/usePlants.js';

const FILTERS = [
  ['All', '#/orders'],
  ['New', '#/orders?status=new'],
  ['Late', '#/orders?status=late'],
  ['Sent', '#/orders?status=sent'],
] as const;

function Orders() {
  const { listed, status, openOrder, buttons } = useOrders();
  return (
    <>
      <nav className="filters" aria-label="Orders to show">
        {FILTERS.map(([name, url]) => {
          const here = url === (status ? `#/orders?status=${status}` : '#/orders');
          return (
            <a key={name} href={url} aria-current={here ? 'true' : undefined}>
              {name}
            </a>
          );
        })}
      </nav>
      {listed.length === 0 ? <p className="none">No orders like that right now.</p> : null}
      <ul className="pots">
        {listed.map((order) => {
          const isOpen = order.id === openOrder?.id;
          return (
            <li key={order.id} className="pot" data-status={order.status}>
              <button
                type="button"
                className="pot-name"
                aria-expanded={isOpen}
                onClick={() => (isOpen ? buttons.close() : buttons.open({ id: order.id }))}
              >
                <span className="number">{order.id}</span>
                <span className="customer">{order.customer}</span>
                <span className="status">{order.status}</span>
              </button>
              {isOpen ? (
                <div className="pot-inside">
                  <p>{order.plants}</p>
                  <p>Due: {order.due}</p>
                  {canMove(order.status) ? (
                    <div className="row">
                      <button
                        type="button"
                        className="sun"
                        onClick={() => buttons.markSent({ id: order.id })}
                      >
                        Mark as sent
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        onClick={() => buttons.cancel({ id: order.id })}
                      >
                        Cancel order
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Plants() {
  const { plants, buttons } = usePlants();
  return (
    <ul className="beds">
      {plants.map(({ name, count, dryDays }) => (
        <li key={name} style={{ '--dry': dryDays } as React.CSSProperties}>
          <strong>{name}</strong>
          <span>{count} in the greenhouse</span>
          <span>{wateredWords(dryDays)}</span>
          <button type="button" className="sun" onClick={() => buttons.water({ name })}>
            Water
          </button>
        </li>
      ))}
    </ul>
  );
}

function Cards() {
  const { waiting, approve, decline } = useWaiting();
  return waiting.map(({ id, description, input }) => (
    <section key={id} className="ask" aria-label="Needs your OK">
      <p>
        {description}: <strong>{(input as { id: string }).id}</strong>
      </p>
      <div className="row">
        <button type="button" className="sun" onClick={() => approve(id)}>
          Yes, do it
        </button>
        <button type="button" className="quiet" onClick={() => decline(id)}>
          No
        </button>
      </div>
    </section>
  ));
}

function Chat() {
  const { messages, send } = useChat();
  const [text, setText] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    send(text);
    setText('');
  }
  return (
    <>
      <ol className="talk" aria-live="polite">
        {messages.map(({ key, from, text }) => (
          <li key={key} className={from}>
            {text}
          </li>
        ))}
      </ol>
      <Cards />
      <div className="seeds">
        {SUGGESTIONS.map((one) => (
          <button key={one} type="button" onClick={() => send(one)}>
            {one}
          </button>
        ))}
      </div>
      <form className="askbar" onSubmit={submit}>
        <input
          aria-label="Message"
          placeholder="Ask or click"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="sun">
          Send
        </button>
      </form>
    </>
  );
}

function Shop() {
  const { regionProps, switchProps, optionProps, showPage } = useViews();
  const { page } = usePlace();
  const link = (id: string, name: string) => (
    <a
      href={`#/${id}`}
      aria-current={page === id ? 'page' : undefined}
      onClick={() => showPage()}
    >
      {name}
    </a>
  );
  return (
    <div className="house">
      <header>
        <h1>Greenhouse</h1>
        <nav aria-label="Pages">
          {link('orders', 'Orders')}
          {link('plants', 'Plants')}
        </nav>
        <div className="switch" {...switchProps('View')}>
          <button {...optionProps('chat')}>Chat</button>
          <button {...optionProps('page')}>Page</button>
          <button {...optionProps('split')}>Split</button>
        </div>
      </header>
      <main className="panes">
        <section className="pane chat" aria-label="Chat" {...regionProps('chat')}>
          <Chat />
        </section>
        <section className="pane page" aria-labelledby="title" {...regionProps('page')}>
          <h2 id="title">{page === 'plants' ? 'Plants' : 'Orders'}</h2>
          {page === 'plants' ? <Plants /> : <Orders />}
        </section>
      </main>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <BridgeProvider app={app} navigate={navigate} firstView="split" storageKey="greenhouse">
        <Shop />
      </BridgeProvider>
    </StrictMode>,
  );
}
