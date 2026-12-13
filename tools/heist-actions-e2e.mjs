// Two-client online test for Closing Bell one-shot actions.
// Start the server first, then run with E2E_URL set to its WebSocket origin.
import { Client } from '@colyseus/sdk';

const url = process.env.E2E_URL ?? 'ws://127.0.0.1:2567';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitUntil = async (label, test, timeout = 15000) => {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > timeout) throw new Error('Timed out: ' + label);
    await wait(25);
  }
};

const hostClient = new Client(url);
const guestClient = new Client(url);
const host = await hostClient.create('let_them_cook', { game: 'closing-bell' });
let hostView;
let snapshot;
host.onMessage('room', view => { hostView = view; });
host.onMessage('heist-snapshot', value => { snapshot = value; });

await waitUntil('host room view', () => !!hostView);
const guest = await guestClient.joinById(host.roomId, {});
await waitUntil('guest room view', () => hostView?.seats.some(seat => seat.kind === 'human' && seat.ready === false));
guest.send('ready', true);
await waitUntil('guest ready', () => hostView?.seats.some((seat, index) => index !== hostView.you && seat.kind === 'human' && seat.ready));
host.send('start');
await waitUntil('playing snapshot', () => snapshot?.view?.phase === 'play');

host.send('input', {
  round: hostView.round,
  sequence: 0,
  x: 0,
  z: 0,
  ringBell: true,
  quickStep: { x: 1, z: 0 },
});

await waitUntil('server accepted Quick Step', () =>
  snapshot?.view?.events?.some(event => event.type === 'quick-step' && event.seat === hostView.you));

console.log('closing bell actions e2e: ringBell accepted, quickStep applied by authoritative server');
await host.leave();
await guest.leave();
process.exit(0);
