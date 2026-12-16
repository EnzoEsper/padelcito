import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bannedUserKeys } from '@/features/safety/use-banned-users';
import { userReportKeys } from '@/features/safety/use-user-reports';
import {
  ensurePadelSport,
  PADEL_SPORT_SLUG,
  UnsupportedSportError,
} from '@/lib/padel-sport';
import { roundCoordsForKey, type Coords } from '@/lib/location';
import { supabase } from '@/lib/supabase';
import {
  POST_DISCOVERY_RADIUS_M,
  normalizeCommunityPostDivision,
  type CommunityPostContactInput,
  type CommunityPostContactRow,
  type CommunityPostDivisionInput,
  type CommunityPostDivisionRow,
} from '@/features/community/post-display';
import type { Database, Json } from '@/types/database';
import { uploadPostImage } from '@/lib/post-storage';
import { logger } from '@/lib/logger';

type CommunityPostRow = Database['public']['Tables']['community_posts']['Row'];
type CommunityPostInsert = Database['public']['Tables']['community_posts']['Insert'];
type CommunityPostType = Database['public']['Enums']['community_post_type'];
type CommunityPostSubtype = Database['public']['Enums']['community_post_subtype'];
type CommunityPostTag = Database['public']['Enums']['community_post_tag'];
type CommunityPostScoringFormat = Database['public']['Enums']['community_post_scoring_format'];
type CommunityPostFeeUnit = Database['public']['Enums']['community_post_fee_unit'];
type CommunityPostStatus = Database['public']['Enums']['community_post_status'];
type CommunityPostReportReason = Database['public']['Enums']['community_post_report_reason'];
type PublicProfileRow = Database['public']['Views']['public_profiles']['Row'];
type SportRow = Database['public']['Tables']['sports']['Row'];

export type PostEventDetails = {
  subtype: CommunityPostSubtype | null;
  subtypeNote: string | null;
  tags: CommunityPostTag[];
  scoringFormat: CommunityPostScoringFormat | null;
  goldenPoint: boolean | null;
  guaranteedMatches: number | null;
  rulesNote: string | null;
  entryFee: number | null;
  feeUnit: CommunityPostFeeUnit | null;
  registrationDeadline: string | null;
  divisions: CommunityPostDivisionInput[];
};

export type PostSummary = CommunityPostRow & {
  author: PublicProfileRow | null;
  sport: SportRow | null;
  distanceM?: number;
  divisions: CommunityPostDivisionRow[];
  contacts: CommunityPostContactRow[];
};

export type PostDetail = PostSummary & {
  currentUserId: string;
  isAuthor: boolean;
  isModerator: boolean;
};

export type RulesImageUpload = {
  base64: string;
  mimeType: string;
};

export type CreatePostInput = {
  type: CommunityPostType;
  title: string;
  description: string | null;
  imagePath: string | null;
  venueName: string | null;
  formattedAddress: string | null;
  coords: Coords;
  eventStart: string | null;
  eventEnd: string | null;
  /** False for date-only events (no start time shown). */
  eventStartHasTime: boolean;
  contacts: CommunityPostContactInput[];
  subtype: CommunityPostSubtype | null;
  subtypeNote: string | null;
  tags: CommunityPostTag[];
  scoringFormat: CommunityPostScoringFormat | null;
  goldenPoint: boolean | null;
  guaranteedMatches: number | null;
  rulesNote: string | null;
  rulesImages: RulesImageUpload[];
  entryFee: number | null;
  feeUnit: CommunityPostFeeUnit | null;
  registrationDeadline: string | null;
  divisions: CommunityPostDivisionInput[];
};

export type UpdatePostInput = {
  postId: string;
  type: CommunityPostType;
  title: string;
  description: string | null;
  imagePath: string | null;
  venueName: string | null;
  formattedAddress: string | null;
  coords: Coords;
  eventStart: string | null;
  eventEnd: string | null;
  eventStartHasTime: boolean;
  /** Raw `updated_at` string the editor was opened with (optimistic concurrency). */
  expectedUpdatedAt: string;
  subtype: CommunityPostSubtype | null;
  subtypeNote: string | null;
  tags: CommunityPostTag[];
  scoringFormat: CommunityPostScoringFormat | null;
  goldenPoint: boolean | null;
  guaranteedMatches: number | null;
  rulesNote: string | null;
  rulesImages: RulesImageUpload[];
  existingRulesImagePaths: string[];
  entryFee: number | null;
  feeUnit: CommunityPostFeeUnit | null;
  registrationDeadline: string | null;
  divisions: CommunityPostDivisionInput[];
  contacts: CommunityPostContactInput[];
};

