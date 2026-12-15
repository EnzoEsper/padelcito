import { useCallback, useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Text, Pressable, View } from '@/tw';
import { CreatePostScreenShell } from '@/features/community/create-post/components/create-post-screen-shell';
import { CreatePostStepHeader } from '@/features/community/create-post/components/create-post-step-header';
import { useCreatePostFormContext } from '@/features/community/create-post/create-post-form-context';
import { PostTypeFormatStep } from '@/features/community/create-post/post-type-format-step';
import {
  CreatePostPublishLimitNotice,
  useCreatePostPublishBlocked,
} from '@/features/community/create-post/components/create-post-publish-limit-notice';
import { useCreatePostExitGuard } from '@/features/community/create-post/use-create-post-discard-guard';
import { isCreatePostFormDirty } from '@/features/community/create-post/use-create-post-form';
import { canEditPost } from '@/features/community/post-lifecycle';
import { isEditSessionLoaded } from '@/features/community/create-post/create-post-edit';
import { useFreshPost } from '@/features/community/create-post/use-fresh-post';
import { useProfileContactGate } from '@/features/community/use-posts';
import {
  COMMUNITY_HOME_HREF,
  useOptionalReturnHref,
  useReturnAwareBack,
} from '@/lib/app-navigation';

const DEFAULT_SESSION_KEY = 'default';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function CreatePostTypeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ fresh?: string | string[]; editId?: string | string[] }>();
  const editId = firstParam(params.editId) ?? null;
  const sessionKey = firstParam(params.fresh) ?? DEFAULT_SESSION_KEY;
  const form = useCreatePostFormContext();
  const { beginSession, beginEditSession } = form;
  const exitFlow = useReturnAwareBack(COMMUNITY_HOME_HREF);
  const returnHref = useOptionalReturnHref() ?? null;
  const requestExit = useCreatePostExitGuard(isCreatePostFormDirty(form), exitFlow);
  const publishBlocked = useCreatePostPublishBlocked();
  const isEditRoute = editId !== null;

  const freshPost = useFreshPost(editId, sessionKey);
  const contactGate = useProfileContactGate();
  const editPost = freshPost.post;
  const editBlockedReason =
    editPost === undefined
      ? null
      : !editPost.isAuthor
        ? 'Only the organizer who published this event can edit it.'
        : !canEditPost(editPost, new Date())
          ? 'This event can no longer be edited.'
          : null;

  useEffect(() => {
    if (isEditRoute) return;
    beginSession(sessionKey);
  }, [beginSession, isEditRoute, sessionKey]);

  const isEditing = isEditSessionLoaded(form.editing, editId, sessionKey);

  // Edit mode: (re)load whenever the form does not hold this session yet. No one-shot guard, so
  // anything that clears the form (e.g. a reset after an earlier save) cannot leave the
  // screen waiting forever. A profile-number error only means the author's own number shows
  // as an extra organizer, so it does not block loading.
  const contactGateSettled = contactGate.isFetched || contactGate.isError;
  useEffect(() => {
    if (
      !isEditRoute ||
      isEditing ||
      editPost === undefined ||
      !contactGateSettled ||
      editBlockedReason !== null
    ) {
      return;
    }
    beginEditSession(sessionKey, editPost, returnHref);
  }, [
    beginEditSession,
    contactGateSettled,
    editBlockedReason,
    editPost,
    isEditRoute,
    isEditing,
    returnHref,
    sessionKey,
  ]);

  // The type and format of an existing event are fixed, so editing starts on the details step.
  useEffect(() => {
    if (isEditRoute && isEditing) {
      router.replace('/(app)/create-post/details');
    }
  }, [isEditRoute, isEditing, router]);

  // Reached again after a successful submit (e.g. system back): never show the sent event.
  // Create mode only; edit mode reloads the post above.
  const wasSubmitted = form.submitted;
  const resetForm = form.reset;
  useFocusEffect(
    useCallback(() => {
      if (wasSubmitted && !isEditRoute) {
        resetForm();
      }
    }, [isEditRoute, resetForm, wasSubmitted]),
  );

  function handleContinue(): void {
    const result = form.validateAndShowErrors('type');
    if (!result.ok) return;
    router.push('/(app)/create-post/details');
  }

  if (isEditRoute) {
    const message =
      editBlockedReason ??
      (freshPost.isError ? 'Could not load this event. Go back and try again.' : null);
    return (
      <CreatePostScreenShell onBack={exitFlow}>
        <View className="items-center justify-center py-16 gap-4">
          {message === null ? (
            <ActivityIndicator color="#E4E4E4" />
          ) : (
            <>
              <Text className="font-grotesk text-sm text-neutral/60 text-center">{message}</Text>
              {freshPost.isError ? (
                <Pressable
                  onPress={freshPost.retry}
                  accessibilityRole="button"
                  className="h-11 px-5 rounded-xl border border-neutral/15 items-center justify-center"
                >
                  <Text className="font-grotesk text-sm font-semibold text-neutral">Try again</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </CreatePostScreenShell>
    );
  }

  return (
    <CreatePostScreenShell
      onBack={requestExit}
      footer={
        publishBlocked ? undefined : (
          <Pressable
            onPress={handleContinue}
            accessibilityRole="button"
            className="h-14 rounded-2xl bg-primary border border-primary-hi items-center justify-center active:opacity-80"
          >
            <Text className="font-grotesk text-base font-bold text-neutral">Continue</Text>
          </Pressable>
        )
      }
    >
      <CreatePostStepHeader
        step={1}
        title="What are you organizing?"
        subtitle="Pick the kind of event. Details come next and most are optional."
      />
      {publishBlocked ? (
        <View className="mb-5">
          <CreatePostPublishLimitNotice />
        </View>
      ) : null}
      <PostTypeFormatStep form={form} />
    </CreatePostScreenShell>
  );
}
