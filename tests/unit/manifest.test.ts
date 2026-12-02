// Static checks of package.json (contracts/vscode-contributions.md, AC-01, AC-02).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');

function readJson(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, name), 'utf8')) as Record<string, unknown>;
}

const manifest = readJson('package.json') as {
  engines: { vscode: string };
  extensionKind: string[];
  dependencies?: unknown;
  extensionDependencies?: unknown;
  enabledApiProposals?: unknown;
  activationEvents: string[];
  categories?: string[];
  capabilities?: {
    untrustedWorkspaces?: { supported?: unknown };
    virtualWorkspaces?: { supported?: unknown };
  };
  contributes: {
    viewsContainers: { activitybar: Array<{ id: string; title: string; icon: string }> };
    views: Record<string, Array<{ id: string; name: string; type?: string }>>;
    viewsWelcome: Array<{ view: string; contents: string; when?: string }>;
    commands: Array<{ command: string; title: string; category?: string }>;
    menus: Record<string, Array<{ command: string; when?: string }>>;
    configuration: {
      properties: Record<string, { type: string; default: unknown; scope?: string }>;
    };
    keybindings?: Array<{ command: string }>;
    authentication?: unknown;
    authenticationProviders?: unknown;
  };
};

const en = readJson('package.nls.json') as Record<string, string>;
const es = readJson('package.nls.es.json') as Record<string, string>;

function resolve(text: string, bundle: Record<string, string>): string {
  const match = /^%(.+)%$/.exec(text);
  if (!match) return text;
  const value = bundle[match[1] as string];
  if (value === undefined) throw new Error(`missing nls key: ${match[1]}`);
  return value;
}

describe('manifest basics', () => {
  it('targets VS Code 1.90 as a workspace extension without runtime dependencies', () => {
    expect(manifest.engines.vscode).toBe('^1.90.0');
    expect(manifest.extensionKind).toEqual(['workspace']);
    expect(manifest.dependencies).toBeUndefined();
    expect(manifest.extensionDependencies).toBeUndefined();
    expect(manifest.enabledApiProposals).toBeUndefined();
  });

  it('activates lazily on its view and its panel type', () => {
    expect(manifest.activationEvents).toContain('onView:gitmap.repositories');
    expect(manifest.activationEvents).toContain('onWebviewPanel:gitmap.map');
    expect(manifest.activationEvents).not.toContain('*');
  });

  it('declares no authentication nor sign-up of any kind (AC-01)', () => {
    expect(manifest.contributes.authentication).toBeUndefined();
    expect(manifest.contributes.authenticationProviders).toBeUndefined();
    const text = JSON.stringify([manifest, en, es]).toLowerCase();
    for (const word of ['sign in', 'sign up', 'log in', 'login', 'iniciar sesión', 'registr']) {
      expect(text, word).not.toContain(word);
    }
  });
});

describe('activity bar container and Repositories view', () => {
  it('adds the "GitMap" container with the "Repositories" tree view', () => {
    const container = manifest.contributes.viewsContainers.activitybar.find(
      (c) => c.id === 'gitmap',
    );
    expect(container).toBeDefined();
    expect(resolve(container?.title ?? '', en)).toBe('GitMap');
    const view = manifest.contributes.views.gitmap?.find((v) => v.id === 'gitmap.repositories');
    expect(view).toBeDefined();
    expect(resolve(view?.name ?? '', en)).toBe('Repositories');
    expect(resolve(view?.name ?? '', es)).toBe('Repositorios');
  });

  it('shows the empty state with the exact texts and the "Open Folder" button (AC-02)', () => {
    const welcome = manifest.contributes.viewsWelcome.filter(
      (w) => w.view === 'gitmap.repositories',
    );
    expect(welcome).toHaveLength(1);
    const contents = welcome[0]?.contents ?? '';
    const spanish = resolve(contents, es);
    expect(spanish).toContain('Tu historial, en perspectiva.');
    expect(spanish).toContain('Abrí un repositorio Git local para empezar.');
    expect(spanish).toContain('[Abrir carpeta](command:gitmap.openFolder)');
    const english = resolve(contents, en);
    expect(english).toContain('Your history, in perspective.');
    expect(english).toContain('Open a local Git repository to get started.');
    expect(english).toContain('[Open Folder](command:gitmap.openFolder)');
  });

  it('keeps "Open Folder" in the title bar of the view (FR-002)', () => {
    const entries = manifest.contributes.menus['view/title'] ?? [];
    const entry = entries.find((e) => e.command === 'gitmap.openFolder');
    expect(entry?.when).toContain('view == gitmap.repositories');
  });
});