export type ModeratePostInput =
  | { postId: string; status: 'approved' }
  /** Covers both rejecting a submission and unpublishing a live post; the reason is required. */
  | { postId: string; status: 'rejected'; rejectionReason: string };

export type UpdatePostResult = {
  status: CommunityPostStatus;
  /** True when the save moved the post into the review queue. */
  requiresReview: boolean;
};

export type BumpPostResult = {
  bumpedAt: string;
  bumpCount: number;
  nextBumpAt: string | null;
};

/** `default`: distance (nearby) or event date (all events). `recent`: last bump / publish. */
export type PostFeedSort = 'default' | 'recent';

export type ReportPostInput = {
  postId: string;
  reason: CommunityPostReportReason;
  comment?: string | null;
};

export const postKeys = {
  all: ['community_posts'] as const,
  nearbyPrefix: ['community_posts', 'nearby', PADEL_SPORT_SLUG] as const,
  nearby: (coords: Coords, typeFilter: CommunityPostType | 'all', sort: PostFeedSort) =>
    [...postKeys.nearbyPrefix, roundCoordsForKey(coords), typeFilter, sort] as const,
  allEventsPrefix: ['community_posts', 'all-events', PADEL_SPORT_SLUG] as const,
  allEvents: (typeFilter: CommunityPostType | 'all', sort: PostFeedSort) =>
    [...postKeys.allEventsPrefix, typeFilter, sort] as const,
  detail: (postId: string) => ['community_posts', postId] as const,
  mine: ['community_posts', 'mine'] as const,
  moderation: ['community_posts', 'moderation'] as const,
  /** Child of `moderation`, so every moderation invalidation also refreshes it. */
  moderationUnconfirmedContacts: ['community_posts', 'moderation', 'unconfirmed-contacts'] as const,
  publishLimits: ['community_posts', 'publish-limits'] as const,
};

/** Matches enforce_community_post_limits() in Postgres. */
export const COMMUNITY_POST_MAX_PENDING_REVIEW = 2;
export const COMMUNITY_POST_MAX_PER_24H = 5;

export type CommunityPublishLimits = {
  pendingReviewCount: number;
  postsLast24Hours: number;
  canPublish: boolean;
  pendingReviewBlocked: boolean;
  dailyLimitBlocked: boolean;
};

async function fetchCommunityPublishLimits(userId: string): Promise<CommunityPublishLimits> {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [pendingResult, recentResult] = await Promise.all([
    supabase
      .from('community_posts')
      .select('*', { count: 'exact', head: true })
      .eq('author_id', userId)
      .eq('status', 'pending_review'),
    supabase
      .from('community_posts')
      .select('*', { count: 'exact', head: true })
      .eq('author_id', userId)
      .gte('created_at', since24h),
  ]);

  if (pendingResult.error !== null) throw pendingResult.error;
  if (recentResult.error !== null) throw recentResult.error;

  const pendingReviewCount = pendingResult.count ?? 0;
  const postsLast24Hours = recentResult.count ?? 0;
  const pendingReviewBlocked = pendingReviewCount >= COMMUNITY_POST_MAX_PENDING_REVIEW;
  const dailyLimitBlocked = postsLast24Hours >= COMMUNITY_POST_MAX_PER_24H;

  return {
    pendingReviewCount,
    postsLast24Hours,
    canPublish: !pendingReviewBlocked && !dailyLimitBlocked,
    pendingReviewBlocked,
    dailyLimitBlocked,
  };
}

export function useCommunityPublishLimits() {
  return useQuery({
    queryKey: postKeys.publishLimits,
    queryFn: async (): Promise<CommunityPublishLimits> => {
      const userId = await getCurrentUserId();
      return fetchCommunityPublishLimits(userId);
    },
    staleTime: 1000 * 15,
  });
}

