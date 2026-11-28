/**
 * Where each clip is used in the course plan.
 *
 * A week's day points at clips in the library by id, so the library itself
 * can't say which clips are in the course. This turns the plan round.
 */
export interface UsedOn {
  week: number;
  day: number;
}

export function videoUsage(days: { week_number: number; day_number: number; video_ids?: string[] | null }[]): Map<string, UsedOn[]> {
  const used = new Map<string, UsedOn[]>();
  for (const d of days) {
    for (const id of d.video_ids ?? []) {
      if (!used.has(id)) used.set(id, []);
      used.get(id)!.push({ week: d.week_number, day: d.day_number });
    }
  }
  for (const list of used.values()) list.sort((a, b) => a.week - b.week || a.day - b.day);
  return used;
}

/** "Week 3 · Day 1, Week 5 · Day 2", or the first few and how many more. */
export function usageLabel(list: UsedOn[] | undefined, max = 3): string {
  if (!list?.length) return "Not in the course";
  const shown = list.slice(0, max).map((u) => `Week ${u.week} · Day ${u.day}`).join(", ");
  return list.length > max ? `${shown} +${list.length - max} more` : shown;
}
