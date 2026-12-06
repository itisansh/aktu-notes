import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { useNetworkState } from 'expo-network';
import { authClient, apiURL } from './auth-client';
import LibraryScreen from './screens/LibraryScreen';
import ProjectInfo, { ProjectLinks } from './components/ProjectInfo';
import { downloads } from './services/downloads';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ProjectInfo><AccountApp /></ProjectInfo></SafeAreaProvider></GestureHandlerRootView>;
}
function AccountApp() {
  const [authOpen, setAuthOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [name, setName] = useState('');
  const [token, setToken] = useState(''); const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false); const [providers, setProviders] = useState({ email: false, google: false });
  const { data: session } = authClient.useSession();
  const network = useNetworkState();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  const link = Linking.useURL();
  useEffect(() => { fetch(`${apiURL}/api/auth-config`).then(r => { if (!r.ok) throw Error(); return r.json(); }).then(setProviders).catch(() => setMessage('Cannot reach the server. Check your connection and reopen the app.')); }, []);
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
    if (mode === 'login') void run(() => authClient.signIn.email({ email: email.trim(), password }));
    if (mode === 'signup') void run(() => authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL: 'aktunotes://verified' }), 'Check your inbox to verify your email.');
    if (mode === 'forgot') void run(() => authClient.requestPasswordReset({ email: email.trim(), redirectTo: 'aktunotes://reset-password' }), 'If this account exists, a reset link is on its way.');
    if (mode === 'reset') void run(async () => { const result = await authClient.resetPassword({ newPassword: password, token }); if (!result.error) { await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {}); setToken(''); setMode('login'); } return result; }, 'Password updated. Sign in again.');
  }
  const button = (label: string, action: () => void, secondary = false, disabled = false) => <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={[s.button, secondary && s.secondary, (busy || disabled) && { opacity: .45 }]}><Text style={[s.buttonText, secondary && { color: '#17191C' }]}>{label}</Text></Pressable>;
  const signedIn = !!session && new Date(String(session.session.expiresAt)).getTime() > now;
  useEffect(() => { if (signedIn && mode !== 'reset') setAuthOpen(false); }, [signedIn, mode]);
  return <View style={s.root}>
    <LibraryScreen key={signedIn ? session!.user.id : 'guest'} owner={signedIn ? session!.user.id : ''} name={signedIn ? session!.user.name : 'friend'} online={network.isConnected !== false && network.isInternetReachable !== false} onSignIn={() => { change('login'); setAuthOpen(true); }} onSignOut={async () => {
      if (!session) return;
      await (await downloads()).clearAccount(session.user.id);
      await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {});
      setMessage('Signed out on this phone.');
    }} />
    <Modal visible={authOpen} transparent animationType="slide" onRequestClose={() => setAuthOpen(false)}>
    <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={s.sheet}><View style={s.handle} /><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">

    <>
      {(mode === 'login' || mode === 'signup') && <View style={s.tabs}>{(['login', 'signup'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value }} onPress={() => change(value)} style={[s.tab, mode === value && s.selectedTab]}><Text style={[s.tabText, mode === value && { color: '#17191C' }]}>{value === 'login' ? 'Log in' : 'Create account'}</Text></Pressable>)}</View>}
      {mode !== 'login' && mode !== 'signup' && <Text style={s.title}>{{ login: 'Welcome back', signup: 'Create account', forgot: 'Forgot password?', reset: 'New password' }[mode]}</Text>}
      <View style={s.card}>
        {(mode === 'login' || mode === 'signup') && <>{button('Sign in with Google', () => void run(() => authClient.signIn.social({ provider: 'google', callbackURL: 'aktunotes://home' })), true, !providers.google)}<Text style={s.divider}>or with email</Text></>}
        {mode === 'signup' && <><Text style={s.label}>Your name</Text><TextInput accessibilityLabel="Your name" style={s.input} value={name} onChangeText={setName} autoComplete="name" /></>}
        {mode !== 'reset' && <><Text style={s.label}>Email</Text><TextInput accessibilityLabel="Email" style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /></>}
        {mode !== 'forgot' && <><Text style={s.label}>Password</Text><TextInput accessibilityLabel="Password" style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></>}
        {mode === 'reset' && <><Text style={s.label}>Confirm password</Text><TextInput accessibilityLabel="Confirm password" style={s.input} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" /></>}
        {button({ login: 'Log in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[mode], submit, false, !providers.email)}
      </View>
      {mode === 'login' ? <>{button('Forgot password?', () => change('forgot'), true)}</> : button('Back to sign in', () => change('login'), true)}
      {(mode === 'login' || mode === 'signup') && button('Resend verification email', () => { if (!email.trim()) { setMessage('Enter your email first.'); return; } void run(() => authClient.sendVerificationEmail({ email: email.trim(), callbackURL: 'aktunotes://verified' }), 'If verification is needed, check your inbox.'); }, true, !providers.email)}
      {(!providers.email || !providers.google) && <Text style={s.text}>Some sign-in methods are not available yet.</Text>}
    </>
    {busy && <ActivityIndicator />}<Text accessibilityLiveRegion="polite" style={s.message}>{message}</Text>
    <ProjectLinks />{button('Close', () => setAuthOpen(false), true)}
  </ScrollView></View></KeyboardAvoidingView></Modal></View>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F5F7' }, center: { flex: 1, justifyContent: 'center' }, overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,17,21,.35)' }, sheet: { maxHeight: '85%', width: '94%', maxWidth: 600, alignSelf: 'center', backgroundColor: '#FFFFFF', borderRadius: 22, marginBottom: 24 }, handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 3, backgroundColor: '#D9DDE3', marginTop: 12 }, content: { padding: 16, paddingBottom: 20 }, tabs: { flexDirection: 'row', backgroundColor: '#E8EBEF', borderRadius: 14, padding: 4, marginBottom: 14 }, tab: { flex: 1, padding: 12, borderRadius: 11, alignItems: 'center' }, selectedTab: { backgroundColor: '#FFFFFF' }, tabText: { color: '#5B6470', fontWeight: '700' }, divider: { textAlign: 'center', color: '#5B6470', marginVertical: 20 }, brand: { color: '#B45309', fontSize: 13, fontWeight: '800', letterSpacing: 2 }, tag: { color: '#5B6470', marginTop: 8 }, title: { fontSize: 32, fontWeight: '800', color: '#17191C', marginVertical: 28 }, card: { backgroundColor: 'white' }, label: { color: '#5B6470', fontSize: 13, marginBottom: 8 }, input: { borderWidth: 1, borderColor: '#D9DDE3', borderRadius: 12, padding: 14, marginBottom: 18, color: '#17191C', fontSize: 16 }, button: { backgroundColor: '#17191C', borderRadius: 14, padding: 16, marginTop: 10, minHeight: 48, alignItems: 'center' }, secondary: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8EBEF' }, buttonText: { color: 'white', fontWeight: '700', fontSize: 15 }, text: { color: '#5B6470', lineHeight: 22, marginTop: 14 }, message: { marginTop: 20, lineHeight: 23, color: '#9A4A08' } });
