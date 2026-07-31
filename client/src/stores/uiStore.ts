import { create } from 'zustand';

interface UIState {
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  darkMode: boolean;
  toggleSidebar: () => void;
  toggleSidebarCollapse: () => void;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
}

const getInitialDarkMode = (): boolean => {
  const stored = localStorage.getItem('darkMode');
  if (stored !== null) return stored === 'true';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: false,
  sidebarCollapsed: localStorage.getItem('sidebarCollapsed') === 'true',
  darkMode: getInitialDarkMode(),

  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  toggleSidebarCollapse: () =>
    set((state) => {
      const newVal = !state.sidebarCollapsed;
      localStorage.setItem('sidebarCollapsed', String(newVal));
      return { sidebarCollapsed: newVal };
    }),

  toggleDarkMode: () =>
    set((state) => {
      const newVal = !state.darkMode;
      localStorage.setItem('darkMode', String(newVal));
      if (newVal) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return { darkMode: newVal };
    }),

  setSidebarOpen: (open: boolean) => set({ sidebarOpen: open }),
}));
