import { useEffect, useMemo, useState } from "react";

import { getFreshAccessToken } from "@/lib/dashboard-api";

import { columnDefinitions, defaultVisibleColumns, type ColumnKey } from "./columns";

function readStoredVisibleColumns(storageKey?: string) {
  if (!storageKey || typeof window === "undefined") {
    return null;
  }

  const savedValue = window.localStorage.getItem(storageKey);
  if (!savedValue) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(savedValue) as ColumnKey[];
    const allowedValues = parsedValue.filter((value) =>
      columnDefinitions.some((definition) => definition.key === value),
    );
    return allowedValues.length ? allowedValues : null;
  } catch {
    return null;
  }
}

function buildScopedStorageKey(storageKey?: string, storageScope?: string | null) {
  if (!storageKey) return null;
  if (!storageScope) return storageKey;
  return `${storageScope}:${storageKey}`;
}

function getInitialVisibleColumnsWithScope(
  storageKey?: string,
  storageScope?: string | null,
) {
  const scopedStorageKey = buildScopedStorageKey(storageKey, storageScope);
  if (!scopedStorageKey || typeof window === "undefined") {
    return defaultVisibleColumns;
  }

  const fromScoped = readStoredVisibleColumns(scopedStorageKey);
  if (fromScoped) {
    return fromScoped;
  }

  if (storageScope) {
    const fromLegacy = readStoredVisibleColumns(storageKey);
    if (fromLegacy) {
      return fromLegacy;
    }
  }

  return defaultVisibleColumns;
}

type UseColumnPreferencesOptions = {
  storageKey?: string;
  /**
   * Identifiant du compte. Tant qu'il est inconnu, les colonnes restent locales : la
   * synchronisation avec le serveur ne demarre qu'une fois la session etablie.
   */
  storageScope?: string | null;
};

type UseColumnPreferencesResult = {
  visibleColumns: ColumnKey[];
  setVisibleColumns: React.Dispatch<React.SetStateAction<ColumnKey[]>>;
  columnsInitialized: boolean;
};

/*
  Le jeton d'acces n'est plus recu en prop : il est redemande a chaque appel. Celui que
  passaient les espaces etait capture au montage et expirait au bout d'une heure — la
  sauvegarde des colonnes echouait alors en silence sur une page restee ouverte.
*/
export function useColumnPreferences({
  storageKey,
  storageScope,
}: UseColumnPreferencesOptions): UseColumnPreferencesResult {
  const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(defaultVisibleColumns);
  const [columnsInitialized, setColumnsInitialized] = useState(false);
  const [preferencesHydrated, setPreferencesHydrated] = useState(false);

  const scopedStorageKey = useMemo(
    () => buildScopedStorageKey(storageKey, storageScope),
    [storageKey, storageScope],
  );

  useEffect(() => {
    setColumnsInitialized(false);
    setVisibleColumns(getInitialVisibleColumnsWithScope(storageKey, storageScope));
    setColumnsInitialized(true);
  }, [storageKey, storageScope]);

  useEffect(() => {
    if (!columnsInitialized) {
      return;
    }
    if (!scopedStorageKey || !storageScope) {
      setPreferencesHydrated(true);
      return;
    }

    let cancelled = false;
    setPreferencesHydrated(false);

    const hydrate = async () => {
      try {
        const accessToken = await getFreshAccessToken();
        if (!accessToken || cancelled) return;
        const response = await fetch(
          `/api/dashboard/preferences?key=${encodeURIComponent(scopedStorageKey)}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );
        if (!response.ok) return;
        const payload = (await response.json().catch(() => null)) as
          | { value?: { visibleColumns?: unknown } | null }
          | null;
        const remoteColumns = payload?.value?.visibleColumns;
        if (!Array.isArray(remoteColumns) || cancelled) return;
        const nextColumns = remoteColumns.filter((value): value is ColumnKey =>
          columnDefinitions.some((definition) => definition.key === value),
        );
        if (nextColumns.length) {
          setVisibleColumns(nextColumns);
        }
      } finally {
        if (!cancelled) {
          setPreferencesHydrated(true);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [columnsInitialized, scopedStorageKey, storageScope]);

  useEffect(() => {
    if (!columnsInitialized) {
      return;
    }
    if (!scopedStorageKey || typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(scopedStorageKey, JSON.stringify(visibleColumns));
  }, [columnsInitialized, scopedStorageKey, visibleColumns]);

  useEffect(() => {
    if (
      !columnsInitialized ||
      !scopedStorageKey ||
      !storageScope ||
      !preferencesHydrated
    ) {
      return;
    }

    const timeout = window.setTimeout(() => {
      void (async () => {
        const accessToken = await getFreshAccessToken();
        if (!accessToken) return;
        await fetch("/api/dashboard/preferences", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            key: scopedStorageKey,
            value: { visibleColumns },
          }),
        });
      })().catch(() => null);
    }, 250);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [
    columnsInitialized,
    preferencesHydrated,
    scopedStorageKey,
    storageScope,
    visibleColumns,
  ]);

  return { visibleColumns, setVisibleColumns, columnsInitialized };
}
