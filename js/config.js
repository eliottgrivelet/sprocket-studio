// Runtime configuration. Left empty, the app runs fully local (projects in this
// browser only). build.sh overwrites this file in dist/ from environment variables.
export const CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  siteName: 'Sprocket Studio',
  ...(globalThis.__SPROCKET_TEST_CONFIG || {}), // test pages only
};
