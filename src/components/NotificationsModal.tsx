"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { ChevronDown, ChevronUp, Filter, User as UserIcon } from "lucide-react";
import { auth } from "@/lib/firebase/firebase";
import {
  EnrichedNotification,
  getRequestProductNotificationsService,
  RESTOCK_NOTIFICATION_TYPES,
} from "@/lib/service/notifications/getRequestProductNotificationsService";
import {
  DEFAULT_TRANSFER_STATUS_TYPES,
  getTransferNotificationsService,
} from "@/lib/service/notifications/getTransferNotificationsService";
import { markNotificationReadWebService } from "@/lib/service/notifications/markNotificationReadWebService";

interface NotificationsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly items?: EnrichedNotification[];
  readonly loading?: boolean;
  readonly onSelectNotification?: (item: EnrichedNotification) => void;
  readonly onRestockNotification?: (
    item: EnrichedNotification,
  ) => void | Promise<void>;
  readonly onMarkAllAsRead?: () => void;
}

interface ParsedShortAndDetails {
  shortText: string;
  details: string[];
  hasDetails: boolean;
}

// Types de notifications de transfert autorisant le bouton "Marquer comme lu" côté Web
const COMPLETED_OR_INCOMPLETE_TRANSFER_TYPES = new Set([
  "TRANSFER_COMPLETE",
  "TRANSFER_INCOMPLETE",
]);

/**
 * Sépare la phrase courte principale de la liste détaillée d'anomalies
 * afin d'alléger l'affichage par défaut et d'afficher les détails dans une liste déroulante.
 */
function splitShortMessageAndDetails(
  rawMessage: string,
  posName?: string,
): ParsedShortAndDetails {
  const base = String(rawMessage || "").trim();
  const suffixPos = posName ? ` (${posName})` : "";
  const match = base.match(/^(.*?)\((.+)\)\.?$/);

  if (match) {
    const leadPhrase = `${match[1].trim()}.`;
    const items = match[2]
      .split(/\s*(?:•|,)\s*/)
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (items.length > 0) {
      return {
        shortText: `${leadPhrase}${suffixPos}`,
        details: items,
        hasDetails: true,
      };
    }
  }

  return {
    shortText: `${base}${suffixPos}`,
    details: [],
    hasDetails: false,
  };
}

