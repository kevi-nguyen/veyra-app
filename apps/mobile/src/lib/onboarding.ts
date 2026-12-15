/** Idempotent onboarding writes for the profile created at signup. */
import { supabase } from '@/lib/supabase';

/** Preserve the original completion timestamp if this is retried. */
export async function completeOnboarding(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq('id', userId)
    .is('onboarding_completed_at', null);
  if (error) {
    throw error;
  }
}

/** Save the optional profile bio. Avatar upload commits separately. */
export async function saveProfileSetup(userId: string, bio: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ bio }).eq('id', userId);
  if (error) {
    throw error;
  }
}
