import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LanguageControl } from '../localization/LanguageControl';
import { ThemeControl } from './ThemeControl';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => {
    const [preference, setPreference] = useState('auto');
    return { translate: (key: string) => key, preference, setPreference };
  },
}));
vi.mock('../preferences/UserPreferences', () => ({
  usePreferences: () => undefined,
  usePreferencesSession: () => [null],
}));

// Контейнер для делегированных событий React в среде Node.
class ElementStub extends EventTarget {
  nodeType = 1;
  ownerDocument = doc;
  children: ElementStub[] = [];
  attributes = new Map<string, string>();
  constructor(public tagName: string) {
    super();
  }
  appendChild(child: ElementStub) {
    this.children.push(child);
  }
  removeChild(child: ElementStub) {
    this.children.splice(this.children.indexOf(child), 1);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  contains(node: ElementStub): boolean {
    return node === this || this.children.some((c) => c.contains(node));
  }
  focus() {
    doc.activeElement = this;
  }
}
const doc = Object.assign(new EventTarget(), {
  documentElement: { dataset: { theme: '' } },
  activeElement: null as ElementStub | null,
  createElement: (tag: string): ElementStub => new ElementStub(tag),
  createElementNS: (_: string, tag: string): ElementStub => new ElementStub(tag),
  createTextNode: (): ElementStub => new ElementStub('#text'),
});

it.each([
  { Control: LanguageControl, title: 'language.title', initial: 0 },
  { Control: ThemeControl, title: 'theme.title', initial: 2 },
])(
  '$title сохраняет выбор, закрывается снаружи и возвращает фокус по Escape',
  async ({ Control, title, initial }) => {
    vi.stubGlobal('document', doc);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('window', {
      document: doc,
      HTMLIFrameElement: class {},
      matchMedia: () => new EventTarget(),
    });
    const container = new ElementStub('div');
    const root = createRoot(container as unknown as HTMLElement);
    async function send(target: ElementStub, type: string, key?: string) {
      const event = Object.assign(new Event(type, { bubbles: true }), { key });
      Object.defineProperty(event, 'target', { value: target });
      await act(async () => {
        (type === 'pointerdown' ? doc : container).dispatchEvent(event);
      });
    }
    try {
      await act(async () => root.render(<Control />));
      const control = container.children[0];
      const trigger = control.children[0];
      const expanded = () => trigger.attributes.get('aria-expanded');
      const choices = () => control.children[1].children.slice(1);
      const pressed = () => choices().map((x) => x.attributes.get('aria-pressed'));
      expect(trigger.attributes.get('aria-label')).toBe(title);
      expect(expanded()).toBe('false');
      await send(trigger, 'click');
      expect(expanded()).toBe('true');
      expect(pressed()).toEqual([0, 1, 2].map((n) => String(n === initial)));
      const option = choices()[1];
      await send(option, 'pointerdown');
      await send(option, 'click');
      expect(pressed()).toEqual(['false', 'true', 'false']);
      option.focus();
      await send(option, 'keydown', 'Escape');
      expect(doc.activeElement).toBe(trigger);
      expect(expanded()).toBe('false');
      await send(trigger, 'click');
      expect(pressed()).toEqual(['false', 'true', 'false']);
      const outside = new ElementStub('button');
      outside.focus();
      await send(outside, 'pointerdown');
      expect(expanded()).toBe('false');
      expect(doc.activeElement).toBe(outside);
    } finally {
      await act(async () => root.unmount());
      doc.activeElement = null;
      vi.unstubAllGlobals();
    }
  },
);
