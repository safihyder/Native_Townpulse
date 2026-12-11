import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StarIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { theme } from '../../theme/tokens';
import {
  getPendingDeliveryPartnerReviews,
  submitDeliveryPartnerReview,
} from '../../services/userApi';

type PendingReview = {
  orderId: string;
  deliveryPartner: { name: string };
};

export function DeliveryPartnerRatingPrompt({ idToken }: { idToken: string }) {
  const { showToast } = useToast();
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const deferredOrderIds = useRef(new Set<string>());
  const snoozedUntil = useRef(0);

  const loadPendingReview = useCallback(async () => {
    if (inFlight.current || Date.now() < snoozedUntil.current) return;
    inFlight.current = true;
    try {
      const response = await getPendingDeliveryPartnerReviews(idToken);
      const reviews: PendingReview[] = Array.isArray(response?.reviews) ? response.reviews : [];
      const nextReview = reviews.find(review => !deferredOrderIds.current.has(review.orderId));
      if (Date.now() >= snoozedUntil.current) {
        setPendingReview(current => current || nextReview || null);
      }
    } catch (error) {
      console.warn('[DeliveryPartnerRatingPrompt] Could not load pending reviews:', error);
    } finally {
      inFlight.current = false;
    }
  }, [idToken]);

  useEffect(() => {
    loadPendingReview();
    const interval = setInterval(loadPendingReview, 30000);
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') loadPendingReview();
    });

    return () => {
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [loadPendingReview]);

  const resetForm = () => {
    setRating(0);
    setComment('');
  };

  const deferPrompt = () => {
    snoozedUntil.current = Date.now() + 15 * 60 * 1000;
    setPendingReview(null);
    resetForm();
  };

  const handleSubmit = async () => {
    if (!pendingReview || rating < 1 || submitting) return;
    setSubmitting(true);
    try {
      await submitDeliveryPartnerReview(idToken, {
        orderId: pendingReview.orderId,
        rating,
        comment: comment.trim(),
      });
      deferredOrderIds.current.add(pendingReview.orderId);
      setPendingReview(null);
      resetForm();
      showToast({
        type: 'success',
        title: 'Thanks for your feedback',
        body: 'Your delivery partner rating has been submitted.',
      });
      loadPendingReview();
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Could not submit rating',
        body: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={pendingReview !== null}
      transparent
      animationType="fade"
      onRequestClose={deferPrompt}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Text style={styles.scooter}>🛵</Text>
          </View>
          <Text style={styles.title}>How was your delivery?</Text>
          <Text style={styles.subtitle}>
            Rate {pendingReview?.deliveryPartner?.name || 'your delivery partner'}.
          </Text>

          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map(star => (
              <TouchableOpacity
                key={star}
                accessibilityRole="button"
                accessibilityLabel={`${star} star${star === 1 ? '' : 's'}`}
                onPress={() => setRating(star)}
                style={styles.starButton}
                disabled={submitting}
              >
                <StarIcon
                  size={34}
                  color={star <= rating ? theme.colors.brandPrimary : '#E4E4E7'}
                />
              </TouchableOpacity>
            ))}
          </View>

          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Optional feedback"
            placeholderTextColor={theme.colors.ink400}
            multiline
            maxLength={1000}
            textAlignVertical="top"
            style={styles.commentInput}
            editable={!submitting}
          />

          <TouchableOpacity
            style={[styles.submitButton, (rating === 0 || submitting) && styles.disabledButton]}
            onPress={handleSubmit}
            disabled={rating === 0 || submitting}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <Text style={styles.submitText}>Submit rating</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={deferPrompt} disabled={submitting} style={styles.laterButton}>
            <Text style={styles.laterText}>Not now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(24,24,27,0.55)',
  },
  card: {
    alignItems: 'center',
    borderRadius: 24,
    padding: 24,
    backgroundColor: theme.colors.white,
    ...theme.shadow.heavy,
  },
  iconCircle: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: theme.colors.brandPrimarySoft,
    marginBottom: 14,
  },
  scooter: { fontSize: 30 },
  title: { color: theme.colors.ink900, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  subtitle: {
    color: theme.colors.ink500,
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
  },
  starRow: { flexDirection: 'row', marginVertical: 18 },
  starButton: { paddingHorizontal: 5, paddingVertical: 4 },
  commentInput: {
    width: '100%',
    minHeight: 78,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    color: theme.colors.ink900,
    backgroundColor: theme.colors.brandCanvasDark,
    fontSize: 14,
  },
  submitButton: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginTop: 18,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimary,
  },
  disabledButton: { opacity: 0.55 },
  submitText: { color: theme.colors.white, fontSize: 15, fontWeight: '800' },
  laterButton: { paddingVertical: 12, paddingHorizontal: 20 },
  laterText: { color: theme.colors.ink500, fontSize: 14, fontWeight: '700' },
});
