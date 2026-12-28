import type { ServiceCharge } from '../../../shared/api/bff';
import type { KeyboardEvent, MouseEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serviceChargeRow } from './serviceChargeRow';

const charge = { id: 'service', label_name: 'Фрахт' } as ServiceCharge;

afterEach(() => vi.unstubAllGlobals());

describe('обработка событий строки услуги', () => {
  it('игнорирует отменённый клик', () => {
    const open = vi.fn();
    const preventDefault = vi.fn();
    const closest = vi.fn();
    serviceChargeRow(charge, open).onClick!({
      defaultPrevented: true,
      preventDefault,
      target: { closest },
    } as unknown as MouseEvent<HTMLTableRowElement>);
    expect(open).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(closest).not.toHaveBeenCalled();
  });

  it('игнорирует отменённый Enter и автоповтор', () => {
    const open = vi.fn();
    const preventDefault = vi.fn();
    const target = {};
    const onKeyDown = serviceChargeRow(charge, open).onKeyDown!;
    for (const flags of [
      { defaultPrevented: true, repeat: false },
      { defaultPrevented: false, repeat: true },
    ]) {
      onKeyDown({
        ...flags,
        target,
        currentTarget: target,
        key: 'Enter',
        preventDefault,
      } as unknown as KeyboardEvent<HTMLTableRowElement>);
    }
    expect(open).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('открывает строку один раз по одиночному Enter или обычному клику', () => {
    vi.stubGlobal('window', { getSelection: () => null });
    const open = vi.fn();
    const preventDefault = vi.fn();
    const target = { closest: () => null };
    const props = serviceChargeRow(charge, open);
    props.onKeyDown!({
      defaultPrevented: false,
      repeat: false,
      target,
      currentTarget: target,
      key: 'Enter',
      preventDefault,
    } as unknown as KeyboardEvent<HTMLTableRowElement>);
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(charge);
    expect(preventDefault).toHaveBeenCalledOnce();
    open.mockClear();
    props.onClick!({
      defaultPrevented: false,
      target,
      preventDefault,
    } as unknown as MouseEvent<HTMLTableRowElement>);
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(charge);
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it('не открывает строку при клике по вложенной кнопке или выделенному тексту', () => {
    vi.stubGlobal('window', { getSelection: () => ({ toString: () => '' }) });
    const open = vi.fn();
    const onClick = serviceChargeRow(charge, open).onClick!;
    onClick({
      defaultPrevented: false,
      target: {
        closest: (selector: string) => (selector.split(',').includes('button') ? {} : null),
      },
    } as unknown as MouseEvent<HTMLTableRowElement>);
    expect(open).not.toHaveBeenCalled();

    vi.stubGlobal('window', { getSelection: () => ({ toString: () => 'Фрахт' }) });
    onClick({
      defaultPrevented: false,
      target: { closest: () => null },
    } as unknown as MouseEvent<HTMLTableRowElement>);
    expect(open).not.toHaveBeenCalled();
  });

  it('не открывает строку при Enter на вложенном элементе', () => {
    const open = vi.fn();
    const preventDefault = vi.fn();
    serviceChargeRow(charge, open).onKeyDown!({
      target: {},
      currentTarget: {},
      key: 'Enter',
      preventDefault,
    } as unknown as KeyboardEvent<HTMLTableRowElement>);
    expect(open).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
