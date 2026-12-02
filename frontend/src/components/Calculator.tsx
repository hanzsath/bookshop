import { useEffect, useRef, useState } from 'react';
import { IconCheck } from './icons';

type ParsedValue = {
  value: number;
  isPercent: boolean;
};

/**
 * Safe arithmetic parser.
 * Supports +, -, *, /, parentheses, decimals and percentages.
 * No eval() or Function() is used.
 */
function safeEval(expr: string): number {
  if (!expr.trim()) return NaN;

  try {
    let position = 0;

    const skipSpaces = () => {
      while (/\s/.test(expr[position] ?? '') && position < expr.length) {
        position++;
      }
    };

    const parseExpression = (): ParsedValue => {
      let left = parseTerm();

      while (true) {
        skipSpaces();
        const operator = expr[position];

        if (operator !== '+' && operator !== '-') break;
        position++;

        const right = parseTerm();

        // In addition/subtraction, a percentage is relative to the left side.
        const amount = right.isPercent
          ? left.value * right.value
          : right.value;

        left = {
          value:
            operator === '+'
              ? left.value + amount
              : left.value - amount,
          isPercent: false,
        };
      }

      return left;
    };

    const parseTerm = (): ParsedValue => {
      let left = parseUnary();

      while (true) {
        skipSpaces();
        const operator = expr[position];

        if (operator !== '*' && operator !== '/') break;
        position++;

        const right = parseUnary();

        left = {
          value:
            operator === '*'
              ? left.value * right.value
              : left.value / right.value,
          isPercent: false,
        };
      }

      return left;
    };

    const parseUnary = (): ParsedValue => {
      skipSpaces();

      if (expr[position] === '+') {
        position++;
        return parseUnary();
      }

      if (expr[position] === '-') {
        position++;
        const result = parseUnary();

        return {
          value: -result.value,
          isPercent: result.isPercent,
        };
      }

      return parsePostfix();
    };

    const parsePostfix = (): ParsedValue => {
      let result = parsePrimary();

      while (true) {
        skipSpaces();

        if (expr[position] !== '%') break;

        position++;
        result = {
          value: result.value / 100,
          isPercent: true,
        };
      }

      return result;
    };

    const parsePrimary = (): ParsedValue => {
      skipSpaces();

      if (expr[position] === '(') {
        position++;
        const result = parseExpression();

        skipSpaces();

        if (expr[position] !== ')') {
          throw new Error('Missing closing parenthesis');
        }

        position++;
        return result;
      }

      const remaining = expr.slice(position);
      const match = remaining.match(/^(?:\d+\.?\d*|\.\d+)/);

      if (!match) {
        throw new Error('Expected a number');
      }

      position += match[0].length;

      return {
        value: Number(match[0]),
        isPercent: false,
      };
    };

    const result = parseExpression();

    skipSpaces();

    // Reject unexpected characters and incomplete expressions.
    if (position !== expr.length || !Number.isFinite(result.value)) {
      return NaN;
    }

    return result.value;
  } catch {
    return NaN;
  }
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '';

  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;

  return rounded.toLocaleString('en-LK', {
    maximumFractionDigits: 2,
  });
}

const buttonRows: { label: string; cls?: string }[][] = [
  [
    { label: 'C', cls: 'text-red-600 hover:bg-red-50' },
    { label: 'DEL', cls: 'text-slate-500' },
    { label: '(', cls: 'text-slate-500' },
    { label: ')', cls: 'text-slate-500' },
  ],
  [
    { label: '7' },
    { label: '8' },
    { label: '9' },
    { label: '÷', cls: 'bg-slate-100' },
  ],
  [
    { label: '4' },
    { label: '5' },
    { label: '6' },
    { label: '×', cls: 'bg-slate-100' },
  ],
  [
    { label: '1' },
    { label: '2' },
    { label: '3' },
    { label: '−', cls: 'bg-slate-100' },
  ],
  [
    { label: '0' },
    { label: '.' },
    { label: '%' , cls: 'bg-slate-100 text-brand-700' },
    { label: '+', cls: 'bg-slate-100' },
  ],
];

