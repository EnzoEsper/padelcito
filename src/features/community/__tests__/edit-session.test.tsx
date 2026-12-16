import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { isEditSessionLoaded } from '@/features/community/create-post/create-post-edit';
import {
  CreatePostFormProvider,
  useCreatePostFormContext,
} from '@/features/community/create-post/create-post-form-context';
import { useFreshPost } from '@/features/community/create-post/use-fresh-post';

const mockRefetch = jest.fn();

jest.mock('@/lib/post-storage', () => ({ buildPostImageUrl: () => null }));
jest.mock('@/features/community/use-posts', () => ({
  // `data` is deliberately a stale cached copy: the editor must ignore it.
  usePostDetail: () => ({ data: { updated_at: 'cached' }, refetch: mockRefetch }),
  useProfileContactGate: () => ({
    data: { whatsappPhone: '+5491123456789', whatsappVerified: true },
  }),
}));

function serverPost(updatedAt: string, title: string) {
  return {
    id: 'post-1',
    status: 'approved',
    type: 'tournament',
    subtype: 'americano',
    title,
    updated_at: updatedAt,
    event_start: null,
    event_end: null,
    registration_deadline: null,
    entry_fee: null,
    location: null,
    tags: [],
    rules_image_paths: [],
    divisions: [],
    contacts: [],
  };
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <CreatePostFormProvider>{children}</CreatePostFormProvider>
);

function useEditor({ sessionKey }: { sessionKey: string }) {
  const form = useCreatePostFormContext();
  const fresh = useFreshPost('post-1', sessionKey);
  return { form, fresh, loaded: isEditSessionLoaded(form.editing, 'post-1', sessionKey) };
}

describe('edit session', () => {
  beforeEach(() => mockRefetch.mockReset());

  it('reopening the editor after a save starts from the new server row', async () => {
    mockRefetch.mockResolvedValueOnce({ isSuccess: true, data: serverPost('v1', 'First') });
    const { result, rerender } = renderHook(useEditor, {
      wrapper,
      initialProps: { sessionKey: 's1' },
    });
    await waitFor(() => expect(result.current.fresh.post).toBeDefined());
    act(() => result.current.form.beginEditSession('s1', result.current.fresh.post!, null));
    expect(result.current.form.editing?.expectedUpdatedAt).toBe('v1');
    act(() => result.current.form.setTitle('Unsaved text'));

    // The provider stays mounted (tab), so the form still holds the first session here.
    mockRefetch.mockResolvedValueOnce({ isSuccess: true, data: serverPost('v2', 'Saved') });
    rerender({ sessionKey: 's2' });
    expect(result.current.loaded).toBe(false);
    expect(result.current.fresh.post).toBeUndefined();

    await waitFor(() => expect(result.current.fresh.post).toBeDefined());
    act(() => result.current.form.beginEditSession('s2', result.current.fresh.post!, null));
    expect(result.current.loaded).toBe(true);
    expect(result.current.form.editing?.expectedUpdatedAt).toBe('v2');
    expect(result.current.form.title).toBe('Saved');
    expect(result.current.form.touched).toBe(false);
  });

  it('reports an error instead of using the cached copy, and can retry', async () => {
    mockRefetch.mockResolvedValueOnce({ isSuccess: false, data: serverPost('old', 'Old') });
    const { result } = renderHook(useEditor, { wrapper, initialProps: { sessionKey: 's1' } });
    await waitFor(() => expect(result.current.fresh.isError).toBe(true));
    expect(result.current.fresh.post).toBeUndefined();

    mockRefetch.mockResolvedValueOnce({ isSuccess: true, data: serverPost('v1', 'First') });
    act(() => result.current.fresh.retry());
    await waitFor(() => expect(result.current.fresh.post?.updated_at).toBe('v1'));
  });
});
