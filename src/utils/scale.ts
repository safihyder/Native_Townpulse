/**
 * Responsive scaling utility.
 * All pixel values in the codebase are designed for a 375px-wide base (iPhone 11).
 * This module scales them proportionally to the actual device width.
 */
import { Dimensions, PixelRatio } from 'react-native';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const BASE_W = 375;

/** Scale a size value proportionally to screen width */
export const s = (size: number): number => (SCREEN_W / BASE_W) * size;

/** Scale font sizes with PixelRatio rounding for crisp rendering */
export const fs = (size: number): number => {
  const scaled = (SCREEN_W / BASE_W) * size;
  return Math.round(PixelRatio.roundToNearestPixel(scaled));
};

export { SCREEN_W, SCREEN_H };
