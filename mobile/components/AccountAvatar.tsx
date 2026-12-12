import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import ProfileAvatar from './ProfileAvatar';
import { Text } from './Typography';
import type { AvatarId } from '../services/avatars';

export default function AccountAvatar({ id = 'initials', photo, initial, size, background, color }: {
  id?: AvatarId; photo?: string; initial: string; size: number; background: string; color: string;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  useEffect(() => setFailedPhoto(null), [photo, id]);
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
    {id !== 'initials' ? <ProfileAvatar id={id} size={size} /> : <>
      <Text style={{ color, fontSize: size * 0.43, fontWeight: '800' }}>{initial}</Text>
      {photo && photo !== failedPhoto && <Image accessible={false} source={{ uri: photo }}
        style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailedPhoto(photo)} />}
    </>}
  </View>;
}
