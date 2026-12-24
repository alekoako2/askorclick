import '@fontsource-variable/literata';
import '@fontsource-variable/literata/wght-italic.css';
import './herbarium.css';
import { BridgeProvider, useViews, useWaiting } from 'askorclick/react';
import { type FormEvent, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { app, STATUSES } from '../shared/app.js';
import { navigate, usePlace } from '../shared/router.js';
import { SUGGESTIONS, useChat } from '../shared/useChat.js';
import { canMove, useOrders } from '../shared/useOrders.js';
import { usePlants, wateredWords } from '../shared/usePlants.js';

function Orders() {
  const { listed, status, openOrder, buttons } = useOrders();
  return (
    <>
      <label className="which">
        Show{' '}
        <select
          value={status ?? ''}
          onChange={({ target }) =>
            navigate(target.value ? `#/orders?status=${target.value}` : '#/orders')
          }
        >
          <option value="">every order</option>
          {STATUSES.map((one) => (
            <option key={one} value={one}>
              {one} orders
            </option>
          ))}
        </select>
      </label>
      <table>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">For</th>
            <th scope="col">Plants</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {listed.map(({ id, customer, plants, status: now }) => (
            <tr key={id} data-status={now} data-open={id === openOrder?.id || undefined}>
              <td>
                <button type="button" className="link" onClick={() => buttons.open({ id })}>
                  {id}
                </button>
              </td>
              <td>{customer}</td>
              <td>{plants}</td>
              <td>{now}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {listed.length === 0 ? <p>No orders like that right now.</p> : null}
      {openOrder ? (
        <section className="label" aria-label={`Order ${openOrder.id}`}>
          <h3>Order {openOrder.id}</h3>
          <p>
            {openOrder.plants} for {openOrder.customer}
          </p>
          <p>Due: {openOrder.due}</p>
          <p className="acts">
            {canMove(openOrder.status) ? (
              <>
                <button type="button" onClick={() => buttons.markSent({ id: openOrder.id })}>
                  Mark as sent
                </button>
                <button type="button" onClick={() => buttons.cancel({ id: openOrder.id })}>
                  Cancel order
                </button>
              </>
            ) : null}
            <button type="button" onClick={() => buttons.close()}>
              Close
            </button>
          </p>
        </section>
      ) : null}
    </>
  );
}

function Plants() {
  const { plants, buttons } = usePlants();
  return (
    <dl className="specimens">
      {plants.map(({ name, latin, count, dryDays }) => (
        <div key={name}>
          <dt>
            {name} <i lang="la">{latin}</i>
          </dt>
          <dd>
            {count} plants. {wateredWords(dryDays)}.{' '}
            <button type="button" className="link" onClick={() => buttons.water({ name })}>
              Water
            </button>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Margin() {
  const { messages, send } = useChat();
  const { waiting, approve, decline } = useWaiting();
  const [text, setText] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    send(text);
    setText('');
  }
  return (
    <>
      <div className="notes" aria-live="polite">
        {messages.map(({ key, from, text }) => (
          <p key={key} className={from}>
            {text}
          </p>
        ))}
      </div>
      {waiting.map(({ id, description, input }) => (
        <section key={id} className="stamp" aria-label="Needs your OK">
          <p>
            {description}: {(input as { id: string }).id}
          </p>
          <button type="button" onClick={() => approve(id)}>
            Yes, do it
          </button>
          <button type="button" onClick={() => decline(id)}>
            No
          </button>
        </section>
      ))}
      <form onSubmit={submit}>
        <input
          aria-label="Message"
          placeholder="Write a note"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit">Send</button>
      </form>
      <p className="try">
        Try:{' '}
        {SUGGESTIONS.map((one) => (
          <button key={one} type="button" className="link" onClick={() => send(one)}>
            {one}
          </button>
        ))}
      </p>
    </>
  );
}

function Book() {
  const { regionProps, switchProps, optionProps, showPage } = useViews();
  const { page } = usePlace();
  return (
    <div className="book">
      <nav className="spine" aria-label="Pages">
        <h1>Herbarium</h1>
        <a
          href="#/orders"
          aria-current={page === 'orders' ? 'page' : undefined}
          onClick={() => showPage()}
        >
          Orders
        </a>
        <a
          href="#/plants"
          aria-current={page === 'plants' ? 'page' : undefined}
          onClick={() => showPage()}
        >
          Plants
        </a>
        <div className="views" {...switchProps('View')}>
          <button {...optionProps('chat')}>Chat</button>
          <button {...optionProps('page')}>Page</button>
          <button {...optionProps('split')}>Split</button>
        </div>
      </nav>
      <main className="pair">
        <section className="sheet" aria-labelledby="title" {...regionProps('page')}>
          <h2 id="title">{page === 'plants' ? 'Plants' : 'Orders'}</h2>
          {page === 'plants' ? <Plants /> : <Orders />}
        </section>
        <section className="margin" aria-label="Chat" {...regionProps('chat')}>
          <Margin />
        </section>
      </main>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <BridgeProvider app={app} navigate={navigate} firstView="split" storageKey="herbarium">
        <Book />
      </BridgeProvider>
    </StrictMode>,
  );
}