async function getCurrentUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error !== null || user === null) {
    throw new Error('Not authenticated');
  }

  return user.id;
}

function geographyPoint(coords: Coords): unknown {
  return `POINT(${coords.lng} ${coords.lat})` as unknown;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.length > 0)));
}

async function fetchPublicProfilesByIds(ids: string[]): Promise<Map<string, PublicProfileRow>> {
  const uniqueIds = unique(ids);
  if (uniqueIds.length === 0) return new Map();

  const { data, error } = await supabase
    .from('public_profiles')
    .select('*')
    .in('id', uniqueIds);

  if (error !== null) throw error;
  const map = new Map<string, PublicProfileRow>();
  for (const profile of data ?? []) {
    if (profile.id !== null) {
      map.set(profile.id, profile);
    }
  }
  return map;
}

async function fetchSportsByIds(ids: string[]): Promise<Map<string, SportRow>> {
  const uniqueIds = unique(ids);
  if (uniqueIds.length === 0) return new Map();

  const { data, error } = await supabase.from('sports').select('*').in('id', uniqueIds);
  if (error !== null) throw error;
  return new Map((data ?? []).map((sport) => [sport.id, sport]));
}

async function fetchProfileRole(userId: string): Promise<{
  role: Database['public']['Enums']['user_role'];
  bannedAt: string | null;
}> {
  const { data, error } = await supabase
    .from('profiles')
    .select('role, banned_at')
    .eq('id', userId)
    .single();

  if (error !== null) throw error;
  return {
    role: data.role,
    bannedAt: data.banned_at,
  };
}

async function fetchProfileContact(userId: string): Promise<{
  whatsappPhone: string | null;
  whatsappVerified: boolean;
}> {
  const { data, error } = await supabase
    .from('profiles')
    .select('whatsapp_phone, whatsapp_verified_at')
    .eq('id', userId)
    .single();

  if (error !== null) throw error;
  return {
    whatsappPhone: data.whatsapp_phone,
    whatsappVerified: data.whatsapp_verified_at !== null,
  };
}

function isModeratorRole(role: Database['public']['Enums']['user_role']): boolean {
  return role === 'moderator' || role === 'admin';
}

async function fetchContactsByPostIds(
  postIds: string[],
): Promise<Map<string, CommunityPostContactRow[]>> {
  const uniqueIds = unique(postIds);
  const map = new Map<string, CommunityPostContactRow[]>();
  if (uniqueIds.length === 0) return map;

  const { data, error } = await supabase
    .from('community_post_contacts')
    .select('*')
    .in('post_id', uniqueIds)
    .order('position', { ascending: true });

  if (error !== null) throw error;

  for (const row of data ?? []) {
    const list = map.get(row.post_id) ?? [];
    list.push(row);
    map.set(row.post_id, list);
  }
  return map;
}

async function fetchDivisionsByPostIds(
  postIds: string[],
): Promise<Map<string, CommunityPostDivisionRow[]>> {
  const uniqueIds = unique(postIds);
  const map = new Map<string, CommunityPostDivisionRow[]>();
  if (uniqueIds.length === 0) return map;

  const { data, error } = await supabase
    .from('community_post_divisions')
    .select('*')
    .in('post_id', uniqueIds)
    .order('position', { ascending: true });

  if (error !== null) throw error;

  for (const row of data ?? []) {
    const list = map.get(row.post_id) ?? [];
    list.push(row);
    map.set(row.post_id, list);
  }
  return map;
}

function divisionsToRpcPayload(divisions: CommunityPostDivisionInput[]): Json {
  return divisions.map((division) => {
    const normalized = normalizeCommunityPostDivision(division);
    return {
      gender: normalized.gender,
      category_min: normalized.category_min,
      category_max: normalized.category_max,
      category_sum: normalized.category_sum,
      age_min: normalized.age_min,
      age_max: normalized.age_max,
      label: normalized.label,
    };
  }) as Json;
}

function contactsToRpcPayload(contacts: CommunityPostContactInput[]): Json {
  return contacts.map((contact) => ({
    phone: contact.phone,
    label: contact.label,
  })) as Json;
}

