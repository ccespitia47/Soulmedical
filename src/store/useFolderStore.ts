import { create } from "zustand";
import type { FolderItem, FormItem } from "../types/folder.types";
import type { FormRule, WidgetInstance } from "../types/widget.types";
import type { EmailTemplate } from "../types/email-template.types";
import {
  getFoldersByProject,
  createFolder,
  updateFolderApi,
  deleteFolderApi,
  getFormsByFolder,
  getFormByIdApi,
  createFormApi,
  updateFormApi,
  deleteFormApi,
  type FolderData,
  type FormApiData,
  type FormSummaryData,
} from "../services/api";
import { normalizeWidgets } from "../utils/normalizeWidgets";

function mapForm(f: FormApiData): FormItem {
  const singular = (f.emailTemplate ?? undefined) as EmailTemplate | undefined;
  const arrayRaw = (f.emailTemplates ?? []) as EmailTemplate[];
  // Si el backend ya guardó el array nuevo, lo usamos. Si no, pero hay
  // un singular legacy, lo envolvemos en array con un id sintético para
  // que la UI y los sends siempre trabajen contra `emailTemplates`.
  const emailTemplates: EmailTemplate[] | undefined =
    arrayRaw.length > 0
      ? arrayRaw.map((t, i) => ({ ...t, id: t.id ?? `tpl-${i}` }))
      : singular
      ? [{ ...singular, id: singular.id ?? "legacy-0" }]
      : undefined;

  return {
    id: f.id,
    name: f.name,
    createdAt: new Date(f.createdAt).toLocaleDateString("es-CO"),
    updatedAt: new Date(f.updatedAt).toLocaleDateString("es-CO"),
    widgets: normalizeWidgets(f.schema?.widgets as WidgetInstance[] | undefined),
    rules: (f.schema?.rules ?? []) as FormRule[],
    emailTemplate: singular,
    emailTemplates,
    isPublic: f.isPublic ?? false,
    sendConfirmationEmail: f.sendConfirmationEmail ?? true,
    requiresEmailVerification: f.requiresEmailVerification ?? false,
    status: "published",
  };
}

function mapFolder(f: FolderData, forms: FormItem[] = []): FolderItem {
  return {
    id: f.id,
    name: f.name,
    color: f.color,
    icon: f.icon,
    projectId: f.projectId,
    createdAt: new Date(f.createdAt).toLocaleDateString("es-CO"),
    forms,
  };
}

/** Convierte un resumen liviano de form (sin schema/widgets) a FormItem.
 *  Los campos pesados (widgets/rules/emailTemplate) quedan en defaults
 *  vacíos — se hidratan on-demand al abrir el Builder vía loadFormDetails. */
function mapFormSummary(f: FormSummaryData): FormItem {
  return {
    id: f.id,
    name: f.name,
    createdAt: new Date(f.createdAt).toLocaleDateString("es-CO"),
    updatedAt: new Date(f.updatedAt).toLocaleDateString("es-CO"),
    widgets: [],
    rules: [],
    emailTemplate: undefined,
    emailTemplates: undefined,
    isPublic: false,
    sendConfirmationEmail: true,
    requiresEmailVerification: false,
    status: "published",
  };
}

interface FolderState {
  folders: FolderItem[];
  selectedFolderId: string | null;
  loading: boolean;

  loadFolders: (projectId: string) => Promise<void>;
  loadAllFolders: (projectIds: string[]) => Promise<void>;
  /** Hidrata widgets/rules/emailTemplate de un form específico (los que no
   *  vienen en el resumen inicial de loadFolders). Idempotente. */
  loadFormDetails: (folderId: string, formId: string) => Promise<void>;
  addFolder: (name: string, color: string, icon: string, projectId: string) => Promise<void>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  updateFolder: (id: string, changes: Partial<FolderItem>) => Promise<void>;
  selectFolder: (id: string | null) => void;
  duplicateFolder: (id: string) => Promise<void>;

