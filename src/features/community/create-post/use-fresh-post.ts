import { useCallback, useEffect, useState } from 'react';
import { usePostDetail, type PostDetail } from '@/features/community/use-posts';

type FreshPostResult = {
  post: PostDetail | undefined;
  isError: boolean;
  retry: () => void;
};

type LoadResult = { loadKey: string; post: PostDetail | undefined };

/**
 * Fetches the post from the server once per `sessionKey` and never hands back a cached copy:
 * the editor sends the row's `updated_at` back when saving, so it must start from the row the
 * server has now.
 */
export function useFreshPost(postId: string | null, sessionKey: string): FreshPostResult {
  const { refetch } = usePostDetail(postId);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<LoadResult | null>(null);
  const loadKey = `${postId ?? ''}:${sessionKey}:${attempt}`;

  useEffect(() => {
    if (postId === null) return;
    let active = true;
    void refetch().then((response) => {
      if (!active) return;
      // After a failed refetch `data` can still hold the old cached copy; do not use it.
      setResult({ loadKey, post: response.isSuccess ? response.data : undefined });
    });
    return () => {
      active = false;
    };
  }, [loadKey, postId, refetch]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const current = result !== null && result.loadKey === loadKey ? result : null;

  return {
    post: current?.post,
    isError: current !== null && current.post === undefined,
    retry,
  };
}
