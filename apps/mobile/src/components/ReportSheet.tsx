import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Input, Sheet, useToast } from '@/components/ui';
import { OTHER_REASON_CODE, reportReasonsFor, submitReport, type ReportTargetType } from '@/lib/queries/reports';
import { color, space, type } from '@/theme/tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
};

const TARGET_LABEL: Record<ReportTargetType, string> = {
  user: 'profile',
  capsule: 'capsule',
  piece: 'piece',
};

/**
 * Report flow (§7.13 + §7.12A provenance reasons). Pick a reason, optionally
 * add details ("Other" requires them), submit. Reports land in the admin
 * queue (docs/moderation-runbook.md); the reporter sees no target change.
 */
export function ReportSheet({ visible, onClose, reporterId, targetType, targetId }: Props) {
  const toast = useToast();
  const reasons = reportReasonsFor(targetType);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    setReason(null);
    setDetails('');
    onClose();
  };

  const detailsRequired = reason === OTHER_REASON_CODE;
  const canSubmit = reason != null && (!detailsRequired || details.trim().length > 0);

  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      await submitReport({
        reporterId,
        targetType,
        targetId,
        reason: reason!,
        details: details.trim() || null,
      });
      toast.show('Report sent. Thank you for helping keep Veyra safe.', 'success');
      close();
    } catch {
      toast.show('Couldn’t send the report. Try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={close} title={`Report this ${TARGET_LABEL[targetType]}`}>
      <Text style={styles.intro}>Why are you reporting this? Reports are private.</Text>
      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {reasons.map((option) => {
          const selected = reason === option.code;
          return (
            <Pressable
              key={option.code}
              onPress={() => setReason(option.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text style={styles.reasonLabel}>{option.label}</Text>
              <Feather
                name={selected ? 'check-circle' : 'circle'}
                size={22}
                color={selected ? color.accent : color.textMuted}
              />
            </Pressable>
          );
        })}
        <View style={styles.detailsBlock}>
          <Input
            label={detailsRequired ? 'Details' : 'Details (optional)'}
            value={details}
            onChangeText={setDetails}
            textArea
            maxLength={500}
            placeholder="Anything that helps us review this"
          />
        </View>
        <Button label="Send report" onPress={submit} disabled={!canSubmit} loading={submitting} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  intro: { ...type.body, color: color.textSecondary, marginBottom: space[3] },
  list: { maxHeight: 480 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  pressed: { opacity: 0.65 },
  reasonLabel: { ...type.body, color: color.textPrimary },
  detailsBlock: { paddingVertical: space[4] },
});
