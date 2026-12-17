import type { DuplicateAction } from '@shared/constants/lead';
import type { RowDecision } from '@shared/schemas/import';
import type { ImportAnalysis } from '@shared/types/leads';

export interface ImportPlan {
  add: number;
  update: number;
  /** Rows chosen for update that hold nothing new. */
  unchanged: number;
  skipDuplicates: number;
  errors: number;
  blank: number;
  /** Rows folded into an earlier row of the same file. */
  merged: number;
}

/**
 * What the current choices will do, for the confirmation step. It follows the same
 * rules as the import itself: updating in bulk needs exactly one saved lead with the
 * same name, and each lead is updated once.
 */
export function planImport(
  analysis: ImportAnalysis,
  duplicateAction: DuplicateAction,
  decisions: ReadonlyMap<number, RowDecision>,
): ImportPlan {
  const plan: ImportPlan = { add: 0, update: 0, unchanged: 0, skipDuplicates: 0, errors: 0, blank: 0, merged: 0 };
  const updated = new Set<number>();
  for (const row of analysis.rows) {
    if (row.state === 'blank') plan.blank++;
    else if (row.state === 'merged') plan.merged++;
    else if (row.state === 'invalid') plan.errors++;
    else if (row.state === 'new') plan.add++;
    else {
      const decision = decisions.get(row.rowNumber);
      const action = decision?.action ?? duplicateAction;
      if (action === 'create') plan.add++;
      else if (action === 'skip') plan.skipDuplicates++;
      else {
        const samePerson = row.matches.filter((m) => m.sameName);
        const target = decision ? decision.leadId : samePerson.length === 1 ? samePerson[0]!.leadId : null;
        if (target === null || (!decision && updated.has(target))) plan.skipDuplicates++;
        else if (row.unchangedLeadIds.includes(target)) plan.unchanged++;
        else {
          updated.add(target);
          plan.update++;
        }
      }
    }
  }
  return plan;
}
