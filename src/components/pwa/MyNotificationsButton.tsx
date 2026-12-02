import { useState } from "react";
import MyNotificationsModal from "./MyNotificationsModal";
import Icon from "../common/Icon";

type MyNotificationsButtonProps = {
  /** Override del estilo para encajar en cada layout (igual que MyTwoFactorButton). */
  className?: string;
};

const DEFAULT_CLASS =
  "mb-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-slate-200 bg-transparent px-3.5 py-2 text-xs font-semibold text-slate-600 transition-all duration-150 hover:border-[#00c2a8] hover:bg-emerald-50 hover:text-[#0f766e]";

export default function MyNotificationsButton({ className }: MyNotificationsButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? DEFAULT_CLASS}>
        <Icon name="bell" size={14} />
        Notificaciones
      </button>
      {open && <MyNotificationsModal onClose={() => setOpen(false)} />}
    </>
  );
}
