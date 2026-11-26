import { InputHTMLAttributes, forwardRef, useId } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
}

const Input = forwardRef<HTMLInputElement, Props>(function Input(
  {
    label,
    hint,
    error,
    required,
    className = '',
    id,
    'aria-describedby': ariaDescribedBy,
    'aria-invalid': ariaInvalid,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? rest.name ?? generatedId;
  const isRequired = Boolean(required && !rest.disabled && !rest.readOnly);
  const hintId = hint && !error ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [ariaDescribedBy, errorId ?? hintId]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div>
      {label && (
        <label htmlFor={inputId} className="form-label">
          {label}
          {isRequired && <span aria-hidden="true" className="form-required">*</span>}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={`form-input ${error ? 'error' : ''} ${className}`}
        required={isRequired}
        aria-invalid={error ? true : ariaInvalid}
        aria-describedby={describedBy}
        {...rest}
      />
      {error ? (
        <div id={errorId} className="form-error">{error}</div>
      ) : hint ? (
        <div id={hintId} className="form-hint">{hint}</div>
      ) : null}
    </div>
  );
});

export default Input;
