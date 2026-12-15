/** Privacy-bounded PostHog events; no-op outside development without an API key. */
import PostHog from 'posthog-react-native';

const apiKey = process.env.EXPO_PUBLIC_POSTHOG_API_KEY;

// Autocapture stays off so only the typed events below are sent.
const posthog = apiKey ? new PostHog(apiKey, { host: 'https://eu.i.posthog.com' }) : null;

export type AnalyticsEvent =
  | 'user_signed_up'
  | 'onboarding_started'
  | 'onboarding_completed'
  | 'profile_created'
  | 'profile_edited'
  | 'piece_created'
  | 'first_capsule_started'
  | 'pieces_selected'
  | 'starting_composition_selected'
  | 'composition_edited'
  | 'visitor_preview_viewed'
  | 'publication_check_failed'
  | 'capsule_published'
  | 'profile_published'
  | 'public_world_viewed'
  | 'public_capsule_viewed'
  | 'capsule_depth_reached'
  | 'second_capsule_started'
  | 'worlds_viewed'
  | 'world_entered'
  | 'capsule_appreciated'
  | 'world_followed'
  | 'visual_asset_uploaded'
  | 'origin_label_selected'
  | 'profile_shared'
  | 'capsule_shared'
  | 'report_submitted'
  | 'session_started';

export type AnalyticsProps = Record<string, string | number | boolean | null>;

/**
 * Track a product event. Logs in dev so funnels can be eyeballed without a
 * PostHog project. Never pass personal data (emails, names, free-text
 * content) as props — enums, booleans, and counts only.
 */
export function track(event: AnalyticsEvent, props?: AnalyticsProps): void {
  if (__DEV__) {
    console.log(`[analytics] ${event}`, props ?? {});
  }
  posthog?.capture(event, props);
}

/** Associate events with the signed-in user — UUID only, never email/name. */
export function identify(userId: string): void {
  if (__DEV__) {
    console.log(`[analytics] identify ${userId}`);
  }
  posthog?.identify(userId);
}

/** Clear user association on logout. */
export function reset(): void {
  if (__DEV__) {
    console.log('[analytics] reset');
  }
  posthog?.reset();
}
