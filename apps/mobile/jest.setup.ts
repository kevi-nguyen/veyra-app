/**
 * Global mobile test setup.
 *
 * The supabase client module reads env vars and registers auth listeners at
 * import time, so it is mocked globally — tests never reach a real backend.
 * Data-layer mocks belong in the individual test files; anything that slips
 * through to supabase.from/rpc/storage throws, so the test fails loudly
 * instead of leaving react-query hanging.
 */

// Official jest mock: zero insets/frame for SafeAreaView/useSafeAreaInsets.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Expo's icon component loads fonts asynchronously and emits React act noise
// unrelated to the screens under test. Tests care about the accessible button,
// not the glyph implementation.
jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...props }: { name: string }) => React.createElement(Text, props, name);
  return { Feather: Icon, Ionicons: Icon };
});

let consoleError: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;
beforeEach(() => {
  consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
    throw new Error(`Unexpected console.error: ${args.map(String).join(' ')}`);
  });
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation((...args) => {
    throw new Error(`Unexpected console.warn: ${args.map(String).join(' ')}`);
  });
});
afterEach(() => {
  consoleError.mockRestore();
  consoleWarn.mockRestore();
});

jest.mock('@/lib/supabase', () => ({
  SUPABASE_URL: 'http://supabase.test',
  SUPABASE_ANON_KEY: 'test-anon-key',
  supabase: {
    auth: {
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      signOut: jest.fn(async () => ({ error: null })),
    },
    from: jest.fn((table: string) => {
      throw new Error(`supabase.from('${table}') reached the network mock — mock the query module in this test`);
    }),
    rpc: jest.fn((fn: string) => {
      throw new Error(`supabase.rpc('${fn}') reached the network mock — mock the query module in this test`);
    }),
    storage: {
      from: jest.fn(() => {
        throw new Error('supabase.storage reached the network mock — mock @/lib/signedUrls in this test');
      }),
    },
    functions: { invoke: jest.fn(async () => ({ data: null, error: null })) },
  },
}));
