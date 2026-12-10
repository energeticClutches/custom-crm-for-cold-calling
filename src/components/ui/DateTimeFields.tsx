import { forwardRef } from 'react';
import { TextField, type TextFieldProps } from './FormField';

type PickerProps = Omit<TextFieldProps, 'type'>;

/**
 * Native date/time pickers (keyboard accessible, follow the Windows locale).
 * Values are local: date "yyyy-MM-dd", time "HH:mm", date-time "yyyy-MM-ddTHH:mm".
 * Convert to UTC for storage with the helpers in utils/datetime.ts.
 */
export const DateField = forwardRef<HTMLInputElement, PickerProps>(function DateField(props, ref) {
  return <TextField ref={ref} type="date" {...props} />;
});

export const TimeField = forwardRef<HTMLInputElement, PickerProps>(function TimeField(props, ref) {
  return <TextField ref={ref} type="time" {...props} />;
});

export const DateTimeField = forwardRef<HTMLInputElement, PickerProps>(function DateTimeField(props, ref) {
  return <TextField ref={ref} type="datetime-local" {...props} />;
});
