// Auto-reconnecting WebSocket. Resyncs full state on every (re)connect.
// connect({ role, token, onMessage, onStatus }) -> { send(msg), act(action) -> Promise, ui(patch), close() }
export function connect({ role, token = '', onMessage = () => {}, onStatus = () => {} }) {
  let ws = null, closed = false, seq = 0, timer = null;
  const pending = new Map();
  const queue = [];

  function open() {
    if (closed) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    try { ws = new WebSocket(url); } catch { return retry(); }
    ws.onopen = () => {
      onStatus('open');
      ws.send(JSON.stringify({ t: 'hello', role, token }));
      while (queue.length) ws.send(queue.shift());
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === 'ack' && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        msg.ok ? p.resolve(msg) : p.reject(new Error(msg.error || 'That didn\u2019t work.'));
      }
      try { onMessage(msg); } catch (e) { console.error('[net] handler error', e); }
    };
    ws.onclose = () => {
      onStatus('closed');
      for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(new Error('Lost connection. Try again.')); pending.delete(id); }
      retry();
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }
  function retry() { if (!closed) { clearTimeout(timer); timer = setTimeout(open, 1000); } }

  function raw(obj) {
    const s = JSON.stringify(obj);
    if (ws && ws.readyState === 1) ws.send(s);
    else if (queue.length < 20) queue.push(s);
  }
  function request(obj) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('The TV didn\u2019t answer. Try again.')); }, 8000);
      pending.set(id, { resolve, reject, timer });
      if (!ws || ws.readyState !== 1) { clearTimeout(timer); pending.delete(id); return reject(new Error('Not connected yet. Try again in a second.')); }
      raw({ ...obj, id });
    });
  }

  // keep idle phones/laptops from silently dropping
  const ping = setInterval(() => { if (ws?.readyState === 1) ws.send('{"t":"ping"}'); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (!ws || ws.readyState > 1)) { clearTimeout(timer); open(); } });
  open();
  return {
    send: raw,
    act: action => request({ t: 'act', action }),
    ui: patch => request({ t: 'ui', patch }),
    map: (m, from) => request({ t: 'map', map: m, from }),
    close() { closed = true; clearInterval(ping); ws?.close(); },
  };
}
