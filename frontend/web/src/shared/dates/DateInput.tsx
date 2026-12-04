import { useLocalization } from '../../features/localization/Localization';
import type { IsoDate } from '../api/bff';
import { CalendarDate } from './CalendarDate';
import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { displayDateInput, parseDateInput, maskDateInput } from './dateText';

type TextProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'min' | 'max'
> & {
  type?: 'date' | 'datetime-local';
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
  onDraftChange?: (state: DateDraft) => void;
};

function DateTextControl({
  type = 'date',
  value,
  onChange,
  onDraftChange,
  min,
  max,
  ...props
}: TextProps) {
  const { translate } = useLocalization();
  const [text, setText] = useState(() => displayDateInput(value));
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | undefined>(undefined);
  const picker = useRef<HTMLInputElement>(null);
  const emitted = useRef(value);
  const withTime = type === 'datetime-local';
  const format = translate(withTime ? 'date.formatTime' : 'date.format');
  const parsed = parseDateInput(text, withTime);
  const failure =
    parsed === undefined
      ? translate('date.invalid', { format })
      : parsed && min && parsed < min
        ? translate('date.min', { date: displayDateInput(min) })
        : parsed && max && parsed > max
          ? translate('date.max', { date: displayDateInput(max) })
          : '';
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setText(displayDateInput(value));
    }
  }, [value]);
  useEffect(() => {
    input.current?.setCustomValidity(failure);
  }, [failure]);
  useLayoutEffect(() => {
    if (caret.current !== undefined) {
      input.current?.setSelectionRange(caret.current, caret.current);
      caret.current = undefined;
    }
  });
  function change(next: string) {
    setText(next);
    const result = parseDateInput(next, withTime);
    emitted.current = result ?? '';
    onDraftChange?.({ text: next, valid: result !== undefined });
    if (result !== undefined) onChange(result);
  }
  return (
    <span className="date-input-control">
      <input
        {...props}
        ref={input}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={format}
        value={text}
        aria-invalid={Boolean(touched && text && failure) || props['aria-invalid'] || undefined}
        onChange={(event) => {
          const field = event.currentTarget;
          const edit = maskDateInput(
            field.value,
            field.selectionStart ?? field.value.length,
            withTime,
            (event.nativeEvent as InputEvent).inputType?.startsWith('delete'),
          );
          caret.current = edit.cursor;
          change(edit.text);
        }}
        onKeyDown={(event) => {
          const field = event.currentTarget;
          const start = field.selectionStart;
          if (start === null || start !== field.selectionEnd) return;
          // Backspace/Delete удаляют цифру соседней части, а разделитель сохраняется.
          if (event.key === 'Backspace' && /[. :]/.test(field.value[start - 1] ?? ''))
            field.setSelectionRange(start - 1, start - 1);
          if (event.key === 'Delete' && /[. :]/.test(field.value[start] ?? ''))
            field.setSelectionRange(start + 1, start + 1);
          props.onKeyDown?.(event);
        }}
        onInvalid={() => setTouched(true)}
        onBlur={(event) => {
          setTouched(true);
          if (parsed !== undefined) setText(displayDateInput(parsed));
          props.onBlur?.(event);
        }}
      />
      <input
        ref={picker}
        className="date-input-native"
        type={type}
        tabIndex={-1}
        aria-hidden="true"
        disabled={props.disabled}
        value={parsed !== undefined && !failure ? parsed : ''}
        min={min}
        max={max}
        onChange={(event) => change(displayDateInput(event.target.value))}
      />
      <button
        type="button"
        className="date-input-calendar"
        aria-label={translate('date.open')}
        disabled={props.disabled}
        onClick={() => picker.current?.showPicker()}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M7 3v4M17 3v4M3 11h18" />
        </svg>
      </button>
    </span>
  );
}

export interface DateDraft {
  text: string;
  valid: boolean;
}

type CalendarProps = Omit<TextProps, 'type' | 'value' | 'min' | 'max' | 'onChange'> & {
  value: CalendarDate | null;
  min?: CalendarDate;
  max?: CalendarDate;
  onChange: (value: CalendarDate | null) => void;
};

// Границы по умолчанию: даты вне них считаются опечаткой.
const earliest = CalendarDate.fromISO('1900-01-01');
const latest = CalendarDate.fromISO('9999-12-31');

export function DateInput({
  value,
  min = earliest,
  max = latest,
  onChange,
  ...props
}: CalendarProps) {
  return (
    <DateTextControl
      {...props}
      value={value?.toString() ?? ''}
      min={min.toString()}
      max={max.toString()}
      onChange={(iso) => onChange(iso ? CalendarDate.fromISO(iso) : null)}
    />
  );
}

// Адаптер для форм, которые редактируют DTO BFF: дата в них — IsoDate, пустое поле — undefined.
type IsoProps = Omit<TextProps, 'type' | 'value' | 'min' | 'max' | 'onChange'> & {
  value: IsoDate | undefined;
  min?: IsoDate;
  max?: IsoDate;
  onChange: (value: IsoDate | undefined) => void;
};

export function IsoDateInput({ value, min, max, onChange, onDraftChange, ...props }: IsoProps) {
  return (
    <DateInput
      {...props}
      value={value ? CalendarDate.fromISO(value) : null}
      min={min ? CalendarDate.fromISO(min) : undefined}
      max={max ? CalendarDate.fromISO(max) : undefined}
      onChange={(date) => onChange(date?.toIso())}
      onDraftChange={(draft) => {
        if (!draft.valid) onChange(undefined);
        onDraftChange?.(draft);
      }}
    />
  );
}

// Локальная дата со временем имеет отдельный контракт от календарного дня.
export function DateTimeInput(props: Omit<TextProps, 'type'>) {
  const { onChange, onDraftChange, ...rest } = props;
  return (
    <DateTextControl
      {...rest}
      type="datetime-local"
      onChange={onChange}
      onDraftChange={(draft) => {
        if (!draft.valid) onChange('');
        onDraftChange?.(draft);
      }}
    />
  );
}
