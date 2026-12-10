import { api } from '../services/api';
import { DEFAULT_FORMATS, type DateFormats } from '../utils/format';
import { useAsync } from './useAsync';

/** The date and time formats chosen in settings (defaults until they load). */
export function useDateFormats(): DateFormats {
  const { data } = useAsync(api.settings.getAll);
  return data ? { date: data.date_format, time: data.time_format } : DEFAULT_FORMATS;
}
