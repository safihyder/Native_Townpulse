import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

const LOGO_IMAGE = require('../../assets/images/logo.png');

type Props = {
  isReadyToTransition: boolean;
  onAnimationComplete: () => void;
};

export function SplashScreen({ isReadyToTransition, onAnimationComplete }: Props) {
  const { width } = useWindowDimensions();
  const logoSize = Math.min(width * 0.74, 340);

  const [introDone, setIntroDone] = useState(false);
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.72)).current;
  const logoTranslateY = useRef(new Animated.Value(22)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const exitCalledRef = useRef(false);
  const pulseLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  // Stage 1: show crimson theme first, then animate logo + glow in
  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          tension: 48,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.timing(logoTranslateY, {
          toValue: 0,
          duration: 500,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Subtle heartbeat beat before allowing exit
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.045,
            duration: 220,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 240,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(() => {
          setIntroDone(true);
          const loop = Animated.loop(
            Animated.sequence([
              Animated.timing(pulseAnim, {
                toValue: 1.03,
                duration: 650,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: true,
              }),
              Animated.timing(pulseAnim, {
                toValue: 1,
                duration: 650,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: true,
              }),
            ]),
          );
          pulseLoopRef.current = loop;
          loop.start();
        });
      });
    }, 300);

    return () => {
      clearTimeout(timer);
      pulseLoopRef.current?.stop();
    };
  }, [logoOpacity, logoScale, logoTranslateY, pulseAnim]);

  // Stage 3: smooth zoom-out + fade-out when auth is ready
  useEffect(() => {
    if (isReadyToTransition && introDone && !exitCalledRef.current) {
      exitCalledRef.current = true;
      pulseLoopRef.current?.stop();

      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 380,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1.1,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onAnimationComplete();
      });
    }
  }, [isReadyToTransition, introDone, containerOpacity, logoScale, onAnimationComplete]);

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
      <LinearGradient
        colors={['#520612', '#8E0E22', '#520612']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <Animated.Image
        source={LOGO_IMAGE}
        style={{
          width: logoSize,
          height: logoSize,
          opacity: logoOpacity,
          transform: [
            { translateY: logoTranslateY },
            { scale: Animated.multiply(logoScale, pulseAnim) },
          ],
        }}
        resizeMode="contain"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#520612',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
});
