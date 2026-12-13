import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { useDatabase } from '../../../core/database/DatabaseProvider';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../shared/components';
import { colors, dimensions, radius, spacing } from '../../../theme';
import type { Category } from '../domain/category';
import { CategoryRepository } from '../infrastructure/category-repository';

export default function CategoriesScreen() {
  const session = useDatabase();
  const repository = useMemo(() => new CategoryRepository(session), [session]);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    repository
      .list(true)
      .then((result) => {
        if (active) setCategories(result);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [repository, attempt]);

  async function mutate(action: () => Promise<Category>, success: string, clearForm = false) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await action();
      setCategories((old) => {
        const all = [...(old ?? []).filter((item) => item.id !== updated.id), updated];
        return all.sort(
          (a, b) =>
            Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'pt-BR'),
        );
      });
      if (clearForm) {
        setName('');
        setEditing(null);
      }
      setMessage({ text: success, error: false });
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : 'Não foi possível salvar a categoria.',
        error: true,
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <ScreenContainer includeTopInset={false} includeBottomInset>
      <AppText tone="secondary">
        Organize seus gastos. Categorias arquivadas ficam fora de novas seleções, mas preservam o
        histórico.
      </AppText>
      {categories === null ? (
        <AppCard style={styles.card}>
          {loadError ? (
            <>
              <AppText tone="error">Não foi possível carregar as categorias.</AppText>
              <AppButton
                title="Tentar novamente"
                onPress={() => {
                  setLoadError(false);
                  setAttempt((n) => n + 1);
                }}
              />
            </>
          ) : (
            <ActivityIndicator accessibilityLabel="Carregando categorias" color={colors.accent} />
          )}
        </AppCard>
      ) : (
        <>
          <AppCard style={styles.card}>
            <AppText variant="heading">{editing ? 'Editar categoria' : 'Nova categoria'}</AppText>
            <AppText variant="label">Nome</AppText>
            <TextInput
              accessibilityLabel="Nome da categoria"
              value={name}
              onChangeText={setName}
              editable={!busy}
              maxLength={80}
              placeholder="Ex.: Faculdade"
              placeholderTextColor={colors.textSecondary}
              style={styles.input}
            />
            <AppButton
              title={editing ? 'Salvar alteração' : 'Criar categoria'}
              disabled={busy}
              onPress={() => {
                const id = editing;
                void mutate(
                  () => (id ? repository.rename(id, name) : repository.create(name)),
                  id ? 'Categoria atualizada.' : 'Categoria criada.',
                  true,
                );
              }}
            />
            {editing ? (
              <AppButton
                title="Cancelar edição"
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  setEditing(null);
                  setName('');
                  setMessage(null);
                }}
              />
            ) : null}
          </AppCard>
          {message ? (
            <AppText accessibilityLiveRegion="polite" tone={message.error ? 'error' : 'success'}>
              {message.text}
            </AppText>
          ) : null}
          {busy ? (
            <ActivityIndicator color={colors.accent} accessibilityLabel="Salvando categoria" />
          ) : null}
          {[false, true].map((archived) => {
            const group = categories.filter((item) => item.archived === archived);
            return (
              <View key={String(archived)} style={styles.card}>
                <AppText variant="heading">
                  {archived ? 'Arquivadas' : 'Ativas'} ({group.length})
                </AppText>
                {group.length === 0 ? (
                  <AppText tone="secondary">
                    Nenhuma categoria {archived ? 'arquivada' : 'ativa'}.
                  </AppText>
                ) : null}
                {group.map((item) => (
                  <AppCard key={item.id} style={styles.card}>
                    <AppText variant="heading">{item.name}</AppText>
                    <AppButton
                      title={`Editar ${item.name}`}
                      variant="secondary"
                      disabled={busy}
                      onPress={() => {
                        setEditing(item.id);
                        setName(item.name);
                        setMessage(null);
                      }}
                    />
                    <AppButton
                      title={`${archived ? 'Reativar' : 'Arquivar'} ${item.name}`}
                      variant="secondary"
                      disabled={busy}
                      onPress={() => {
                        void mutate(
                          () => repository.setArchived(item.id, !archived),
                          archived ? 'Categoria reativada.' : 'Categoria arquivada.',
                        );
                      }}
                    />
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
  card: { gap: spacing.md },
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
