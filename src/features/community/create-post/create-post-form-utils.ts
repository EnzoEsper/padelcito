const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfLocalDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function endOfLocalDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(23, 59, 59, 999);
  return result;
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Date-only values (no time part) resolve to the local start of that day. */
export function combineDateAndTime(datePart: Date, timePart: Date | null): Date {
  const combined = startOfLocalDay(datePart);
  if (timePart !== null) {
    combined.setHours(timePart.getHours(), timePart.getMinutes(), 0, 0);
  }
  return combined;
}

export function parseEntryFee(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 0) return null;
  const value = Number.parseInt(digits, 10);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export type EventScheduleDraft = {
  datePart: Date | null;
  hasEventTime: boolean;
  timePart: Date;
  hasEventEnd: boolean;
  endDatePart: Date | null;
  endTimePart: Date;
};

export type ResolvedEventSchedule = {
  eventStart: Date | null;
  eventEnd: Date | null;
  hasTime: boolean;
};

/**
 * Timed events: start/end carry the chosen time (end defaults to the start day).
 * Date-only events: start is the local start of day; a multi-day end is the end of its day.
 */
export function resolveEventSchedule(draft: EventScheduleDraft): ResolvedEventSchedule {
  if (draft.datePart === null) {
    return { eventStart: null, eventEnd: null, hasTime: true };
  }

  const hasTime = draft.hasEventTime;
  const eventStart = combineDateAndTime(draft.datePart, hasTime ? draft.timePart : null);

  let eventEnd: Date | null = null;
  if (draft.hasEventEnd) {
    const endDay = draft.endDatePart ?? draft.datePart;
    eventEnd = hasTime ? combineDateAndTime(endDay, draft.endTimePart) : endOfLocalDay(endDay);
  }

  return { eventStart, eventEnd, hasTime };
}

/**
 * The deadline is a day; registration stays open through it, but never past the event start
 * (matches the community_posts_registration_deadline_before_start check).
 */
export function resolveRegistrationDeadline(
  deadlineDate: Date | null,
  schedule: ResolvedEventSchedule,
): Date | null {
  if (deadlineDate === null) return null;
  const deadline = endOfLocalDay(deadlineDate);
  if (schedule.eventStart === null) return deadline;

  // Timed events close at the start; date-only events within 24 h of their stored start,
  // which also holds on a 25-hour daylight-saving day.
  const latest = schedule.hasTime
    ? schedule.eventStart.getTime()
    : schedule.eventStart.getTime() + DAY_MS - 1;
  return deadline.getTime() > latest ? new Date(latest) : deadline;
}
