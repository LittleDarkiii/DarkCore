// Ist der Mini-Modus gerade offen? (Das Backend meldet Öffnen/Schließen per Ereignis.)
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import { toast } from "./toasts";

interface MiniState {
  open: boolean;
  init: () => Promise<void>;
  toggle: () => Promise<void>;
}

let listening = false;

export const useMini = create<MiniState>((set) => ({
  open: false,
  init: async () => {
    if (!isTauri() || listening) return;
    listening = true;
    await listen<boolean>("mini://open", (e) => set({ open: e.payload }));
    set({ open: await api.miniIsOpen().catch(() => false) });
  },
  toggle: async () => {
    if (!isTauri()) return;
    try {
      set({ open: await api.miniToggle() });
    } catch (e) {
      toast.error(errorText(e));
    }
  },
}));