function buildEventPatch(input: PostEventDetails): Partial<CommunityPostInsert> {
  return {
    subtype: input.subtype,
    subtype_note: input.subtypeNote,
    tags: input.tags,
    scoring_format: input.scoringFormat,
    golden_point: input.goldenPoint,
    guaranteed_matches: input.guaranteedMatches,
    rules_note: input.rulesNote?.trim() || null,
    entry_fee: input.entryFee,
    fee_unit: input.feeUnit,
    registration_deadline: input.registrationDeadline,
  };
}

async function uploadRulesImages(
  userId: string,
  uploads: RulesImageUpload[],
): Promise<string[]> {
  const paths: string[] = [];
  for (const upload of uploads) {
    const path = await uploadPostImage(userId, upload.base64, upload.mimeType);
    paths.push(path);
  }
  return paths;
}

async function syncPostDivisions(
  postId: string,
  divisions: CommunityPostDivisionInput[],
): Promise<void> {
  const { error } = await supabase.rpc('set_community_post_divisions', {
    p_post_id: postId,
    p_divisions: divisionsToRpcPayload(divisions),
  });
  if (error !== null) throw error;
}

async function syncPostContacts(
  postId: string,
  contacts: CommunityPostContactInput[],
): Promise<void> {
  const { error } = await supabase.rpc('set_community_post_contacts', {
    p_post_id: postId,
    p_contacts: contactsToRpcPayload(contacts),
  });
  if (error !== null) throw error;
}

async function hydratePostSummaries(
  rows: CommunityPostRow[],
  distanceById?: Map<string, number>,
): Promise<PostSummary[]> {
  const authorIds = rows.map((row) => row.author_id);
  const sportIds = rows.map((row) => row.sport_id);
  const postIds = rows.map((row) => row.id);
  const [authors, sports, divisionsByPost, contactsByPost] = await Promise.all([
    fetchPublicProfilesByIds(authorIds),
    fetchSportsByIds(sportIds),
    fetchDivisionsByPostIds(postIds),
    fetchContactsByPostIds(postIds),
  ]);

  return rows.map((row) => ({
    ...row,
    author: authors.get(row.author_id) ?? null,
    sport: sports.get(row.sport_id) ?? null,
    distanceM: distanceById?.get(row.id),
    divisions: divisionsByPost.get(row.id) ?? [],
    contacts: contactsByPost.get(row.id) ?? [],
  }));
}

function assertPadelPost(
  post: CommunityPostRow,
  padelSportId: string,
): void {
  if (post.sport_id !== padelSportId) {
    throw new UnsupportedSportError();
  }
}

export function useNearbyPosts(
  coords: Coords | null,
  typeFilter: CommunityPostType | 'all',
  sort: PostFeedSort = 'default',
) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey:
      coords !== null
        ? postKeys.nearby(coords, typeFilter, sort)
        : postKeys.nearbyPrefix,
    enabled: coords !== null,
    queryFn: async (): Promise<PostSummary[]> => {
      if (coords === null) return [];

      const padelSport = await ensurePadelSport(queryClient);
      const { data: nearby, error: nearbyError } = await supabase.rpc('nearby_community_posts', {
        p_lat: coords.lat,
        p_lng: coords.lng,
        p_radius_m: POST_DISCOVERY_RADIUS_M,
        p_sport_id: padelSport.id,
        p_type: typeFilter === 'all' ? undefined : typeFilter,
        p_sort: sort === 'recent' ? 'recent' : 'distance',
      });

      if (nearbyError !== null) throw nearbyError;
      if (nearby === null || nearby.length === 0) return [];

      const ids = nearby.map((row) => row.id);
      const distanceById = new Map(nearby.map((row) => [row.id, row.distance_m]));

      const { data: posts, error } = await supabase
        .from('community_posts')
        .select('*')
        .in('id', ids)
        .eq('status', 'approved');

      if (error !== null) throw error;

      const order = new Map(ids.map((id, index) => [id, index]));
      const sorted = [...(posts ?? [])].sort(
        (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
      );

      return hydratePostSummaries(sorted, distanceById);
    },
  });
}

