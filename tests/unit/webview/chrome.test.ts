// The frame of the map editor (FR-031, FR-037, FR-039): bar, map area, strip and footer.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { buildChrome, updateFooter, type ChromeElements } from '../../../src/webview/chrome';

const SPANISH: Record<string, string> = {
  'Branch map': 'Mapa de ramas',
  'History and relationships between commits': 'Historial y relaciones entre commits',
  'Search hash': 'Buscar hash',
  Refresh: 'Refrescar',
  'Fit view': 'Ajustar vista',
  'Wheel: zoom · Right click + drag: pan · Click: inspect commit':
    'Rueda: zoom · Click derecho + arrastrar: paneo · Click: inspeccionar commit',
  'No selection': 'Sin selección',
  'Select a commit on the map': 'Seleccioná un commit del mapa',
  'View changes': 'Ver cambios',
  'Loading…': 'Cargando…',
  'Up to date': 'Actualizado',
  'Updating…': 'Actualizando…',
  'No Data': 'Sin datos',
  'Read-only': 'Solo lectura',
  '{0} local branches': '{0} ramas locales',
  '{0} local branch': '{0} rama local',
  '{0} commits': '{0} commits',
  '{0} commit': '{0} commit',
};
const t = (key: string): string => SPANISH[key] ?? key;

let root: HTMLElement;
let chrome: ChromeElements;
let onRefresh: Mock<() => void>;
let onFit: Mock<() => void>;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app') as HTMLElement;
  onRefresh = vi.fn<() => void>();
  onFit = vi.fn<() => void>();
  chrome = buildChrome(root, { t, onRefresh, onFit });
});

const text = (selector: string): string => root.querySelector(selector)?.textContent?.trim() ?? '';

describe('the bar (AC-47)', () => {
  it('has the title, the subtitle, the search field and the two buttons', () => {
    expect(text('h1')).toBe('Mapa de ramas');
    expect(text('.bar-subtitle')).toBe('Historial y relaciones entre commits');
    expect(root.querySelector('input[type="search"]')?.getAttribute('placeholder')).toBe(
      'Buscar hash',
    );
    expect(text('button[data-action="refresh"]')).toBe('Refrescar');
    expect(text('button[data-action="fit"]')).toBe('Ajustar vista');
  });

  it('gives the search field an accessible name', () => {
    expect(root.querySelector('input[type="search"]')?.getAttribute('aria-label')).toBe(
      'Buscar hash',
    );
  });

  it('calls back when the buttons are pressed', () => {
    (root.querySelector('button[data-action="refresh"]') as HTMLButtonElement).click();
    (root.querySelector('button[data-action="fit"]') as HTMLButtonElement).click();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onFit).toHaveBeenCalledTimes(1);
  });
});

describe('the map area (AC-47, AC-53)', () => {
  it('holds the canvas, an overlay for the states and the usage hint', () => {
    const area = root.querySelector('.area');
    expect(area?.querySelector('canvas')).toBe(chrome.canvas);
    expect(area?.querySelector('.overlay')).toBe(chrome.overlay);
    expect(text('.hint')).toBe(
      'Rueda: zoom · Click derecho + arrastrar: paneo · Click: inspeccionar commit',
    );
  });

  it('keeps the canvas out of the accessibility tree (a parallel layer takes its place)', () => {
    expect(chrome.canvas.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('the strip (AC-47)', () => {
  it('shows "no selection" with the button disabled until a commit is selected', () => {
    const strip = root.querySelector('.strip');
    expect(strip?.textContent).toContain('Sin selección');
    expect(strip?.textContent).toContain('Seleccioná un commit del mapa');
    const button = strip?.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Ver cambios');
    expect(button.disabled).toBe(true);
  });
});

describe('the footer (FR-037, AC-51)', () => {
  const footer = (): string => text('footer');

  it('shows the state, the local branches, the commits and "Solo lectura"', () => {
    updateFooter(chrome, { status: 'ready', branches: 3, commits: 13 }, t);
    expect(footer()).toContain('Actualizado');
    expect(footer()).toContain('3 ramas locales');
    expect(footer()).toContain('13 commits');
    expect(footer()).toContain('Solo lectura');
  });

  it('uses the singular for one branch and one commit', () => {
    updateFooter(chrome, { status: 'ready', branches: 1, commits: 1 }, t);
    expect(footer()).toContain('1 rama local');
    expect(footer()).toContain('1 commit');
    expect(footer()).not.toContain('1 ramas');
  });

  it.each([
    ['loading', 'Cargando…'],
    ['updating', 'Actualizando…'],
    ['nodata', 'Sin datos'],
    ['ready', 'Actualizado'],
  ] as const)('shows %s as "%s"', (status, label) => {
    updateFooter(chrome, { status, branches: 2, commits: 5 }, t);
    expect(text('.footer-status')).toBe(label);
  });

  it('shows no counts while there is nothing loaded, but keeps "Solo lectura"', () => {
    updateFooter(chrome, { status: 'loading' }, t);
    expect(footer()).toContain('Cargando…');
    expect(footer()).toContain('Solo lectura');
    expect(footer()).not.toMatch(/\d/);
  });

  it('announces the state to screen readers (CHK037)', () => {
    expect(root.querySelector('footer .footer-status')?.getAttribute('aria-live')).toBe('polite');
  });
});
