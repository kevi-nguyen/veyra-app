import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

import { track, type AnalyticsEvent } from '@/lib/analytics';
import { PUBLIC_WEB_URL } from '@/lib/site';

function segment(value: string): string {
  return encodeURIComponent(value.toLowerCase());
}

export function profileWebUrl(username: string): string {
  return `${PUBLIC_WEB_URL}/${segment(username)}`;
}

export function capsuleWebUrl(username: string, slug: string): string {
  return `${profileWebUrl(username)}/capsules/${segment(slug)}`;
}

async function shareUrl(title: string, message: string, url: string, event: AnalyticsEvent): Promise<void> {
  const result = await Share.share(
    Platform.OS === 'ios' ? { title, message, url } : { title, message: `${message}\n${url}` },
  );
  if (result.action === Share.sharedAction) {
    track(event, { method: 'native_share' });
  }
}

export async function copyPublicLink(url: string, event: AnalyticsEvent): Promise<void> {
  await Clipboard.setStringAsync(url);
  track(event, { method: 'copy_link' });
}

export async function shareProfile(username: string): Promise<void> {
  return shareUrl(
    `@${username} on Veyra`,
    `Explore @${username}’s profile for taste on Veyra.`,
    profileWebUrl(username),
    'profile_shared',
  );
}

export async function shareCapsule(username: string, slug: string, title: string): Promise<void> {
  return shareUrl(
    title,
    `Explore “${title}” by @${username} on Veyra.`,
    capsuleWebUrl(username, slug),
    'capsule_shared',
  );
}
