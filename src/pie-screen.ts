import type { PieFrameMessage, PieHostMessage } from '../pie-game/src/pie/network-state.ts';

/**
 * Hosts the standalone Pie in the Face build in an iframe and relays the
 * authoritative snapshots into it, mirroring how Pizza Party is mounted.
 */
export function createPieScreen(handle: (message: PieFrameMessage) => void) {
  let frame: HTMLIFrameElement | undefined;
  let loaded = false;
  let pending: PieHostMessage[] = [];
  let loading: HTMLElement | undefined;

  function send(message: PieHostMessage) {
    if (!frame) return;
    if (loaded) frame.contentWindow?.postMessage(message, location.origin);
    else pending.push(message);
  }

  function close() {
    frame?.remove();
    loading?.remove();
    frame = undefined;
    loading = undefined;
    loaded = false;
    pending = [];
  }

  function open(you: number, roster: readonly number[], round?: number) {
    close();
    frame = document.createElement('iframe');
    frame.id = 'pie-screen';
    frame.title = 'Pie in the Face match';
    frame.allow = 'autoplay; fullscreen';
    frame.allowFullscreen = true;
    // Visible immediately: the first-run control dialog must be reachable before 'ready'.
    frame.hidden = false;
    const url = new URL('/pie/', location.href);
    url.searchParams.set('you', String(you));
    url.searchParams.set('roster', roster.join(','));
    if (round !== undefined) url.searchParams.set('online', String(round));
    const query = new URLSearchParams(location.search);
    if (query.has('debug')) url.searchParams.set('debug', '1');
    frame.src = url.href;
    loading = document.createElement('div');
    loading.id = 'pie-loading';
    loading.innerHTML = '<p role="status">Opening Pie in the Face…</p><button type="button" class="small">Back</button>';
    loading.querySelector('button')!.addEventListener('click', () => handle({ type: round === undefined ? 'back' : 'room' }));
    document.body.append(loading, frame);
  }

  function focus() {
    if (frame && loaded) frame.focus({ preventScroll: true });
  }

  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin ||
        !event.data || typeof event.data !== 'object') return;
    const message = event.data as PieFrameMessage;
    if (message.type !== 'ready' && message.type !== 'mounted') {
      if (loaded) handle(message);
      return;
    }
    if (!loaded) {
      loaded = true;
      loading?.remove();
      for (const queued of pending) frame.contentWindow?.postMessage(queued, location.origin);
      pending = [];
    }
    if (message.type === 'ready') handle(message);
  });

  return {
    open, close, send, focus,
    get showing() { return frame !== undefined; },
  };
}
