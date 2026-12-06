import React, { useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRightIcon } from '../components/SvgIcons';
import { theme } from '../theme/tokens';

const { width } = Dimensions.get('window');

const LOGO_IMG = require('../../assets/images/logo.png');
const IMG_1 = require('../../assets/images/ob1.png');
const IMG_2 = require('../../assets/images/ob2.png');

const SLIDES = [
  {
    id: '1',
    title: 'Delivery\neverywhere',
    subtitle: 'Fresh meals from your favorite local kitchens, delivered fast to your doorstep.',
    image: IMG_1,
    badges: ['rating', 'location'],
    gradient: ['#FFF1F2', '#FFE4E6'],
  },
  {
    id: '2',
    title: 'Fast food\ndelivery',
    subtitle: 'Real-time order tracking, verified riders, and instant checkout in seconds.',
    image: IMG_2,
    badges: ['time', 'energy'],
    gradient: ['#18181B', '#27272A'],
  },
];

const StarBadge = ({ style }: any) => (
  <View style={[styles.badgePill, style]}>
    <View style={[styles.badgeIcon, { backgroundColor: theme.colors.brandPrimary }]}>
      <Text style={{ color: '#FFF', fontSize: 13, fontWeight: '900' }}>★</Text>
    </View>
    <View style={{ flexDirection: 'row', marginLeft: 8 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <Text key={i} style={{ color: theme.colors.brandPrimary, fontSize: 13 }}>
          ★
        </Text>
      ))}
    </View>
  </View>
);

const LocationBadge = ({ style }: any) => (
  <View style={[styles.badgeCircleContainer, style]}>
    <View style={[styles.badgeIcon, { backgroundColor: theme.colors.dark, width: 34, height: 34, borderRadius: 17 }]}>
      <View style={styles.pinTeardrop}>
        <View style={styles.pinHole} />
      </View>
    </View>
  </View>
);

const TimeBadge = ({ style }: any) => (
  <View style={[styles.badgePill, style]}>
    <View style={[styles.badgeIcon, { backgroundColor: theme.colors.brandPrimary }]}>
      <View style={styles.clockHandMin} />
      <View style={styles.clockHandHour} />
    </View>
    <Text style={{ marginLeft: 8, fontWeight: '800', color: theme.colors.ink900, fontSize: 13 }}>15 min</Text>
  </View>
);

const EnergyBadge = ({ style }: any) => (
  <View style={[styles.badgeCircleContainer, style]}>
    <View style={[styles.badgeIcon, { backgroundColor: theme.colors.brandPrimary, width: 34, height: 34, borderRadius: 17 }]}>
      <Text style={{ color: '#FFF', fontSize: 16 }}>⚡</Text>
    </View>
  </View>
);

type Props = {
  onComplete: () => void;
};

export function OnboardingScreen({ onComplete }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);

  const scrollX = useRef(new Animated.Value(0)).current;
  const slidesRef = useRef<FlatList>(null);

  const viewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems?.length > 0 && viewableItems[0].index != null) {
      setCurrentIndex(viewableItems[0].index);
    }
  }).current;

  const viewConfig = useRef({
    viewAreaCoveragePercentThreshold: 50,
  }).current;

  const finishOnboarding = async () => {
    await AsyncStorage.setItem('@tp_onboarding_done', 'true');
    onComplete();
  };

  const scrollToNext = async () => {
    if (currentIndex < SLIDES.length - 1) {
      slidesRef.current?.scrollToIndex({
        index: currentIndex + 1,
        animated: true,
      });
    } else {
      await finishOnboarding();
    }
  };

  const renderItem = ({ item }: any) => (
    <View style={styles.slide}>
      <LinearGradient
        colors={item.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.imageContainer}
      >
        <Image source={item.image} style={styles.slideImage} resizeMode="contain" />
        {item.badges?.includes('rating') && <StarBadge style={{ top: '12%', left: '6%' }} />}
        {item.badges?.includes('location') && <LocationBadge style={{ top: '40%', right: '6%' }} />}
        {item.badges?.includes('time') && <TimeBadge style={{ top: '22%', left: '6%' }} />}
        {item.badges?.includes('energy') && <EnergyBadge style={{ top: '14%', right: '6%' }} />}
      </LinearGradient>

      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.subtitle}>{item.subtitle}</Text>
    </View>
  );

  const isLastSlide = currentIndex === SLIDES.length - 1;

  return (
    <View style={styles.container}>
      {/* Top Brand Bar */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <Image source={LOGO_IMG} style={styles.logo} resizeMode="contain" />
          <Text style={styles.brandName}>TownPulse</Text>
        </View>
        <TouchableOpacity style={styles.skipBtn} onPress={finishOnboarding} activeOpacity={0.75}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      <Animated.FlatList
        ref={slidesRef}
        data={SLIDES}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={item => item.id}
        onViewableItemsChanged={viewableItemsChanged}
        viewabilityConfig={viewConfig}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false,
        })}
      />

      <View style={styles.bottomBar}>
        <View style={styles.paginator}>
          {SLIDES.map((_, i) => {
            const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
            const dotWidth = scrollX.interpolate({
              inputRange,
              outputRange: [8, 24, 8],
              extrapolate: 'clamp',
            });
            const backgroundColor = scrollX.interpolate({
              inputRange,
              outputRange: ['#D4D4D8', theme.colors.brandPrimary, '#D4D4D8'],
              extrapolate: 'clamp',
            });

            return (
              <Animated.View
                key={i}
                style={[styles.dot, { width: dotWidth, backgroundColor }]}
              />
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.nextButton, isLastSlide && styles.getStartedButton]}
          activeOpacity={0.88}
          onPress={scrollToNext}
        >
          <View style={styles.nextBtnContent}>
            <Text style={styles.nextButtonText}>
              {isLastSlide ? 'Get Started' : 'Next'}
            </Text>
            {!isLastSlide && <ArrowRightIcon size={16} color="#FFFFFF" />}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  topBar: {
    paddingTop: 48,
    paddingHorizontal: 20,
    paddingBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    width: 38,
    height: 38,
  },
  brandName: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
  },
  skipBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  skipText: {
    color: theme.colors.brandPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  slide: {
    width,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  imageContainer: {
    width: width - 40,
    height: 360,
    borderRadius: 28,
    overflow: 'hidden',
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  slideImage: {
    width: '105%',
    height: '95%',
  },
  title: {
    fontSize: 30,
    fontWeight: '900',
    color: theme.colors.ink900,
    lineHeight: 36,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 23,
    color: theme.colors.ink500,
    fontWeight: '500',
  },
  bottomBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paginator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  nextButton: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 22,
    height: 50,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  getStartedButton: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 26,
    shadowColor: theme.colors.brandPrimary,
    shadowOpacity: 0.3,
  },
  nextBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  badgePill: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  badgeCircleContainer: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  badgeIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pinTeardrop: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pinHole: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: theme.colors.brandPrimary,
  },
  clockHandMin: {
    position: 'absolute',
    width: 2,
    height: 7,
    backgroundColor: '#FFF',
    top: 4,
    borderRadius: 1,
  },
  clockHandHour: {
    position: 'absolute',
    width: 5,
    height: 2,
    backgroundColor: '#FFF',
    right: 5,
    borderRadius: 1,
  },
});