  addForm: (folderId: string, name: string) => Promise<void>;
  /** Crea un form atómicamente con todo el snapshot (widgets + rules + emailTemplate) y devuelve su id. */
  addFormFromTemplate: (
    folderId: string,
    name: string,
    widgets: WidgetInstance[],
    rules?: FormRule[],
    emailTemplate?: EmailTemplate,
  ) => Promise<string | null>;
  deleteForm: (folderId: string, formId: string) => Promise<void>;
  renameForm: (folderId: string, formId: string, name: string) => Promise<void>;
  duplicateForm: (folderId: string, formId: string) => Promise<void>;
  saveFormWidgets: (folderId: string, formId: string, widgets: WidgetInstance[]) => Promise<void>;
  saveFormRules: (folderId: string, formId: string, rules: FormRule[]) => Promise<void>;
  updateFormEmailTemplate: (folderId: string, formId: string, emailTemplate: EmailTemplate) => Promise<void>;
  /**
   * Guarda el array completo de configuraciones de email de un formulario.
   * Mantiene en paralelo `emailTemplate` singular (primera entry, o la
   * primera habilitada) para que lectores legacy no se rompan. En el
   * backend el array nuevo es la fuente de verdad cuando no está vacío.
   */
  updateFormEmailTemplates: (
    folderId: string,
    formId: string,
    emailTemplates: EmailTemplate[],
  ) => Promise<void>;
  /** Actualiza solo en memoria los flags de compartir; el PATCH al backend lo hace ShareFormModal. */
  setFormShareFlags: (
    folderId: string,
    formId: string,
    isPublic: boolean,
    sendConfirmationEmail: boolean,
    requiresEmailVerification: boolean,
  ) => void;
  publishForm: (folderId: string, formId: string, publishedBy: string, note?: string) => void;
  revertToVersion: (folderId: string, formId: string, versionNumber: number) => void;
}

