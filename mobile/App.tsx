import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Keyboard, useWindowDimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './components/Typography';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { useNetworkState } from 'expo-network';
import { authClient, apiURL } from './auth-client';
import LibraryScreen from './screens/LibraryScreen';
import ProjectInfo, { ProjectLinks } from './components/ProjectInfo';
import { loadAuthProviders, signOutAccount } from './services/account-recovery';
import { downloads } from './services/downloads';

import { useFonts } from 'expo-font';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono/700Bold';
import { GoogleMark } from './components/StudyArtwork';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
export default function App() {
  const [fontsReady, fontError] = useFonts({ Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold, JetBrainsMono_700Bold });
  if (!fontsReady && !fontError) return <View style={{ flex: 1, backgroundColor: '#F4F5F7', justifyContent: 'center' }}><ActivityIndicator /></View>;
  if (fontError) return <View style={{ flex: 1, padding: 32, justifyContent: 'center' }}><Text>Could not load app fonts. Please restart the app.</Text></View>;
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ProjectInfo><AccountApp /></ProjectInfo></SafeAreaProvider></GestureHandlerRootView>;
}
function AccountApp() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [authOpen, setAuthOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [name, setName] = useState('');
  const [token, setToken] = useState(''); const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false); const [providers, setProviders] = useState({ email: false, google: false });
  const [providerRevision, setProviderRevision] = useState(0);
  const [providerState, setProviderState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [locallySignedOut, setLocallySignedOut] = useState(false);
  const { data: session } = authClient.useSession();
  const network = useNetworkState();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  const link = Linking.useURL();
  useEffect(() => {
    const controller = new AbortController();
    setProviderState('loading');
    loadAuthProviders(apiURL!, controller.signal).then(value => { if (!controller.signal.aborted) { setProviders(value); setProviderState('ready'); } }).catch(() => { if (!controller.signal.aborted) { setProviders({ email: false, google: false }); setProviderState('error'); } });
    return () => controller.abort();
  }, [providerRevision, network.isConnected, network.isInternetReachable]);

  useEffect(() => {
    if (!link || !link.startsWith('aktunotes://')) return;
    const parsed = Linking.parse(link);
    const route = parsed.hostname || parsed.path;
    if (route === 'reset-password') {
      setAuthOpen(true);
      const value = parsed.queryParams?.token;
      if (typeof value === 'string' && value.length) { setToken(value); setMode('reset'); setMessage('Choose your new password.'); }
      else { setMode('forgot'); setMessage('This reset link is invalid or expired. Request another.'); }
    }
    if (route === 'home') setLocallySignedOut(false);
    if (route === 'verified') { setAuthOpen(true); setMode('login'); setMessage(parsed.queryParams?.error ? 'Verification failed. Request a new email.' : 'Email verified. You can sign in.'); }
  }, [link]);
  const change = (next: Mode) => { setMode(next); setPassword(''); setConfirm(''); setToken(''); setMessage(''); };
  async function run(action: () => Promise<{ error?: { message?: string } | null }>, success = '') {
    if (busy) return;
    setBusy(true); setMessage('');
    try { const result = await action(); setMessage(result.error ? result.error.message || 'Please try again.' : success); if (!result.error) { setPassword(''); setConfirm(''); } }
    catch { setMessage('Could not connect. Please try again.'); }
    finally { setBusy(false); }
  }
  function submit() {
    if (mode !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setMessage('Enter a valid email address.');
    if (['signup', 'reset'].includes(mode) && (password.length < 12 || password.length > 128)) return setMessage('Use a password of 12–128 characters.');
    if (mode === 'signup' && !name.trim()) return setMessage('Enter your name.');
    if (mode === 'reset' && password !== confirm) return setMessage('Passwords do not match.');
    if (mode === 'login') void run(() => authClient.signIn.email({ email: email.trim(), password }).then(result => { if (!result.error) setLocallySignedOut(false); return result; }));
    if (mode === 'signup') void run(() => authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: 'aktunotes://verified' }), 'Check your inbox to verify your email.');
    if (mode === 'forgot') void run(() => authClient.requestPasswordReset({ email: email.trim(), redirectTo: 'aktunotes://reset-password' }), 'If this account exists, a reset link is on its way.');
    if (mode === 'reset') void run(async () => { const result = await authClient.resetPassword({ newPassword: password, token }); if (!result.error) { await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {}); setToken(''); setMode('login'); } return result; }, 'Password updated. Sign in again.');
  }
  const button = (label: string, action: () => void, secondary = false, disabled = false) => <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={[s.button, secondary && s.secondary, (busy || disabled) && { opacity: .45 }]}>{label === 'Sign in with Google' && <GoogleMark />}<Text style={[s.buttonText, secondary && { color: '#17191C' }]}>{label}</Text></Pressable>;
  const signedIn = !locallySignedOut && !!session && new Date(String(session.session.expiresAt)).getTime() > now;
  useEffect(() => { if (signedIn && mode !== 'reset') setAuthOpen(false); }, [signedIn, mode]);
  return <View style={s.root}>
    <LibraryScreen key={signedIn ? session!.user.id : 'guest'} owner={signedIn ? session!.user.id : ''} name={signedIn ? session!.user.name : 'friend'} online={network.isConnected !== false && network.isInternetReachable !== false} onSignIn={() => { change('login'); setAuthOpen(true); }} onSignOut={async () => {
      if (!session) return;
      const result = await signOutAccount(async () => (await downloads()).clearAccount(session.user.id), () => authClient.signOut({ fetchOptions: { timeout: 10000 } }));
      setLocallySignedOut(true);
      setAuthOpen(true);
      setMessage(result.cleanupFailed ? 'Signed out locally, but some saved files could not be removed. Retry cleanup before sharing this phone.' : result.revocationFailed ? 'Signed out locally. Server session revocation could not be confirmed.' : 'Signed out on this phone.');
    }} />
    <Modal visible={authOpen} transparent animationType="slide" onRequestClose={() => setAuthOpen(false)}>
    <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={[s.sheet, { marginBottom: insets.bottom + (keyboardOpen ? 12 : 92), maxHeight: Math.max(200, height - insets.top - insets.bottom - 120) }]}><View style={s.handle} /><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">

    <>
      {(mode === 'login' || mode === 'signup') && <View style={s.tabs}>{(['login', 'signup'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value }} onPress={() => change(value)} style={[s.tab, mode === value && s.selectedTab]}><Text style={[s.tabText, mode === value && { color: '#17191C' }]}>{value === 'login' ? 'Log in' : 'Create account'}</Text></Pressable>)}</View>}
      {mode !== 'login' && mode !== 'signup' && <Text style={s.title}>{{ login: 'Welcome back', signup: 'Create account', forgot: 'Forgot password?', reset: 'New password' }[mode]}</Text>}
      <View style={s.card}>
        {(mode === 'login' || mode === 'signup') && <>{button('Sign in with Google', () => { void run(() => authClient.signIn.social({ provider: 'google', callbackURL: 'aktunotes://home' })); }, true, !providers.google)}<View style={s.dividerRow}><View style={s.dividerLine} /><Text style={s.divider}>or with email</Text><View style={s.dividerLine} /></View></>}
        {mode === 'signup' && <><Text style={s.label}>Your name</Text><TextInput accessibilityLabel="Your name" style={s.input} value={name} onChangeText={setName} autoComplete="name" /></>}
        {mode !== 'reset' && <><Text style={s.label}>Email</Text><TextInput accessibilityLabel="Email" placeholder="you@example.com" placeholderTextColor="#8A919E" style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /></>}
        {mode !== 'forgot' && <><Text style={s.label}>Password</Text><TextInput accessibilityLabel="Password" placeholder="Your password" placeholderTextColor="#8A919E" style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></>}
        {mode === 'reset' && <><Text style={s.label}>Confirm password</Text><TextInput accessibilityLabel="Confirm password" style={s.input} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" /></>}
        {button({ login: 'Log in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[mode], submit, false, !providers.email)}
      </View>
      {mode === 'login' ? <>{button('Forgot password?', () => change('forgot'), true)}</> : button('Back to sign in', () => change('login'), true)}
      {(mode === 'login' || mode === 'signup') && button('Resend verification email', () => { if (!email.trim()) { setMessage('Enter your email first.'); return; } void run(() => authClient.sendVerificationEmail({ email: email.trim(), callbackURL: 'aktunotes://verified' }), 'If verification is needed, check your inbox.'); }, true, !providers.email)}
      {providerState === 'loading' && <ActivityIndicator accessibilityLabel="Checking sign-in availability" />}
      {providerState === 'error' && <><Text style={s.text}>Cannot reach sign-in services. Check your connection.</Text>{button('Retry connection', () => setProviderRevision(value => value + 1), true)}</>}
      {providerState === 'ready' && (!providers.email || !providers.google) && <Text style={s.text}>Some sign-in methods are not available yet.</Text>}
    </>
    {busy && <ActivityIndicator />}{!!message && <Text accessibilityLiveRegion="polite" style={s.message}>{message}</Text>}
    <ProjectLinks />{button('Close', () => setAuthOpen(false), true)}
  </ScrollView></View></KeyboardAvoidingView></Modal></View>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F5F7' }, center: { flex: 1, justifyContent: 'center' }, overlay: { paddingHorizontal: 12, flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,17,21,.35)' }, sheet: { borderWidth: 1, borderColor: 'rgba(15,17,21,.12)', flexShrink: 1, maxHeight: '80%', width: '100%', maxWidth: 576, alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 22, marginHorizontal: 12 }, handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 3, backgroundColor: '#D9DDE3', marginTop: 12 }, content: { padding: 16, paddingTop: 12, paddingBottom: 16 }, tabs: { flexDirection: 'row', gap: 6, borderWidth: 1, borderColor: 'rgba(15,17,21,.12)', backgroundColor: '#EDEFF1', borderRadius: 12, padding: 4, marginBottom: 14 }, tab: { flex: 1, padding: 9, borderRadius: 9, alignItems: 'center' }, selectedTab: { backgroundColor: '#FFFFFF' }, tabText: { color: '#5B6470', fontWeight: '700' }, dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, marginBottom: 12 }, dividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(15,17,21,.12)' }, divider: { color: '#8A919E', fontSize: 11, fontWeight: '700', letterSpacing: .88, textTransform: 'uppercase' }, brand: { color: '#B45309', fontSize: 13, fontWeight: '800', letterSpacing: 2 }, tag: { color: '#5B6470', marginTop: 8 }, title: { fontSize: 32, fontWeight: '800', color: '#17191C', marginVertical: 28 }, card: { backgroundColor: 'white' }, label: { color: '#8A919E', fontSize: 11, fontWeight: '800', letterSpacing: .88, textTransform: 'uppercase', marginBottom: 8 }, input: { borderWidth: 1, borderColor: '#D9DDE3', borderRadius: 11, paddingVertical: 11, paddingHorizontal: 12, marginBottom: 10, color: '#0F1115', fontSize: 14 }, button: { flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#0F1115', borderRadius: 12, padding: 11, marginBottom: 8, minHeight: 44, alignItems: 'center' }, secondary: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8EBEF' }, buttonText: { color: 'white', fontWeight: '800', fontSize: 14 }, text: { color: '#5B6470', lineHeight: 22, marginTop: 14 }, message: { marginTop: 20, lineHeight: 23, color: '#9A4A08' } });
