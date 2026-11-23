// Project-Manager-Speicher: Projektübersicht (für Seite, Widget und Spielprofil).
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { ProjectSummary } from "../types";
import { toast } from "./toasts";

interface ProjectsState {
  loaded: boolean;
  projects: ProjectSummary[];
  load: () => Promise<void>;
}

export const useProjects = create<ProjectsState>((set) => ({
  loaded: false,
  projects: [],
  load: async () => {
    if (!isTauri()) return set({ loaded: true });
    try {
      set({ projects: await api.projectsList(), loaded: true });
    } catch (e) {
      set({ loaded: true });
      toast.error(errorText(e));
    }
  },
}));
