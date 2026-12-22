import { useCallback, useEffect, useRef, useState } from "react";
import {
  getTransferNotificationsCountService,
  type GetTransferNotificationsCountResponse,
} from "@/lib/service/notifications/getTransferNotificationsCountService";

interface UseTransferNotificationsCountOptions {
  pos?: string;
  intervalMs?: number;
  enabled?: boolean;
}

export function useTransferNotificationsCount(
  options: UseTransferNotificationsCountOptions = {},
) {
  const { pos, intervalMs = 30000, enabled = true } = options;

  const [count, setCount] = useState<number>(0);
  const [byType, setByType] =
    useState<GetTransferNotificationsCountResponse["byType"]>();
  const [loading, setLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    abortRef.current?.abort();

    const controller = new AbortController();
    abortRef.current = controller;

    if (mountedRef.current) {
      setLoading(true);
    }

    try {
      const res = await getTransferNotificationsCountService({
        pos,
        signal: controller.signal,
        timeoutMs: 15000,
      });

      if (!mountedRef.current) return;

      if (res.success) {
        setCount(res.count);
        setByType(res.byType);
      } else if (res.timedOut) {
        console.warn(
          "Comptage des notifications lent (timeout) : dernier compteur conservé.",
        );
      }
    } catch (error: any) {
      if (error?.name !== "AbortError") {
        console.warn("Comptage des notifications indisponible :", error);
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, pos]);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) return;

    refresh();

    if (!intervalMs || intervalMs <= 0) {
      return () => {
        mountedRef.current = false;
        abortRef.current?.abort();
      };
    }

    const timerId = setInterval(() => {
      refresh();
    }, intervalMs);

    return () => {
      mountedRef.current = false;
      clearInterval(timerId);
      abortRef.current?.abort();
    };
  }, [enabled, intervalMs, refresh]);

  return { count, byType, loading, refresh };
}