export const useFolderStore = create<FolderState>()((set, get) => ({
  folders: [],
  selectedFolderId: null,
  loading: false,

  loadFolders: async (projectId) => {
    set({ loading: true });
    // UN SOLO request: trae carpetas con un resumen liviano de sus forms
    // + formsCount. Antes esto hacía 1 + N requests (uno por carpeta) y
    // cada form venía con todo su schema/widgets/emailTemplate — causa de
    // la demora al cargar el sidebar y del "0 formularios" temporal.
    const { data: foldersData, error } = await getFoldersByProject(projectId);
    if (error) console.error('[FolderStore] loadFolders error:', error);
    if (!foldersData) { set({ loading: false }); return; }

    const foldersWithForms = foldersData.map((f) => {
      // El endpoint nuevo trae `forms` anidado (summary). Si por algún motivo
      // viene sin esa clave (compat con `withForms: false`), caemos a [].
      const summaries = (f as unknown as { forms?: FormSummaryData[] }).forms ?? [];
      return mapFolder(f, summaries.map(mapFormSummary));
    });

    // Merge: conservar carpetas de otros proyectos y reemplazar solo las del actual.
    // Sin esto, Promise.all(projects.map(p => loadFolders(p.id))) deja solo el último ganador.
    set((state) => ({
      folders: [
        ...state.folders.filter((f) => f.projectId !== projectId),
        ...foldersWithForms,
      ],
      loading: false,
    }));
  },

  /** Hidrata widgets/rules/emailTemplate de un form específico desde el
   *  backend. Se usa al abrir el Builder: el store tiene el form en
   *  "modo resumen" (sin schema). Idempotente — si ya está hidratado,
   *  igual re-sincroniza con lo del backend. */
  loadFormDetails: async (folderId, formId) => {
    const { data, error } = await getFormByIdApi(formId);
    if (error || !data) {
      console.error('[FolderStore] loadFormDetails error:', error);
      return;
    }
    const hydrated = mapForm(data);
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id !== folderId
          ? f
          : {
              ...f,
              forms: f.forms.map((fm) => (fm.id === formId ? hydrated : fm)),
            },
      ),
    }));
  },

  loadAllFolders: async (projectIds) => {
    await Promise.all(projectIds.map((id) => get().loadFolders(id)));
  },

  addFolder: async (name, color, icon, projectId) => {
    const { data, error } = await createFolder({ name, color, icon, projectId });
    if (error) { console.error('[FolderStore] addFolder:', error); alert(`Error al crear carpeta: ${error}`); return; }
    if (data) {
      set((state) => ({
        folders: [...state.folders, mapFolder(data, [])],
      }));
    }
  },

  renameFolder: async (id, name) => {
    const { data } = await updateFolderApi(id, { name });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === id ? { ...f, name: data.name } : f
        ),
      }));
    }
  },

  deleteFolder: async (id) => {
    await deleteFolderApi(id);
    set((state) => ({
      folders: state.folders.filter((f) => f.id !== id),
      selectedFolderId: state.selectedFolderId === id ? null : state.selectedFolderId,
    }));
  },

  updateFolder: async (id, changes) => {
    const { data } = await updateFolderApi(id, changes);
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === id ? { ...f, ...changes } : f
        ),
      }));
    }
  },

  selectFolder: (id) => set({ selectedFolderId: id }),

  duplicateFolder: async (id) => {
    const folder = get().folders.find((f) => f.id === id);
    if (!folder) return;

    const { data: newFolder } = await createFolder({
      name: `${folder.name} (copia)`,
      color: folder.color,
      icon: folder.icon,
      projectId: folder.projectId,
    });
    if (!newFolder) return;

    // Crear cada form de la carpeta original en la nueva carpeta
    const newForms = await Promise.all(
      folder.forms.map(async (form) => {
        const { data } = await createFormApi({
          name: form.name,
          folderId: newFolder.id,
          schema: { widgets: form.widgets ?? [] },
          emailTemplate: form.emailTemplate as object | undefined,
          emailTemplates: form.emailTemplates as unknown as object[] | undefined,
        });
        return data ? mapForm(data) : null;
      })
    );

    set((state) => ({
      folders: [
        ...state.folders,
        mapFolder(newFolder, newForms.filter(Boolean) as FormItem[]),
      ],
    }));
  },

  addForm: async (folderId, name) => {
    const { data, error } = await createFormApi({ name, folderId });
    if (error) { console.error('[FolderStore] addForm:', error); alert(`Error al crear formulario: ${error}`); return; }
    if (data) {
      const form = mapForm(data);
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId ? { ...f, forms: [...f.forms, form] } : f
        ),
      }));
    }
  },

  // Crea un formulario en UNA sola llamada al backend, mandando widgets,
  // rules y emailTemplate juntos en el schema. Evita el patrón frágil de
  // "addForm + setTimeout + saveFormWidgets" que dependía de adivinar
  // cuánto tarda el API en responder.
  addFormFromTemplate: async (folderId, name, widgets, rules, emailTemplate) => {
    // Para plantillas creadas antes de los multi-templates seguimos
    // recibiendo UN solo `emailTemplate`. Lo pasamos tal cual al endpoint;
    // el mapForm luego lo envuelve en `emailTemplates: [singular]` para
    // la UI nueva.
    const { data, error } = await createFormApi({
      name,
      folderId,
      schema: { widgets, rules: rules ?? [] },
      emailTemplate: emailTemplate as object | undefined,
    });
    if (error) {
      console.error('[FolderStore] addFormFromTemplate:', error);
      alert(`Error al crear formulario desde plantilla: ${error}`);
      return null;
    }
    if (!data) return null;
    const form = mapForm(data);
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === folderId ? { ...f, forms: [...f.forms, form] } : f,
      ),
    }));
    return form.id;
  },

  deleteForm: async (folderId, formId) => {
    await deleteFormApi(formId);
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === folderId
          ? { ...f, forms: f.forms.filter((fm) => fm.id !== formId) }
          : f
      ),
    }));
  },

  renameForm: async (folderId, formId, name) => {
    const { data } = await updateFormApi(formId, { name });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                forms: f.forms.map((fm) =>
                  fm.id === formId
                    ? { ...fm, name, updatedAt: new Date().toLocaleDateString("es-CO") }
                    : fm
                ),
              }
            : f
        ),
      }));
    }
  },

  duplicateForm: async (folderId, formId) => {
    const folder = get().folders.find((f) => f.id === folderId);
    const form = folder?.forms.find((fm) => fm.id === formId);
    if (!form) return;

    const { data } = await createFormApi({
      name: `${form.name} (copia)`,
      folderId,
      schema: { widgets: form.widgets ?? [], rules: form.rules ?? [] },
      emailTemplate: form.emailTemplate as object | undefined,
      emailTemplates: form.emailTemplates as unknown as object[] | undefined,
    });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? { ...f, forms: [...f.forms, mapForm(data)] }
            : f
        ),
      }));
    }
  },

  saveFormWidgets: async (folderId, formId, widgets) => {
    // Preservar rules ya guardadas en el schema para no perderlas al guardar
    // solo widgets desde el builder.
    const currentForm = get()
      .folders.find((f) => f.id === folderId)
      ?.forms.find((fm) => fm.id === formId);
    const rules = currentForm?.rules ?? [];
    const { data } = await updateFormApi(formId, { schema: { widgets, rules } });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                forms: f.forms.map((fm) =>
                  fm.id === formId
                    ? { ...fm, widgets, updatedAt: new Date().toLocaleDateString("es-CO") }
                    : fm
                ),
              }
            : f
        ),
      }));
    }
  },

  saveFormRules: async (folderId, formId, rules) => {
    // Preservar widgets ya guardados para no perderlos al guardar solo rules.
    const currentForm = get()
      .folders.find((f) => f.id === folderId)
      ?.forms.find((fm) => fm.id === formId);
    const widgets = currentForm?.widgets ?? [];
    const { data } = await updateFormApi(formId, { schema: { widgets, rules } });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                forms: f.forms.map((fm) =>
                  fm.id === formId
                    ? { ...fm, rules, updatedAt: new Date().toLocaleDateString("es-CO") }
                    : fm
                ),
              }
            : f
        ),
      }));
    }
  },

  setFormShareFlags: (
    folderId,
    formId,
    isPublic,
    sendConfirmationEmail,
    requiresEmailVerification,
  ) => {
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === folderId
          ? {
              ...f,
              forms: f.forms.map((fm) =>
                fm.id === formId
                  ? {
                      ...fm,
                      isPublic,
                      sendConfirmationEmail,
                      requiresEmailVerification,
                    }
                  : fm,
              ),
            }
          : f,
      ),
    }));
  },

  updateFormEmailTemplate: async (folderId, formId, emailTemplate) => {
    const { data } = await updateFormApi(formId, { emailTemplate: emailTemplate as object });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                forms: f.forms.map((fm) =>
                  fm.id === formId ? { ...fm, emailTemplate } : fm
                ),
              }
            : f
        ),
      }));
    }
  },

  updateFormEmailTemplates: async (folderId, formId, emailTemplates) => {
    // Elegimos el "representante" singular que escribimos al campo legacy
    // `emailTemplate`: la primera habilitada, o la primera a secas. Así los
    // flujos viejos (snapshot de tareas, lecturas en controllers viejos)
    // siguen viendo UNA configuración consistente mientras el array nuevo
    // es la fuente de verdad para los flujos nuevos.
    const representative =
      emailTemplates.find((t) => t.enabled) ?? emailTemplates[0] ?? null;
    const { data } = await updateFormApi(formId, {
      emailTemplate: (representative ?? {}) as object,
      emailTemplates: emailTemplates as unknown as object[],
    });
    if (data) {
      set((state) => ({
        folders: state.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                forms: f.forms.map((fm) =>
                  fm.id === formId
                    ? {
                        ...fm,
                        emailTemplate: representative ?? undefined,
                        emailTemplates,
                      }
                    : fm,
                ),
              }
            : f,
        ),
      }));
    }
  },

  // Operaciones de versionado locales (TODO: persistir en backend).
  publishForm: (folderId, formId, publishedBy, note) => {
    set((state) => ({
      folders: state.folders.map((f) => {
        if (f.id !== folderId) return f;
        return {
          ...f,
          forms: f.forms.map((fm) => {
            if (fm.id !== formId) return fm;
            const versions = fm.versions ?? [];
            const nextNumber = (fm.currentVersion ?? 0) + 1;
            const newVersion = {
              versionNumber: nextNumber,
              publishedAt: new Date().toLocaleString("es-CO"),
              publishedBy,
              widgets: fm.widgets ?? [],
              emailTemplate: fm.emailTemplate,
              emailTemplates: fm.emailTemplates,
              note,
            };
            return {
              ...fm,
              status: "published" as const,
              publishedWidgets: fm.widgets ?? [],
              publishedEmailTemplate: fm.emailTemplate,
              publishedEmailTemplates: fm.emailTemplates,
              versions: [...versions, newVersion],
              currentVersion: nextNumber,
            };
          }),
        };
      }),
    }));
  },

  revertToVersion: (folderId, formId, versionNumber) => {
    set((state) => ({
      folders: state.folders.map((f) => {
        if (f.id !== folderId) return f;
        return {
          ...f,
          forms: f.forms.map((fm) => {
            if (fm.id !== formId) return fm;
            const version = fm.versions?.find((v) => v.versionNumber === versionNumber);
            if (!version) return fm;
            return {
              ...fm,
              widgets: version.widgets,
              emailTemplate: version.emailTemplate,
              emailTemplates: version.emailTemplates,
              publishedWidgets: version.widgets,
              publishedEmailTemplate: version.emailTemplate,
              publishedEmailTemplates: version.emailTemplates,
              currentVersion: versionNumber,
            };
          }),
        };
      }),
    }));
  },
}));