export default function Calculator() {
  const [open, setOpen] = useState(false);
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up pending copy feedback timer.
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Close when clicking outside the calculator.
  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', onPointerDown);

    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  function press(key: string) {
    setCopied(false);

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    if (key === 'C') {
      setExpr('');
      setResult(null);
      return;
    }

    if (key === 'DEL') {
      setExpr((current) => current.slice(0, -1));
      setResult(null);
      return;
    }

    if (key === '=') {
      const value = safeEval(expr);

      if (Number.isFinite(value)) {
        setResult(value);
        setExpr(String(value));
      }

      return;
    }

    const symbolMap: Record<string, string> = {
      '×': '*',
      '÷': '/',
      '−': '-',
    };

    setExpr((current) => current + (symbolMap[key] ?? key));
    setResult(null);
  }

  // Keyboard controls: numbers, operators, Enter, Backspace and Escape.
  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }

      const target = event.target;

      if (
        target instanceof HTMLElement &&
        !wrapperRef.current?.contains(target) &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }

      if (/^[0-9.]$/.test(event.key)) {
        event.preventDefault();
        press(event.key);
      } else if (['+', '-', '*', '/', '%', '(', ')'].includes(event.key)) {
        event.preventDefault();

        const displayKey: Record<string, string> = {
          '*': '×',
          '/': '÷',
          '-': '−',
        };

        press(displayKey[event.key] ?? event.key);
      } else if (event.key === 'Enter' || event.key === '=') {
        event.preventDefault();
        press('=');
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        press('DEL');
      }
    }

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, expr]);

  async function copyResult() {
    if (result === null) return;

    try {
      await navigator.clipboard.writeText(String(result));
      setCopied(true);

      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }

      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      setCopied(false);
    }
  }

  const live = safeEval(expr);
  const preview = Number.isFinite(live) && expr.trim() ? fmt(live) : '';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label="Calculator"
        aria-expanded={open}
        title="Calculator"
        className={`header-calculator-trigger grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-4 ${
          open
            ? 'border-emerald-300 bg-emerald-600 text-white shadow-sm focus-visible:ring-emerald-500/20'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 focus-visible:ring-emerald-500/20'
        }`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <path d="M8 6h8M8 10h2M12 10h2M16 10h2M8 14h2M12 14h2M16 14h2M8 18h2M12 18h2M16 18h2" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-pop ring-1 ring-slate-900/[0.03]">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div
              className="min-h-7 truncate text-right text-lg font-medium tabular-nums text-slate-800"
              aria-label={`Expression: ${expr || '0'}`}
            >
              {expr || '0'}
            </div>

            <div
              className="mt-1 min-h-4 truncate text-right text-xs tabular-nums text-slate-400"
              aria-live="polite"
            >
              {result !== null
                ? `= ${fmt(result)}`
                : preview
                  ? `= ${preview}`
                  : '\u00A0'}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 p-2.5">
            {buttonRows.flat().map((button) => (
              <button
                key={button.label}
                type="button"
                onClick={() => press(button.label)}
                aria-label={
                  button.label === 'DEL'
                    ? 'Delete last character'
                    : button.label === 'C'
                      ? 'Clear'
                      : button.label
                }
                className={`h-10 rounded-lg text-sm transition active:scale-[0.98] ${
                  button.cls ??
                  'bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {button.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => press('=')}
              className="col-span-4 h-10 rounded-lg bg-brand-600 text-sm font-semibold text-white transition hover:bg-brand-700 active:scale-[0.99]"
            >
              =
            </button>
          </div>

          <div className="border-t border-slate-100 px-3 py-2.5">
            <button
              type="button"
              onClick={copyResult}
              disabled={result === null}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copied && <IconCheck size={13} />}
              {copied ? 'Copied!' : 'Copy result'}
            </button>
          </div>

        </div>
      )}
    </div>
  );
}

