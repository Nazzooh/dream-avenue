import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import vm from 'node:vm';

// Use the compiler shipped with our Vite toolchain to exercise the actual hook
// against isolated auth/permission responses, without contacting production.
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const bundle = await build({
  entryPoints: ['src/auth/useAuth.tsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  plugins: [{
    name: 'isolated-auth-services',
    setup(build) {
      build.onResolve({ filter: /^(react|@\/utils\/supabase\/client|\.\.\/hooks\/useAdminGuard)$/ }, args => ({ path: args.path, namespace: 'test-auth' }));
      build.onLoad({ filter: /.*/, namespace: 'test-auth' }, ({ path }) => ({
        contents: path === 'react'
          ? 'export const useCallback = fn => fn; export const useMemo = fn => fn();'
          : path.includes('supabase')
            ? 'export const supabase = globalThis.authServices.supabase;'
            : 'export const refreshAdminSession = globalThis.authServices.refresh; export const useAdminGuard = () => ({});',
        loader: 'js',
      }));
    },
  }],
});
const confirmedUser = { id: 'test-staff', email_confirmed_at: '2026-12-17T00:00:00Z' };
const allowed = { verified: true, isAdmin: true, user: confirmedUser };
function scenario({ user = confirmedUser, access = allowed, authError = null } = {}) {
  const calls = [];
  const data = { user, session: { user } };
  const context = vm.createContext({
    module: { exports: {} },
    authServices: {
      supabase: { auth: {
        signInWithPassword: async credentials => { calls.push(['signin', credentials]); return { data, error: authError }; },
        signOut: async options => { calls.push(['signout', options]); return { error: null }; },
      } },
      refresh: async session => { calls.push(['verify', session]); return access; },
    },
  });
  vm.runInContext(bundle.outputFiles[0].text, context);
  return { auth: context.module.exports.useAuth(), calls, data };
}
test('staff sign-in returns success only after the same user has verified access', async () => {
  const { auth, calls, data } = scenario();
  assert.equal(await auth.signIn('staff@example.test', 'synthetic-password'), data);
  assert.deepEqual(calls.map(call => call[0]), ['signin', 'verify']);
});
test('invalid credentials do not invoke permission lookup or claim success', async () => {
  const { auth, calls } = scenario({ authError: new Error('Invalid login credentials') });
  await assert.rejects(auth.signIn('staff@example.test', 'invalid'), /Invalid login/);
  assert.deepEqual(calls.map(call => call[0]), ['signin']);
});
for (const [label, access] of [
  ['non-staff account', { ...allowed, isAdmin: false }],
  ['unverified access result', { ...allowed, verified: false }],
  ['missing profile/user', { ...allowed, user: null, isAdmin: false }],
  ['stale access belonging to another user', { ...allowed, user: { id: 'other-staff' } }],
]) {
  test('staff sign-in rejects ' + label + ' and clears the local session', async () => {
    const { auth, calls } = scenario({ access });
    await assert.rejects(auth.signIn('staff@example.test', 'synthetic-password'), /does not have staff access/);
    assert.equal(calls.at(-1)[0], 'signout');
    assert.equal(calls.at(-1)[1].scope, 'local');
  });
}
test('profile verification failure stays distinguishable from bad credentials', async () => {
  const { auth } = scenario({ access: { verified: true, isAdmin: false, profileError: new Error('Network unavailable') } });
  await assert.rejects(auth.signIn('staff@example.test', 'synthetic-password'), /could not be verified/);
});
test('unconfirmed email is rejected even if an access response reports staff', async () => {
  const { auth, calls } = scenario({ user: { ...confirmedUser, email_confirmed_at: null } });
  await assert.rejects(auth.signIn('staff@example.test', 'synthetic-password'), /Email not confirmed/);
  assert.equal(calls.at(-1)[0], 'signout');
});