export function useAllPosts(typeFilter: CommunityPostType | 'all', sort: PostFeedSort = 'default') {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: postKeys.allEvents(typeFilter, sort),
    queryFn: async (): Promise<PostSummary[]> => {
      const padelSport = await ensurePadelSport(queryClient);
      const nowIso = new Date().toISOString();

      let query = supabase
        .from('community_posts')
        .select('*')
        .eq('status', 'approved')
        .eq('sport_id', padelSport.id)
        .or(`event_end.is.null,event_end.gte.${nowIso}`);

      query =
        sort === 'recent'
          ? query
              .order('feed_ranked_at', { ascending: false, nullsFirst: false })
              .order('created_at', { ascending: false })
          : query
              .order('event_start', { ascending: true, nullsFirst: false })
              .order('created_at', { ascending: false });

      if (typeFilter !== 'all') {
        query = query.eq('type', typeFilter);
      }

      const { data, error } = await query;
      if (error !== null) throw error;
      return hydratePostSummaries(data ?? []);
    },
  });
}

export function usePostDetail(postId: string | null) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: postKeys.detail(postId ?? ''),
    enabled: postId !== null && postId.length > 0,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 3000),
    queryFn: async (): Promise<PostDetail> => {
      if (postId === null || postId.length === 0) {
        throw new Error('Missing post id');
      }

      const userId = await getCurrentUserId();
      const [padelSport, roleInfo] = await Promise.all([
        ensurePadelSport(queryClient),
        fetchProfileRole(userId),
      ]);

      const { data, error } = await supabase
        .from('community_posts')
        .select('*')
        .eq('id', postId)
        .single();

      if (error !== null) throw error;
      assertPadelPost(data, padelSport.id);

      const [summary] = await hydratePostSummaries([data]);

      return {
        ...summary,
        currentUserId: userId,
        isAuthor: data.author_id === userId,
        isModerator: isModeratorRole(roleInfo.role),
      };
    },
  });
}

export function useMyPosts() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: postKeys.mine,
    queryFn: async (): Promise<PostSummary[]> => {
      const [userId, padelSport] = await Promise.all([
        getCurrentUserId(),
        ensurePadelSport(queryClient),
      ]);

      const { data, error } = await supabase
        .from('community_posts')
        .select('*')
        .eq('author_id', userId)
        .eq('sport_id', padelSport.id)
        .order('created_at', { ascending: false });

      if (error !== null) throw error;
      return hydratePostSummaries(data ?? []);
    },
  });
}

export function useModerationQueue(options?: { enabled?: boolean }) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: postKeys.moderation,
    enabled: options?.enabled ?? true,
    queryFn: async (): Promise<PostSummary[]> => {
      const userId = await getCurrentUserId();
      const [padelSport, roleInfo] = await Promise.all([
        ensurePadelSport(queryClient),
        fetchProfileRole(userId),
      ]);

      if (!isModeratorRole(roleInfo.role)) {
        throw new Error('Moderator access required');
      }

      const { data, error } = await supabase
        .from('community_posts')
        .select('*')
        .eq('sport_id', padelSport.id)
        .in('status', ['pending_review', 'rejected'])
        .order('report_count', { ascending: false })
        .order('created_at', { ascending: true });

      if (error !== null) throw error;
      return hydratePostSummaries(data ?? []);
    },
  });
}

function stripPendingEmbed({
  pending,
  ...row
}: CommunityPostRow & { pending: unknown }): CommunityPostRow {
  void pending;
  return row;
}

/**
 * Live (approved, not yet finished) events that still have organizer numbers awaiting
 * moderator verification. Derived from contact state, never from a stored flag.
 */
export function useUnconfirmedContactsQueue(options?: { enabled?: boolean }) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: postKeys.moderationUnconfirmedContacts,
    enabled: options?.enabled ?? true,
    queryFn: async (): Promise<PostSummary[]> => {
      const userId = await getCurrentUserId();
      const [padelSport, roleInfo] = await Promise.all([
        ensurePadelSport(queryClient),
        fetchProfileRole(userId),
      ]);

      if (!isModeratorRole(roleInfo.role)) {
        throw new Error('Moderator access required');
      }

      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const nowIso = now.toISOString();
      const todayIso = startOfToday.toISOString();

      // `!inner` + embedded filter = semi-join: only posts with ≥1 unconfirmed contact.
      // Served by the partial index idx_community_post_contacts_unconfirmed; RLS applies.
      const { data, error } = await supabase
        .from('community_posts')
        .select('*, pending:community_post_contacts!inner(id)')
        .eq('sport_id', padelSport.id)
        .eq('status', 'approved')
        .is('pending.confirmed_at', null)
        .or(
          `event_end.gte."${nowIso}",and(event_end.is.null,or(event_start.gte."${todayIso}",event_start.is.null))`,
        )
        .order('event_start', { ascending: true, nullsFirst: false });

      if (error !== null) throw error;
      return hydratePostSummaries((data ?? []).map(stripPendingEmbed));
    },
  });
}

