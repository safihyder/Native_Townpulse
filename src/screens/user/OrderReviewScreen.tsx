/**
 * OrderReviewScreen.tsx — Rate delivered restaurant & delivery partner orders
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { appConfig } from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import { PressableScale } from '../../components/PressableScale';
import { ChevronLeftIcon, StarIcon } from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Props = {
  idToken: string;
  order: any;
  onSubmitted?: (orderId: string) => void;
  onClose: () => void;
};

export default function OrderReviewScreen({ idToken, order, onSubmitted, onClose }: Props) {
  const { showToast } = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasDelivery = order.fulfillment?.type === 'DELIVERY' && order.delivery?.partnerId;
  const restaurantId =
    typeof order.restaurantId === 'object' ? order.restaurantId?._id : order.restaurantId;

  const handleSubmit = async () => {
    if (rating === 0) {
      showToast({
        type: 'warning',
        title: 'Rating Required',
        body: 'Please select 1 to 5 stars before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const promises = [
        fetch(`${appConfig.apiBaseUrl}/api/reviews`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({
            reviewType: 'RESTAURANT',
            restaurantId,
            orderId: order.orderId,
            rating,
            comment: comment.trim(),
            isVerifiedPurchase: true,
          }),
        }),
      ];

      if (hasDelivery) {
        promises.push(
          fetch(`${appConfig.apiBaseUrl}/api/reviews`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({
              reviewType: 'DELIVERY',
              deliveryPartnerId: order.delivery.partnerId,
              orderId: order.orderId,
              rating,
              comment: comment.trim(),
              isVerifiedPurchase: true,
            }),
          }),
        );
      }

      const results = await Promise.all(promises);
      if (!results.every(res => res.ok)) {
        const errJson = await results[0].json().catch(() => ({}));
        throw new Error(errJson?.message || 'Some reviews failed to submit.');
      }

      showToast({ type: 'success', title: 'Thank You!', body: 'Your feedback helps us improve.' });
      onSubmitted?.(order.orderId || order._id);
      onClose();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={st.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

      <View style={st.header}>
        <TouchableOpacity onPress={onClose} style={st.backBtn} activeOpacity={0.75}>
          <ChevronLeftIcon size={20} color={theme.colors.ink900} />
        </TouchableOpacity>
        <Text style={st.headerTitle}>Rate Order</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={st.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={st.orderPill}>
          <Text style={st.orderPillText}>Order #{String(order.orderId || '').slice(-8)}</Text>
        </View>

        <Image
          source={require('../../../assets/images/delivery_scooter.png')}
          style={st.illustration}
          resizeMode="contain"
        />

        <Text style={st.feedbackTitle}>How was your order?</Text>
        <Text style={st.feedbackSub}>
          Rate the food quality{hasDelivery ? ' and delivery experience' : ''}.
        </Text>

        <View style={st.starRow}>
          {[1, 2, 3, 4, 5].map(star => (
            <TouchableOpacity
              key={star}
              onPress={() => setRating(star)}
              activeOpacity={0.8}
              style={st.starBtn}
            >
              <StarIcon
                size={38}
                color={star <= rating ? theme.colors.brandPrimary : '#E4E4E7'}
              />
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          value={comment}
          onChangeText={setComment}
          placeholder="Write a review (optional, max 1000 chars)..."
          placeholderTextColor={theme.colors.ink400}
          multiline
          maxLength={1000}
          style={st.commentInput}
          textAlignVertical="top"
        />
      </ScrollView>

      <View style={st.footer}>
        <PressableScale
          onPress={handleSubmit}
          disabled={submitting || rating === 0}
          style={[st.submitBtn, (submitting || rating === 0) && st.submitBtnDisabled]}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={st.submitBtnText}>Submit Review</Text>
          )}
        </PressableScale>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },

  content: { padding: 20, alignItems: 'center', paddingBottom: 40 },
  orderPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 14,
  },
  orderPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  illustration: { width: 210, height: 170, marginBottom: 16 },
  feedbackTitle: { fontSize: 20, fontWeight: '900', color: theme.colors.ink900, marginBottom: 6 },
  feedbackSub: {
    fontSize: 13.5,
    color: theme.colors.ink500,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    paddingHorizontal: 12,
  },

  starRow: { flexDirection: 'row', gap: 14, marginBottom: 20 },
  starBtn: { padding: 2 },

  commentInput: {
    width: '100%',
    minHeight: 100,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 16,
    padding: 14,
    fontSize: 14,
    color: theme.colors.ink900,
    ...theme.shadow.card,
  },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 26,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  submitBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  submitBtnDisabled: { backgroundColor: '#FDA4AF', shadowOpacity: 0, elevation: 0 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
});
