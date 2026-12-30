import { useRef, useState } from 'react';
import { ArrowLeft, History, MessageSquare, Search, SquarePen, Trash2, X } from 'lucide-react';
import { useClinic } from '../api';

export type Recent = { id: string; title: string; updated: string };
export function ChatHistory({
  items,
  active,
  busy,
  onOpen,
  onDelete,
  failed,
}: {
  items: Recent[];
  active: string;
  busy: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  failed: boolean;
}) {
  const { me, go } = useClinic();
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState('');
  const rows = items.filter((r) => r.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  function open(id: string) {
    dialog.current?.close();
    setFilter('');
    onOpen(id);
  }
  const contents = (
    <>
      <div className="side-title">
        <button onClick={() => go('home')}>
          <ArrowLeft />
          Back to {me.role === 'patient' ? 'home' : 'workspace'}
        </button>
        <button className="close-history" aria-label="Close history" onClick={() => dialog.current?.close()}>
          <X />
        </button>
      </div>
      <button className="new-thread" disabled={busy} onClick={() => open('new')}>
        <SquarePen />
        New chat
      </button>
      <label className="thread-filter">
        <Search />
        <input
          type="search"
          aria-label="Search chats"
          placeholder="Search chats"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <h2>Recent chats</h2>
      <div className="thread-list">
        {failed ? (
          <p role="alert">Could not load chats.</p>
        ) : !rows.length ? (
          <p>{filter ? 'No matching titles.' : 'Your conversations will appear here.'}</p>
        ) : (
          rows.map((row) => (
            <div className="thread-row" key={row.id} data-active={active === row.id}>
              <button className="thread-open" disabled={busy} onClick={() => open(row.id)} title={row.title}>
                <MessageSquare />
                <span>
                  {row.title}
                  <small>
                    {new Date(row.updated).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                      timeZone: 'Asia/Kolkata',
                    })}{' '}
                    IST
                  </small>
                </span>
              </button>
              <button
                disabled={busy}
                aria-label={'Delete ' + row.title}
                onClick={() => {
                  if (window.confirm('Delete this conversation and its saved replies?')) onDelete(row.id);
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))
        )}
      </div>
      <small className="history-note">
        {me.demo
          ? 'Private to this demo login. Chats expire within 12 hours of the last message.'
          : 'Chats expire after seven days of inactivity.'}
      </small>
    </>
  );
  return (
    <>
      <aside className="chat-side">{contents}</aside>
      <button
        className="history-trigger"
        aria-label="Chat history"
        onClick={() => dialog.current?.showModal()}
      >
        <History />
      </button>
      <dialog className="chat-drawer" ref={dialog} aria-label="Chat history">
        <div className="chat-side">{contents}</div>
      </dialog>
    </>
  );
}
