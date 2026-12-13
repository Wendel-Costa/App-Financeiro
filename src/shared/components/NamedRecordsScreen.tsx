import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { colors, dimensions, radius, spacing } from '../../theme';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { ScreenContainer } from './ScreenContainer';

type RecordItem = Readonly<{ id: string; name: string; archived: boolean }>;
type Repository = {
  list(includeArchived?: boolean): Promise<RecordItem[]>;
  create(name: string): Promise<RecordItem>;
  rename(id: string, name: string): Promise<RecordItem>;
  setArchived(id: string, archived: boolean): Promise<RecordItem>;
};
type Props = { repository: Repository; kind: 'categoria' | 'conta' };
type ActionIcon = 'pencil-outline' | 'archive-outline' | 'refresh-outline';

function IconAction({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: ActionIcon;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Ionicons name={icon} size={21} color={colors.textSecondary} />
    </Pressable>
  );
}

export function NamedRecordsScreen({ repository, kind }: Props) {
  const [items, setItems] = useState<RecordItem[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState<{ mode: 'new' } | { mode: 'edit'; id: string } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const capital = kind === 'categoria' ? 'Categoria' : 'Conta';

  useEffect(() => {
    let active = true;
    repository
      .list(true)
      .then((result) => {
        if (active) setItems(result);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [repository, attempt]);

  function cancel() {
    setForm(null);
    setName('');
    setMessage(null);
  }

  async function mutate(action: () => Promise<RecordItem>, success: string, closeForm = false) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await action();
      setItems((old) =>
        [...(old ?? []).filter((item) => item.id !== updated.id), updated].sort(
          (a, b) =>
            Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'pt-BR'),
        ),
      );
      if (closeForm) {
        setName('');
        setForm(null);
      }
      setMessage({ text: success, error: false });
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : `Não foi possível salvar a ${kind}.`,
        error: true,
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function editor(item?: RecordItem) {
    return (
      <View style={styles.editor}>
        <TextInput
          accessibilityLabel={`Nome da ${kind}`}
          value={name}
          onChangeText={setName}
          editable={!busy}
          maxLength={80}
          placeholder="Nome"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
        />
        <View style={styles.formActions}>
          <View style={styles.action}>
            <AppButton
              title={item ? 'Salvar alteração' : `Criar ${kind}`}
              disabled={busy || (item !== undefined && item.name === name)}
              onPress={() => {
                void mutate(
                  () => (item ? repository.rename(item.id, name) : repository.create(name)),
                  `${capital} ${item ? 'atualizada' : 'criada'}.`,
                  true,
                );
              }}
            />
          </View>
          <View style={styles.action}>
            <AppButton
              title={item ? 'Cancelar edição' : 'Cancelar'}
              variant="secondary"
              disabled={busy}
              onPress={cancel}
            />
          </View>
        </View>
        {message?.error ? (
          <AppText tone="error" accessibilityLiveRegion="polite">
            {message.text}
          </AppText>
        ) : null}
      </View>
    );
  }

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      {items === null ? (
        <AppCard style={styles.editor}>
          {loadError ? (
            <>
              <AppText tone="error">Não foi possível carregar.</AppText>
              <AppButton
                title="Tentar novamente"
                onPress={() => {
                  setLoadError(false);
                  setAttempt((n) => n + 1);
                }}
              />
            </>
          ) : (
            <ActivityIndicator accessibilityLabel="Carregando" color={colors.accent} />
          )}
        </AppCard>
      ) : (
        <>
          {form?.mode === 'new' ? (
            <AppCard style={styles.compact}>{editor()}</AppCard>
          ) : (
            <AppButton
              title={`Nova ${kind}`}
              disabled={busy || form !== null}
              onPress={() => {
                setForm({ mode: 'new' });
                setName('');
                setMessage(null);
              }}
            />
          )}
          {message && (!message.error || form === null) ? (
            <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
              {message.text}
            </AppText>
          ) : null}
          {busy ? <ActivityIndicator color={colors.accent} accessibilityLabel="Salvando" /> : null}
          {[false, true].map((archived) => {
            const group = items.filter((item) => item.archived === archived);
            return (
              <View key={String(archived)} style={styles.group}>
                <AppText variant="label" tone={archived ? 'secondary' : 'primary'}>
                  {archived ? 'Arquivadas' : 'Ativas'} ({group.length})
                </AppText>
                {group.length === 0 ? (
                  <AppText variant="caption" tone="secondary">
                    Nenhuma.
                  </AppText>
                ) : null}
                {group.map((item) => (
                  <AppCard key={item.id} style={[styles.compact, archived && styles.archived]}>
                    {form?.mode === 'edit' && form.id === item.id ? (
                      editor(item)
                    ) : (
                      <View style={styles.row}>
                        <AppText
                          variant="label"
                          tone={archived ? 'secondary' : 'primary'}
                          style={styles.name}
                        >
                          {item.name}
                        </AppText>
                        <IconAction
                          label={`Editar ${item.name}`}
                          icon="pencil-outline"
                          disabled={busy || form !== null}
                          onPress={() => {
                            setForm({ mode: 'edit', id: item.id });
                            setName(item.name);
                            setMessage(null);
                          }}
                        />
                        <IconAction
                          label={`${archived ? 'Reativar' : 'Arquivar'} ${item.name}`}
                          icon={archived ? 'refresh-outline' : 'archive-outline'}
                          disabled={busy || form !== null}
                          onPress={() => {
                            void mutate(
                              () => repository.setArchived(item.id, !archived),
                              `${capital} ${archived ? 'reativada' : 'arquivada'}.`,
                            );
                          }}
                        />
                      </View>
                    )}
                  </AppCard>
                ))}
              </View>
            );
          })}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  compact: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  archived: {
    backgroundColor: colors.disabled,
    borderColor: colors.textSecondary,
    borderStyle: 'dashed',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { flex: 1, paddingLeft: spacing.xs },
  iconButton: {
    minHeight: dimensions.minimumTouchTarget,
    minWidth: dimensions.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.secondary },
  disabled: { opacity: 0.5 },
  editor: { gap: spacing.sm, padding: spacing.xs },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flex: 1, minWidth: 120 },
  input: {
    minHeight: dimensions.minimumTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
});
