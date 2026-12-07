import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native';
import { Text, TextInput } from './components/Typography';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { useNetworkState } from 'expo-network';
import { authClient, apiURL, apiUrlError } from './auth-client';
import LibraryScreen from './screens/LibraryScreen';
import ProjectInfo, { ProjectLinks } from './components/ProjectInfo';
import { BrandMark } from './components/BrandMark';
import { loadAuthProviders, signOutAccount } from './services/account-recovery';
import { fetchAppUpdate, validApkDownloadUrl } from './services/app-update';
import type { AppUpdateState } from './services/app-update';
import { downloads } from './services/downloads';
import { DEFAULT_PREFERENCES, loadPreferences, savePreference } from './services/preferences';
import type { UserPreferences } from './services/preferences';
import { getTheme } from './services/theme';

import { useFonts } from 'expo-font';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';
import { GoogleMark } from './components/StudyArtwork';

type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

export default function App() {
  const [fontsReady, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    JetBrainsMono_700Bold
  });
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [prefsReady, setPrefsReady] = useState(false);

  useEffect(() => {
    void loadPreferences()
      .then((loaded) => {
        setPrefs(loaded);
        setPrefsReady(true);
      })
      .catch(() => setPrefsReady(true));
  }, []);

  const updatePref = useCallback(<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
    void savePreference(key, value);
  }, []);

  const palette = getTheme(prefs.theme);

  if ((!fontsReady && !fontError) || !prefsReady) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.panel, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
        <BrandMark size={84} fallback theme={prefs.theme} />
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }
  if (fontError) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.panel, padding: 32, justifyContent: 'center' }}>
        <Text style={{ color: palette.text }}>Could not load app fonts. Please restart the app.</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ProjectInfo
          theme={prefs.theme}
          ready={prefsReady}
          shownCount={prefs.creatorToastCount}
          onShown={() => updatePref('creatorToastCount', prefs.creatorToastCount + 1)}
        >
          <AccountApp prefs={prefs} onUpdatePref={updatePref} />
        </ProjectInfo>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function AccountApp({
  prefs,
  onUpdatePref
}: {
  prefs: UserPreferences;
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const [authOpen, setAuthOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [otp, setOtp] = useState('');
  const [message, setMessage] = useState('');
  const [screenNotice, setScreenNotice] = useState(
    apiUrlError ? 'Configured server URL was invalid; using default server.' : ''
  );
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState({ email: false, google: false });
  const [providerRevision, setProviderRevision] = useState(0);
  const [providerState, setProviderState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [locallySignedOut, setLocallySignedOut] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState>({ status: 'up-to-date' });
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const { data: session } = authClient.useSession();
  const network = useNetworkState();
  const [sessionExpired, setSessionExpired] = useState(false);
  const palette = getTheme(prefs.theme);

  const expiresAtMs = session?.session?.expiresAt ? new Date(String(session.session.expiresAt)).getTime() : 0;
  useEffect(() => {
    if (!expiresAtMs || !Number.isFinite(expiresAtMs)) {
      setSessionExpired(false);
      return;
    }
    const remaining = expiresAtMs - Date.now();
    if (remaining <= 0) {
      setSessionExpired(true);
      return;
    }
    setSessionExpired(false);
    // Clamp to max 32-bit signed int delay (~24.8 days) to prevent timer overflow.
    const delay = Math.min(remaining, 2_147_483_647);
    const timer = setTimeout(() => {
      if (Date.now() >= expiresAtMs) setSessionExpired(true);
    }, delay);
    return () => clearTimeout(timer);
  }, [expiresAtMs]);

  const link = Linking.useURL();
  useEffect(() => {
    const controller = new AbortController();
    setProviderState('loading');
    loadAuthProviders(apiURL!, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setProviders(value);
          setProviderState('ready');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setProviders({ email: false, google: false });
          setProviderState('error');
        }
      });
    return () => controller.abort();
  }, [providerRevision, network.isConnected, network.isInternetReachable]);

  useEffect(() => {
    if (network.isConnected === false || network.isInternetReachable === false) return;
    const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
    const controller = new AbortController();
    fetchAppUpdate(apiURL!, currentVersion, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setAppUpdate(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [network.isConnected, network.isInternetReachable]);

  const openAppUpdate = useCallback((url: string) => {
    const safeUrl = validApkDownloadUrl(url);
    if (!safeUrl) return;
    void Linking.openURL(safeUrl).catch(() =>
      WebBrowser.openBrowserAsync(safeUrl).catch(() => {
        setScreenNotice('Could not open the update link. Check your browser settings and try again.');
      })
    );
  }, []);

  useEffect(() => {
    if (!link || !link.startsWith('aktunotes://')) return;
    const parsed = Linking.parse(link);
    const route = parsed.hostname || parsed.path;
    if (route === 'reset-password') {
      setAuthOpen(true);
      const value = parsed.queryParams?.token;
      if (typeof value === 'string' && value.length) {
        setToken(value);
        setMode('reset');
        setMessage('Choose your new password.');
      } else {
        setMode('forgot');
        setMessage('This reset link is invalid or expired. Request another.');
      }
    } else if (route === 'verified') {
      setAuthOpen(true);
      setMode('login');
      setMessage(parsed.queryParams?.error ? 'Verification failed. Request a new email.' : 'Email verified. You can sign in.');
    } else if (route === 'home') {
      setLocallySignedOut(false);
      setAuthOpen(false);
      setMessage('');
    }
  }, [link]);

  const change = (next: Mode) => {
    setMode(next);
    setPassword('');
    setConfirm('');
    setToken('');
    setOtp('');
    setMessage('');
  };

  async function run(
    action: () => Promise<{ error?: { message?: string; code?: string; status?: number } | null; data?: unknown }>,
    success = ''
  ) {
    if (busy) return null;
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      setMessage(result.error ? result.error.message || 'Please try again.' : success);
      if (!result.error) {
        setPassword('');
        setConfirm('');
      }
      return result;
    } catch {
      setMessage('Could not connect. Please try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    if (mode !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage('Enter a valid email address.');
      return;
    }
    if (['signup', 'reset'].includes(mode) && (password.length < 8 || password.length > 128)) {
      setMessage('Use a password of 8–128 characters.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setMessage('Enter your name.');
      return;
    }
    if ((mode === 'verify' || (mode === 'reset' && !token)) && !/^\d{6}$/.test(otp.trim())) {
      setMessage('Enter the 6-digit code from your email.');
      return;
    }
    if (mode === 'reset' && password !== confirm) {
      setMessage('Passwords do not match.');
      return;
    }
    if (mode === 'login') {
      void run(async () => {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (!result.error) {
          setLocallySignedOut(false);
        } else if (
          result.error.status === 403 ||
          result.error.code === 'EMAIL_NOT_VERIFIED' ||
          /verify/i.test(result.error.message || '')
        ) {
          setOtp('');
          setMode('verify');
          return { error: { message: 'Email not verified yet. Enter the 6-digit code sent to your inbox.' } };
        }
        return result;
      });
    } else if (mode === 'signup') {
      void run(async () => {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
          callbackURL: 'aktunotes://verified'
        });
        if (!result.error) {
          setOtp('');
          setMode('verify');
        }
        return result;
      }, `We sent a 6-digit verification code to ${email.trim()}. Enter it below (valid for 10 minutes).`);
    } else if (mode === 'verify') {
      void run(async () => {
        const result = await authClient.emailOtp.verifyEmail({
          email: email.trim(),
          otp: otp.trim()
        });
        if (!result.error) {
          setOtp('');
          if (result.data && typeof result.data === 'object' && 'token' in result.data && result.data.token) {
            setLocallySignedOut(false);
            setAuthOpen(false);
          } else {
            setMode('login');
          }
        }
        return result;
      }, 'Email verified. You are signed in.');
    } else if (mode === 'forgot') {
      void run(async () => {
        const result = await authClient.emailOtp.requestPasswordReset({ email: email.trim() });
        if (!result.error) {
          setToken('');
          setOtp('');
          setMode('reset');
        }
        return result;
      }, `If this account exists, a 6-digit reset code was sent to ${email.trim()}.`);
    } else if (mode === 'reset') {
      void run(async () => {
        const result = token
          ? await authClient.resetPassword({ newPassword: password, token })
          : await authClient.emailOtp.resetPassword({
              email: email.trim(),
              otp: otp.trim(),
              password
            });
        if (!result.error) {
          await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {});
          setToken('');
          setOtp('');
          setMode('login');
        }
        return result;
      }, 'Password updated. Sign in again.');
    }
  }

  const signedIn = !locallySignedOut && !!session && !sessionExpired && expiresAtMs > Date.now();

  useEffect(() => {
    if (signedIn && mode !== 'reset') {
      setAuthOpen(false);
      setScreenNotice('');
    }
  }, [signedIn, mode]);

  const accountName = signedIn ? session!.user.name : (prefs.displayName.trim() || 'Student');

  const button = (label: string, action: () => void, secondary = false, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={action}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: secondary ? palette.card : palette.ink },
        secondary && { borderWidth: 1, borderColor: palette.line },
        pressed && !(busy || disabled) && { opacity: 0.78 },
        (busy || disabled) && { opacity: 0.45 }
      ]}
    >
      <Text style={[s.buttonText, { color: secondary ? palette.text : palette.inkText }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[s.root, { backgroundColor: palette.panel }]}>
      <LibraryScreen
        key={signedIn ? session!.user.id : 'guest'}
        owner={signedIn ? session!.user.id : ''}
        accountName={accountName}
        accountEmail={signedIn ? session!.user.email : ''}
        online={network.isConnected !== false && network.isInternetReachable !== false}
        prefs={prefs}
        onUpdatePref={onUpdatePref}
        externalNotice={screenNotice}
        onClearExternalNotice={() => setScreenNotice('')}
        appUpdate={appUpdate.status === 'optional' && !updateDismissed ? appUpdate : null}
        onOpenUpdate={() => {
          if (appUpdate.status !== 'up-to-date') openAppUpdate(appUpdate.apkUrl);
        }}
        onDismissUpdate={() => setUpdateDismissed(true)}
        onSignIn={() => {
          change('login');
          setAuthOpen(true);
        }}
        onSignOut={async () => {
          if (!session) return;
          const result = await signOutAccount(
            async () => (await downloads()).clearAccount(session.user.id),
            () => authClient.signOut({ fetchOptions: { timeout: 10000 } })
          );
          setLocallySignedOut(true);
          setAuthOpen(true);
          const signOutMsg = result.cleanupFailed
            ? 'Signed out locally, but some saved files could not be removed. Retry cleanup before sharing this phone.'
            : result.revocationFailed
              ? 'Signed out locally. Server session revocation could not be confirmed.'
              : 'Signed out on this phone.';
          setMessage(signOutMsg);
          setScreenNotice(signOutMsg);
        }}
      />

      <Modal visible={authOpen} transparent animationType="slide" onRequestClose={() => setAuthOpen(false)}>
        <KeyboardAvoidingView
          style={[s.overlay, { backgroundColor: palette.overlay }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              s.sheet,
              {
                backgroundColor: palette.card,
                borderColor: palette.line,
                marginBottom: insets.bottom + (keyboardOpen ? 12 : 92),
                maxHeight: Math.max(200, height - insets.top - insets.bottom - 120)
              }
            ]}
          >
            <View style={[s.handle, { backgroundColor: palette.line }]} />
            <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
              {(mode === 'login' || mode === 'signup') && (
                <View style={[s.tabs, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                  {(['login', 'signup'] as const).map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: mode === value }}
                      onPress={() => change(value)}
                      style={[s.tab, mode === value && [s.selectedTab, { backgroundColor: palette.card }]]}
                    >
                      <Text style={[s.tabText, { color: mode === value ? palette.text : palette.muted }]}>
                        {value === 'login' ? 'Log in' : 'Create account'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {mode !== 'login' && mode !== 'signup' && (
                <Text style={[s.title, { color: palette.text }]}>
                  {mode === 'verify' ? 'Verify your email' : mode === 'forgot' ? 'Reset password' : 'New password'}
                </Text>
              )}

              {(mode === 'login' || mode === 'signup') && (
                <>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || !providers.google}
                    onPress={() =>
                      void run(() => authClient.signIn.social({ provider: 'google', callbackURL: 'aktunotes://home' }))
                    }
                    style={({ pressed }) => [
                      s.googleBtn,
                      { backgroundColor: palette.card, borderColor: palette.line },
                      pressed && !(busy || !providers.google) && { opacity: 0.78 },
                      (busy || !providers.google) && { opacity: 0.45 }
                    ]}
                  >
                    <GoogleMark />
                    <Text style={[s.buttonText, { color: palette.text }]}>Sign in with Google</Text>
                  </Pressable>

                  <View style={s.orRow}>
                    <View style={[s.orLine, { backgroundColor: palette.line }]} />
                    <Text style={[s.orText, { color: palette.faint }]}>or with email</Text>
                    <View style={[s.orLine, { backgroundColor: palette.line }]} />
                  </View>
                </>
              )}

              {mode === 'signup' && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>YOUR NAME</Text>
                  <TextInput
                    accessibilityLabel="Your name"
                    placeholder="Ansh Vishwakarma"
                    placeholderTextColor={palette.faint}
                    style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
                    value={name}
                    onChangeText={setName}
                    autoComplete="name"
                  />
                </>
              )}

              {(mode !== 'reset' || !token) && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>EMAIL</Text>
                  <TextInput
                    accessibilityLabel="Email"
                    placeholder="you@example.com"
                    placeholderTextColor={palette.faint}
                    style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                  />
                </>
              )}

              {(mode === 'verify' || (mode === 'reset' && !token)) && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>
                    {mode === 'verify' ? 'VERIFICATION CODE' : 'RESET CODE'}
                  </Text>
                  <TextInput
                    accessibilityLabel={mode === 'verify' ? 'Verification code' : 'Reset code'}
                    placeholder="6-digit code"
                    placeholderTextColor={palette.faint}
                    style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
                    value={otp}
                    onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                  />
                </>
              )}

              {mode !== 'forgot' && mode !== 'verify' && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>PASSWORD</Text>
                  <TextInput
                    accessibilityLabel="Password"
                    placeholder={mode === 'login' ? 'Your password' : '8–128 characters'}
                    placeholderTextColor={palette.faint}
                    style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  />
                </>
              )}

              {mode === 'reset' && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>CONFIRM PASSWORD</Text>
                  <TextInput
                    accessibilityLabel="Confirm password"
                    placeholder="Repeat your new password"
                    placeholderTextColor={palette.faint}
                    style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
                    value={confirm}
                    onChangeText={setConfirm}
                    secureTextEntry
                    autoComplete="new-password"
                  />
                </>
              )}

              {button(
                {
                  login: 'Log in',
                  signup: 'Create account',
                  verify: 'Verify & continue',
                  forgot: 'Send reset code',
                  reset: 'Update password'
                }[mode],
                submit,
                false,
                !providers.email
              )}

              {mode === 'login' ? (
                <Pressable accessibilityRole="button" onPress={() => change('forgot')} style={s.linkBtn}>
                  <Text style={[s.linkBtnText, { color: palette.accentStrong }]}>Forgot password?</Text>
                </Pressable>
              ) : (
                button('Back to sign in', () => change('login'), true)
              )}

              {(mode === 'verify' || mode === 'signup' || mode === 'login') &&
                button(
                  mode === 'verify' ? 'Resend verification code' : 'I have a verification code',
                  () => {
                    if (mode !== 'verify') {
                      setOtp('');
                      setMode('verify');
                      setMessage('Enter your email and the 6-digit code from your inbox.');
                      return;
                    }
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                      setMessage('Enter your email first.');
                      return;
                    }
                    void run(
                      async () => {
                        const result = await authClient.emailOtp.sendVerificationOtp({
                          email: email.trim(),
                          type: 'email-verification'
                        });
                        if (!result.error) setOtp('');
                        return result;
                      },
                      `Sent a new 6-digit verification code to ${email.trim()} (valid for 10 minutes).`
                    );
                  },
                  true,
                  !providers.email
                )}

              {providerState === 'loading' && (
                <ActivityIndicator
                  accessibilityLabel="Checking sign-in availability"
                  style={{ marginTop: 12 }}
                  color={palette.accent}
                />
              )}
              {providerState === 'error' && (
                <>
                  <Text style={[s.text, { color: palette.muted }]}>
                    Cannot reach sign-in services. Check your connection.
                  </Text>
                  {button('Retry connection', () => setProviderRevision((value) => value + 1), true)}
                </>
              )}
              {providerState === 'ready' && (!providers.email || !providers.google) && (
                <Text style={[s.text, { color: palette.muted }]}>Some sign-in methods are not available yet.</Text>
              )}

              {busy && <ActivityIndicator style={{ marginTop: 12 }} color={palette.accent} />}
              {!!message && (
                <Text accessibilityLiveRegion="polite" style={[s.message, { color: palette.bannerText }]}>
                  {message}
                </Text>
              )}

              <ProjectLinks theme={prefs.theme} />
              {button('Close', () => setAuthOpen(false), true)}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={appUpdate.status === 'required'} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={[s.overlay, { backgroundColor: palette.overlay, justifyContent: 'center', padding: 20 }]}>
          <View style={[s.updateModal, { backgroundColor: palette.card, borderColor: palette.line }]}>
            <BrandMark size={48} theme={prefs.theme} />
            <Text style={[s.title, { color: palette.text, marginTop: 12, marginBottom: 6 }]}>
              Update required · v{appUpdate.status === 'required' ? appUpdate.latestVersion : ''}
            </Text>
            <Text style={[s.text, { color: palette.muted, marginTop: 0, marginBottom: 14 }]}>
              {appUpdate.status === 'required' && appUpdate.releaseNotes
                ? appUpdate.releaseNotes
                : 'A newer version of AKTU Notes is required to keep using the app safely.'}
            </Text>
            {button('Download update', () => {
              if (appUpdate.status === 'required') openAppUpdate(appUpdate.apkUrl);
            })}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '94%',
    maxWidth: 600,
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 3,
    marginTop: 12
  },
  content: { padding: 18, paddingBottom: 22 },
  tabs: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    marginBottom: 16
  },
  tab: { flex: 1, padding: 10, borderRadius: 9, alignItems: 'center' },
  selectedTab: {
    shadowColor: '#0F1115',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2
  },
  tabText: { fontWeight: '800', fontSize: 13.5 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 16 },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    minHeight: 48
  },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  orLine: { flex: 1, height: 1 },
  orText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 12,
    fontSize: 15
  },
  button: {
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonText: { fontWeight: '800', fontSize: 14.5 },
  linkBtn: { paddingVertical: 10, alignItems: 'center', marginTop: 4 },
  linkBtnText: { fontWeight: '700', fontSize: 13.5 },
  text: { lineHeight: 20, marginTop: 12, fontSize: 13 },
  message: { marginTop: 14, lineHeight: 21, fontWeight: '600', fontSize: 13.5 },
  updateModal: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1,
    padding: 22
  }
});
