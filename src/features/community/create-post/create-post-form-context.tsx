import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react';
import {
  useCreatePostForm,
  type CreatePostForm,
} from '@/features/community/create-post/use-create-post-form';
import { useProfileContactGate, type PostSummary } from '@/features/community/use-posts';

type CreatePostFormContextValue = CreatePostForm & {
  /**
   * Starts a blank form once per entry into the flow. Re-mounting the type step or coming
   * back to it with the same key keeps what the organizer already typed.
   */
  beginSession: (sessionKey: string) => void;
  /** Fills the form with an existing post (edit mode). Always loads; call only when needed. */
  beginEditSession: (sessionKey: string, post: PostSummary, returnHref: string | null) => void;
};

const CreatePostFormContext = createContext<CreatePostFormContextValue | null>(null);

export function CreatePostFormProvider({ children }: { children: ReactNode }) {
  const contactGate = useProfileContactGate();
  const form = useCreatePostForm(
    contactGate.data?.whatsappPhone ?? null,
    contactGate.data?.whatsappVerified === true,
  );
  const sessionKeyRef = useRef<string | null>(null);
  const resetForm = form.reset;

  const beginSession = useCallback(
    (sessionKey: string) => {
      if (sessionKeyRef.current === sessionKey) return;
      const isFirstSession = sessionKeyRef.current === null;
      sessionKeyRef.current = sessionKey;
      // The provider mounts with a blank form, so the first session needs no reset.
      if (!isFirstSession) {
        resetForm();
      }
    },
    [resetForm],
  );

  const loadPost = form.loadPost;
  const beginEditSession = useCallback(
    (sessionKey: string, post: PostSummary, returnHref: string | null) => {
      // Callers only invoke this while the form does not hold this session, so reloading on a
      // repeated key is safe and lets the screen recover if the form was cleared meanwhile.
      sessionKeyRef.current = sessionKey;
      loadPost(post, { sessionKey, returnHref });
    },
    [loadPost],
  );

  const value = useMemo(
    () => ({ ...form, beginSession, beginEditSession }),
    [form, beginSession, beginEditSession],
  );

  return <CreatePostFormContext.Provider value={value}>{children}</CreatePostFormContext.Provider>;
}

export function useCreatePostFormContext(): CreatePostFormContextValue {
  const value = useContext(CreatePostFormContext);
  if (value === null) {
    throw new Error('useCreatePostFormContext must be used within CreatePostFormProvider');
  }
  return value;
}
