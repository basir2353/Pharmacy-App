import Ionicons from 'react-native-vector-icons/Ionicons';
import { router } from '@/navigation/router';
import { RouteProp, useFocusEffect, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { RootStackParamList } from '@/navigation/types';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useApp } from '@/context/AppContext';
import {
  loadAuthenticatedDataUri,
  loadPrescriptions,
  replacePrescriptionImage,
  submitPrescription,
} from '@/lib/api';
import {
  addUploadedPrescription,
  uploadPrescriptionActionLabel,
} from '@/lib/prescriptionList';
import { checkPrescriptionImageAsset } from '@/lib/prescriptionImageCheck';
import {
  preparePrescriptionImageUpload,
  prescriptionPickerErrorMessage,
  prescriptionUploadErrorMessage,
  validatePrescriptionImageAsset,
} from '@/lib/prescriptionValidation';
import type { Prescription } from '@/types';
import { colors, radii, shadows, spacing } from '@/theme';

type Feedback = {
  tone: 'success' | 'error';
  message: string;
};

type PickedPrescriptionAsset = {
  uri: string;
  type?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

type PickedPrescriptionResult =
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; asset: PickedPrescriptionAsset };

function statusLabel(status: string) {
  if (status === 'pending') return 'Pending review';
  if (status === 'needs_clearer_photo') return 'Clearer photo needed';
  if (status === 'approved') return 'Verified';
  if (status === 'rejected') return 'Rejected';
  if (status === 'dispensed') return 'Dispensed';
  return status;
}

async function pickValidatedPrescriptionAsset(): Promise<PickedPrescriptionResult> {
  let result: Awaited<ReturnType<typeof launchImageLibrary>>;
  try {
    result = await launchImageLibrary({
      mediaType: 'photo',
      // Keep original pixels for JPEG/PNG/WebP; quality < 1 forces Android to
      // recompress, which corrupts WebP with the picker's JPEG encoder.
      quality: 1,
      selectionLimit: 1,
    });
  } catch (error: unknown) {
    return {
      kind: 'error',
      message: prescriptionPickerErrorMessage(error instanceof Error ? error.message : ''),
    };
  }
  if (result.didCancel) return { kind: 'cancelled' };
  if (result.errorMessage) {
    return { kind: 'error', message: prescriptionPickerErrorMessage(result.errorMessage) };
  }
  const asset = result.assets?.[0];
  const validationError = validatePrescriptionImageAsset(asset);
  if (validationError || !asset?.uri) {
    return {
      kind: 'error',
      message: validationError || 'Could not read the selected image.',
    };
  }
  const readableError = await checkPrescriptionImageAsset(asset);
  if (readableError) {
    return { kind: 'error', message: readableError };
  }
  return {
    kind: 'ok',
    asset: {
      uri: asset.uri,
      type: asset.type,
      fileName: asset.fileName,
      fileSize: asset.fileSize,
    },
  };
}

function PrescriptionImage({
  path,
  familyMemberId,
}: {
  path: string;
  familyMemberId?: string;
}) {
  const [uri, setUri] = useState('');
  useEffect(() => {
    let cancelled = false;
    setUri('');
    if (!path) return;
    if (path.startsWith('http') && !path.includes('/prescriptions/')) {
      setUri(path);
      return;
    }
    void loadAuthenticatedDataUri(path, familyMemberId)
      .then((next) => {
        if (!cancelled) setUri(next);
      })
      .catch(() => {
        if (!cancelled) setUri('');
      });
    return () => {
      cancelled = true;
    };
  }, [path, familyMemberId]);
  if (!uri) return null;
  return <Image source={{ uri }} style={styles.image} />;
}

