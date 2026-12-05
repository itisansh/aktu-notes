import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { useNetworkState } from 'expo-network';
import { authClient, apiURL } from './auth-client';
import LibraryScreen from './screens/LibraryScreen';
import { downloads } from './services/downloads';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><AccountApp /></SafeAreaProvider></GestureHandlerRootView>;
}
function AccountApp() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [name, setName] = useState('');
  const [token, setToken] = useState(''); const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false); const [providers, setProviders] = useState({ email: false, google: false });
  const { data: session, isPending } = authClient.useSession();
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
      const value = parsed.queryParams?.token;
      if (typeof value === 'string' && value.length) { setToken(value); setMode('reset'); setMessage('Choose your new password.'); }
      else { setMode('forgot'); setMessage('This reset link is invalid or expired. Request another.'); }
    }
    if (route === 'verified') { setMode('login'); setMessage(parsed.queryParams?.error ? 'Verification failed. Request a new email.' : 'Email verified. You can sign in.'); }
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
  // Better Auth's Expo plugin restores an unexpired session from SecureStore when offline.
  if (session && new Date(String(session.session.expiresAt)).getTime() > now && mode !== 'reset') {
    return <LibraryScreen key={session.user.id} owner={session.user.id} name={session.user.name} online={network.isConnected !== false && network.isInternetReachable !== false} onSignOut={async () => {
      await (await downloads()).clearAccount(session.user.id);
      await authClient.signOut({ fetchOptions: { timeout: 10000 } }).catch(() => {});
      setMessage('Signed out on this phone.');
    }} />;
  }
  if (isPending && !session) return <View style={s.center}><ActivityIndicator accessibilityLabel="Loading account" /></View>;
  return <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <Text style={s.brand}>AKTU NOTES</Text><Text style={s.tag}>Your study space. Always free.</Text>
    <>
      <Text style={s.title}>{{ login: 'Welcome back', signup: 'Create account', forgot: 'Forgot password?', reset: 'New password' }[mode]}</Text>
      <View style={s.card}>
        {mode === 'signup' && <><Text style={s.label}>Your name</Text><TextInput accessibilityLabel="Your name" style={s.input} value={name} onChangeText={setName} autoComplete="name" /></>}
        {mode !== 'reset' && <><Text style={s.label}>Email</Text><TextInput accessibilityLabel="Email" style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /></>}
        {mode !== 'forgot' && <><Text style={s.label}>Password</Text><TextInput accessibilityLabel="Password" style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></>}
        {mode === 'reset' && <><Text style={s.label}>Confirm password</Text><TextInput accessibilityLabel="Confirm password" style={s.input} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" /></>}
        {button({ login: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[mode], submit, false, !providers.email)}
        {mode === 'login' && button('Continue with Google', () => void run(() => authClient.signIn.social({ provider: 'google', callbackURL: 'aktunotes://home' })), true, !providers.google)}
      </View>
      {mode === 'login' ? <>{button('Create an account', () => change('signup'), true)}{button('Forgot password?', () => change('forgot'), true)}</> : button('Back to sign in', () => change('login'), true)}
      {(mode === 'login' || mode === 'signup') && button('Resend verification email', () => { if (!email.trim()) { setMessage('Enter your email first.'); return; } void run(() => authClient.sendVerificationEmail({ email: email.trim(), callbackURL: 'aktunotes://verified' }), 'If verification is needed, check your inbox.'); }, true, !providers.email)}
      {(!providers.email || !providers.google) && <Text style={s.text}>Some sign-in methods are not available yet.</Text>}
    </>
    {busy && <ActivityIndicator />}<Text accessibilityLiveRegion="polite" style={s.message}>{message}</Text>
  </ScrollView></KeyboardAvoidingView>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F5F7' }, center: { flex: 1, justifyContent: 'center' }, content: { padding: 24, paddingTop: 72, paddingBottom: 40 }, brand: { color: '#B45309', fontSize: 13, fontWeight: '800', letterSpacing: 2 }, tag: { color: '#5B6470', marginTop: 8 }, title: { fontSize: 32, fontWeight: '800', color: '#17191C', marginVertical: 28 }, card: { backgroundColor: 'white', borderRadius: 22, padding: 20 }, label: { color: '#5B6470', fontSize: 13, marginBottom: 8 }, input: { borderWidth: 1, borderColor: '#D9DDE3', borderRadius: 12, padding: 14, marginBottom: 18, color: '#17191C', fontSize: 16 }, button: { backgroundColor: '#17191C', borderRadius: 14, padding: 16, marginTop: 10, minHeight: 48, alignItems: 'center' }, secondary: { backgroundColor: '#E8EBEF' }, buttonText: { color: 'white', fontWeight: '700', fontSize: 15 }, text: { color: '#5B6470', lineHeight: 22, marginTop: 14 }, message: { marginTop: 20, lineHeight: 23, color: '#9A4A08' } });
