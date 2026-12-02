// The states of the map before there is a map to draw (and the ones that replace it):
// loading, ready, updating and "No Data" with its reason. Built with the DOM API only, so
// nothing from the repository is ever interpreted as HTML.
import type { StatusName } from '../shared/protocol';
import {
  REASONS_WITH_GIT_SETTINGS,
  REASON_TEXT_KEYS,
  fillPlaceholders,
} from '../shared/nodata-text';
import type { NoDataReason } from '../shared/types';

export interface StatusViewModel {
  status: StatusName;
  reason?: NoDataReason;
  detail?: { required?: string; installed?: string };
  repoName: string;
  repoPath: string;
}

export interface StatusViewDeps {
  /** Translation of an English text; returns the text itself when there is none. */
  t(key: string): string;
  openGitSettings(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderStatusView(
  root: HTMLElement,
  model: StatusViewModel,
  deps: StatusViewDeps,
): void {
  const { t } = deps;
  const main = element('main', `state state-${model.status}`);
  main.setAttribute('role', 'status');
  main.setAttribute('aria-live', 'polite');
  main.title = model.repoPath;

  switch (model.status) {
    case 'loading':
      main.append(element('h1', 'state-title', t('Loading…')));
      break;
    case 'updating':
      main.append(element('h1', 'state-title', t('Updating…')));
      break;
    case 'ready':
      main.append(element('h1', 'state-title', model.repoName));
      main.append(element('p', 'state-detail', t('Up to date')));
      break;
    case 'nodata': {
      main.append(element('h1', 'state-title', t('No Data')));
      if (model.reason) {
        const text = fillPlaceholders(t(REASON_TEXT_KEYS[model.reason]), [
          model.detail?.required ?? '',
          model.detail?.installed ?? '',
        ]);
        main.append(element('p', 'state-detail', text));
        if (REASONS_WITH_GIT_SETTINGS.includes(model.reason)) {
          const button = element('button', 'state-action', t('Open Git settings'));
          button.type = 'button';
          button.addEventListener('click', () => deps.openGitSettings());
          main.append(button);
        }
      }
      break;
    }
  }

  root.replaceChildren(main);
}
