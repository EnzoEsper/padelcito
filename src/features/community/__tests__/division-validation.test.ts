import {
  findDivisionConflict,
  findFirstDuplicateDivision,
  validateDivisionFields,
} from '@/features/community/create-post/division-validation';
import type { CommunityPostDivisionInput } from '@/features/community/post-display';

function division(patch: Partial<CommunityPostDivisionInput> = {}): CommunityPostDivisionInput {
  return {
    gender: 'male',
    category_max: 7,
    category_min: 7,
    category_sum: null,
    age_min: null,
    age_max: null,
    label: null,
    ...patch,
  };
}

/** category_max is the strongest level (lowest number), category_min the weakest. */
function range(strongest: number, weakest: number): Partial<CommunityPostDivisionInput> {
  return { category_max: strongest, category_min: weakest };
}

describe('findDivisionConflict', () => {
  it('flags a single category inside an existing range as an overlap', () => {
    const existing = [division(range(5, 7))];
    expect(findDivisionConflict(division(range(7, 7)), existing)).toEqual({
      kind: 'overlap',
      index: 0,
    });
  });

  it('flags partially overlapping ranges', () => {
    const existing = [division(range(3, 5))];
    expect(findDivisionConflict(division(range(5, 8)), existing).kind).toBe('overlap');
  });

  it('accepts adjacent ranges', () => {
    const existing = [division(range(3, 5))];
    expect(findDivisionConflict(division(range(6, 8)), existing)).toEqual({ kind: 'none' });
  });

  it('treats an identical row as a duplicate', () => {
    const existing = [division(range(5, 7))];
    expect(findDivisionConflict(division(range(5, 7)), existing)).toEqual({
      kind: 'duplicate',
      index: 0,
    });
  });

  it('normalizes an inverted range before comparing', () => {
    const existing = [division(range(5, 7))];
    expect(findDivisionConflict(division(range(7, 5)), existing).kind).toBe('duplicate');
  });

  it('prefers a duplicate over an earlier overlap', () => {
    const existing = [division(range(5, 8)), division(range(6, 6))];
    expect(findDivisionConflict(division(range(6, 6)), existing)).toEqual({
      kind: 'duplicate',
      index: 1,
    });
  });

  it('ignores other genders', () => {
    const existing = [division({ gender: 'female', ...range(5, 7) })];
    expect(findDivisionConflict(division(range(5, 7)), existing)).toEqual({ kind: 'none' });
  });

  it('ignores the row being edited', () => {
    const existing = [division(range(5, 7))];
    expect(findDivisionConflict(division(range(5, 7)), existing, 0)).toEqual({ kind: 'none' });
  });

  it('compares sums only with sums', () => {
    const sum13 = { category_sum: 13, category_max: null, category_min: null };
    const existing = [division(range(6, 7)), division(sum13)];
    expect(findDivisionConflict(division({ ...sum13, category_sum: 12 }), existing)).toEqual({
      kind: 'none',
    });
    expect(findDivisionConflict(division(sum13), existing)).toEqual({
      kind: 'duplicate',
      index: 1,
    });
  });

  it('keeps age-bracket draws separate from the general draw', () => {
    const existing = [division(range(5, 5))];
    expect(findDivisionConflict(division({ ...range(5, 5), age_min: 40 }), existing)).toEqual({
      kind: 'none',
    });
  });

  it('flags intersecting age brackets at the same level', () => {
    const existing = [division({ age_min: 40 })];
    expect(findDivisionConflict(division({ age_min: 45 }), existing).kind).toBe('overlap');
    expect(findDivisionConflict(division({ age_max: 14 }), existing)).toEqual({ kind: 'none' });
  });

  it('downgrades a same-band row with a different name to an overlap', () => {
    const existing = [division({ label: 'Beginners' })];
    expect(findDivisionConflict(division({ label: 'Advanced' }), existing).kind).toBe('overlap');
    expect(findDivisionConflict(division({ label: ' beginners ' }), existing).kind).toBe(
      'duplicate',
    );
  });
});

describe('findFirstDuplicateDivision', () => {
  it('returns the index of the repeated row', () => {
    expect(
      findFirstDuplicateDivision([division(range(5, 7)), division(range(7, 7)), division(range(5, 7))]),
    ).toBe(2);
  });

  it('returns null when rows only overlap', () => {
    expect(findFirstDuplicateDivision([division(range(5, 7)), division(range(7, 7))])).toBeNull();
  });
});

describe('validateDivisionFields', () => {
  it('accepts a plain category', () => {
    expect(validateDivisionFields(division())).toBeNull();
  });

  it('rejects an out-of-range sum', () => {
    const base = { category_max: null, category_min: null };
    expect(validateDivisionFields(division({ ...base, category_sum: 19 }))).not.toBeNull();
    expect(validateDivisionFields(division({ ...base, category_sum: 13 }))).toBeNull();
  });

  it('rejects a row without any level', () => {
    expect(validateDivisionFields(division({ category_max: null, category_min: null }))).not.toBeNull();
  });

  it('rejects an inverted or impossible age bracket', () => {
    expect(validateDivisionFields(division({ age_min: 50, age_max: 40 }))).not.toBeNull();
    expect(validateDivisionFields(division({ age_min: 0 }))).not.toBeNull();
  });
});
