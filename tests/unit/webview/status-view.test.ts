// The states of the map before there is a map to draw: loading, ready and "No Data" with reason.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { REASON_TEXT_KEYS } from '../../../src/shared/nodata-text';
import { renderStatusView, type StatusViewModel } from '../../../src/webview/status-view';

const SPANISH: Record<string, string> = {
  'Loading…': 'Cargando…',
  'Up to date': 'Actualizado',
  'Updating…': 'Actualizando…',
  'No Data': 'Sin datos',
  'Open Git settings': 'Abrir ajustes de Git',
  [REASON_TEXT_KEYS.empty]: 'Este repositorio todavía no tiene commits.',
  [REASON_TEXT_KEYS.gitTooOld]:
    'Se requiere Git {0} o posterior, pero está instalada la versión {1}.',
  [REASON_TEXT_KEYS.gitNotFound]: 'No se encontró Git.',
};

const t = (key: string): string => SPANISH[key] ?? key;
const model = (patch: Partial<StatusViewModel>): StatusViewModel => ({
  status: 'loading',
  repoName: 'repo',
  repoPath: 'C:\\Repos\\repo',
  ...patch,
});

let root: HTMLElement;
let openGitSettings: Mock<() => void>;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app') as HTMLElement;
  openGitSettings = vi.fn<() => void>();
});

function render(patch: Partial<StatusViewModel>): void {
  renderStatusView(root, model(patch), { t, openGitSettings });
}

describe('renderStatusView', () => {
  it('shows "Cargando…" while loading', () => {
    render({ status: 'loading' });
    expect(root.querySelector('h1')?.textContent).toBe('Cargando…');
    expect(root.querySelector('button')).toBeNull();
  });

  it('shows the repository and "Actualizado" when ready', () => {
    render({ status: 'ready' });
    expect(root.querySelector('h1')?.textContent).toBe('repo');
    expect(root.querySelector('p')?.textContent).toBe('Actualizado');
  });

  it('shows "Actualizando…" while updating', () => {
    render({ status: 'updating' });
    expect(root.querySelector('h1')?.textContent).toBe('Actualizando…');
  });

  it('shows "Sin datos" with the reason (AC-07, AC-08)', () => {
    render({ status: 'nodata', reason: 'empty' });
    expect(root.querySelector('h1')?.textContent).toBe('Sin datos');
    expect(root.querySelector('p')?.textContent).toBe('Este repositorio todavía no tiene commits.');
    expect(root.querySelector('button')).toBeNull();
  });

  it('offers the git setting when git is not found (AC-09)', () => {
    render({ status: 'nodata', reason: 'gitNotFound' });
    const button = root.querySelector('button');
    expect(button?.textContent).toBe('Abrir ajustes de Git');
    button?.click();
    expect(openGitSettings).toHaveBeenCalledTimes(1);
  });

  it('shows the required and the installed versions of an old git and offers the setting (AC-71)', () => {
    render({
      status: 'nodata',
      reason: 'gitTooOld',
      detail: { required: '2.30', installed: '2.20.1' },
    });
    expect(root.querySelector('p')?.textContent).toBe(
      'Se requiere Git 2.30 o posterior, pero está instalada la versión 2.20.1.',
    );
    expect(root.querySelector('button')).not.toBeNull();
  });

  it('falls back to the English text when a translation is missing', () => {
    renderStatusView(root, model({ status: 'nodata', reason: 'missing' }), {
      t: (key) => key,
      openGitSettings: () => undefined,
    });
    expect(root.querySelector('h1')?.textContent).toBe('No Data');
    expect(root.querySelector('p')?.textContent).toBe(REASON_TEXT_KEYS.missing);
  });

  it('shows the full path of the repository on hover', () => {
    render({ status: 'ready' });
    expect(root.querySelector('main')?.getAttribute('title')).toBe('C:\\Repos\\repo');
  });

  it('is announced politely to screen readers and replaces the previous state', () => {
    render({ status: 'loading' });
    render({ status: 'nodata', reason: 'empty' });
    expect(root.querySelectorAll('main')).toHaveLength(1);
    const main = root.querySelector('main');
    expect(main?.getAttribute('role')).toBe('status');
    expect(main?.getAttribute('aria-live')).toBe('polite');
  });

  it('never interprets the repository name or the reason as HTML', () => {
    render({ status: 'ready', repoName: '<img src=x onerror=alert(1)>' });
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
