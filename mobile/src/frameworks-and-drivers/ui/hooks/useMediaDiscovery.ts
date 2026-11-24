import { useCallback, useEffect, useState } from "react";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { MediaDiscoveryResult } from "@application/repositories";
import type { RoomController } from "@interface/controllers/room.controller";

export interface UseMediaDiscoveryOptions {
  autoLoadInitialFeed?: boolean;
}

/**
 * Shared hook managing explicit media catalog search and auto-creating a room
 * when a song or YouTube video is selected.
 */
export function useMediaDiscovery(
  controller: RoomController,
  onEnteredRoom: (session: RoomSession) => void,
  options: UseMediaDiscoveryOptions = {},
) {
  const { autoLoadInitialFeed = true } = options;
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [catalog, setCatalog] = useState<MediaDiscoveryResult | null>(null);
  const [isLoading, setIsLoading] = useState(autoLoadInitialFeed);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const runSearch = useCallback(
    async (queryText: string): Promise<void> => {
      const trimmed = queryText.trim();
      setIsLoading(true);
      try {
        const results = await controller.searchCatalog(trimmed);
        setCatalog(results);
        setSubmittedQuery(trimmed);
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
    if (!autoLoadInitialFeed) {
      return;
    }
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
    };
  }, [autoLoadInitialFeed, controller]);

  const selectMediaAndStartRoom = useCallback(
    async (media: MediaItem): Promise<void> => {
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
    },
    [controller, onEnteredRoom],
  );

  return {
    submittedQuery,
    catalog,
    isLoading,
    setIsLoading,
    statusMessage,
    setStatusMessage,
    runSearch,
    selectMediaAndStartRoom,
  };
}
