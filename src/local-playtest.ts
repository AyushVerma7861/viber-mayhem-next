import './local-playtest.css';

export type LocalPlaytestBuild = {
  title: string;
  url: string;
};

export function createLocalPlaytest(onBack: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'local-playtest';
  dialog.setAttribute('aria-label', 'Standalone local playtest');
  dialog.innerHTML = `
    <header class="local-playtest-bar">
      <button type="button" data-local-playtest-back>← Back to menu</button>
      <strong data-local-playtest-title></strong>
      <span>LOCAL BOT BUILD · NOT ONLINE</span>
    </header>
    <iframe title="Standalone local playtest" allow="fullscreen; autoplay; gamepad" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
  document.body.append(dialog);

  const frame = dialog.querySelector<HTMLIFrameElement>('iframe')!;
  const title = dialog.querySelector<HTMLElement>('[data-local-playtest-title]')!;
  const back = dialog.querySelector<HTMLButtonElement>('[data-local-playtest-back]')!;

  function close(): void {
    if (!dialog.open) return;
    frame.src = 'about:blank';
    dialog.close();
    onBack();
  }

  back.addEventListener('click', close);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  return {
    open(build: LocalPlaytestBuild): void {
      title.textContent = build.title;
      frame.title = build.title + ' standalone local bot build';
      frame.src = build.url;
      dialog.showModal();
      back.focus({ preventScroll: true });
    },
    close,
  };
}
