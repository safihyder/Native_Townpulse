/**
 * RestaurantInfoModal.tsx — Full-screen modal with two tabs:
 *   • Information — restaurant details, timing, cuisine
 *   • Reviews     — star-rating breakdown, user reviews with photos
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { appConfig } from '../../config/appConfig';
import { theme } from '../../theme/tokens';
import { ChevronLeftIcon, ClockIcon, StarIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';

interface Restaurant {
  _id: string;
  restaurantId: string;
  name: string;
  cuisine: string[];
  description?: string;
  phone?: string;
  email?: string;
  type?: string;
  rating?: number;
  numReviews?: number;
  isOpen?: boolean;
  avgDeliveryTime?: string;
  estimatedDeliveryTime?: string;
  deliveryFee?: number;
  businessHours?: {
    day: string;
    isOpen: boolean;
    openTime: string;
    closeTime: string;
  }[];
}

interface ReviewUser {
  _id?: string;
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  profilePic?: string;
}

interface ReviewData {
  _id: string;
  userId: ReviewUser | string;
  user?: ReviewUser;
  customer?: ReviewUser;
  userName?: string;
  customerName?: string;
  rating: number;
  comment?: string;
  photos?: string[];
  createdAt: string;
  isVerifiedPurchase?: boolean;
  reply?: {
    text?: string;
    repliedAt?: string;
  };
}

interface CurrentUserInfo {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
}

interface Props {
  visible: boolean;
  restaurant: Restaurant;
  idToken?: string;
  currentUser?: CurrentUserInfo;
  initialTab?: 'info' | 'comment';
  onReviewSubmitted?: () => void;
  onClose: () => void;
}

type Tab = 'info' | 'comment';

function StarRow({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <StarIcon
          key={i}
          size={size}
          color={i <= Math.round(rating) ? theme.colors.brandPrimary : '#E4E4E7'}
        />
      ))}
    </View>
  );
}

function RatingBar({ stars, count, total }: { stars: number; count: number; total: number }) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <View style={s.ratingBarRow}>
      <StarRow rating={stars} size={10} />
      <View style={s.ratingBarTrack}>
        <View style={[s.ratingBarFill, { width: `${pct}%` }]} />
      </View>
      <Text style={s.ratingBarCount}>{count}</Text>
    </View>
  );
}

function resolveReviewerName(review: ReviewData, currentUser?: CurrentUserInfo): string {
  const userObj =
    (typeof review.userId === 'object' && review.userId !== null ? review.userId : null) ||
    review.user ||
    review.customer ||
    null;

  if (userObj?.name?.trim()) return userObj.name.trim();
  if (review.userName?.trim()) return review.userName.trim();
  if (review.customerName?.trim()) return review.customerName.trim();

  const reviewUid =
    typeof review.userId === 'string'
      ? review.userId
      : userObj?._id || userObj?.id;
  const currentUid = currentUser?.id || currentUser?._id;
  if (reviewUid && currentUid && String(reviewUid) === String(currentUid)) {
    if (currentUser?.name?.trim()) return currentUser.name.trim();
    if (currentUser?.email?.includes('@')) return currentUser.email.split('@')[0];
  }

  if (userObj?.email?.includes('@')) return userObj.email.split('@')[0];
  return 'Anonymous';
}

function ReviewCard({ review, currentUser }: { review: ReviewData; currentUser?: CurrentUserInfo }) {
  const user =
    (typeof review.userId === 'object' && review.userId !== null ? review.userId : null) ||
    review.user ||
    review.customer ||
    null;
  const name = resolveReviewerName(review, currentUser);
  const initials = name.charAt(0).toUpperCase();
  const date = new Date(review.createdAt);
  const dateStr = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;

  return (
    <View style={s.reviewCard}>
      <View style={s.reviewHeader}>
        <View style={s.reviewAvatar}>
          {user?.profilePic ? (
            <Image source={{ uri: user.profilePic }} style={s.reviewAvatarImg} />
          ) : (
            <Text style={s.reviewAvatarText}>{initials}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.reviewName}>{name}</Text>
          <Text style={s.reviewDate}>{dateStr}</Text>
        </View>
        <View style={s.reviewStarBadge}>
          <StarIcon size={11} color="#FFF" />
          <Text style={s.reviewStarText}>{Number(review.rating).toFixed(1)}</Text>
        </View>
      </View>

      {review.comment ? <Text style={s.reviewComment}>{review.comment}</Text> : null}

      {review.photos && review.photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.reviewPhotosRow}>
          {review.photos.map((uri, i) => (
            <Image key={i} source={{ uri }} style={s.reviewPhoto} resizeMode="cover" />
          ))}
        </ScrollView>
      )}

      {review.isVerifiedPurchase && (
        <View style={s.reviewTagsRow}>
          <View style={s.reviewTag}>
            <Text style={s.reviewTagText}>Verified Order</Text>
          </View>
        </View>
      )}

      {review.reply?.text ? (
        <View style={s.replyBox}>
          <View style={s.replyHeader}>
            <Text style={s.replyLabel}>Restaurant Reply</Text>
            {review.reply.repliedAt ? (
              <Text style={s.replyDate}>
                {new Date(review.reply.repliedAt).toLocaleDateString('en-GB')}
              </Text>
            ) : null}
          </View>
          <Text style={s.replyText}>{review.reply.text}</Text>
        </View>
      ) : null}
    </View>
  );
}

const DAY_LABELS: Record<string, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

export default function RestaurantInfoModal({
  visible,
  restaurant,
  idToken,
  currentUser,
  initialTab = 'info',
  onReviewSubmitted,
  onClose,
}: Props) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [reviews, setReviews] = useState<ReviewData[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [ratingBreakdown, setRatingBreakdown] = useState<number[]>([0, 0, 0, 0, 0]);
  const [filterType, setFilterType] = useState<string>('all');

  // Write a Review state
  const [composerOpen, setComposerOpen] = useState(false);
  const [newRating, setNewRating] = useState(0);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
    } else {
      setComposerOpen(false);
    }
  }, [visible, initialTab]);

  const fetchReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const targetId = restaurant.restaurantId || restaurant._id;
      const res = await fetch(`${appConfig.apiBaseUrl}/api/reviews/${targetId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || 'Failed to load reviews');
      const revs: ReviewData[] = Array.isArray(json?.reviews)
        ? json.reviews
        : Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
        ? json
        : [];
      setReviews(revs);

      const bd = [0, 0, 0, 0, 0];
      for (const r of revs) {
        if (r.rating >= 1 && r.rating <= 5) bd[r.rating - 1]++;
      }
      setRatingBreakdown(bd);
    } catch (e) {
      console.error('[Reviews]', e);
    } finally {
      setLoadingReviews(false);
    }
  }, [restaurant.restaurantId, restaurant._id]);

  useEffect(() => {
    if (!visible || tab !== 'comment') return;
    fetchReviews();
  }, [visible, tab, fetchReviews]);

  const handleSubmitReview = async () => {
    if (!idToken) {
      showToast({ type: 'warning', title: 'Sign In Required', body: 'Please sign in to post a review.' });
      return;
    }
    if (newRating < 1 || newRating > 5) {
      showToast({ type: 'warning', title: 'Rating Required', body: 'Please select 1 to 5 stars.' });
      return;
    }
    setSubmittingReview(true);
    try {
      const targetId = restaurant.restaurantId || restaurant._id;
      const res = await fetch(`${appConfig.apiBaseUrl}/api/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          restaurantId: targetId,
          rating: newRating,
          comment: newComment.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(json?.message || json?.error || 'Could not submit review');
      }
      showToast({ type: 'success', title: 'Review Posted!', body: 'Thank you for sharing your feedback.' });
      setNewRating(0);
      setNewComment('');
      setComposerOpen(false);
      await fetchReviews();
      onReviewSubmitted?.();
    } catch (e: any) {
      showToast({ type: 'error', title: 'Review Failed', body: e.message || 'Unable to submit review.' });
    } finally {
      setSubmittingReview(false);
    }
  };

  const totalReviews = ratingBreakdown.reduce((a, b) => a + b, 0);
  const displayRating =
    totalReviews > 0
      ? reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalReviews
      : Number(restaurant.rating || 0);
  const withPhotos = reviews.filter(r => r.photos && r.photos.length > 0).length;

  const filteredReviews = reviews.filter(r => {
    if (filterType === 'all') return true;
    if (filterType === 'photo') return r.photos && r.photos.length > 0;
    return r.rating === Number(filterType);
  });

  const isOpen = restaurant.isOpen !== false;
  const eta = restaurant.estimatedDeliveryTime || restaurant.avgDeliveryTime;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={s.root}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={onClose} style={s.headerBack} activeOpacity={0.75}>
            <ChevronLeftIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>
          <Text style={s.headerTitle} numberOfLines={1}>
            {restaurant.name}
          </Text>
          <View style={{ width: 38 }} />
        </View>

        {/* Segmented Tabs */}
        <View style={s.tabWrap}>
          <View style={s.tabRow}>
            <TouchableOpacity
              style={[s.tabBtn, tab === 'info' && s.tabBtnActive]}
              onPress={() => setTab('info')}
              activeOpacity={0.8}
            >
              <Text style={[s.tabText, tab === 'info' && s.tabTextActive]}>Information</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.tabBtn, tab === 'comment' && s.tabBtnActive]}
              onPress={() => setTab('comment')}
              activeOpacity={0.8}
            >
              <Text style={[s.tabText, tab === 'comment' && s.tabTextActive]}>
                Reviews{restaurant.numReviews ? ` (${restaurant.numReviews})` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {tab === 'info' ? (
          <ScrollView style={s.content} contentContainerStyle={s.scrollPad} showsVerticalScrollIndicator={false}>
            {/* About Card */}
            <View style={s.card}>
              <View style={s.cardTopRow}>
                <View style={s.typePill}>
                  <Text style={s.typePillText}>
                    {restaurant.type === 'CLOUD_KITCHEN' ? 'CLOUD KITCHEN' : 'RESTAURANT'}
                  </Text>
                </View>
                <View style={[s.statusBadge, !isOpen && s.statusBadgeClosed]}>
                  <View style={[s.statusDot, { backgroundColor: isOpen ? '#16A34A' : theme.colors.brandPrimary }]} />
                  <Text style={[s.statusText, !isOpen && { color: theme.colors.brandPrimary }]}>
                    {isOpen ? 'Open now' : 'Closed'}
                  </Text>
                </View>
              </View>

              <Text style={s.restName}>{restaurant.name}</Text>
              {restaurant.description ? <Text style={s.infoDesc}>{restaurant.description}</Text> : null}

              {(restaurant.cuisine ?? []).length > 0 && (
                <View style={s.cuisineRow}>
                  {restaurant.cuisine.map(c => (
                    <View key={c} style={s.cuisineChip}>
                      <Text style={s.cuisineChipText}>{c}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Delivery & Timing */}
            {(restaurant.deliveryFee != null || eta) && (
              <View style={s.deliveryRow}>
                {restaurant.deliveryFee != null && (
                  <View style={s.deliveryCard}>
                    <Text style={s.deliveryChipLabel}>DELIVERY FEE</Text>
                    <Text style={s.deliveryChipValue}>
                      {restaurant.deliveryFee === 0 ? 'Free' : `₹${restaurant.deliveryFee}`}
                    </Text>
                  </View>
                )}
                {eta && (
                  <View style={s.deliveryCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <ClockIcon size={12} color={theme.colors.brandPrimary} />
                      <Text style={s.deliveryChipLabel}>EST. TIME</Text>
                    </View>
                    <Text style={s.deliveryChipValue}>{eta}</Text>
                  </View>
                )}
              </View>
            )}

            {/* Business Hours */}
            {restaurant.businessHours && restaurant.businessHours.length > 0 && (
              <View style={s.card}>
                <Text style={s.cardHeading}>Business Hours</Text>
                <View style={s.hoursTable}>
                  {restaurant.businessHours.map((bh, i) => (
                    <View
                      key={i}
                      style={[s.hoursRow, i === restaurant.businessHours!.length - 1 && { borderBottomWidth: 0 }]}
                    >
                      <Text style={[s.hoursDay, !bh.isOpen && s.hoursClosed]}>
                        {DAY_LABELS[bh.day] || bh.day}
                      </Text>
                      <Text style={[s.hoursTime, !bh.isOpen && s.hoursClosed]}>
                        {bh.isOpen ? `${bh.openTime} — ${bh.closeTime}` : 'Closed'}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Contact */}
            {(restaurant.phone || restaurant.email) && (
              <View style={s.card}>
                <Text style={s.cardHeading}>Contact</Text>
                {restaurant.phone && <Text style={s.contactText}>📞  {restaurant.phone}</Text>}
                {restaurant.email && <Text style={s.contactText}>✉️  {restaurant.email}</Text>}
              </View>
            )}
          </ScrollView>
        ) : (
          <ScrollView style={s.content} contentContainerStyle={s.scrollPad} showsVerticalScrollIndicator={false}>
            {/* Dark Rating Hero Card */}
            <View style={s.ratingHeroCard}>
              <View style={s.ratingHeroLeft}>
                <Text style={s.ratingBig}>{displayRating.toFixed(1)}</Text>
                <StarRow rating={displayRating} size={15} />
                <Text style={s.ratingTotalSub}>
                  {totalReviews} {totalReviews === 1 ? 'review' : 'reviews'}
                </Text>
              </View>
              <View style={s.ratingHeroRight}>
                {[5, 4, 3, 2, 1].map(star => (
                  <RatingBar
                    key={star}
                    stars={star}
                    count={ratingBreakdown[star - 1]}
                    total={totalReviews}
                  />
                ))}
              </View>
            </View>

            {/* Write a Review Toggle & Composer */}
            {!!idToken && (
              <View style={s.writeReviewSection}>
                <TouchableOpacity
                  style={s.writeReviewToggle}
                  onPress={() => setComposerOpen(o => !o)}
                  activeOpacity={0.85}
                >
                  <Text style={s.writeReviewToggleText}>
                    {composerOpen ? 'Cancel Review' : '★  Write a Review'}
                  </Text>
                </TouchableOpacity>

                {composerOpen && (
                  <View style={s.composerCard}>
                    <Text style={s.composerTitle}>Rate your experience</Text>
                    <View style={s.composerStarsRow}>
                      {[1, 2, 3, 4, 5].map(star => (
                        <TouchableOpacity
                          key={star}
                          onPress={() => setNewRating(star)}
                          activeOpacity={0.75}
                          style={s.composerStarBtn}
                        >
                          <StarIcon
                            size={28}
                            color={star <= newRating ? theme.colors.brandPrimary : '#D4D4D8'}
                          />
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      value={newComment}
                      onChangeText={setNewComment}
                      placeholder="Share your thoughts on food quality, taste, and packaging..."
                      placeholderTextColor={theme.colors.ink400}
                      multiline
                      maxLength={1000}
                      style={s.composerInput}
                      textAlignVertical="top"
                    />
                    <View style={s.composerFooter}>
                      <Text style={s.composerCharCount}>{newComment.length}/1000</Text>
                      <TouchableOpacity
                        style={[
                          s.composerSubmitBtn,
                          (newRating === 0 || submittingReview) && s.composerSubmitDisabled,
                        ]}
                        onPress={handleSubmitReview}
                        disabled={newRating === 0 || submittingReview}
                        activeOpacity={0.85}
                      >
                        {submittingReview ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={s.composerSubmitText}>Submit Review</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* Filter Chips */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterChipsRow}>
              <TouchableOpacity
                style={[s.filterChip, filterType === 'all' && s.filterChipActive]}
                onPress={() => setFilterType('all')}
              >
                <Text style={[s.filterChipText, filterType === 'all' && s.filterChipTextActive]}>
                  All ({totalReviews})
                </Text>
              </TouchableOpacity>
              {withPhotos > 0 && (
                <TouchableOpacity
                  style={[s.filterChip, filterType === 'photo' && s.filterChipActive]}
                  onPress={() => setFilterType('photo')}
                >
                  <Text style={[s.filterChipText, filterType === 'photo' && s.filterChipTextActive]}>
                    Photos ({withPhotos})
                  </Text>
                </TouchableOpacity>
              )}
              {[5, 4, 3, 2, 1].map(star => (
                <TouchableOpacity
                  key={star}
                  style={[s.filterChip, filterType === String(star) && s.filterChipActive]}
                  onPress={() => setFilterType(String(star))}
                >
                  <Text style={[s.filterChipText, filterType === String(star) && s.filterChipTextActive]}>
                    {star} ★ ({ratingBreakdown[star - 1]})
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {loadingReviews ? (
              <View style={s.loadingWrap}>
                <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
              </View>
            ) : filteredReviews.length === 0 ? (
              <View style={s.emptyReviews}>
                <Text style={s.emptyReviewsTitle}>No reviews yet</Text>
                <Text style={s.emptyReviewsSub}>Be the first to rate this restaurant after ordering.</Text>
              </View>
            ) : (
              filteredReviews.map(rev => <ReviewCard key={rev._id} review={rev} currentUser={currentUser} />)
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  headerBack: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerBackText: { fontSize: 24, color: theme.colors.ink900, fontWeight: '700', marginTop: -2 },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900, flex: 1, textAlign: 'center', marginHorizontal: 8 },

  tabWrap: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 12,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: theme.colors.dark,
  },
  tabText: { fontSize: 13, fontWeight: '700', color: theme.colors.ink500 },
  tabTextActive: { color: '#FFFFFF', fontWeight: '800' },

  content: { flex: 1 },
  scrollPad: { padding: 16, paddingBottom: 40, gap: 12 },

  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  typePill: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  typePillText: { fontSize: 10, fontWeight: '800', color: theme.colors.ink700, letterSpacing: 0.6 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeClosed: {
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  statusText: { fontSize: 11, fontWeight: '800', color: '#16A34A' },
  restName: { fontSize: 20, fontWeight: '900', color: theme.colors.ink900, marginBottom: 4 },
  infoDesc: { fontSize: 13.5, color: theme.colors.ink500, lineHeight: 20, marginBottom: 10 },
  cuisineRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  cuisineChip: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  cuisineChipText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '700' },

  deliveryRow: { flexDirection: 'row', gap: 12 },
  deliveryCard: {
    flex: 1,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  deliveryChipLabel: { fontSize: 10, fontWeight: '800', color: theme.colors.ink500, letterSpacing: 0.5 },
  deliveryChipValue: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900, marginTop: 4 },

  cardHeading: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900, marginBottom: 10 },
  hoursTable: {},
  hoursRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  hoursDay: { fontSize: 13, color: theme.colors.ink700, fontWeight: '600' },
  hoursTime: { fontSize: 13, color: theme.colors.ink900, fontWeight: '700' },
  hoursClosed: { color: theme.colors.brandPrimary },
  contactText: { fontSize: 13.5, color: theme.colors.ink700, fontWeight: '600', marginBottom: 6 },

  ratingHeroCard: {
    backgroundColor: theme.colors.dark,
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  ratingHeroLeft: { alignItems: 'center', minWidth: 84 },
  ratingBig: { fontSize: 36, fontWeight: '900', color: '#FFFFFF', marginBottom: 4 },
  ratingTotalSub: { fontSize: 11, color: '#A1A1AA', fontWeight: '600', marginTop: 6 },
  ratingHeroRight: { flex: 1, gap: 5 },
  ratingBarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ratingBarTrack: { flex: 1, height: 6, backgroundColor: theme.colors.darkElevated, borderRadius: 3, overflow: 'hidden' },
  ratingBarFill: { height: '100%', backgroundColor: theme.colors.brandPrimary, borderRadius: 3 },
  ratingBarCount: { fontSize: 11, color: '#D4D4D8', width: 24, textAlign: 'right', fontWeight: '700' },

  filterChipsRow: { gap: 8, paddingVertical: 4 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  filterChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },
  filterChipTextActive: { color: '#FFFFFF' },

  loadingWrap: { paddingVertical: 50, alignItems: 'center' },
  emptyReviews: {
    paddingVertical: 40,
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  emptyReviewsTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.ink900 },
  emptyReviewsSub: { fontSize: 13, color: theme.colors.ink500, marginTop: 4 },

  reviewCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  reviewAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  reviewAvatarImg: { width: 38, height: 38 },
  reviewAvatarText: { fontSize: 15, fontWeight: '900', color: theme.colors.brandPrimary },
  reviewName: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  reviewDate: { fontSize: 11, color: theme.colors.ink500 },
  reviewStarBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  reviewStarText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  reviewComment: { fontSize: 13.5, color: theme.colors.ink700, lineHeight: 20, marginBottom: 8 },
  reviewPhotosRow: { flexDirection: 'row', marginBottom: 8 },
  reviewPhoto: { width: 72, height: 72, borderRadius: 10, marginRight: 8 },
  reviewTagsRow: { flexDirection: 'row', gap: 6 },
  reviewTag: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  reviewTagText: { fontSize: 10.5, color: theme.colors.brandPrimary, fontWeight: '700' },

  replyBox: {
    marginTop: 10,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.brandPrimary,
  },
  replyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  replyLabel: { fontSize: 11, fontWeight: '800', color: theme.colors.brandPrimary },
  replyDate: { fontSize: 10.5, color: theme.colors.ink400, fontWeight: '600' },
  replyText: { fontSize: 12.5, color: theme.colors.ink700, lineHeight: 18 },

  writeReviewSection: { gap: 10 },
  writeReviewToggle: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  writeReviewToggleText: { color: theme.colors.brandPrimary, fontSize: 13.5, fontWeight: '800' },
  composerCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 10,
    ...theme.shadow.card,
  },
  composerTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  composerStarsRow: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  composerStarBtn: { padding: 2 },
  composerInput: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    padding: 12,
    minHeight: 86,
    fontSize: 13.5,
    color: theme.colors.ink900,
  },
  composerFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  composerCharCount: { fontSize: 11, color: theme.colors.ink400, fontWeight: '600' },
  composerSubmitBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    minWidth: 124,
    alignItems: 'center',
  },
  composerSubmitDisabled: { backgroundColor: '#FDA4AF' },
  composerSubmitText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
