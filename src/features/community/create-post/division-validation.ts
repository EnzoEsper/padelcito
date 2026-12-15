import {
  normalizeCommunityPostDivision,
  type CommunityPostDivisionInput,
} from '@/features/community/post-display';
import { PADEL_CATEGORY_MAX, PADEL_CATEGORY_MIN } from '@/lib/padel-category';

export const DIVISION_SUM_MIN = 2;
export const DIVISION_SUM_MAX = 18;
export const DIVISION_AGE_MIN = 1;
export const DIVISION_AGE_MAX = 99;
export const DIVISION_LABEL_MAX_LENGTH = 40;

export type DivisionConflict =
  | { kind: 'none' }
  | { kind: 'duplicate'; index: number }
  | { kind: 'overlap'; index: number };

type BandRelation = 'same' | 'overlap' | 'disjoint';

function normalizedLabel(label: string | null): string {
  return (label ?? '').trim().toLowerCase();
}

function hasAgeBracket(division: CommunityPostDivisionInput): boolean {
  return division.age_min !== null || division.age_max !== null;
}

/**
 * A row without an age bracket is the general draw; a row with one (e.g. +40, Sub-14) is a
 * separate draw, so the two never conflict. Two bracketed rows conflict when their ages meet.
 */
function ageRelation(a: CommunityPostDivisionInput, b: CommunityPostDivisionInput): BandRelation {
  const aHas = hasAgeBracket(a);
  const bHas = hasAgeBracket(b);
  if (!aHas && !bHas) return 'same';
  if (aHas !== bHas) return 'disjoint';
  if (a.age_min === b.age_min && a.age_max === b.age_max) return 'same';

  const aLow = a.age_min ?? Number.NEGATIVE_INFINITY;
  const aHigh = a.age_max ?? Number.POSITIVE_INFINITY;
  const bLow = b.age_min ?? Number.NEGATIVE_INFINITY;
  const bHigh = b.age_max ?? Number.POSITIVE_INFINITY;
  return aLow <= bHigh && bLow <= aHigh ? 'overlap' : 'disjoint';
}

/** category_max is the strongest (lowest number) and category_min the weakest (highest). */
function bandRelation(a: CommunityPostDivisionInput, b: CommunityPostDivisionInput): BandRelation {
  if (a.category_sum !== null || b.category_sum !== null) {
    if (a.category_sum === null || b.category_sum === null) return 'disjoint';
    return a.category_sum === b.category_sum ? 'same' : 'disjoint';
  }

  const aStrong = a.category_max ?? PADEL_CATEGORY_MIN;
  const aWeak = a.category_min ?? PADEL_CATEGORY_MAX;
  const bStrong = b.category_max ?? PADEL_CATEGORY_MIN;
  const bWeak = b.category_min ?? PADEL_CATEGORY_MAX;

  if (aStrong === bStrong && aWeak === bWeak) return 'same';
  return aStrong <= bWeak && bStrong <= aWeak ? 'overlap' : 'disjoint';
}

/**
 * Compares a category against the others on the post (same gender only).
 * Identical rows are duplicates; rows whose level band and ages intersect are overlaps.
 */
export function findDivisionConflict(
  candidate: CommunityPostDivisionInput,
  existing: readonly CommunityPostDivisionInput[],
  ignoreIndex: number | null = null,
): DivisionConflict {
  const target = normalizeCommunityPostDivision(candidate);
  let overlapIndex: number | null = null;

  for (let index = 0; index < existing.length; index += 1) {
    if (index === ignoreIndex) continue;
    const other = normalizeCommunityPostDivision(existing[index]);
    if (other.gender !== target.gender) continue;

    const ages = ageRelation(target, other);
    if (ages === 'disjoint') continue;
    const band = bandRelation(target, other);
    if (band === 'disjoint') continue;

    const sameLabel = normalizedLabel(target.label) === normalizedLabel(other.label);
    if (ages === 'same' && band === 'same' && sameLabel) {
      return { kind: 'duplicate', index };
    }
    if (overlapIndex === null) {
      overlapIndex = index;
    }
  }

  return overlapIndex === null ? { kind: 'none' } : { kind: 'overlap', index: overlapIndex };
}

/** Field-level problems inside one category row; null when the row can be saved. */
export function validateDivisionFields(division: CommunityPostDivisionInput): string | null {
  if (division.category_sum !== null) {
    if (division.category_sum < DIVISION_SUM_MIN || division.category_sum > DIVISION_SUM_MAX) {
      return `Sum must be between ${DIVISION_SUM_MIN} and ${DIVISION_SUM_MAX}.`;
    }
  } else if (division.category_max === null || division.category_min === null) {
    return 'Pick a level or a sum for this category.';
  }

  for (const age of [division.age_min, division.age_max]) {
    if (age !== null && (age < DIVISION_AGE_MIN || age > DIVISION_AGE_MAX)) {
      return `Ages must be between ${DIVISION_AGE_MIN} and ${DIVISION_AGE_MAX}.`;
    }
  }
  if (
    division.age_min !== null &&
    division.age_max !== null &&
    division.age_min > division.age_max
  ) {
    return 'Minimum age cannot be higher than maximum age.';
  }

  if (division.label !== null && division.label.trim().length > DIVISION_LABEL_MAX_LENGTH) {
    return `Label cannot exceed ${DIVISION_LABEL_MAX_LENGTH} characters.`;
  }

  return null;
}

/** Index of the first row that duplicates an earlier one, or null. */
export function findFirstDuplicateDivision(
  divisions: readonly CommunityPostDivisionInput[],
): number | null {
  for (let index = 1; index < divisions.length; index += 1) {
    const conflict = findDivisionConflict(divisions[index], divisions.slice(0, index));
    if (conflict.kind === 'duplicate') return index;
  }
  return null;
}
