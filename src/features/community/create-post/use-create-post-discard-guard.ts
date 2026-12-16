import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppAlert } from '@/components/app-alert-dialog';

/**
 * Confirms before leaving the create-post flow with unsaved input. Moving between steps never
 * prompts (the form lives in the provider); only exiting from the first step can lose work.
 * Returns the handler for the on-screen back button and wires the Android hardware back.
 */
export function useCreatePostExitGuard(
  isDirty: boolean,
  exit: () => void,
  mode: 'create' | 'edit' = 'create',
): () => void {
  const appAlert = useAppAlert();

  const requestExit = useCallback(() => {
    if (!isDirty) {
      exit();
      return;
    }
    const [title, message] =
      mode === 'edit'
        ? ['Discard changes?', 'Your event will stay as it was.']
        : ['Discard this event?', 'What you entered so far will be lost.'];
    appAlert(title, message, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: exit },
    ]);
  }, [appAlert, exit, isDirty, mode]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        requestExit();
        return true;
      });
      return () => subscription.remove();
    }, [requestExit]),
  );

  return requestExit;
}
