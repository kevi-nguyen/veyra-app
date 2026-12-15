const configuredWebUrl = process.env.EXPO_PUBLIC_WEB_URL?.trim().replace(/\/$/, '');
export const PUBLIC_WEB_URL = configuredWebUrl || 'http://localhost:3000';
