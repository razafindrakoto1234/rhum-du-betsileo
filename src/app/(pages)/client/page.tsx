"use client";

import { useState, useEffect, useCallback } from "react";
import {
  UsersRound,
  Plus,
  Search,
  RefreshCw,
  UserPlus,
  Phone,
  MapPin,
  Mail,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
} from "lucide-react";
import { ClientData } from "@/types/client";
import ModalClient from "./modalClient";
import DeleteModalConfirmation from "@/components/confirmation/deleteModalConfirmation";
import { fetchClients } from "@/lib/service/client/fetchClientService";

const PAGE_LIMIT = 10;

export default function ClientsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalClientOpen, setIsModalClientOpen] = useState<boolean>(false);
  const [selectedClientForEdit, setSelectedClientForEdit] =
    useState<ClientData | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClientData | null>(null);

  const [clients, setClients] = useState<ClientData[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  // Pagination par curseur (10 clients / page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);

  const loadClientsData = useCallback(
    async (page: number, cursor: string | null, queryText: string = "") => {
      setLoading(true);
      setError("");

      try {
        const response = await fetchClients(
          PAGE_LIMIT,
          queryText.trim() ? null : cursor,
          queryText.trim(),
        );

        setClients(Array.isArray(response.data) ? response.data : []);
        setHasMore(Boolean(response.pagination?.hasMore));
        setLastId(response.pagination?.lastId ?? null);
        if (typeof response.stats?.total === "number") {
          setTotalCount(response.stats.total);
        }
        setCurrentPage(page);
      } catch (err: any) {
        console.error("Erreur lors du chargement des clients :", err);
        setError(err?.message || "Erreur lors de la récupération des clients.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Recherche avec debounce (300 ms) ou rechargement paginé à la page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
      setPageCursors([null]);
      loadClientsData(1, null, searchQuery);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, loadClientsData]);

  const handleNextPage = () => {
    if (!hasMore || !lastId || loading) return;

    const nextPage = currentPage + 1;
    setPageCursors((prev) => {
      const updated = [...prev];
      updated[currentPage] = lastId;
      return updated;
    });

    loadClientsData(nextPage, lastId, "");
  };

  const handlePreviousPage = () => {
    if (currentPage <= 1 || loading) return;

    const prevPage = currentPage - 1;
    const prevCursor = pageCursors[prevPage - 1] ?? null;

    loadClientsData(prevPage, prevCursor, "");
  };

  const handleRefresh = () => {
    setSearchQuery("");
    setPageCursors([null]);
    loadClientsData(1, null, "");
  };

  const handleOpenCreateModal = () => {
    setSelectedClientForEdit(null);
    setIsModalClientOpen(true);
  };

  const handleOpenEditModal = (client: ClientData) => {
    setSelectedClientForEdit(client);
    setIsModalClientOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalClientOpen(false);
    setSelectedClientForEdit(null);
  };

  const handleMutationSuccess = () => {
    handleCloseModal();
    setClientToDelete(null);
    setSearchQuery("");
    setPageCursors([null]);
    loadClientsData(1, null, "");
  };

  const isNextDisabled = !hasMore || !lastId || loading;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* En-tête de page : titre, recherche, rafraîchissement et création */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl shadow-sm">
            <UserPlus className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Clients{" "}
              <span className="text-xs text-slate-400 font-normal">
                ({totalCount})
              </span>
            </h1>
            <p className="text-xs text-slate-500">
              Gérez vos clients enregistrés pour les ventes depuis l'entrepôt
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Champ de recherche */}
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par nom, téléphone..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
            />
          </div>

          {/* Bouton de rechargement manuel */}
          <button
            type="button"
            onClick={handleRefresh}
            className="p-2.5 bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-2xl transition shadow-sm flex items-center justify-center shrink-0"
            title="Rafraîchir"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          {/* Bouton d'ajout d'un client */}
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-blue-500/20 active:scale-[0.98] shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Nouveau Client</span>
          </button>
        </div>
      </div>

      {/* Bannière d'erreur */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl text-xs font-medium flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="underline font-bold"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Chargement / Vide / Tableau */}
      {loading && clients.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-xs text-slate-400 font-medium">
            Chargement des clients...
          </p>
        </div>
      ) : clients.length === 0 ? (
        <div className="text-center py-20 bg-slate-50/50 border border-dashed border-slate-200 rounded-3xl space-y-3">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
            <UsersRound className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">Aucun client</h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto">
              {searchQuery
                ? "Aucun client ne correspond à votre recherche."
                : "Commencez par ajouter votre premier client pour les ventes entrepôt."}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Tableau des clients */}
          <div className="bg-white border border-slate-100 rounded-3xl shadow-xl shadow-slate-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Client</th>
                    <th className="py-3.5 px-5">Téléphone</th>
                    <th className="py-3.5 px-5">Adresse</th>
                    <th className="py-3.5 px-5">Email</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {clients.map((client) => (
                    <tr
                      key={client.idClient}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3.5 px-5 font-bold text-slate-900">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-extrabold text-[11px] shrink-0">
                            {(client.name || "C").slice(0, 2).toUpperCase()}
                          </div>
                          <span className="truncate">{client.name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-slate-600">
                        {client.phone ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            {client.phone}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600">
                        {client.address ? (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {client.address}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-slate-600">
                        {client.email ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400" />
                            {client.email}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(client)}
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition"
                            title="Modifier"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientToDelete(client)}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
                            title="Supprimer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Barre de pagination */}
          {searchQuery.trim() === "" && (
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center justify-between">
              <div className="text-sm font-medium text-slate-600">
                Page{" "}
                <span className="font-bold text-slate-900">{currentPage}</span>{" "}
                <span className="text-xs text-slate-400">
                  ({PAGE_LIMIT} max / page)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviousPage}
                  disabled={currentPage === 1 || loading}
                  className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Précédent</span>
                </button>

                <button
                  type="button"
                  onClick={handleNextPage}
                  disabled={isNextDisabled}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition shadow-md shadow-blue-500/10"
                >
                  <span>Suivant</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modale de création / modification */}
      <ModalClient
        isOpen={isModalClientOpen}
        clientToEdit={selectedClientForEdit}
        onClose={handleCloseModal}
        onSuccess={handleMutationSuccess}
      />

      {/* Modale de confirmation de suppression (appelle DELETE /api/client/delete-client) */}
      <DeleteModalConfirmation
        isOpen={Boolean(clientToDelete)}
        onClose={() => setClientToDelete(null)}
        deleteUrl="/api/client/delete-client"
        payload={{ idClient: clientToDelete?.idClient }}
        title="Supprimer le client ?"
        message={`Êtes-vous sûr de vouloir supprimer "${clientToDelete?.name}" ? Cette action est irréversible.`}
        confirmButtonText="Supprimer"
        onSuccess={handleMutationSuccess}
      />
    </div>
  );
}
