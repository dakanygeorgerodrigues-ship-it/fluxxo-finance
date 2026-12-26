import type { ClipboardEvent, FocusEvent } from 'react';
import {
  formatMoneyInput,
  getCurrencySymbol,
  parseMoneyInput,
  roundMoney,
  sanitizeMoneyInput,
} from '../lib/format';
import type { CurrencyCode } from '../types/finance';

interface MoneyInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  currency?: CurrencyCode;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
  compact?: boolean;
  clearOnZero?: boolean;
  allowNegative?: boolean;
  sign?: 1 | -1;
  onSignChange?: (sign: 1 | -1) => void;
}

export function MoneyInput({
  id,
  value,
  onChange,
  currency = 'BRL',
  placeholder = '0,00',
  required = false,
  autoFocus = false,
  disabled = false,
  ariaLabel,
  className = '',
  inputClassName = '',
  compact = false,
  clearOnZero = false,
  allowNegative = false,
  sign = 1,
  onSignChange,
}: MoneyInputProps) {
  const symbol = getCurrencySymbol(currency);
  const isNegative = allowNegative && sign === -1;
  const prefixText = isNegative ? `−${symbol}` : symbol;

  // Padding adjusts dynamically for currency symbol width (R$, US$, €, −R$, −US$)
  const leftPad = compact
    ? isNegative
      ? 'pl-11'
      : currency === 'USD'
        ? 'pl-10'
        : currency === 'EUR'
          ? 'pl-7'
          : 'pl-9'
    : isNegative
      ? currency === 'USD'
        ? 'pl-16'
        : currency === 'EUR'
          ? 'pl-11'
          : 'pl-14'
      : currency === 'USD'
        ? 'pl-12'
        : currency === 'EUR'
          ? 'pl-8'
          : 'pl-11';

  const handleChange = (raw: string) => {
    const trimmed = raw.trim();
    if (allowNegative && onSignChange) {
      if (/^[\u2212\u2013\u2014-]/.test(trimmed)) {
        onSignChange(-1);
        onChange(sanitizeMoneyInput(trimmed.replace(/^[\u2212\u2013\u2014-]+/, '')));
        return;
      }
      if (/^\+/.test(trimmed)) {
        onSignChange(1);
        onChange(sanitizeMoneyInput(trimmed.replace(/^\++/, '')));
        return;
      }
    }
    onChange(sanitizeMoneyInput(raw));
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const input = e.currentTarget;
    const replacingAll =
      input.value.trim() === '' ||
      (input.selectionStart === 0 && input.selectionEnd === input.value.length);
    if (!replacingAll) return;

    const trimmed = pasted.trim();
    const parsed = parseMoneyInput(trimmed);
    if (!Number.isFinite(parsed)) {
      e.preventDefault();
      handleChange(trimmed);
      return;
    }

    e.preventDefault();
    if (allowNegative && onSignChange) {
      if (parsed < 0 || /^[\u2212\u2013\u2014-]/.test(trimmed)) {
        onSignChange(-1);
      } else if (/^\+/.test(trimmed)) {
        onSignChange(1);
      }
    }
    onChange(formatMoneyInput(Math.abs(roundMoney(parsed)), { clearOnZero }));
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    const raw = e.currentTarget.value.trim();
    if (!raw) return;
    const parsed = parseMoneyInput(raw);
    if (!Number.isFinite(parsed)) {
      onChange('');
      return;
    }
    if (allowNegative && onSignChange && parsed < 0) {
      onSignChange(-1);
    }
    const absVal = Math.abs(roundMoney(parsed));
    if (absVal === 0 && clearOnZero) {
      onChange('');
      return;
    }
    onChange(formatMoneyInput(absVal));
  };

  const baseInput =
    'w-full pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-700 dark:focus:border-emerald-500 font-mono tabular-nums disabled:opacity-60';

  return (
    <div className={`relative ${className}`}>
      <span
        aria-hidden="true"
        className={`absolute left-3 top-1/2 -translate-y-1/2 font-mono font-semibold pointer-events-none select-none ${
          compact ? 'text-xs' : 'text-sm'
        } ${
          isNegative
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {prefixText}
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onPaste={handlePaste}
        onBlur={handleBlur}
        placeholder={placeholder}
        required={required}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label={ariaLabel}
        className={`${baseInput} ${leftPad} ${
          isNegative ? 'text-rose-700 dark:text-rose-400' : ''
        } ${inputClassName}`}
      />
    </div>
  );
}
