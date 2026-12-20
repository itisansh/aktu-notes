import LoadingIndicator from './components/LoadingIndicator';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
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
import ProjectInfo from './components/ProjectInfo';
import OnboardingTutorial from './components/OnboardingTutorial';
import type { TutorialBridge } from './services/tutorial-model';
import { BrandMark } from './components/BrandMark';
import {
  formatCooldown,
  isValidEmail,
  loadAuthProviders,
  remainingCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  signOutAccount,
  validateAuthForm
} from './services/account-recovery';
import type { AuthMode } from './services/account-recovery';
import { fetchAppUpdate, validApkDownloadUrl } from './services/app-update';
import type { AppUpdateState } from './services/app-update';
import { getAppVersion } from './services/app-constants';
import { downloads } from './services/downloads';
import { DEFAULT_PREFERENCES, loadOnboardingSeen, loadPreferences, saveOnboardingSeen, savePreference } from './services/preferences';
import type { UserPreferences } from './services/preferences';
import { getTheme } from './services/theme';
import { clearSavedResultDetails } from './services/result-cleanup-storage';
import { setReaderRotation } from './services/reader-orientation';

import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';
import { CloseIcon, EyeIcon, GoogleMark } from './components/StudyArtwork';

type Mode = AuthMode;

export default function App() {
  const [fontsReady, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_700Bold
  });
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [prefsReady, setPrefsReady] = useState(false);
  const [onboardingSeen, setOnboardingSeen] = useState(true);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const tutorialBridge = useRef<TutorialBridge | null>(null);

  useEffect(() => {
    setReaderRotation(false);
    // Retry the scoped legacy cleanup on each launch; storage failures are non-fatal.
    void clearSavedResultDetails();
    void Promise.all([loadPreferences(), loadOnboardingSeen()])
      .then(([loaded, seen]) => {
        setPrefs(loaded);
        setOnboardingSeen(seen);
        if (!seen) setTutorialOpen(true);
        setPrefsReady(true);
      })
      .catch(() => setPrefsReady(true));
  }, []);

  const dismissTutorial = useCallback(() => {
    setTutorialOpen(false);
    if (!onboardingSeen) {
      setOnboardingSeen(true);
      void saveOnboardingSeen(true);
    }
  }, [onboardingSeen]);

  const updatePref = useCallback(<K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
    void savePreference(key, value);
  }, []);

  const handleCreatorToastShown = useCallback(() => {
    setPrefs((prev) => {
      const nextCount = prev.creatorToastCount + 1;
      void savePreference('creatorToastCount', nextCount);
      return { ...prev, creatorToastCount: nextCount };
    });
  }, []);

  const palette = getTheme(prefs.theme);

  if ((!fontsReady && !fontError) || !prefsReady) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.panel, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
        <BrandMark size={84} fallback theme={prefs.theme} />
        <LoadingIndicator color={palette.accent} />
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
          ready={prefsReady && !tutorialOpen}
          shownCount={prefs.creatorToastCount}
          onShown={handleCreatorToastShown}
        >
          <AccountApp
            prefs={prefs}
            onUpdatePref={updatePref}
            onOpenTutorial={() => setTutorialOpen(true)}
            tutorialOpen={tutorialOpen}
            onFinishTutorial={dismissTutorial}
            tutorialBridge={tutorialBridge}
          />
        </ProjectInfo>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function AccountApp({
  prefs,
  onUpdatePref,
  onOpenTutorial,
  tutorialOpen,
  onFinishTutorial,
  tutorialBridge
}: {
  prefs: UserPreferences;
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  onOpenTutorial: () => void;
  tutorialOpen: boolean;
  onFinishTutorial: () => void;
  tutorialBridge: React.RefObject<TutorialBridge | null>;
}) {
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(Math.max(0, Math.round(event.endCoordinates?.height || 0)));
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const [authOpen, setAuthOpen] = useState(false);
  const [authReason, setAuthReason] = useState('');
  const [mode, setMode] = useState<Mode>('login');
  const [verifyReturnMode, setVerifyReturnMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [otp, setOtp] = useState('');
  const [focusedField, setFocusedField] = useState<'name' | 'email' | 'password' | 'confirm' | 'otp' | null>(null);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'error' | 'info'>('info');
  const [resendUntilMs, setResendUntilMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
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
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const lastUpdateCheckAtRef = useRef(0);
  const lastVersionSeenRef = useRef<string | null>(null);
  const currentAppVersion = getAppVersion(Constants.expoConfig?.version);
  const appUpdateRef = useRef(appUpdate);
  appUpdateRef.current = appUpdate;
  const { data: session } = authClient.useSession();
  const network = useNetworkState();
  const [sessionExpired, setSessionExpired] = useState(false);
  const palette = getTheme(prefs.theme);

  const expiresAtMs = session?.session?.expiresAt ? new Date(String(session.session.expiresAt)).getTime() : 0;
  useEffect(() => {
    if (!authOpen || !resendUntilMs || resendUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= resendUntilMs) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [authOpen, resendUntilMs]);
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
    if (network.isConnected === false || network.isInternetReachable === false) {
      setProviderState('error');
      return;
    }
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

  const openUpdateInBrowser = useCallback((url: string) => {
    const safeUrl = validApkDownloadUrl(url);
    if (!safeUrl) return;
    void Linking.openURL(safeUrl).catch(() =>
      WebBrowser.openBrowserAsync(safeUrl).catch(() => {
        setScreenNotice('Could not open the update link. Check your browser settings and try again.');
      })
    );
  }, []);

  const checkForUpdates = useCallback(
    async (manual = false, force = false) => {
      if (network.isConnected === false || network.isInternetReachable === false) {
        if (manual) setScreenNotice('You are offline. Connect to check for updates.');
        return;
      }
      const now = Date.now();
      if (!manual && !force && now - lastUpdateCheckAtRef.current < 15 * 60 * 1000) return;
      lastUpdateCheckAtRef.current = now;
      if (manual) setCheckingUpdate(true);
      const controller = new AbortController();
      try {
        const next = await fetchAppUpdate(apiURL!, currentAppVersion, controller.signal);
        if (controller.signal.aborted) return;
        setAppUpdate(next);
        if (next.status !== 'up-to-date') {
          if (manual || next.latestVersion !== lastVersionSeenRef.current) {
            setUpdateDismissed(false);
          }
          lastVersionSeenRef.current = next.latestVersion;
          if (manual) {
            setScreenNotice(`Update available: v${next.latestVersion}`);
          }
        } else {
          lastVersionSeenRef.current = null;
          if (manual) {
            setScreenNotice(`You’re on the latest version (v${currentAppVersion}).`);
          }
        }
      } catch {
        if (manual) {
          setScreenNotice('Could not check for updates right now. Please try again.');
        }
      } finally {
        if (manual) setCheckingUpdate(false);
      }
    },
    [currentAppVersion, network.isConnected, network.isInternetReachable]
  );

  useEffect(() => {
    if (network.isConnected === false || network.isInternetReachable === false) return;
    lastUpdateCheckAtRef.current = Date.now();
    const controller = new AbortController();
    fetchAppUpdate(apiURL!, currentAppVersion, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setAppUpdate(next);
        if (next.status !== 'up-to-date') {
          lastVersionSeenRef.current = next.latestVersion;
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [currentAppVersion, network.isConnected, network.isInternetReachable]);

  const startAppUpdate = useCallback(() => {
    const current = appUpdateRef.current;
    if (current.status === 'up-to-date') return;
    openUpdateInBrowser(current.apkUrl);
  }, [openUpdateInBrowser]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void checkForUpdates(false);
    });
    return () => {
      subscription.remove();
    };
  }, [checkForUpdates]);

  useEffect(() => {
    if (!link || !link.startsWith('aktunotes://')) return;
    const parsed = Linking.parse(link);
    const route = parsed.hostname || parsed.path;
    if (route === 'reset-password') {
      setAuthReason('');
      setAuthOpen(true);
      const value = parsed.queryParams?.token;
      if (typeof value === 'string' && value.length) {
        setToken(value);
        setMode('reset');
        setMessageTone('info');
        setMessage('Choose your new password.');
      } else {
        setMode('forgot');
        setMessageTone('error');
        setMessage('This reset link is invalid or expired. Request another.');
      }
    } else if (route === 'verified') {
      setAuthReason('');
      setAuthOpen(true);
      setMode('login');
      const hasErr = Boolean(parsed.queryParams?.error);
      setMessageTone(hasErr ? 'error' : 'info');
      setMessage(hasErr ? 'Verification failed. Request a new email.' : 'Email verified. You can sign in.');
    } else if (route === 'home') {
      setLocallySignedOut(false);
      setAuthReason('');
      setAuthOpen(false);
      setMessage('');
    }
  }, [link]);

  const beginOtpStep = (nextMode: 'verify' | 'reset', returnMode?: 'login' | 'signup') => {
    setOtp('');
    if (nextMode === 'reset') setToken('');
    if (returnMode) setVerifyReturnMode(returnMode);
    setMode(nextMode);
    const now = Date.now();
    setNowMs(now);
    setResendUntilMs(now + RESEND_COOLDOWN_SECONDS * 1000);
  };

  const resetResendCooldown = () => {
    const now = Date.now();
    setNowMs(now);
    setResendUntilMs(now + RESEND_COOLDOWN_SECONDS * 1000);
  };

  const resendLeft = remainingCooldownSeconds(resendUntilMs, nowMs);

  const closeAuthModal = useCallback(() => {
    setAuthReason('');
    setAuthOpen(false);
    setFocusedField(null);
    setPassword('');
    setConfirm('');
    setOtp('');
    setToken('');
  }, []);

  const change = (next: Mode) => {
    setMode(next);
    setPassword('');
    setConfirm('');
    setShowPassword(false);
    setToken('');
    setOtp('');
    setFocusedField(null);
    setMessage('');
    setMessageTone('info');
  };

  useEffect(() => {
    setFocusedField(null);
  }, [mode, authOpen]);

  async function run(
    action: () => Promise<{ error?: { message?: string; code?: string; status?: number } | null; data?: unknown }>,
    success = ''
  ) {
    if (busy) return null;
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (result.error) {
        setMessageTone('error');
        setMessage(result.error.message || 'Please try again.');
      } else {
        setMessageTone('info');
        setMessage(success);
        setPassword('');
        setConfirm('');
      }
      return result;
    } catch {
      setMessageTone('error');
      setMessage('Could not connect. Please try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    const validationError = validateAuthForm({ mode, name, email, password, confirm, otp, token });
    if (validationError) {
      setMessageTone('error');
      setMessage(validationError);
      return;
    }
    const cleanEmail = email.trim();
    if (mode === 'login') {
      void run(async () => {
        const result = await authClient.signIn.email({ email: cleanEmail, password });
        if (!result.error) {
          setLocallySignedOut(false);
        } else if (
          result.error.status === 403 ||
          result.error.code === 'EMAIL_NOT_VERIFIED' ||
          /verify/i.test(result.error.message || '')
        ) {
          beginOtpStep('verify', 'login');
          return { error: { message: 'Email not verified yet. Enter the 6-digit code sent to your inbox.' } };
        }
        return result;
      });
    } else if (mode === 'signup') {
      void run(async () => {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: cleanEmail,
          password,
          callbackURL: 'aktunotes://verified'
        });
        if (!result.error) beginOtpStep('verify', 'signup');
        return result;
      }, `We sent a 6-digit verification code to ${cleanEmail}.`);
    } else if (mode === 'verify') {
      void run(async () => {
        const result = await authClient.emailOtp.verifyEmail({
          email: cleanEmail,
          otp: otp.trim()
        });
        if (!result.error) {
          setOtp('');
          setResendUntilMs(null);
          if (result.data && typeof result.data === 'object' && 'token' in result.data && result.data.token) {
            setLocallySignedOut(false);
            closeAuthModal();
          } else {
            setMode('login');
          }
        }
        return result;
      }, 'Email verified. You are signed in.');
    } else if (mode === 'forgot') {
      void run(async () => {
        const result = await authClient.emailOtp.requestPasswordReset({ email: cleanEmail });
        if (!result.error) beginOtpStep('reset');
        return result;
      }, `If this account exists, a 6-digit reset code was sent to ${cleanEmail}.`);
    } else if (mode === 'reset') {
      void run(async () => {
        const result = token
          ? await authClient.resetPassword({ newPassword: password, token })
          : await authClient.emailOtp.resetPassword({
              email: cleanEmail,
              otp: otp.trim(),
              password
            });
        if (!result.error) {
          await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {});
          setLocallySignedOut(true);
          setToken('');
          setOtp('');
          setResendUntilMs(null);
          setMode('login');
        }
        return result;
      }, 'Password updated. Sign in again.');
    }
  }

  function handleResendCode() {
    if (busy || resendLeft > 0) return;
    if (mode !== 'verify' && !(mode === 'reset' && !token)) return;
    const cleanEmail = email.trim();
    if (!isValidEmail(cleanEmail)) {
      setMessageTone('error');
      setMessage('Enter a valid email first.');
      return;
    }
    const isVerify = mode === 'verify';
    void run(
      async () => {
        const result = isVerify
          ? await authClient.emailOtp.sendVerificationOtp({ email: cleanEmail, type: 'email-verification' })
          : await authClient.emailOtp.requestPasswordReset({ email: cleanEmail });
        if (!result.error) {
          setOtp('');
          resetResendCooldown();
        }
        return result;
      },
      `Sent a new 6-digit ${isVerify ? 'verification' : 'reset'} code to ${cleanEmail}.`
    );
  }

  const signedIn = !locallySignedOut && !!session && !sessionExpired && expiresAtMs > Date.now();

  useEffect(() => {
    if (signedIn && mode !== 'forgot' && mode !== 'reset') {
      setAuthReason('');
      setAuthOpen(false);
      setScreenNotice('');
    }
  }, [signedIn, mode]);

  const accountName = signedIn ? session!.user.name : (prefs.displayName.trim() || 'Student');
  const tutorialActive = tutorialOpen && !authOpen && appUpdate.status !== 'required' && !busy;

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
      <View
        style={s.root}
        pointerEvents={tutorialActive ? 'none' : 'auto'}
        accessibilityElementsHidden={tutorialActive}
        importantForAccessibility={tutorialActive ? 'no-hide-descendants' : 'auto'}
      >
      <LibraryScreen
        key={signedIn ? session!.user.id : 'guest'}
        owner={signedIn ? session!.user.id : ''}
        accountName={accountName}
        accountEmail={signedIn ? session!.user.email : ''}
        accountPhoto={signedIn ? session!.user.image : undefined}
        online={network.isConnected !== false && network.isInternetReachable !== false}
        prefs={prefs}
        onUpdatePref={onUpdatePref}
        externalNotice={screenNotice}
        onClearExternalNotice={() => setScreenNotice('')}
        appUpdate={appUpdate.status === 'optional' && !updateDismissed ? appUpdate : null}
        settingsAppUpdate={appUpdate.status !== 'up-to-date' ? appUpdate : null}
        appVersion={currentAppVersion}
        checkingUpdate={checkingUpdate}
        onOpenUpdate={startAppUpdate}
        onDismissUpdate={() => setUpdateDismissed(true)}
        onCheckForUpdates={checkForUpdates}
        onSignIn={(reason?: string) => {
          change('login');
          setAuthReason(typeof reason === 'string' ? reason : '');
          setAuthOpen(true);
        }}
        onCreateAccount={() => {
          change('signup');
          setAuthReason('');
          setAuthOpen(true);
        }}
        onOpenTutorial={onOpenTutorial}
        tutorialActive={tutorialActive}
        tutorialBridge={tutorialBridge}
        onChangePassword={() => {
          change('forgot');
          setAuthReason('');
          if (session?.user?.email) setEmail(session.user.email);
          setAuthOpen(true);
        }}
        onSignOut={async () => {
          if (!session) return;
          const result = await signOutAccount(
            async () => (await downloads()).clearAccount(session.user.id),
            () => authClient.signOut({ fetchOptions: { timeout: 10000 } })
          );
          setLocallySignedOut(true);
          setAuthReason('');
          setAuthOpen(true);
          const signOutMsg = result.cleanupFailed
            ? 'Signed out locally, but some saved files could not be removed. Retry cleanup before sharing this phone.'
            : result.revocationFailed
              ? 'Signed out locally. Server session revocation could not be confirmed.'
              : 'Signed out on this phone.';
          setMessageTone(result.cleanupFailed || result.revocationFailed ? 'error' : 'info');
          setMessage(signOutMsg);
          setScreenNotice(signOutMsg);
        }}
      />
      </View>

      {tutorialActive && <OnboardingTutorial
        theme={prefs.theme}
        onDone={onFinishTutorial}
        bridge={tutorialBridge}
      />}

      <Modal
        visible={authOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!busy) closeAuthModal();
        }}
      >
        <KeyboardAvoidingView
          style={[
            s.overlay,
            {
              backgroundColor: palette.overlay,
              paddingTop: insets.top + 12,
              paddingBottom: Platform.OS === 'android' && keyboardHeight > 0 ? keyboardHeight + 12 : insets.bottom + 12
            }
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss sign-in dialog"
            disabled={busy}
            style={StyleSheet.absoluteFillObject}
            onPress={closeAuthModal}
          />
          <View
            style={[
              s.sheet,
              {
                backgroundColor: palette.card,
                borderColor: palette.line
              }
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
              {mode === 'login' || mode === 'signup' ? (
                <>
                  <View style={s.brandHeader}>
                    <View style={s.brandHeaderLeft}>
                      <BrandMark size={38} theme={prefs.theme} />
                      <View style={s.brandHeaderCopy}>
                        <Text style={[s.brandTitle, { color: palette.text }]}>
                          {mode === 'login' ? 'Welcome back' : 'Create free account'}
                        </Text>
                        <Text style={[s.brandSub, { color: palette.muted }]} numberOfLines={1}>
                          100% free · Unlock all units, PYQs &amp; offline PDFs
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      disabled={busy}
                      hitSlop={8}
                      onPress={closeAuthModal}
                      style={({ pressed }) => [
                        s.closeIconBtn,
                        { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                        pressed && !busy && { opacity: 0.75 },
                        busy && { opacity: 0.45 }
                      ]}
                    >
                      <CloseIcon color={palette.muted} />
                    </Pressable>
                  </View>

                  <View style={[s.tabs, s.tabsRow, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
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
                </>
              ) : (
                <View style={s.sheetTop}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    hitSlop={8}
                    onPress={() => change(mode === 'verify' ? verifyReturnMode : mode === 'reset' && !token ? 'forgot' : 'login')}
                    style={({ pressed }) => [
                      s.backPill,
                      { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                      pressed && { opacity: 0.75 }
                    ]}
                  >
                    <Text style={[s.backPillText, { color: palette.text }]}>← Back</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    disabled={busy}
                    hitSlop={8}
                    onPress={closeAuthModal}
                    style={({ pressed }) => [
                      s.closeIconBtn,
                      { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                      pressed && !busy && { opacity: 0.75 },
                      busy && { opacity: 0.45 }
                    ]}
                  >
                    <CloseIcon color={palette.muted} />
                  </Pressable>
                </View>
              )}

              {(mode === 'login' || mode === 'signup') && !!authReason && (
                <View style={[s.reasonBanner, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                  <Text style={[s.reasonText, { color: palette.bannerText }]}>{authReason}</Text>
                </View>
              )}

              {mode !== 'login' && mode !== 'signup' && (
                <View style={s.stepHeader}>
                  <Text style={[s.title, { color: palette.text }]}>
                    {mode === 'verify' ? 'Verify your email' : mode === 'forgot' ? 'Reset password' : 'New password'}
                  </Text>
                  <Text style={[s.stepSub, { color: palette.muted }]}>
                    {mode === 'verify'
                      ? `Enter the 6-digit code sent to ${email.trim() || 'your inbox'}.`
                      : mode === 'forgot'
                        ? "Enter your account email and we'll send a 6-digit reset code."
                        : token
                          ? 'Choose a strong password of 8–128 characters.'
                          : `Enter the 6-digit reset code sent to ${email.trim() || 'your inbox'}.`}
                  </Text>
                </View>
              )}

              {(mode === 'login' || mode === 'signup') && providers.google && (
                <>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      void run(() => authClient.signIn.social({ provider: 'google', callbackURL: 'aktunotes://home' }))
                    }
                    style={({ pressed }) => [
                      s.googleBtn,
                      {
                        backgroundColor: prefs.theme === 'dark' ? palette.panel : palette.card,
                        borderColor: palette.line
                      },
                      pressed && !busy && { opacity: 0.78 },
                      busy && { opacity: 0.45 }
                    ]}
                  >
                    <GoogleMark />
                    <Text style={[s.buttonText, { color: palette.text }]}>Continue with Google</Text>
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
                  <Text style={[s.label, { color: palette.faint }]}>FULL NAME</Text>
                  <TextInput
                    accessibilityLabel="Full name"
                    placeholder="Ansh Vishwakarma"
                    placeholderTextColor={palette.faint}
                    style={[
                      s.input,
                      {
                        backgroundColor: palette.panel,
                        borderColor: focusedField === 'name' ? palette.accent : palette.line,
                        borderWidth: focusedField === 'name' ? 1.5 : 1,
                        color: palette.text
                      }
                    ]}
                    value={name}
                    onChangeText={setName}
                    onFocus={() => setFocusedField('name')}
                    onBlur={() => setFocusedField((f) => (f === 'name' ? null : f))}
                    autoComplete="name"
                    returnKeyType="next"
                  />
                </>
              )}

              {(mode === 'login' || mode === 'signup' || mode === 'forgot') && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>EMAIL</Text>
                  <TextInput
                    accessibilityLabel="Email"
                    placeholder="you@example.com"
                    placeholderTextColor={palette.faint}
                    style={[
                      s.input,
                      {
                        backgroundColor: palette.panel,
                        borderColor: focusedField === 'email' ? palette.accent : palette.line,
                        borderWidth: focusedField === 'email' ? 1.5 : 1,
                        color: palette.text
                      }
                    ]}
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => setFocusedField((f) => (f === 'email' ? null : f))}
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
                    style={[
                      s.input,
                      s.otpInput,
                      {
                        backgroundColor: palette.panel,
                        borderColor: focusedField === 'otp' ? palette.accent : palette.line,
                        borderWidth: focusedField === 'otp' ? 1.5 : 1,
                        color: palette.text
                      }
                    ]}
                    value={otp}
                    onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))}
                    onFocus={() => setFocusedField('otp')}
                    onBlur={() => setFocusedField((f) => (f === 'otp' ? null : f))}
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                  />
                </>
              )}

              {mode !== 'forgot' && mode !== 'verify' && (
                <>
                  <View style={s.labelRow}>
                    <Text style={[s.label, s.labelInline, { color: palette.faint }]}>PASSWORD</Text>
                    {mode === 'login' && (
                      <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={() => change('forgot')}>
                        <Text style={[s.inlineLink, { color: palette.accentStrong }]}>Forgot password?</Text>
                      </Pressable>
                    )}
                  </View>
                  <View
                    style={[
                      s.passwordWrap,
                      {
                        backgroundColor: palette.panel,
                        borderColor: focusedField === 'password' ? palette.accent : palette.line,
                        borderWidth: focusedField === 'password' ? 1.5 : 1
                      }
                    ]}
                  >
                    <TextInput
                      accessibilityLabel="Password"
                      placeholder={mode === 'login' ? 'Your password' : '8–128 characters'}
                      placeholderTextColor={palette.faint}
                      style={[s.passwordInput, { color: palette.text }]}
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField((f) => (f === 'password' ? null : f))}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      onPress={() => setShowPassword((prev) => !prev)}
                      style={s.eyeBtn}
                    >
                      <EyeIcon hidden={showPassword} color={palette.muted} />
                    </Pressable>
                  </View>
                </>
              )}

              {mode === 'reset' && (
                <>
                  <Text style={[s.label, { color: palette.faint }]}>CONFIRM PASSWORD</Text>
                  <TextInput
                    accessibilityLabel="Confirm password"
                    placeholder="Repeat your new password"
                    placeholderTextColor={palette.faint}
                    style={[
                      s.input,
                      {
                        backgroundColor: palette.panel,
                        borderColor: focusedField === 'confirm' ? palette.accent : palette.line,
                        borderWidth: focusedField === 'confirm' ? 1.5 : 1,
                        color: palette.text
                      }
                    ]}
                    value={confirm}
                    onChangeText={setConfirm}
                    onFocus={() => setFocusedField('confirm')}
                    onBlur={() => setFocusedField((f) => (f === 'confirm' ? null : f))}
                    secureTextEntry={!showPassword}
                    autoComplete="new-password"
                  />
                </>
              )}

              {!!message && (
                <View
                  style={[
                    s.messageBox,
                    {
                      backgroundColor: palette.bannerBg,
                      borderColor: messageTone === 'error' ? palette.danger : palette.bannerBorder
                    }
                  ]}
                >
                  <Text
                    accessibilityLiveRegion="polite"
                    style={[s.message, { color: messageTone === 'error' ? palette.danger : palette.bannerText }]}
                  >
                    {message}
                  </Text>
                </View>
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

              {(mode === 'verify' || (mode === 'reset' && !token)) && (
                <View style={s.resendRow}>
                  {resendLeft > 0 ? (
                    <Text style={[s.resendMuted, { color: palette.muted }]}>
                      Resend code in {formatCooldown(resendLeft)}
                    </Text>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy || !providers.email}
                      onPress={handleResendCode}
                      hitSlop={8}
                      style={({ pressed }) => [pressed && { opacity: 0.72 }]}
                    >
                      <Text style={[s.resendLink, { color: palette.accentStrong }]}>
                        Didn&apos;t get the code? Resend code
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}

              {providerState === 'loading' && (
                <LoadingIndicator
                  accessibilityLabel="Checking sign-in availability"
                  style={{ marginTop: 12 }}
                  color={palette.accent}
                />
              )}
              {providerState === 'error' && (
                <View style={s.providerErrWrap}>
                  <Text style={[s.text, { color: palette.muted, textAlign: 'center' }]}>
                    Cannot reach sign-in services. Check your connection.
                  </Text>
                  {button('Retry connection', () => setProviderRevision((value) => value + 1), true)}
                </View>
              )}

              {busy && <LoadingIndicator style={{ marginTop: 12 }} color={palette.accent} />}

              {(mode === 'login' || mode === 'signup') && (
                <Text style={[s.trustFooter, { color: palette.faint }]}>
                  No ads · No subscriptions · Offline PDFs stay private on your device
                </Text>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={appUpdate.status === 'required'} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={[s.overlay, { backgroundColor: palette.overlay, justifyContent: 'center', padding: 20 }]}>
          <View style={[s.updateModal, { backgroundColor: palette.card, borderColor: palette.line }]}>
            <View style={s.updateTopRow}>
              <BrandMark size={44} theme={prefs.theme} />
              <View style={s.updateBadges}>
                <View style={[s.updateBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                  <Text style={[s.updateBadgeText, { color: palette.bannerText }]}>REQUIRED UPDATE</Text>
                </View>
                <View style={[s.updateVersionPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                  <Text style={[s.updateVersionText, { color: palette.text }]}>
                    v{currentAppVersion} → v{appUpdate.status === 'required' ? appUpdate.latestVersion : currentAppVersion}
                  </Text>
                </View>
              </View>
            </View>
            <Text accessibilityRole="header" style={[s.updateTitle, { color: palette.text }]}>
              Update required to continue
            </Text>
            <View style={[s.updateNotesCard, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
              <Text style={[s.updateNotesLabel, { color: palette.faint }]}>WHAT&apos;S NEW</Text>
              <Text style={[s.updateNotesText, { color: palette.muted }]}>
                {appUpdate.status === 'required' && appUpdate.releaseNotes
                  ? appUpdate.releaseNotes
                  : 'A newer version of AKTU Notes is required to keep using the app safely.'}
              </Text>
            </View>
            <View style={s.updateActions}>
              {button(
                `Download v${appUpdate.status === 'required' ? appUpdate.latestVersion : currentAppVersion} in browser`,
                startAppUpdate
              )}
              <Text style={[s.updateSafetyNote, { color: palette.faint }]}>
                Opens your browser safely · Your bookmarks &amp; preferences stay intact
              </Text>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'center' },
  sheet: {
    width: '94%',
    maxWidth: 600,
    maxHeight: '100%',
    flexShrink: 1,
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1
  },
  content: { padding: 18, paddingBottom: 22 },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14
  },
  brandHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11
  },
  brandHeaderCopy: {
    flex: 1,
    gap: 2
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 23
  },
  brandSub: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16
  },
  tabs: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4
  },
  tabsRow: {
    flex: 0,
    marginBottom: 16
  },
  tab: { flex: 1, padding: 9, borderRadius: 999, alignItems: 'center' },
  selectedTab: {
    shadowColor: '#0F1115',
    shadowOpacity: 0.1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2
  },
  tabText: { fontWeight: '800', fontSize: 13.5 },
  backPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  backPillText: { fontSize: 13, fontWeight: '700' },
  closeIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  reasonBanner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14
  },
  reasonText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18
  },
  stepHeader: { marginBottom: 14, gap: 4 },
  title: { fontSize: 22, fontWeight: '800' },
  stepSub: { fontSize: 13.5, lineHeight: 19 },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 13,
    minHeight: 48,
    shadowColor: '#0F1115',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1
  },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  orLine: { flex: 1, height: 1 },
  orText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6
  },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6 },
  labelInline: { marginBottom: 0 },
  inlineLink: { fontSize: 12.5, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 12,
    fontSize: 15
  },
  otpInput: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 4
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 15,
    marginBottom: 12
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15
  },
  eyeBtn: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  button: {
    borderRadius: 999,
    padding: 14,
    marginTop: 4,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonText: { fontWeight: '800', fontSize: 14.5 },
  resendRow: { alignItems: 'center', paddingTop: 12 },
  resendMuted: { fontSize: 13, fontWeight: '600' },
  resendLink: { fontSize: 13.5, fontWeight: '700' },
  providerErrWrap: { marginTop: 8, gap: 6 },
  trustFooter: {
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 16
  },
  text: { lineHeight: 20, marginTop: 12, fontSize: 13 },
  messageBox: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8
  },
  message: { lineHeight: 19, fontWeight: '600', fontSize: 13 },
  updateModal: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1,
    padding: 22
  },
  updateTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14
  },
  updateBadges: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6
  },
  updateBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4
  },
  updateBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7
  },
  updateVersionPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4
  },
  updateVersionText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums']
  },
  updateTitle: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '800',
    marginBottom: 12
  },
  updateNotesCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 5,
    marginBottom: 16
  },
  updateNotesLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8
  },
  updateNotesText: {
    fontSize: 13.5,
    lineHeight: 20
  },
  updateActions: {
    gap: 10
  },
  updateSafetyNote: {
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center'
  }
});
