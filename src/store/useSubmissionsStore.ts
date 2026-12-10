import { create } from "zustand";
import { submitFormApi, type SubmissionData } from "../services/api";
import { randomUUID } from "../utils/uuid";

export type FormSubmission = {
  id: string;
  formId: string;
  folderId: string;
  submittedAt: string;
  submittedBy?: string;
  data: Record<string, string>;
};

interface SubmissionsState {
  submissions: FormSubmission[];
  submitting: boolean;

  /** Devuelve el registro guardado (con su `serialNumber`) o null si falló. */
  addSubmission: (
    submission: Omit<FormSubmission, "id" | "submittedAt">,
    pdfFilename?: string,
  ) => Promise<SubmissionData | null>;
  getSubmissions: (formId: string) => FormSubmission[];
  deleteSubmission: (id: string) => void;
  clearFormSubmissions: (formId: string) => void;
}

function mapSubmission(remote: SubmissionData, folderId: string): FormSubmission {
  return {
    id: remote.id,
    formId: remote.formId,
    folderId,
    submittedAt: remote.submittedAt,
    data: remote.data as Record<string, string>,
  };
}

export const useSubmissionsStore = create<SubmissionsState>()((set, get) => ({
  submissions: [],
  submitting: false,

  addSubmission: async (submission, pdfFilename) => {
    set({ submitting: true });
    const { data, error } = await submitFormApi(
      submission.formId,
      submission.data as Record<string, unknown>,
      undefined,
      pdfFilename,
    );

    if (data) {
      set((state) => ({
        submissions: [...state.submissions, mapSubmission(data, submission.folderId)],
        submitting: false,
      }));
      return data;
    } else {
      const fallback: FormSubmission = {
        ...submission,
        id: randomUUID(),
        submittedAt: new Date().toISOString(),
      };
      console.error("Error al guardar respuesta en servidor:", error);
      set((state) => ({
        submissions: [...state.submissions, fallback],
        submitting: false,
      }));
      return null;
    }
  },

  getSubmissions: (formId) => get().submissions.filter((s) => s.formId === formId),

  deleteSubmission: (id) =>
    set((state) => ({
      submissions: state.submissions.filter((s) => s.id !== id),
    })),

  clearFormSubmissions: (formId) =>
    set((state) => ({
      submissions: state.submissions.filter((s) => s.formId !== formId),
    })),
}));