export function useProfileContactGate() {
  return useQuery({
    queryKey: ['profile', 'contact-gate'],
    queryFn: async () => {
      const userId = await getCurrentUserId();
      const contact = await fetchProfileContact(userId);
      const roleInfo = await fetchProfileRole(userId);
      return {
        userId,
        whatsappPhone: contact.whatsappPhone,
        whatsappVerified: contact.whatsappVerified,
        isBanned: roleInfo.bannedAt !== null,
        role: roleInfo.role,
        isModerator: isModeratorRole(roleInfo.role),
      };
    },
    staleTime: 1000 * 30,
  });
}

export function useAttachPostImage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { postId: string; imagePath: string }) => {
      const { data, error } = await supabase
        .from('community_posts')
        .update({ image_path: input.imagePath })
        .eq('id', input.postId)
        .select('id')
        .single();

      if (error !== null) throw error;
      return data.id;
    },
    onSuccess: async (_id, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(input.postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
      ]);
    },
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreatePostInput) => {
      const [userId, padelSport] = await Promise.all([
        getCurrentUserId(),
        ensurePadelSport(queryClient),
      ]);

      const rulesPaths =
        input.rulesImages.length > 0
          ? await uploadRulesImages(userId, input.rulesImages)
          : [];

      const insert: CommunityPostInsert = {
        author_id: userId,
        sport_id: padelSport.id,
        type: input.type,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        image_path: input.imagePath,
        venue_name: input.venueName?.trim() || null,
        formatted_address: input.formattedAddress?.trim() || null,
        location: geographyPoint(input.coords),
        event_start: input.eventStart,
        event_end: input.eventEnd,
        event_start_has_time: input.eventStartHasTime,
        status: 'pending_review',
        rules_image_paths: rulesPaths,
        ...buildEventPatch(input),
      };

      const { data, error } = await supabase
        .from('community_posts')
        .insert(insert)
        .select('id')
        .single();

      if (error !== null) throw error;

      const postId = data.id;
      try {
        await Promise.all([
          syncPostDivisions(postId, input.divisions),
          syncPostContacts(postId, input.contacts),
        ]);
      } catch (syncError) {
        const { error: deleteError } = await supabase
          .from('community_posts')
          .delete()
          .eq('id', postId);
        if (deleteError !== null) {
          logger.error('rollback community post after sync failure', deleteError);
        }
        throw syncError;
      }
      return postId;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
        queryClient.invalidateQueries({ queryKey: postKeys.publishLimits }),
      ]);
    },
  });
}

export function useUpdatePost() {
  const queryClient = useQueryClient();

  return useMutation({
    /**
     * One transaction in `update_community_post`: the server classifies the change, keeps a
     * published post live for safe edits and sends it back to review for critical ones.
     */
    mutationFn: async (input: UpdatePostInput): Promise<UpdatePostResult> => {
      await ensurePadelSport(queryClient);

      const userId = await getCurrentUserId();
      const newRulesPaths =
        input.rulesImages.length > 0
          ? await uploadRulesImages(userId, input.rulesImages)
          : [];
      const rulesImagePaths = [...input.existingRulesImagePaths, ...newRulesPaths].slice(0, 3);

      const patch = {
        type: input.type,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        image_path: input.imagePath,
        venue_name: input.venueName?.trim() || null,
        formatted_address: input.formattedAddress?.trim() || null,
        location: geographyPoint(input.coords),
        event_start: input.eventStart,
        event_end: input.eventEnd,
        event_start_has_time: input.eventStartHasTime,
        rules_image_paths: rulesImagePaths,
        ...buildEventPatch(input),
      };

      const { data, error } = await supabase.rpc('update_community_post', {
        p_post_id: input.postId,
        p_patch: patch as Json,
        p_divisions: divisionsToRpcPayload(input.divisions),
        p_contacts: contactsToRpcPayload(input.contacts),
        p_expected_updated_at: input.expectedUpdatedAt,
      });

      if (error !== null) throw error;
      const row = data?.[0];
      if (row === undefined) throw new Error('Could not save the event.');
      return { status: row.status, requiresReview: row.requires_review };
    },
    onSuccess: async () => {
      // Every post key shares the `community_posts` prefix (detail, lists, mine, moderation).
      await queryClient.invalidateQueries({ queryKey: postKeys.all });
    },
  });
}

