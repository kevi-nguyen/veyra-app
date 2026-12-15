import { Feather } from '@expo/vector-icons';
import { View, StyleSheet } from 'react-native';

import { Button, Sheet, useToast } from '@/components/ui';
import { color, space } from '@/theme/tokens';

type ShareLinkSheetProps = {
  visible: boolean;
  title: string;
  onClose: () => void;
  onShare: () => Promise<void>;
  onCopy: () => Promise<void>;
};

export function ShareLinkSheet({ visible, title, onClose, onShare, onCopy }: ShareLinkSheetProps) {
  const toast = useToast();

  const run = async (action: () => Promise<void>, success?: string) => {
    try {
      await action();
      if (success) toast.show(success, 'success');
      onClose();
    } catch {
      toast.show('Couldn’t share this link. Try again.', 'error');
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={styles.actions}>
        <Button label="Share…" onPress={() => run(onShare)}>
          <Feather name="share" size={18} color={color.white} />
        </Button>
        <Button label="Copy link" variant="secondary" onPress={() => run(onCopy, 'Link copied.')}>
          <Feather name="link" size={18} color={color.textPrimary} />
        </Button>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: space[3],
  },
});
