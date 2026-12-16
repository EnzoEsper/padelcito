import {
  buildFormStateFromPost,
  contactsDraftFromPost,
  isEditSessionLoaded,
  snapshotFromPost,
  snapshotFromUpdate,
} from '@/features/community/create-post/create-post-edit';
import { AUTHOR_ORGANIZER_KEY } from '@/features/community/create-post/create-post-organizers';
import { detectCriticalPostChanges } from '@/features/community/post-lifecycle';
import type { PostSummary } from '@/features/community/use-posts';

jest.mock('@/lib/post-storage', () => ({
  buildPostImageUrl: (path: string | null) => (path === null ? null : `https://cdn.test/${path}`),
}));

const AUTHOR_PHONE = '+5491123456789';
const OTHER_PHONE = '+5491198765432';

function contact(phone: string, position: number, label: string | null = null) {
  return {
    id: `c-${position}`,
    post_id: 'post-1',
    position,
    phone,
    label,
    is_author_phone: phone === AUTHOR_PHONE,
    confirmed_at: '2026-11-01T00:00:00Z',
    confirmed_by: null,
    created_at: '2026-11-01T00:00:00Z',
  };
}

const post = {
  id: 'post-1',
  author_id: 'user-1',
  status: 'approved',
  type: 'tournament',
  subtype: 'americano',
  subtype_note: null,
  title: 'Copa Otoño',
  description: 'Bring water',
  image_path: 'user-1/flyer.jpg',
  venue_name: 'Club Norte',
  formatted_address: 'Av. 123',
  // POINT(-58.3816 -34.6037) as hex EWKB, the way PostgREST returns geography.
  location: '0101000020E6100000A913D044D8304DC0304CA60A464D41C0',
  event_start: '2026-12-01T21:00:00+00:00',
  event_end: null,
  event_start_has_time: true,
  registration_deadline: '2026-11-28T02:59:59.999+00:00',
  entry_fee: 20000,
  fee_unit: 'per_pair',
  scoring_format: 'two_sets_super_tiebreak',
  golden_point: true,
  guaranteed_matches: 3,
  rules_note: null,
  rules_image_paths: ['user-1/rules.jpg'],
  tags: ['balls_included'],
  published_at: '2026-11-10T00:00:00+00:00',
  updated_at: '2026-11-15T10:11:12.123456+00:00',
  divisions: [
    {
      id: 'd-0',
      post_id: 'post-1',
      position: 0,
      gender: 'male',
      category_min: 5,
      category_max: 5,
      category_sum: null,
      age_min: null,
      age_max: null,
      label: null,
    },
  ],
  contacts: [contact(OTHER_PHONE, 0, 'Co-organizer'), contact(AUTHOR_PHONE, 1)],
} as unknown as PostSummary;

describe('contactsDraftFromPost', () => {
  it('recognizes the author number and keeps the main organizer', () => {
    const draft = contactsDraftFromPost(post, AUTHOR_PHONE);
    expect(draft.includeAuthor).toBe(true);
    expect(draft.extras).toHaveLength(1);
    expect(draft.extras[0]?.name).toBe('Co-organizer');
    expect(draft.extras[0]?.saved).toEqual({ phoneE164: OTHER_PHONE, confirmed: true });
    expect(draft.mainKey).toBe(draft.extras[0]?.key);
    expect(draft.mainKey).not.toBe(AUTHOR_ORGANIZER_KEY);
  });

  it('lists the author number as an extra when the profile number is unknown', () => {
    const draft = contactsDraftFromPost(post, null);
    expect(draft.includeAuthor).toBe(false);
    expect(draft.extras).toHaveLength(2);
  });
});

describe('isEditSessionLoaded', () => {
  const editing = { postId: 'post-1', sessionKey: 's1' };

  it('matches only the same post in the same opening of the editor', () => {
    expect(isEditSessionLoaded(editing, 'post-1', 's1')).toBe(true);
    expect(isEditSessionLoaded(editing, 'post-2', 's1')).toBe(false);
    expect(isEditSessionLoaded(null, 'post-1', 's1')).toBe(false);
  });

  it('reloads when the same post is opened again (stale updated_at caused false conflicts)', () => {
    expect(isEditSessionLoaded(editing, 'post-1', 's2')).toBe(false);
  });
});

describe('buildFormStateFromPost', () => {
  it('prefills the form and records the edit context', () => {
    const state = buildFormStateFromPost(post, AUTHOR_PHONE, {
      sessionKey: 's1',
      returnHref: '/(app)/post-detail?id=post-1',
    });
    expect(state.title).toBe('Copa Otoño');
    expect(state.coords?.lat).toBeCloseTo(-34.6037, 6);
    expect(state.hasEventTime).toBe(true);
    expect(state.timePart?.toISOString()).toBe('2026-12-01T21:00:00.000Z');
    expect(state.entryFeeText).toBe('20000');
    expect(state.existingRulesImagePaths).toEqual(['user-1/rules.jpg']);
    expect(state.imageUri).toBe('https://cdn.test/user-1/flyer.jpg');
    expect(state.expandedPanels).toMatchObject({ categories: true, price: true, rules: true });
    expect(state.editing).toMatchObject({
      postId: 'post-1',
      sessionKey: 's1',
      originalContactPhones: [OTHER_PHONE, AUTHOR_PHONE],
      status: 'approved',
      expectedUpdatedAt: '2026-11-15T10:11:12.123456+00:00',
      originalImagePath: 'user-1/flyer.jpg',
      returnHref: '/(app)/post-detail?id=post-1',
    });
  });

  it('round-trips without critical changes when nothing was edited', () => {
    const original = snapshotFromPost(post);
    const resubmitted = snapshotFromUpdate({
      type: post.type,
      subtype: post.subtype,
      subtypeNote: null,
      title: post.title,
      description: 'Changed description only',
      imagePath: post.image_path,
      venueName: post.venue_name,
      formattedAddress: post.formatted_address,
      coords: { lat: -34.6037, lng: -58.3816 },
      eventStart: '2026-12-01T21:00:00.000Z',
      eventEnd: null,
      eventStartHasTime: true,
      tags: [],
      scoringFormat: post.scoring_format,
      goldenPoint: true,
      guaranteedMatches: 3,
      rulesNote: 'New note',
      rulesImages: [],
      existingRulesImagePaths: ['user-1/rules.jpg'],
      entryFee: 20000,
      feeUnit: 'per_pair',
      registrationDeadline: null,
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
    });
    expect(detectCriticalPostChanges(original, resubmitted)).toEqual([]);
  });
});
