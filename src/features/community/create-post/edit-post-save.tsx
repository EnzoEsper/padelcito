import { useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { Pressable, Text } from '@/tw';
import { useAppAlert } from '@/components/app-alert-dialog';
import { getErrorMessage } from '@/lib/error-message';
import { logger } from '@/lib/logger';
import { buildPostImageUrl, uploadPostImage } from '@/lib/post-storage';
import { buildPostDetailRoute } from '@/features/community/post-display';
import {
  canEditPost,
  detectCriticalPostChanges,
  formatCriticalFieldList,
} from '@/features/community/post-lifecycle';
import { snapshotFromUpdate } from '@/features/community/create-post/create-post-edit';
import {
  usePostDetail,
  useProfileContactGate,
  useUpdatePost,
  type UpdatePostInput,
  type UpdatePostResult,
} from '@/features/community/use-posts';
import type { CreatePostForm } from '@/features/community/create-post/use-create-post-form';
import type { CreatePostValidationFailure } from '@/features/community/create-post/create-post-validation';
import type { CommunityPostStatus } from '@/features/community/post-display';

type EditPostSaveButtonProps = {
  form: CreatePostForm;
  onValidationFailed?: (failure: CreatePostValidationFailure) => void;
};

/** Error raised by update_community_post when someone changed the post meanwhile. */
const CONFLICT_CODE = 'PT409';

function savedCopy(
  previous: CommunityPostStatus,
  result: UpdatePostResult,
  newNumberCount: number,
): [string, string] {
  if (result.requiresReview) {
    return previous === 'approved'
      ? [
          'Sent for review',
          'Your event is hidden until a moderator approves the changes. You will get a notification.',
        ]
      : ['Sent for review', 'A moderator will check your event again. You will get a notification.'];
  }
  if (result.status === 'approved') {
    if (newNumberCount > 0) {
      return [
        'Changes saved',
        newNumberCount === 1
          ? 'Your event is still live. Players will see the new number once a moderator verifies it.'
          : 'Your event is still live. Players will see the new numbers once a moderator verifies them.',
      ];
    }
    return ['Changes saved', 'Players see the update right away.'];
  }
  return ['Changes saved', 'A moderator will review the updated event.'];
}

export function EditPostSaveButton({ form, onValidationFailed }: EditPostSaveButtonProps) {
  const router = useRouter();
  const appAlert = useAppAlert();
  const updatePost = useUpdatePost();
  const contactGate = useProfileContactGate();
  const [isSaving, setIsSaving] = useState(false);
  const editing = form.editing;
  const { refetch: refetchPost } = usePostDetail(editing?.postId ?? null);

  function leaveTo(href: string): void {
    if (router.canDismiss()) {
      router.dismissAll();
    }
    router.replace(href as Href);
    // The form outlives these screens; clear it so nothing from this session is reused.
    form.reset();
  }

  async function loadLatest(): Promise<void> {
    if (editing === null) return;
    setIsSaving(true);
    try {
      const response = await refetchPost();
      if (!response.isSuccess) {
        appAlert('Could not load the event', 'Check your connection and try again.');
        return;
      }
      if (!canEditPost(response.data, new Date())) {
        leaveTo(buildPostDetailRoute(editing.postId));
        return;
      }
      form.loadPost(response.data, {
        sessionKey: editing.sessionKey,
        returnHref: editing.returnHref,
      });
      router.back();
    } finally {
      setIsSaving(false);
    }
  }

  async function submit(input: Omit<UpdatePostInput, 'imagePath'>, keptImagePath: string | null) {
    if (editing === null) return;
    setIsSaving(true);
    try {
      let imagePath = keptImagePath;
      if (form.imageBase64 !== null && form.imageMimeType !== null) {
        const userId = contactGate.data?.userId;
        if (userId === undefined) throw new Error('Not authenticated');
        imagePath = await uploadPostImage(userId, form.imageBase64, form.imageMimeType);
      }

      const result = await updatePost.mutateAsync({ ...input, imagePath });

      const newNumberCount = input.contacts.filter(
        (contact) =>
          contact.phone !== form.authorPhoneE164 &&
          !editing.originalContactPhones.includes(contact.phone),
      ).length;
      leaveTo(editing.returnHref ?? buildPostDetailRoute(editing.postId));
      const [title, body] = savedCopy(editing.status, result, newNumberCount);
      appAlert(title, body);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (code === CONFLICT_CODE) {
        logger.warn('edit post conflict', editing.postId);
        appAlert(
          'This event has a newer version',
          'It was updated after you opened the editor. Load the latest version to continue. Your unsaved changes will be lost.',
          [
            { text: 'Keep editing', style: 'cancel' },
            { text: 'Load latest', onPress: () => void loadLatest() },
          ],
        );
      } else {
        logger.error('edit post failed', error);
        appAlert('Could not save', getErrorMessage(error, 'Try again in a moment.'));
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleSave(): void {
    if (editing === null || isSaving) return;
    if (contactGate.data?.isBanned === true) {
      appAlert('Cannot save', 'Your account cannot edit community posts.');
      return;
    }

    const result = form.buildSubmitInput();
    if (!result.ok) {
      if (onValidationFailed !== undefined) onValidationFailed(result);
      else appAlert('Cannot save', result.message);
      return;
    }

    const hasNewImage = form.imageBase64 !== null;
    const originalImageUrl = buildPostImageUrl(editing.originalImagePath);
    if (!hasNewImage && form.imageUri !== null && form.imageUri !== originalImageUrl) {
      appAlert('Image upload issue', 'Re-select your flyer and try again.');
      return;
    }
    const keptImagePath = hasNewImage || form.imageUri === null ? null : editing.originalImagePath;

    const { imageUri: _imageUri, ...rest } = result.input;
    void _imageUri;
    const input: Omit<UpdatePostInput, 'imagePath'> = {
      ...rest,
      postId: editing.postId,
      expectedUpdatedAt: editing.expectedUpdatedAt,
    };

    const critical = detectCriticalPostChanges(editing.original, {
      ...snapshotFromUpdate({ ...input, imagePath: keptImagePath }),
      hasNewImage,
    });

    if (editing.status === 'approved' && critical.length > 0) {
      appAlert(
        'Send for review again?',
        `Changing ${formatCriticalFieldList(critical).toLowerCase()} hides your event from players until a moderator approves it again.`,
        [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Save and send', onPress: () => void submit(input, keptImagePath) },
        ],
      );
      return;
    }

    void submit(input, keptImagePath);
  }

  const label =
    editing?.status === 'rejected' ? 'Save and resubmit' : isSaving ? 'Saving…' : 'Save changes';

  return (
    <Pressable
      onPress={handleSave}
      disabled={isSaving}
      accessibilityRole="button"
      className="h-14 rounded-2xl bg-primary border border-primary-hi items-center justify-center flex-1"
      style={{ opacity: isSaving ? 0.7 : 1 }}
    >
      <Text className="font-grotesk text-base font-bold text-neutral">
        {isSaving ? 'Saving…' : label}
      </Text>
    </Pressable>
  );
}
