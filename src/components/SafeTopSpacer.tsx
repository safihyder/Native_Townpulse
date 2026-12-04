import React from 'react';
import { Platform, StatusBar, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  backgroundColor?: string;
  barStyle?: 'dark-content' | 'light-content';
};

/**
 * Renders an inset spacer matching the top system status bar height
 * so dashboard headers stay clear on Android edge-to-edge screens.
 */
export function SafeTopSpacer({ backgroundColor = '#FFFFFF', barStyle = 'dark-content' }: Props) {
  const insets = useSafeAreaInsets();
  const topInset =
    Platform.OS === 'android'
      ? Math.max(insets.top, StatusBar.currentHeight || 0)
      : insets.top;
  return (
    <>
      <StatusBar barStyle={barStyle} backgroundColor={backgroundColor} translucent />
      {topInset > 0 ? <View style={{ height: topInset, backgroundColor }} /> : null}
    </>
  );
}
