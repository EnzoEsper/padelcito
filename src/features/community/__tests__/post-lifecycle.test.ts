import {
  COMMUNITY_POST_MAX_BUMPS,
  canEditPost,
  detectCriticalPostChanges,
  formatCriticalFieldList,
  getBumpEligibility,
  wasPostUnpublished,
  type PostEditSnapshot,
} from '@/features/community/post-lifecycle';

const NOW = new Date('2026-11-16T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

function iso(offsetHours: number): string {
  return new Date(NOW.getTime() + offsetHours * HOUR).toISOString();
}

const approvedPost = {
  status: 'approved' as const,
  event_start: iso(24 * 20),
  registration_deadline: null,
  bump_count: 0,
  bumped_at: null,
  published_at: iso(-24 * 4),
};

describe('getBumpEligibility', () => {
  it('allows a bump 72 h after publishing', () => {
    expect(getBumpEligibility(approvedPost, NOW)).toEqual({
      canBump: true,
      remaining: COMMUNITY_POST_MAX_BUMPS,
    });
  });

  it('counts the cooldown from publish when never bumped', () => {
    const result = getBumpEligibility({ ...approvedPost, published_at: iso(-24) }, NOW);
    expect(result).toMatchObject({ canBump: false, reason: 'cooldown' });
    if (!result.canBump) {
      expect(result.availableAt?.toISOString()).toBe(iso(48));
    }
  });

  it('counts the cooldown from the last bump', () => {
    const result = getBumpEligibility(
      { ...approvedPost, bumped_at: iso(-71), bump_count: 1 },
      NOW,
    );
    expect(result).toMatchObject({ canBump: false, reason: 'cooldown', remaining: 2 });
  });

  it('blocks once every bump is used', () => {
    expect(
      getBumpEligibility({ ...approvedPost, bump_count: COMMUNITY_POST_MAX_BUMPS }, NOW),
    ).toMatchObject({ canBump: false, reason: 'limit_reached', remaining: 0 });
  });

  it('blocks unpublished, started and closed-registration events', () => {
    expect(getBumpEligibility({ ...approvedPost, status: 'pending_review' }, NOW)).toMatchObject({
      reason: 'not_published',
    });
    expect(getBumpEligibility({ ...approvedPost, event_start: iso(-1) }, NOW)).toMatchObject({
      reason: 'started',
    });
    expect(
      getBumpEligibility({ ...approvedPost, registration_deadline: iso(-1) }, NOW),
    ).toMatchObject({ reason: 'registration_closed' });
  });

  it('allows events without a start date (trainings)', () => {
    expect(getBumpEligibility({ ...approvedPost, event_start: null }, NOW).canBump).toBe(true);
  });
});

describe('canEditPost / wasPostUnpublished', () => {
  it('allows edits until the event starts, never on archived posts', () => {
    expect(canEditPost({ status: 'approved', event_start: iso(1) }, NOW)).toBe(true);
    expect(canEditPost({ status: 'rejected', event_start: iso(-1) }, NOW)).toBe(false);
    expect(canEditPost({ status: 'pending_review', event_start: null }, NOW)).toBe(true);
    expect(canEditPost({ status: 'archived', event_start: iso(5) }, NOW)).toBe(false);
  });

  it('treats a rejected post with a publish date as a takedown', () => {
    expect(wasPostUnpublished({ status: 'rejected', published_at: iso(-5) })).toBe(true);
    expect(wasPostUnpublished({ status: 'rejected', published_at: null })).toBe(false);
    expect(wasPostUnpublished({ status: 'approved', published_at: iso(-5) })).toBe(false);
  });
});

describe('detectCriticalPostChanges', () => {
  const original: PostEditSnapshot = {
    type: 'tournament',
    subtype: 'americano',
    subtypeNote: null,
    title: 'Copa Otoño',
    imagePath: 'user/flyer.jpg',
    hasNewImage: false,
    venueName: 'Club Norte',
    formattedAddress: 'Av. Siempre Viva 123',
    coords: { lat: -34.6037, lng: -58.3816 },
    eventStart: '2026-12-01T21:00:00.000Z',
    eventEnd: null,
    eventStartHasTime: true,
    entryFee: 20000,
    feeUnit: 'per_pair',
    scoringFormat: 'two_sets_super_tiebreak',
    rulesImagePaths: ['user/rules.jpg'],
    newRulesImageCount: 0,
    divisions: [
      {
        gender: 'male',
        category_min: 5,
        category_max: 5,
        category_sum: null,
        age_min: null,
        age_max: null,
        label: null,
      },
    ],
  };

  it('ignores whitespace and equivalent timestamp formats', () => {
    expect(
      detectCriticalPostChanges(original, {
        ...original,
        title: '  Copa Otoño ',
        eventStart: '2026-12-01T18:00:00-03:00',
      }),
    ).toEqual([]);
  });

  it('flags every critical field that changed', () => {
    const changed = detectCriticalPostChanges(original, {
      ...original,
      title: 'Copa Primavera',
      eventStart: '2026-12-02T21:00:00.000Z',
      hasNewImage: true,
      divisions: [{ ...original.divisions[0]!, category_min: 6, category_max: 6 }],
    });
    expect(changed).toEqual(['title', 'flyer', 'schedule', 'categories']);
    expect(formatCriticalFieldList(changed)).toBe('Title, Flyer, Date and time and Categories');
  });

  it('flags removed rules images and moved locations', () => {
    expect(
      detectCriticalPostChanges(original, {
        ...original,
        rulesImagePaths: [],
        coords: { lat: -34.61, lng: -58.3816 },
      }),
    ).toEqual(['location', 'rulesImages']);
  });
});
