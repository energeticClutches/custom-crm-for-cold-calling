import { useEffect, useState } from 'react';
import { TextField } from '../../components/ui';
import { initialSearch, receiveValue, reportText, typeText, unreported } from './search-state';

/** A search field that reports what was typed after a short pause. */
export function SearchBox({
  label,
  placeholder,
  value,
  onSearch,
  className,
}: {
  label: string;
  placeholder: string;
  value: string;
  /** Must be a stable function. */
  onSearch: (value: string) => void;
  className?: string;
}) {
  const [state, setState] = useState(() => initialSearch(value));
  // The value changes when a search of ours comes back, or from outside (top bar search, "Clear filters").
  if (value !== state.value) setState(receiveValue(state, value));

  const pending = unreported(state);
  useEffect(() => {
    if (pending === null) return;
    const timer = window.setTimeout(() => {
      setState((s) => reportText(s, pending));
      onSearch(pending);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [pending, onSearch]);

  return (
    <TextField
      type="search"
      label={label}
      placeholder={placeholder}
      value={state.text}
      maxLength={200}
      onChange={(e) => setState((s) => typeText(s, e.target.value))}
      containerClassName={className}
    />
  );
}
