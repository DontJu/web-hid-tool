import { create } from "zustand";
import { copyView, type OperationRecord } from "@/hid/sendReports";
import { deviceInfo, type DeviceInfo } from "@/hid/capture";

interface Stamp {
  sequence: number;
  time: number;
}

export type InputReport = Stamp & {
  operation: "input";
  status: "received";
  reportId: number;
  bytes: Uint8Array;
};

export type TrafficEntry =
  InputReport | (Stamp & OperationRecord & { name?: string; step?: number; requestSequence: number });

interface ReportLog {
  source: DeviceInfo | null;
  begin: (device: HIDDevice) => void;
  reports: InputReport[];
  traffic: TrafficEntry[];
  sequence: number;
  append: (event: HIDInputReportEvent) => void;
  record: (entry: OperationRecord, requestSequence: number, name?: string, step?: number) => void;
  clear: () => void;
}

export const useShowData = create<ReportLog>((set) => ({
  source: null,
  begin: (device) => set({ source: deviceInfo(device), reports: [], traffic: [] }),
  reports: [],
  traffic: [],
  sequence: 0,
  append: ({ reportId, data }) => {
    const bytes = copyView(data);
    set(({ reports, traffic, sequence }) => {
      const entry: InputReport = {
        sequence: sequence + 1,
        time: Date.now(),
        operation: "input",
        status: "received",
        reportId,
        bytes,
      };
      return {
        sequence: entry.sequence,
        reports: [...reports.slice(-999), entry],
        traffic: [...traffic.slice(-1999), entry],
      };
    });
  },
  record: (entry, requestSequence, name, step) =>
    set(({ traffic, sequence }) => ({
      sequence: sequence + 1,
      traffic: [
        ...traffic.slice(-1999),
        { ...entry, name, step, requestSequence, time: Date.now(), sequence: sequence + 1 },
      ],
    })),
  clear: () => set({ reports: [], traffic: [] }),
}));
