import { useMemo } from 'react';
import { api } from '../services/api';
import { DEFAULT_FORMATS, type DateFormats } from '../utils/format';
import { useSettingsChanges } from './settings-changes';
import { useAsync } from './useAsync';

/** The date and time formats chosen in settings (defaults until they load). */
export function useDateFormats(): DateFormats {
  const { data, reload } = useAsync(api.settings.getAll);
  useSettingsChanges(reload);
  // The same object until the settings change, so pages can keep what they build from it.
  return useMemo(() => (data ? { date: data.date_format, time: data.time_format } : DEFAULT_FORMATS), [data]);
}