export default function PrescriptionsScreen() {
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootStackParamList, 'Prescriptions'>>();
  const familyMemberId = route.params?.familyMemberId;
  const familyMemberName = route.params?.familyMemberName;
  const isCaregiver = route.params?.isCaregiver === true;
  const canViewPrescriptions =
    !isCaregiver || route.params?.canViewPrescriptions === true;
  const { setPrescriptionNumber, selectedStoreId } = useApp();
  const [items, setItems] = useState<Prescription[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const actionLockRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!canViewPrescriptions) {
      setItems([]);
      setStatus('ready');
      return;
    }

    setStatus('loading');
    setError('');
    try {
      const next = await loadPrescriptions(familyMemberId);
      setItems(next);
      setStatus('ready');

      if (!isCaregiver) {
        const verified = next.find((item) => item.status === 'approved');
        setPrescriptionNumber(verified?.number ?? null);
      }
    } catch (err: unknown) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Could not load prescriptions');
    }
  }, [familyMemberId, canViewPrescriptions, isCaregiver, setPrescriptionNumber]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const handleUploadAnother = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setFeedback(null);
    try {
      if (!selectedStoreId) {
        setFeedback({
          tone: 'error',
          message: 'Choose a pharmacy (Shop Here) before uploading a prescription.',
        });
        return;
      }
      setUploading(true);
      const picked = await pickValidatedPrescriptionAsset();
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'error') {
        setFeedback({ tone: 'error', message: picked.message });
        return;
      }

      const upload = preparePrescriptionImageUpload({
        imageUri: picked.asset.uri,
        fileName: picked.asset.fileName,
        mimeType: picked.asset.type,
      });
      const created = await submitPrescription({
        storeId: selectedStoreId,
        uploadType: 'prescription',
        familyMemberId,
        imageUri: upload.imageUri,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        fileSize: picked.asset.fileSize ?? undefined,
        customerNote: 'Uploaded from prescriptions',
      });

      // Keep all previous prescriptions and show the backend-confirmed record
      // immediately, then refresh from the server to stay in sync.
      setItems((previous) => addUploadedPrescription(previous, created));
      setFeedback({
        tone: 'success',
        message: `${created.number} uploaded for pharmacist review.`,
      });
      await refresh();
    } catch (err: unknown) {
      setFeedback({
        tone: 'error',
        message: prescriptionUploadErrorMessage(err),
      });
    } finally {
      setUploading(false);
      actionLockRef.current = false;
    }
  };

  const handleReplacePhoto = async (item: Prescription) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyId(item.number);
    setFeedback(null);
    try {
      const picked = await pickValidatedPrescriptionAsset();
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'error') {
        setFeedback({ tone: 'error', message: picked.message });
        return;
      }

      const upload = preparePrescriptionImageUpload({
        imageUri: picked.asset.uri,
        fileName: picked.asset.fileName,
        mimeType: picked.asset.type,
      });
      await replacePrescriptionImage(item.number, {
        imageUri: upload.imageUri,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        fileSize: picked.asset.fileSize ?? undefined,
      });
      setFeedback({
        tone: 'success',
        message: `${item.number} photo replaced and sent for review.`,
      });
      await refresh();
    } catch (err: unknown) {
      setFeedback({
        tone: 'error',
        message: prescriptionUploadErrorMessage(err, 'Could not replace image. Please try again.'),
      });
    } finally {
      setBusyId('');
      actionLockRef.current = false;
    }
  };

  if (isCaregiver && !canViewPrescriptions) {
    return (
      <View style={[styles.screen, { paddingBottom: insets.bottom + 16 }]}>
        <ScreenHeader
          title={familyMemberName ? familyMemberName + ' prescriptions' : 'Prescription history'}
        />
        <View style={styles.content}>
          <Text style={styles.warn}>
            You do not have permission to view this family member's prescriptions.
          </Text>
        </View>
      </View>
    );
  }

  const actionBusy = uploading || Boolean(busyId);

  return (
    <View style={[styles.screen, { paddingBottom: insets.bottom + 16 }]}>
      <ScreenHeader
        title={familyMemberName ? familyMemberName + ' prescriptions' : 'Prescription history'}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {!isCaregiver ? (
          <>
            <Pressable style={[styles.talkBtn, shadows.soft]} onPress={() => router.push('/pharmacist-chat')}>
              <Ionicons name="chatbubbles-outline" size={18} color={colors.accentDark} />
              <Text style={styles.talkText}>Talk to pharmacist</Text>
            </Pressable>
            <PrimaryButton
              label={uploadPrescriptionActionLabel(items.length)}
              icon="cloud-upload-outline"
              loading={uploading}
              disabled={Boolean(busyId)}
              onPress={() => {
                void handleUploadAnother();
              }}
              style={styles.uploadBtn}
            />
          </>
        ) : null}
        {feedback ? (
          <View
            style={[
              styles.feedbackBanner,
              feedback.tone === 'error' ? styles.feedbackError : styles.feedbackSuccess,
            ]}
          >
            <Ionicons
              name={
                feedback.tone === 'error'
                  ? 'alert-circle-outline'
                  : 'checkmark-circle-outline'
              }
              size={16}
              color={feedback.tone === 'error' ? '#B42318' : colors.accentDark}
            />
            <Text
              style={[
                styles.feedbackText,
                feedback.tone === 'error'
                  ? styles.feedbackErrorText
                  : styles.feedbackSuccessText,
              ]}
            >
              {feedback.message}
            </Text>
          </View>
        ) : null}
        {status === 'loading' ? <Text style={styles.meta}>Loading…</Text> : null}
        {status === 'error' ? <Text style={styles.warn}>{error}</Text> : null}
        {status === 'ready' && items.length === 0 ? (
          <Text style={styles.meta}>
            No prescriptions yet. Upload a prescription above or scan one from Scan.
          </Text>
        ) : null}
        {items.map((item) => (
          <View key={item.number} style={[styles.card, shadows.soft]}>
            <Text style={styles.kicker}>{item.number}</Text>
            <Text style={styles.title}>{item.medicineName || 'Awaiting verification'}</Text>
            <Text style={styles.meta}>
              {statusLabel(item.status)} · {item.storeName}
              {item.uploadType ? ` · ${item.uploadType.replaceAll('_', ' ')}` : ''}
            </Text>
            {item.detectedDetails?.name || item.detectedDetails?.strength ? (
              <Text style={styles.meta}>
                Detected:{' '}
                {[item.detectedDetails.name, item.detectedDetails.strength, item.detectedDetails.form, item.detectedDetails.packSize]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ) : null}
            {item.imageUrl ? (
              <PrescriptionImage path={item.imageUrl} familyMemberId={familyMemberId} />
            ) : null}
            {item.imageReadable === false || item.status === 'needs_clearer_photo' ? (
              <Text style={styles.warn}>
                This photo is unreadable or invalid. Replace it on this same request.
              </Text>
            ) : null}
            <Text style={styles.section}>Scanned text</Text>
            <Text style={styles.body}>{item.scannedText || 'No scanned text for this photo'}</Text>
            <Text style={styles.section}>Pharmacist-verified items</Text>
            <Text style={styles.body}>
              {item.verifiedItems?.length
                ? item.verifiedItems
                    .map((entry) =>
                      [entry.name, entry.strength, entry.quantity || entry.approvedQty]
                        .filter(Boolean)
                        .join(' · '),
                    )
                    .join('\n')
                : 'Not verified yet'}
            </Text>
            {!isCaregiver &&
            (item.status === 'needs_clearer_photo' || item.imageReadable === false) ? (
              <Pressable
                style={[styles.replaceBtn, actionBusy && busyId !== item.number && styles.replaceBtnDisabled]}
                disabled={actionBusy}
                onPress={() => {
                  void handleReplacePhoto(item);
                }}
              >
                {busyId === item.number ? (
                  <View style={styles.replaceBusyRow}>
                    <ActivityIndicator size="small" color={colors.accentDark} />
                    <Text style={styles.replaceText}>Uploading…</Text>
                  </View>
                ) : (
                  <Text style={styles.replaceText}>Replace photo</Text>
                )}
              </Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: 12, paddingBottom: 40 },
  talkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  talkText: { color: colors.accentDark, fontWeight: '700' },
  uploadBtn: { width: '100%' },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  feedbackSuccess: {
    backgroundColor: colors.accentSoft,
    borderColor: '#BFE3DC',
  },
  feedbackError: {
    backgroundColor: '#FDECEC',
    borderColor: '#F3C6C6',
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  feedbackSuccessText: { color: colors.accentDark },
  feedbackErrorText: { color: '#B42318' },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg, gap: 6 },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  meta: { color: colors.textSecondary, fontSize: 13 },
  warn: { color: '#B42318', fontWeight: '600', fontSize: 13 },
  section: { marginTop: 8, fontWeight: '700', color: colors.text },
  body: { color: colors.textSecondary, lineHeight: 20 },
  image: { width: '100%', height: 180, borderRadius: radii.lg, marginTop: 8, backgroundColor: '#EEE' },
  replaceBtn: {
    marginTop: 8,
    backgroundColor: colors.accentSoft,
    borderRadius: radii.lg,
    paddingVertical: 11,
    alignItems: 'center',
  },
  replaceBtnDisabled: { opacity: 0.55 },
  replaceBusyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  replaceText: { color: colors.accentDark, fontWeight: '700' },
});