describe('Open Folder command and settings', () => {
  it('exists, is prefixed with "GitMap" in both languages and has no default key binding (FR-003)', () => {
    const command = manifest.contributes.commands.find((c) => c.command === 'gitmap.openFolder');
    expect(command).toBeDefined();
    expect(resolve(command?.category ?? '', en)).toBe('GitMap');
    expect(resolve(command?.title ?? '', en)).toBe('Open Folder…');
    expect(resolve(command?.title ?? '', es)).toBe('Abrir carpeta…');
    const keys = manifest.contributes.keybindings ?? [];
    expect(keys.some((k) => k.command === 'gitmap.openFolder')).toBe(false);
  });

  it('offers the gitmap.gitPath setting, empty by default and machine-overridable (FR-046)', () => {
    const setting = manifest.contributes.configuration.properties['gitmap.gitPath'];
    expect(setting).toMatchObject({ type: 'string', default: '', scope: 'machine-overridable' });
  });

  it('translates every nls key used by the manifest in both languages', () => {
    const used = [...JSON.stringify(manifest).matchAll(/"%([^%"]+)%"/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(0);
    const texts = [...Object.values(manifest.contributes.viewsWelcome.map((w) => w.contents))];
    for (const text of texts) expect(text).toMatch(/^%.+%$/);
    for (const key of used) {
      expect(en[key], `en:${key}`).toBeTruthy();
      expect(es[key], `es:${key}`).toBeTruthy();
    }
  });
});

describe('view commands and their key binding (FR-023, FR-032, FR-045)', () => {
  it('offers Fit view and Reset zoom in the palette, in both languages', () => {
    const fit = manifest.contributes.commands.find((c) => c.command === 'gitmap.fitView');
    const reset = manifest.contributes.commands.find((c) => c.command === 'gitmap.resetView');
    expect(resolve(fit?.category ?? '', en)).toBe('GitMap');
    expect(resolve(fit?.title ?? '', en)).toBe('Fit view');
    expect(resolve(fit?.title ?? '', es)).toBe('Ajustar vista');
    expect(resolve(reset?.title ?? '', en)).toBe('Reset zoom and center on HEAD');
    expect(resolve(reset?.title ?? '', es)).toBe('Restablecer zoom y centrar en HEAD');
  });

  it('binds Ctrl+0 (Cmd+0 on macOS) to reset only while a map has the focus', () => {
    const bindings = (manifest.contributes.keybindings ?? []) as Array<{
      command: string;
      key: string;
      mac?: string;
      when?: string;
    }>;
    const reset = bindings.find((b) => b.command === 'gitmap.resetView');
    expect(reset).toMatchObject({ key: 'ctrl+0', mac: 'cmd+0' });
    expect(reset?.when).toBe("activeWebviewPanelId == 'gitmap.map'");
  });
});

describe('security and environment declarations (AC-69, FR-044)', () => {
  it('does not run in Restricted Mode until the workspace is trusted', () => {
    expect(manifest.capabilities?.untrustedWorkspaces?.supported).toBe(false);
  });

  it('does not run in virtual workspaces, where there is no local git to read', () => {
    expect(manifest.capabilities?.virtualWorkspaces?.supported).toBe(false);
  });

  it('lists the categories of the contract', () => {
    expect(manifest.categories).toEqual(['SCM Providers', 'Visualization']);
  });

  it('never activates with "*" nor on startup, so nothing runs before it is needed', () => {
    for (const event of manifest.activationEvents) {
      expect(event).not.toBe('*');
      expect(event).not.toBe('onStartupFinished');
    }
  });

  it('has no runtime dependencies at all (principle II: nothing to leak or to update)', () => {
    expect(manifest.dependencies).toBeUndefined();
  });

  it('contributes no settings about the network or telemetry', () => {
    for (const key of Object.keys(manifest.contributes.configuration.properties)) {
      expect(key).not.toMatch(/telemetry|network|proxy|endpoint|url|analytics/i);
    }
  });
});
