export const VIBERS = [
  { name: 'Viber 10', id: 'viber-10', color: '#73d6b6' },
  { name: 'Viber 84', id: 'viber-84', color: '#f4c87e' },
  { name: 'Viber 31', id: 'viber-31', color: '#ff845f' },
  { name: 'Agent 123', id: 'agent-123', color: '#c5b0ff' },
] as const;

export type Viber = typeof VIBERS[number];

