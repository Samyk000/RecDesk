import { create } from "zustand";
import { persist } from "zustand/middleware";
import { US_TIME_ZONES } from "../lib/constants";

const DEFAULT_ZONES = US_TIME_ZONES.map((z) => z.zone);

interface ProfileState {
  timeZones: string[];
  setTimeZones: (zones: string[]) => void;
}

function clampZones(zones: string[]): string[] {
  const unique = [...new Set(zones)];
  return unique.length > 0 ? unique : DEFAULT_ZONES;
}

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      timeZones: DEFAULT_ZONES,
      setTimeZones: (zones) => set({ timeZones: clampZones(zones) }),
    }),
    {
      name: "rw-profile",
      onRehydrateStorage: () => (state) => {
        if (state && (!state.timeZones || state.timeZones.length === 0)) {
          state.timeZones = DEFAULT_ZONES;
        }
      },
    },
  ),
);