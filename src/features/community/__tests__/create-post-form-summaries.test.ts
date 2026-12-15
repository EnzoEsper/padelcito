import {
  formatTypeSubtypeLine,
  summarizeCategoriesPanel,
  summarizeDescriptionPanel,
  summarizePricePanel,
  summarizeRulesPanel,
  summarizeTagsPanel,
} from '@/features/community/create-post/create-post-form-summaries';

describe('summarizeCategoriesPanel', () => {
  it('explains the default when no category is set', () => {
    expect(summarizeCategoriesPanel([])).toBe('All levels welcome');
  });

  it('lists categories', () => {
    const summary = summarizeCategoriesPanel([
      {
        gender: 'male',
        category_max: 6,
        category_min: 6,
        category_sum: null,
        age_min: null,
        age_max: null,
        label: null,
      },
    ]);
    expect(summary).toContain('Men');
  });
});

describe('summarizePricePanel', () => {
  it('shows a hint when empty', () => {
    expect(
      summarizePricePanel({ entryFeeText: '', feeUnit: 'per_pair', registrationDatePart: null }),
    ).toContain('Entry fee');
  });

  it('shows free entry', () => {
    expect(
      summarizePricePanel({ entryFeeText: '0', feeUnit: 'per_pair', registrationDatePart: null }),
    ).toBe('Free entry');
  });

  it('shows the fee with its unit and the deadline', () => {
    const summary = summarizePricePanel({
      entryFeeText: '25000',
      feeUnit: 'per_pair',
      registrationDatePart: new Date(2026, 10, 20),
    });
    expect(summary).toContain('per pair');
    expect(summary).toContain('Closes');
  });
});

describe('summarizeRulesPanel', () => {
  it('shows a hint when nothing is set', () => {
    expect(
      summarizeRulesPanel({
        scoringFormat: null,
        goldenPoint: null,
        guaranteedMatches: null,
        rulesNote: '',
        rulesImagesCount: 0,
      }),
    ).toContain('Scoring');
  });

  it('lists what was chosen', () => {
    const summary = summarizeRulesPanel({
      scoringFormat: 'one_set_6',
      goldenPoint: true,
      guaranteedMatches: 3,
      rulesNote: 'TB at 5-5',
      rulesImagesCount: 2,
    });
    expect(summary).toContain('1 set to 6');
    expect(summary).toContain('Golden point');
    expect(summary).toContain('3 guaranteed');
    expect(summary).toContain('2 images');
  });
});

describe('summarizeDescriptionPanel and summarizeTagsPanel', () => {
  it('collapses whitespace in the description', () => {
    expect(summarizeDescriptionPanel('  Great\n\nprizes  ')).toBe('Great prizes');
  });

  it('caps the tag list', () => {
    expect(
      summarizeTagsPanel(['welcome_kit', 'hydration', 'food', 'drinks', 'trophies']),
    ).toMatch(/\+2$/);
  });
});

describe('formatTypeSubtypeLine', () => {
  it('uses the custom note for the Other format', () => {
    expect(formatTypeSubtypeLine('tournament', 'other', ' Round robin ')).toBe(
      'Tournament · Round robin',
    );
  });
});