export function useBumpPost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (postId: string): Promise<BumpPostResult> => {
      const { data, error } = await supabase.rpc('bump_community_post', { p_post_id: postId });
      if (error !== null) throw error;
      const row = data?.[0];
      if (row === undefined) throw new Error('Could not bump the event.');
      return { bumpedAt: row.bumped_at, bumpCount: row.bump_count, nextBumpAt: row.next_bump_at };
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: postKeys.all });
    },
  });
}

export function useSetContactConfirmed() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { contactId: string; confirmed: boolean; postId: string }) => {
      const { error } = await supabase.rpc('set_community_post_contact_confirmed', {
        p_contact_id: input.contactId,
        p_confirmed: input.confirmed,
      });
      if (error !== null) throw error;
      return input;
    },
    onSuccess: async (_id, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(input.postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
      ]);
    },
  });
}

/** Moderator-only: drops an organizer number from a post (e.g. one that could not be verified). */
export function useRemovePostContact() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { contactId: string; postId: string }) => {
      const { error } = await supabase.rpc('remove_community_post_contact', {
        p_contact_id: input.contactId,
      });
      if (error !== null) throw error;
      return input;
    },
    onSuccess: async (_result, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(input.postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
      ]);
    },
  });
}

export function useModeratePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ModeratePostInput) => {
      let patch: { status: CommunityPostStatus; rejection_reason: string | null };
      if (input.status === 'approved') {
        patch = { status: 'approved', rejection_reason: null };
      } else {
        const reason = input.rejectionReason.trim();
        // The database rejects an empty reason too; fail fast with the same message.
        if (reason.length === 0) {
          throw new Error('A reason is required to reject or unpublish a community post');
        }
        patch = { status: 'rejected', rejection_reason: reason };
      }

      const { data, error } = await supabase
        .from('community_posts')
        .update(patch)
        .eq('id', input.postId)
        .select('id')
        .single();

      if (error !== null) throw error;
      return data.id;
    },
    onSuccess: async (_id, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(input.postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
      ]);
    },
  });
}

export function useReportPost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ReportPostInput) => {
      const userId = await getCurrentUserId();

      const { error } = await supabase.from('community_post_reports').insert({
        community_post_id: input.postId,
        reporter_id: userId,
        reason: input.reason,
        comment: input.comment?.trim() || null,
      });

      if (error !== null) throw error;
      return input.postId;
    },
    onSuccess: async (_id, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(input.postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
      ]);
    },
  });
}

export function useBanPostAuthor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { userId: string; banned: boolean }) => {
      const { error } = await supabase.rpc('set_user_banned', {
        p_user_id: input.userId,
        p_banned: input.banned,
      });

      if (error !== null) throw error;
      return input.userId;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.moderation }),
        queryClient.invalidateQueries({ queryKey: userReportKeys.all }),
        queryClient.invalidateQueries({ queryKey: bannedUserKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['profile'] }),
      ]);
    },
  });
}

export function useArchivePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (postId: string) => {
      const { data, error } = await supabase
        .from('community_posts')
        .update({ status: 'archived' })
        .eq('id', postId)
        .select('id')
        .single();

      if (error !== null) throw error;
      return data.id;
    },
    onSuccess: async (postId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: postKeys.detail(postId) }),
        queryClient.invalidateQueries({ queryKey: postKeys.all }),
        queryClient.invalidateQueries({ queryKey: postKeys.mine }),
      ]);
    },
  });
}
