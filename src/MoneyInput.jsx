import { formatMoneyInput, sanitizeMoneyInput } from './finance'

export default function MoneyInput({ value, onChange, ...props }) {
  return (
    <span className="money-field">
      <span className="money-prefix" aria-hidden="true">₱</span>
      <input
        {...props}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(sanitizeMoneyInput(event.target.value))}
        onFocus={(event) => {
          onChange(String(value ?? '').replace(/,/g, ''))
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          onChange(formatMoneyInput(value))
          props.onBlur?.(event)
        }}
        placeholder="0.00"
        aria-label={props['aria-label'] || 'Amount in Philippine pesos'}
      />
    </span>
  )
}
