"use client";

import { useState, useEffect } from "react";
import {
  X,
  UsersRound,
  Loader2,
  Phone,
  MapPin,
  Mail,
  User,
} from "lucide-react";
import AddModalConfirmation from "@/components/confirmation/addModalConfirmation";
import UpdateModalConfirmation from "@/components/confirmation/updateModalConfirmation";
import type { ClientData } from "@/types/client";
import { getClientById } from "@/lib/service/client/getClientByIdService";
import { updateClient } from "@/lib/service/client/updateClientService";
import { createClient } from "@/lib/service/client/clientService";

interface ModalClientProps {
  isOpen: boolean;
  clientToEdit?: ClientData | null;
  onClose: () => void;
  onSuccess?: (client?: ClientData) => void;
}

export default function ModalClient({
  isOpen,
  clientToEdit = null,
  onClose,
  onSuccess,
}: ModalClientProps) {
  const isEditing = Boolean(clientToEdit?.idClient);
  const selectedClientId = clientToEdit?.idClient ?? null;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");

  const [loadingClient, setLoadingClient] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Modales de confirmation distinctes selon création ou modification
  const [isAddSuccessOpen, setIsAddSuccessOpen] = useState(false);
  const [isUpdateSuccessOpen, setIsUpdateSuccessOpen] = useState(false);
  const [savedClient, setSavedClient] = useState<ClientData | undefined>(
    undefined,
  );

  const isAnySuccessOpen = isAddSuccessOpen || isUpdateSuccessOpen;

  useEffect(() => {
    if (!isOpen) return;

    setError("");
    setSubmitting(false);
    setIsAddSuccessOpen(false);
    setIsUpdateSuccessOpen(false);
    setSavedClient(undefined);

    if (!clientToEdit) {
      setName("");
      setPhone("");
      setAddress("");
      setEmail("");
      setLoadingClient(false);
      return;
    }

    // Pré-remplissage immédiat depuis la ligne sélectionnée
    setName(clientToEdit.name ?? "");
    setPhone(clientToEdit.phone ?? "");
    setAddress(clientToEdit.address ?? "");
    setEmail(clientToEdit.email ?? "");

    // Synchronisation optionnelle avec Firestore via getClientById
    let active = true;
    setLoadingClient(true);

    getClientById(clientToEdit.idClient)
      .then((res) => {
        if (!active || !res.data) return;
        setName(res.data.name ?? "");
        setPhone(res.data.phone ?? "");
        setAddress(res.data.address ?? "");
        setEmail(res.data.email ?? "");
      })
      .catch(() => {
        // Fallback sur les valeurs de clientToEdit
      })
      .finally(() => {
        if (active) setLoadingClient(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, clientToEdit]);

  if (!isOpen && !isAnySuccessOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Le nom du client est obligatoire.");
      return;
    }

    const payload = {
      name: trimmedName,
      phone: phone.trim() || null,
      address: address.trim() || null,
      email: email.trim() || null,
    };

    setSubmitting(true);
    try {
      if (isEditing && selectedClientId) {
        const response = await updateClient({
          idClient: selectedClientId,
          ...payload,
        });
        setSavedClient(response.data);
        setIsUpdateSuccessOpen(true);
        return;
      }

      const response = await createClient(payload);
      setSavedClient(response.data);
      setIsAddSuccessOpen(true);
    } catch (err: any) {
      setError(
        err?.message ||
          (isEditing
            ? "Impossible de modifier le client."
            : "Impossible de créer le client."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseConfirmation = () => {
    setIsAddSuccessOpen(false);
    setIsUpdateSuccessOpen(false);
    onSuccess?.(savedClient);
    onClose();
  };

  const isBusy = submitting || loadingClient;

  return (
    <>
      {isOpen && !isAnySuccessOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-100 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            {/* En-tête de la modale */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-blue-600 rounded-2xl">
                  <UsersRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    {isEditing ? "Modifier le Client" : "Nouveau Client"}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {isEditing && selectedClientId
                      ? `ID : ${selectedClientId}`
                      : "Enregistrer un client pour les ventes entrepôt"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition disabled:opacity-50"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulaire */}
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-2xl text-xs font-medium">
                  {error}
                </div>
              )}

              {loadingClient && (
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  <span>Chargement des informations du client...</span>
                </div>
              )}

              {/* Nom */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Nom complet / Raison sociale *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex. Entreprise Betsileo"
                    disabled={isBusy}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
                    required
                  />
                </div>
              </div>

              {/* Téléphone */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Téléphone
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ex. +261 34 00 000 00"
                    disabled={isBusy}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
                  />
                </div>
              </div>

              {/* Adresse */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Adresse
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Ex. Fianarantsoa, Tsarainoro"
                    disabled={isBusy}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
                  />
                </div>
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Ex. contact@client.mg"
                    disabled={isBusy}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-2xl text-xs font-bold transition disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-blue-500/20 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? "Enregistrement..."
                      : isEditing
                        ? "Mettre à jour"
                        : "Enregistrer"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation ajout */}
      <AddModalConfirmation
        isOpen={isAddSuccessOpen}
        onClose={handleCloseConfirmation}
        title="Client ajouté !"
        message={`Le client "${savedClient?.name || name.trim()}" a bien été enregistré.`}
        buttonText="Continuer"
      />

      {/* Confirmation modification */}
      <UpdateModalConfirmation
        isOpen={isUpdateSuccessOpen}
        onClose={handleCloseConfirmation}
        title="Modifications enregistrées !"
        message={`Les informations du client "${savedClient?.name || name.trim()}" ont bien été mises à jour.`}
        buttonText="Compris"
      />
    </>
  );
}
