export const Segmented = <Value extends string>({
  label,
  value,
  options,
  onValue,
}: {
  label: string
  value: Value | undefined
  options: readonly { value: Value; label: string }[]
  onValue: (value: Value) => void
}) => (
  <div class="segmented" role="group" aria-label={label}>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onValue(option.value)}
      >
        {option.label}
      </button>
    ))}
  </div>
)
