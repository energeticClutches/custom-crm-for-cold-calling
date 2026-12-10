import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../../shared/constants/settings';
import { settingSchemas } from '../../shared/schemas/settings';

describe('settings schemas', () => {
  it('accept every default value', () => {
    for (const key of SETTING_KEYS) {
      expect(settingSchemas[key].safeParse(DEFAULT_SETTINGS[key]).success, key).toBe(true);
    }
  });

  it('include the call outcomes required by the specification', () => {
    expect(DEFAULT_SETTINGS.call_outcomes).toEqual([
      'Connected',
      'DNP',
      'Busy',
      'Switched Off',
      'Number Not Reachable',
      'Wrong Number',
      'Call Back Requested',
      'Interested',
      'Not Interested',
      'Meeting Scheduled',
    ]);
  });

  it('include the lead statuses required by the specification', () => {
    expect(DEFAULT_SETTINGS.lead_statuses).toEqual([
      'New',
      'Not Contacted',
      'Contacted',
      'DNP',
      'Interested',
      'Follow-up Required',
      'Meeting Scheduled',
      'Discussion Ongoing',
      'Not Interested',
      'Converted',
      'Not Reachable',
    ]);
  });

  it('reject empty, blank and duplicate list values', () => {
    expect(settingSchemas.lead_statuses.safeParse([]).success).toBe(false);
    expect(settingSchemas.lead_statuses.safeParse(['New', '  ']).success).toBe(false);
    expect(settingSchemas.call_outcomes.safeParse(['DNP', 'dnp']).success).toBe(false);
  });

  it('reject wrong types and out-of-range numbers', () => {
    expect(settingSchemas.theme.safeParse('neon').success).toBe(false);
    expect(settingSchemas.notifications_enabled.safeParse('yes').success).toBe(false);
    expect(settingSchemas.reminder_default_snooze_minutes.safeParse(0).success).toBe(false);
    expect(settingSchemas.reminder_default_snooze_minutes.safeParse(2.5).success).toBe(false);
  });
});
