/**
 * Client mirror of the community post lifecycle rules enforced in Postgres
 * (`update_community_post`, `bump_community_post`; see specs/community-post-lifecycle).
 * These helpers only drive UX; the database is the source of truth.
 */
import {
  normalizeCommunityPostDivision,
  type CommunityPostDivisionInput,
  type CommunityPostStatus,
} from '@/features/community/post-display';

/**
 * Matches bump_community_post() in Postgres. Shown to users as "Renew post": the action only
 * appears once getBumpEligibility() allows it (no countdowns or remaining counts in the UI).
 */
export const COMMUNITY_POST_BUMP_COOLDOWN_HOURS = 72;
export const COMMUNITY_POST_MAX_BUMPS = 3;
/** Matches update_community_post(): review requests per post per rolling 24 h. */
export const COMMUNITY_POST_MAX_REVIEW_REQUESTS_PER_DAY = 3;

const HOUR_MS = 60 * 60 * 1000;
const COORD_EPSILON = 1e-7;

type BumpFields = {
  status: CommunityPostStatus;
  event_start: string | null;
  registration_deadline: string | null;
  bump_count: number;
  bumped_at: string | null;
  published_at: string | null;
};

export type BumpBlockReason =
  | 'not_published'
  | 'started'
  | 'registration_closed'
  | 'limit_reached'
  | 'cooldown';

export type BumpEligibility =
  | { canBump: true; remaining: number }
  | { canBump: false; reason: BumpBlockReason; remaining: number; availableAt: Date | null };

function toTime(value: string | null): number | null {
  if (value === null) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

export function getBumpEligibility(post: BumpFields, now: Date): BumpEligibility {
  const nowMs = now.getTime();
  const remaining = Math.max(0, COMMUNITY_POST_MAX_BUMPS - post.bump_count);
  const blocked = (reason: BumpBlockReason, availableAt: Date | null = null): BumpEligibility => ({
    canBump: false,
    reason,
    remaining,
    availableAt,
  });

  if (post.status !== 'approved') return blocked('not_published');

  const start = toTime(post.event_start);
  if (start !== null && start <= nowMs) return blocked('started');

  const deadline = toTime(post.registration_deadline);
  if (deadline !== null && deadline < nowMs) return blocked('registration_closed');

  if (remaining === 0) return blocked('limit_reached');

  const last = toTime(post.bumped_at) ?? toTime(post.published_at);
  if (last !== null) {
    const availableAtMs = last + COMMUNITY_POST_BUMP_COOLDOWN_HOURS * HOUR_MS;
    if (availableAtMs > nowMs) return blocked('cooldown', new Date(availableAtMs));
  }

  return { canBump: true, remaining };
}

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

type EditableFields = {
  status: CommunityPostStatus;
  event_start: string | null;
};

/** Authors can edit until the event starts; archived posts are final. */
export function canEditPost(post: EditableFields, now: Date): boolean {
  if (post.status === 'archived') return false;
  const start = toTime(post.event_start);
  return start === null || start > now.getTime();
}

/** A rejected post that had been live before was taken down by a moderator. */
export function wasPostUnpublished(post: {
  status: CommunityPostStatus;
  published_at: string | null;
}): boolean {
  return post.status === 'rejected' && post.published_at !== null;
}

/** Fields that send a published post back to review (mirrors c_critical + divisions). */
export type PostCriticalField =
  | 'type'
  | 'format'
  | 'title'
  | 'flyer'
  | 'venue'
  | 'location'
  | 'schedule'
  | 'fee'
  | 'scoring'
  | 'rulesImages'
  | 'categories';

export const POST_CRITICAL_FIELD_LABELS: Record<PostCriticalField, string> = {
  type: 'Event type',
  format: 'Format',
  title: 'Title',
  flyer: 'Flyer',
  venue: 'Venue',
  location: 'Location',
  schedule: 'Date and time',
  fee: 'Entry fee',
  scoring: 'Scoring format',
  rulesImages: 'Rules images',
  categories: 'Categories',
};

export type PostEditSnapshot = {
  type: string;
  subtype: string | null;
  subtypeNote: string | null;
  title: string;
  /** Storage path; `null` when there is no flyer; any new upload counts as a change. */
  imagePath: string | null;
  hasNewImage: boolean;
  venueName: string | null;
  formattedAddress: string | null;
  coords: { lat: number; lng: number } | null;
  eventStart: string | null;
  eventEnd: string | null;
  eventStartHasTime: boolean;
  entryFee: number | null;
  feeUnit: string | null;
  scoringFormat: string | null;
  rulesImagePaths: string[];
  newRulesImageCount: number;
  divisions: CommunityPostDivisionInput[];
};

function sameText(a: string | null, b: string | null): boolean {
  return (a?.trim() || null) === (b?.trim() || null);
}

function sameInstant(a: string | null, b: string | null): boolean {
  return toTime(a) === toTime(b);
}

function sameCoords(a: PostEditSnapshot['coords'], b: PostEditSnapshot['coords']): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a.lat - b.lat) < COORD_EPSILON && Math.abs(a.lng - b.lng) < COORD_EPSILON;
}

function divisionKey(division: CommunityPostDivisionInput): string {
  const normalized = normalizeCommunityPostDivision(division);
  return JSON.stringify([
    normalized.gender,
    normalized.category_min,
    normalized.category_max,
    normalized.category_sum,
    normalized.age_min,
    normalized.age_max,
    normalized.label?.trim().toLowerCase() ?? null,
  ]);
}

function sameDivisions(a: CommunityPostDivisionInput[], b: CommunityPostDivisionInput[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((division, index) => {
    const other = b[index];
    return other !== undefined && divisionKey(division) === divisionKey(other);
  });
}

/** Critical fields that differ; empty when the edit can keep a published post live. */
export function detectCriticalPostChanges(
  original: PostEditSnapshot,
  next: PostEditSnapshot,
): PostCriticalField[] {
  const changed: PostCriticalField[] = [];
  if (original.type !== next.type) changed.push('type');
  if (original.subtype !== next.subtype || !sameText(original.subtypeNote, next.subtypeNote)) {
    changed.push('format');
  }
  if (!sameText(original.title, next.title)) changed.push('title');
  if (next.hasNewImage || original.imagePath !== next.imagePath) changed.push('flyer');
  if (!sameText(original.venueName, next.venueName)) changed.push('venue');
  if (
    !sameText(original.formattedAddress, next.formattedAddress) ||
    !sameCoords(original.coords, next.coords)
  ) {
    changed.push('location');
  }
  if (
    !sameInstant(original.eventStart, next.eventStart) ||
    !sameInstant(original.eventEnd, next.eventEnd) ||
    original.eventStartHasTime !== next.eventStartHasTime
  ) {
    changed.push('schedule');
  }
  if (original.entryFee !== next.entryFee || original.feeUnit !== next.feeUnit) {
    changed.push('fee');
  }
  if (original.scoringFormat !== next.scoringFormat) changed.push('scoring');
  if (
    next.newRulesImageCount > 0 ||
    original.rulesImagePaths.length !== next.rulesImagePaths.length ||
    original.rulesImagePaths.some((path, index) => next.rulesImagePaths[index] !== path)
  ) {
    changed.push('rulesImages');
  }
  if (!sameDivisions(original.divisions, next.divisions)) changed.push('categories');
  return changed;
}

/** "Title, Date and time and Categories" */
export function formatCriticalFieldList(fields: PostCriticalField[]): string {
  const labels = fields.map((field) => POST_CRITICAL_FIELD_LABELS[field]);
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}
