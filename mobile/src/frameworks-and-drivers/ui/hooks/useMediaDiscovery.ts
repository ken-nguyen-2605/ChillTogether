import type { MediaDiscoveryResult } from "@application/repositories";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared hook managing debounced search, immediate keyboard submit,
 * and auto-creating a room when media is selected.
 */
export function useMediaDiscovery(
  controller: RoomController,
  onEnteredRoom: (session: RoomSession) => void,
) {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [catalog, setCatalog] = useState<MediaDiscoveryResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runSearch = useCallback(
    async (queryText: string): Promise<void> => {
      setIsLoading(true);
      try {
        const results = await controller.searchCatalog(queryText);
        setCatalog(results);
        setSubmittedQuery(queryText.trim());
        setStatusMessage(null);
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : "Unable to search media catalog.");
      } finally {
        setIsLoading(false);
      }
    },
    [controller],
  );

  useEffect(() => {
    let active = true;
    controller
      .searchCatalog("")
      .then((results) => {
        if (active) {
          setCatalog(results);
        }
      })
      .catch(() => {
        // Keep initial render resilient if backend is offline.
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [controller]);

  function onQueryChange(nextText: string): void {
    setQuery(nextText);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      void runSearch(nextText);
    }, 300);
  }

  function submitSearch(queryOverride?: string): void {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    void runSearch(queryOverride ?? query);
  }

  function clearSearch(): void {
    setQuery("");
    submitSearch("");
  }

  async function selectMediaAndStartRoom(media: MediaItem): Promise<void> {
    setIsLoading(true);
    try {
      const groupId = `grp_${Date.now()}`;
      const session = await controller.playMediaAndCreateRoom(groupId, media);
      setStatusMessage(null);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Unable to start room.");
    } finally {
      setIsLoading(false);
    }
  }

  return {
    query,
    submittedQuery,
    catalog,
    isLoading,
    setIsLoading,
    statusMessage,
    setStatusMessage,
    onQueryChange,
    submitSearch,
    clearSearch,
    selectMediaAndStartRoom,
  };
}
