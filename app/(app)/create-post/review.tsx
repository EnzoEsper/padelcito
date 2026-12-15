import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from '@/tw';
import { SegmentedControl } from '@/features/matches/create-match/components/segmented-control';
import { CreatePostScreenShell } from '@/features/community/create-post/components/create-post-screen-shell';
import { CreatePostStepHeader } from '@/features/community/create-post/components/create-post-step-header';
import { useCreatePostFormContext } from '@/features/community/create-post/create-post-form-context';
import { buildPreviewPostSummary } from '@/features/community/create-post/build-post-preview';
import { PostSummaryCard } from '@/features/community/components/post-summary-card';
import { PostDetailContent } from '@/features/community/components/post-detail-content';
import { PostContactsPreview } from '@/features/community/components/post-contacts-detail-section';
import { CreatePostPublishButton } from '@/features/community/create-post/create-post-publish';
import { EditPostSaveButton } from '@/features/community/create-post/edit-post-save';
import { CreatePostPublishLimitNotice } from '@/features/community/create-post/components/create-post-publish-limit-notice';
import { useProfileContactGate } from '@/features/community/use-posts';
import { useProfile } from '@/features/profile/use-profile';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';

type PreviewMode = 'card' | 'page';

/** Optional details that make an event easier to find and trust; shown as gentle nudges. */
function listMissingOptionalDetails(form: CreatePostForm): string[] {
  const missing: string[] = [];
  if (form.imageUri === null) missing.push('Flyer');
  if (form.entryFeeText.trim().length === 0) missing.push('Entry fee');
  if (form.datePart !== null && !form.hasEventTime) missing.push('Start time');
  if (form.description.trim().length === 0) missing.push('Description');
  if (form.type === 'social' && form.divisions.length === 0) missing.push('Categories');
  return missing;
}

export default function CreatePostReviewScreen() {
  const router = useRouter();
  const form = useCreatePostFormContext();
  const contactGate = useProfileContactGate();
  const { data: profile } = useProfile();
  const [mode, setMode] = useState<PreviewMode>('card');

  const authorPhoneVerified = contactGate.data?.whatsappVerified === true;
  const authorName = profile?.display_name ?? null;

  const previewPost = useMemo(
    () =>
      buildPreviewPostSummary(form, null, {
        phoneE164: form.authorPhoneE164,
        verified: authorPhoneVerified,
      }),
    [form, authorPhoneVerified],
  );

  const missing = listMissingOptionalDetails(form);
  const pendingContacts = previewPost.contacts.filter((contact) => contact.confirmed_at === null);
  const isEditing = form.editing !== null;

  return (
    <CreatePostScreenShell
      footer={
        <View className="gap-3">
          {isEditing ? null : <CreatePostPublishLimitNotice compact />}
          <View className="flex-row gap-3">
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              className="h-14 px-6 rounded-2xl border border-neutral/15 bg-surface-1 items-center justify-center active:opacity-80"
            >
              <Text className="font-grotesk text-base font-semibold text-neutral/70">Edit</Text>
            </Pressable>
            {isEditing ? (
              <EditPostSaveButton form={form} onValidationFailed={() => router.back()} />
            ) : (
              <CreatePostPublishButton form={form} onValidationFailed={() => router.back()} />
            )}
          </View>
        </View>
      }
    >
      <CreatePostStepHeader
        step={isEditing ? 2 : 3}
        totalSteps={isEditing ? 2 : 3}
        title="Preview"
        subtitle={
          form.editing?.status === 'approved'
            ? 'This is how your event will look after saving.'
            : 'This is what players will see once a moderator approves it.'
        }
      />

      <View className="mb-4">
        <SegmentedControl
          options={[
            { value: 'card' as const, label: 'In the feed' },
            { value: 'page' as const, label: 'Event page' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>

      {mode === 'card' ? (
        <PostSummaryCard
          post={previewPost}
          localFlyerUri={form.imageUri}
          authorNameOverride={authorName}
          inset={false}
        />
      ) : (
        <View className="rounded-2xl border border-neutral/10 bg-background overflow-hidden pb-5">
          <PostDetailContent
            post={previewPost}
            localFlyerUri={form.imageUri}
            variant="preview"
            horizontalPadding={16}
          />
          <PostContactsPreview
            contacts={previewPost.contacts}
            authorName={authorName}
            horizontalPadding={16}
          />
        </View>
      )}

      {pendingContacts.length > 0 ? (
        <View className="flex-row items-start gap-2.5 rounded-xl bg-surface-1 border border-neutral/10 px-3.5 py-3 mt-4">
          <Ionicons
            name="shield-outline"
            size={16}
            color="rgba(228,228,228,0.60)"
            style={{ marginTop: 1 }}
          />
          <Text className="font-grotesk text-[13px] leading-[18px] text-neutral/60 flex-1">
            {pendingContacts.length === 1
              ? '1 organizer number is hidden from players until a moderator confirms it on WhatsApp.'
              : `${pendingContacts.length} organizer numbers are hidden from players until a moderator confirms them on WhatsApp.`}
          </Text>
        </View>
      ) : null}

      {missing.length > 0 ? (
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={`Optional details not added: ${missing.join(', ')}. Go back to add them.`}
          className="flex-row items-start gap-2.5 rounded-xl bg-surface-1 border border-neutral/10 px-3.5 py-3 mt-3"
        >
          <Ionicons
            name="bulb-outline"
            size={16}
            color="rgba(228,228,228,0.60)"
            style={{ marginTop: 1 }}
          />
          <View className="flex-1 gap-0.5">
            <Text className="font-grotesk text-[13px] font-semibold text-neutral/80">
              Optional, but players often ask
            </Text>
            <Text className="font-grotesk text-[13px] leading-[18px] text-neutral/55">
              {missing.join(' · ')}
            </Text>
          </View>
          <Text className="font-grotesk text-[13px] font-semibold text-[#8FA0E8]">Add</Text>
        </Pressable>
      ) : null}
    </CreatePostScreenShell>
  );
}
