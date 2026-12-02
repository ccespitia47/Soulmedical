import { useEffect, useMemo } from "react";
import { useProjectStore } from "../store/useProjectStore";
import { useFolderStore } from "../store/useFolderStore";
import { useAuthStore } from "../store/useAuthStore";
import { useUrlParam } from "../hooks/useUrlParam";
import { useUrlSync } from "../hooks/useUrlSync";
import type { FormItem } from "../types/folder.types";
import type { WidgetInstance } from "../types/widget.types";
import RecordsTable from "../components/reports/RecordsTable";
import ExcelReportPanel from "../components/reports/ExcelReportPanel";
import TaskDownloadsPanel from "../components/reports/TaskDownloadsPanel";
// Reusamos RecordsTable en la vista de Excel para que Sara pueda buscar,
// filtrar y eliminar registros desde ambas pestañas sin duplicar UI ni
// lógica. El delete/refresh vive dentro del propio RecordsTable.
import Icon from "../components/common/Icon";
import SelectMenu, { type SelectOption } from "../components/common/SelectMenu";

type Tab = "excel" | "records" | "downloads-per-task";
const REPORT_TABS: readonly Tab[] = ["excel", "records", "downloads-per-task"];

export default function ReportsPage() {
  const { projects, selectedProjectId, selectProject, loadProjects } =
    useProjectStore();
  const { folders, loadFolders, loadFormDetails } = useFolderStore();
  const currentUser = useAuthStore((s) => s.currentUser);

  // Pestaña, carpeta y formulario viven en la URL: recargar conserva la vista.
  const [tab, setTab] = useUrlParam<Tab>("rtab", "excel", REPORT_TABS);
  const [selectedFolderId, setSelectedFolderId] = useUrlParam<string>("rfolder", "");
  const [selectedFormId, setSelectedFormId] = useUrlParam<string>("rform", "");
  useUrlSync("project", selectedProjectId, selectProject);

  useEffect(() => {
    loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (selectedProjectId) loadFolders(selectedProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  const projectFolders = useMemo(
    () => folders.filter((f) => f.projectId === selectedProjectId),
    [folders, selectedProjectId],
  );
  const selectedFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) ?? null,
    [folders, selectedFolderId],
  );
  const selectedForm: FormItem | null = useMemo(
    () => selectedFolder?.forms.find((f) => f.id === selectedFormId) ?? null,
    [selectedFolder, selectedFormId],
  );

  // loadFolders trae los forms en "modo resumen" (sin widgets); sin hidratar
  // el detalle, selectedForm.widgets = [] → fields = [] → selectedFieldIds
  // vacío → el botón "Solicitar reporte" queda deshabilitado y Excel por
  // tarea exporta sin columnas. Al elegir un form, pedimos su detalle
  // completo si todavía no tiene widgets cargados. Idempotente.
  useEffect(() => {
    if (!selectedFolderId || !selectedFormId || !selectedForm) return;
    if (!selectedForm.widgets || selectedForm.widgets.length === 0) {
      void loadFormDetails(selectedFolderId, selectedFormId);
    }
  }, [selectedFolderId, selectedFormId, selectedForm, loadFormDetails]);

  // Memo estable de widgets: sin esto el `?? []` en el JSX crea un array
  // nuevo cada render, disparando useMemo/useEffect en los hijos
  // (ExcelFieldSelector, TaskDownloadsPanel) y re-render en cascada.
  const selectedFormWidgets = useMemo<WidgetInstance[]>(
    () => (selectedForm?.widgets ?? []) as WidgetInstance[],
    [selectedForm],
  );

  const handleProjectChange = (id: string) => {
    selectProject(id);
    setSelectedFolderId("");
    setSelectedFormId("");
  };
  const handleFolderChange = (id: string) => {
    setSelectedFolderId(id);
    setSelectedFormId("");
  };

  const projectOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "— Seleccionar proyecto —" },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects],
  );
  const folderOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "— Seleccionar carpeta —" },
      ...projectFolders.map((f) => ({ value: f.id, label: f.name })),
    ],
    [projectFolders],
  );
  const formOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "— Seleccionar formulario —" },
      ...(selectedFolder?.forms ?? []).map((f) => ({ value: f.id, label: f.name })),
    ],
    [selectedFolder],
  );

  const TABS = [
    { id: "excel" as Tab, icon: "table", label: "Excel por correo" },
    { id: "records" as Tab, icon: "fileText", label: "Registros y PDFs" },
    { id: "downloads-per-task" as Tab, icon: "download", label: "Descargas por tarea" },
  ];

  return (
    <div className="flex h-screen flex-col bg-[#f0f4f8]">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-6 sm:py-8">
          {/* Cabecera */}
          <div className="animate-fade-up mb-5 flex items-center gap-3 sm:gap-3.5">
            <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#00c2a8_0%,#0891b2_100%)] text-white shadow-[0_8px_20px_-6px_rgba(0,194,168,0.55)] sm:h-12 sm:w-12">
              <Icon name="chart" size={24} />
            </div>
            <div className="min-w-0">
              <h1 className="m-0 text-[20px] font-extrabold tracking-tight text-slate-900 sm:text-[24px]">
                Reportes
              </h1>
              <p className="mt-0.5 text-[12.5px] text-gray-500 sm:text-[13px]">
                Exporta registros a Excel y descarga los PDFs de tus formularios.
              </p>
            </div>
          </div>

          {/* Pestañas */}
          <div className="animate-fade-up mb-4 flex gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-white p-1 shadow-[0_6px_20px_-16px_rgba(15,40,80,0.3)] [animation-delay:60ms]">
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className="flex flex-shrink-0 cursor-pointer items-center gap-2 rounded-lg border-none px-4 py-2.5 text-[13px] font-semibold transition-all"
                  style={{
                    background: active
                      ? "linear-gradient(135deg, rgba(0,194,168,0.16) 0%, rgba(8,145,178,0.12) 100%)"
                      : "transparent",
                    color: active ? "#0891b2" : "#64748b",
                    boxShadow: active ? "inset 0 0 0 1px rgba(0,194,168,0.22)" : "none",
                  }}
                >
                  <Icon name={t.icon} size={16} /> {t.label}
                </button>
              );
            })}
          </div>

          {/* Selectores comunes */}
          <div className="animate-fade-up mb-4 grid gap-3 rounded-[20px] border border-slate-200/80 bg-white/80 p-4 shadow-[0_10px_30px_-18px_rgba(15,40,80,0.25)] backdrop-blur-sm sm:grid-cols-3 [animation-delay:120ms]">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                <Icon name="building" size={12} className="text-[#00c2a8]" /> Proyecto
              </label>
              <SelectMenu
                value={selectedProjectId ?? ""}
                onChange={handleProjectChange}
                options={projectOptions}
                leftIcon="building"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                <Icon name="folder" size={12} className="text-[#00c2a8]" /> Carpeta
              </label>
              <SelectMenu
                value={selectedFolderId}
                onChange={handleFolderChange}
                options={folderOptions}
                leftIcon="folder"
                disabled={!selectedProjectId}
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                <Icon name="clipboard" size={12} className="text-[#00c2a8]" /> Formulario
              </label>
              <SelectMenu
                value={selectedFormId}
                onChange={setSelectedFormId}
                options={formOptions}
                leftIcon="clipboard"
                disabled={!selectedFolderId}
              />
            </div>
          </div>

          {tab === "excel" && (
            <ExcelReportPanel selectedForm={selectedForm} currentUser={currentUser} />
          )}

          {tab === "records" && selectedForm && (
            <RecordsTable formId={selectedForm.id} formName={selectedForm.name} />
          )}
          {tab === "records" && !selectedForm && <SelectPrompt />}

          {tab === "downloads-per-task" && selectedForm && (
            <TaskDownloadsPanel
              formId={selectedForm.id}
              formName={selectedForm.name}
              widgets={selectedFormWidgets}
            />
          )}
          {tab === "downloads-per-task" && !selectedForm && <SelectPrompt />}
        </div>
      </div>
    </div>
  );
}

/** Estado vacío cuando aún no se ha elegido un formulario. */
function SelectPrompt() {
  return (
    <div className="animate-fade-up rounded-[20px] border-2 border-dashed border-slate-200 bg-white/60 px-6 py-16 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <Icon name="fileText" size={26} />
      </div>
      <p className="text-[15px] font-bold text-slate-700">Elige un formulario</p>
      <p className="mt-1 text-[13px] text-gray-400">
        Selecciona proyecto, carpeta y formulario para ver sus registros.
      </p>
    </div>
  );
}