function getTimeMillis(value: unknown): number {
  if (!value) return 0;
  const v = value as {
    toMillis?: () => number;
    seconds?: number;
    _seconds?: number;
  };
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  if (typeof v._seconds === "number") return v._seconds * 1000;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function formatTime(value: unknown): string {
  const ms = getTimeMillis(value);
  if (!ms) return "";

  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} mins ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hours ago`;
  return "Yesterday";
}

function getTransferBadge(itemType: string) {
  switch (itemType) {
    case "TRANSFER_COMPLETE":
      return {
        label: "Transfert complet",
        cls: "bg-emerald-100 text-emerald-700",
      };
    case "TRANSFER_INCOMPLETE":
      return {
        label: "Transfert incomplet",
        cls: "bg-amber-100 text-amber-700",
      };
    default:
      return {
        label: "Transfert",
        cls: "bg-blue-100 text-blue-700",
      };
  }
}

export default function NotificationsModal({
  isOpen,
  onClose,
  items,
  loading: externalLoading = false,
  onSelectNotification,
  onRestockNotification,
  onMarkAllAsRead,
}: NotificationsModalProps) {
  const router = useRouter();

  const [fetchedItems, setFetchedItems] = useState<EnrichedNotification[]>([]);
  const [fetching, setFetching] = useState<boolean>(false);
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [markingReadId, setMarkingReadId] = useState<string | null>(null);
  // Stocke les IDs des notifications dont la liste déroulante de détails est ouverte
  const [openDropdownIds, setOpenDropdownIds] = useState<string[]>([]);

  const loadNotifications = useCallback(async () => {
    setFetching(true);
    try {
      const [restockRes, transferRes] = await Promise.all([
        getRequestProductNotificationsService(RESTOCK_NOTIFICATION_TYPES),
        getTransferNotificationsService(DEFAULT_TRANSFER_STATUS_TYPES),
      ]);

      const restockList = Array.isArray(restockRes?.data)
        ? restockRes.data
        : [];
      const transferList = Array.isArray(transferRes?.data)
        ? transferRes.data
        : [];

      const mergedMap = new Map<string, EnrichedNotification>();
      for (const notif of [...restockList, ...transferList]) {
        mergedMap.set(notif.idNotification, notif);
      }

      const mergedSorted = Array.from(mergedMap.values()).sort(
        (a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt),
      );

      setFetchedItems(mergedSorted);
    } catch (error) {
      console.error("Erreur chargement notifications :", error);
      setFetchedItems([]);
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (Array.isArray(items)) return;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        loadNotifications();
      } else {
        setFetchedItems([]);
      }
    });

    return () => unsubscribe();
  }, [isOpen, items, loadNotifications]);

  if (!isOpen) return null;

  const safeItems = Array.isArray(items)
    ? items
    : Array.isArray(fetchedItems)
      ? fetchedItems
      : [];
  const isLoading = externalLoading || fetching;

  // Appelle le service lié à `item.idNotification` pour passer `isReadWeb` à `true` côté Web
  const handleMarkAsReadClick = async (
    e: React.MouseEvent<HTMLButtonElement>,
    item: EnrichedNotification,
  ) => {
    e.stopPropagation();
    if (!item.idNotification || markingReadId) return;

    try {
      setMarkingReadId(item.idNotification);
      await markNotificationReadWebService({
        idNotification: item.idNotification,
        isReadWeb: true,
      });

      // Met à jour l'état local et notifie le layout pour recalculer le badge
      setFetchedItems((prev) =>
        prev.map((n) =>
          n.idNotification === item.idNotification
            ? ({ ...n, isReadWeb: true } as EnrichedNotification)
            : n,
        ),
      );
      window.dispatchEvent(new Event("transfer-notifications-updated"));
    } catch (error) {
      console.error("Erreur marquage comme lu :", error);
    } finally {
      setMarkingReadId(null);
    }
  };

  const toggleDropdown = (
    e: React.MouseEvent<HTMLButtonElement>,
    idNotification: string,
  ) => {
    e.stopPropagation();
    setOpenDropdownIds((prev) =>
      prev.includes(idNotification)
        ? prev.filter((id) => id !== idNotification)
        : [...prev, idNotification],
    );
  };

  const handleRestockClick = async (
    e: React.MouseEvent<HTMLButtonElement>,
    item: EnrichedNotification,
  ) => {
    e.stopPropagation();
    if (restockingId) return;

    try {
      setRestockingId(item.idNotification);

      if (onRestockNotification) {
        await onRestockNotification(item);
      }

      const raw = item as unknown as Record<string, unknown>;
      const posId = String(item.pos ?? raw.posId ?? raw.idPOS ?? "").trim();
      const posName = String(item.posName ?? raw.pointOfSaleName ?? "").trim();

      const params = new URLSearchParams();
      if (posId) params.set("POSId", posId);
      if (posName) params.set("POSName", posName);

      const url = params.toString()
        ? `/stockPOS?${params.toString()}`
        : "/stockPOS";

      onClose();
      router.push(url);
    } finally {
      setRestockingId(null);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed top-16 right-6 w-[390px] max-w-[92vw] bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden z-[999]"
    >
      <div className="px-5 pt-4 pb-2.5 flex items-center justify-between">
        <h2 className="text-[18px] font-semibold text-slate-900">
          Notifications
        </h2>
        <div className="flex items-center gap-3">
          {onMarkAllAsRead && (
            <button
              type="button"
              onClick={onMarkAllAsRead}
              className="text-[12px] font-medium text-blue-600 hover:text-blue-700"
            >
              Mark all as read
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-700"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="pb-2.5 text-[12px] border-b-2 border-slate-900 text-slate-900 font-semibold">
          All Notifications
        </span>
        <Filter className="w-3.5 h-3.5 text-slate-500 mb-2" />
      </div>

      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Chargement...
          </div>
        ) : safeItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Aucune notification
          </div>
        ) : (
          safeItems.map((item) => {
            const itemAny = item as any;
            const name = item.userName || "Utilisateur";
            const itemType = String(item.type || "").toUpperCase();
            const isTransfer =
              itemType === "TRANSFER" ||
              itemType === "TRANSFER_COMPLETE" ||
              itemType === "TRANSFER_INCOMPLETE";
            const canMarkAsRead =
              COMPLETED_OR_INCOMPLETE_TRANSFER_TYPES.has(itemType) &&
              itemAny?.isReadWeb !== true;
            const canRestock = itemType === "RESTOCK";
            const isRestocking = restockingId === item.idNotification;
            const isMarking = markingReadId === item.idNotification;
            const transferBadge = getTransferBadge(itemType);
            const parsed = splitShortMessageAndDetails(
              item.message || item.title,
              item.posName,
            );
            const isDropdownOpen = openDropdownIds.includes(
              item.idNotification,
            );

            return (
              <div
                key={item.idNotification}
                onClick={() => onSelectNotification?.(item)}
                className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50 cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="shrink-0">
                    {item.userPhoto ? (
                      <img
                        src={item.userPhoto}
                        alt={name}
                        className="h-9 w-9 rounded-full object-cover"
                      />
                    ) : (
                      <div className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">
                        <UserIcon className="w-4 h-4" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-900 truncate">
                        {name}
                      </p>
                      {isTransfer && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${transferBadge.cls}`}
                        >
                          {transferBadge.label}
                        </span>
                      )}
                    </div>

                    {/* Phrase courte affichée directement */}
                    <p className="text-[11px] text-slate-500 leading-relaxed break-words">
                      {parsed.shortText}
                    </p>

                    {/* Liste déroulante des détails uniquement quand une anomalie / liste existe */}
                    {parsed.hasDetails && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1.5"
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            toggleDropdown(e, item.idNotification)
                          }
                          className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <span>
                            {isDropdownOpen
                              ? "Masquer les détails"
                              : `Détails (${parsed.details.length})`}
                          </span>
                          {isDropdownOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>

                        {isDropdownOpen && (
                          <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
                            <select
                              aria-label="Liste des écarts de transfert"
                              defaultValue=""
                              className="mb-1.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] text-slate-700 focus:outline-none"
                            >
                              <option value="" disabled>
                                -- Sélectionner un produit / écart (
                                {parsed.details.length}) --
                              </option>
                              {parsed.details.map((detail, idx) => (
                                <option
                                  key={`${item.idNotification}-opt-${idx}`}
                                  value={detail}
                                >
                                  {detail}
                                </option>
                              ))}
                            </select>

                            <ul className="max-h-28 overflow-y-auto space-y-1 text-[10.5px] text-slate-700">
                              {parsed.details.map((detail, idx) => (
                                <li
                                  key={`${item.idNotification}-li-${idx}`}
                                  className="leading-snug"
                                >
                                  • {detail}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end justify-between self-stretch shrink-0 pt-0.5">
                  <span className="text-[10px] text-slate-400 whitespace-nowrap">
                    {formatTime(item.createdAt)}
                  </span>

                  {canRestock && (
                    <button
                      type="button"
                      disabled={isRestocking}
                      onClick={(e) => handleRestockClick(e, item)}
                      className="mt-3 pt-1 text-[12px] font-bold text-[#1d4ed8] hover:underline disabled:opacity-60 whitespace-nowrap"
                    >
                      {isRestocking ? "Redirection..." : "Réapprovisionner"}
                    </button>
                  )}

                  {canMarkAsRead && (
                    <button
                      type="button"
                      disabled={isMarking}
                      onClick={(e) => handleMarkAsReadClick(e, item)}
                      className="mt-3 pt-1 text-[11px] font-bold text-[#1d4ed8] hover:underline disabled:opacity-60 whitespace-nowrap"
                    >
                      {isMarking ? "Mise à jour..." : "Marquer comme lu"}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
