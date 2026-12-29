import type { ComponentType } from "react";
import { AudioWaveform, Radio, ScanText } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AsrPlayground } from "@/features/asr/AsrPlayground";
import { LivePlayground } from "@/features/asr/LivePlayground";
import { OcrPlayground } from "@/features/ocr/OcrPlayground";

export type Theme = "light" | "dark";

export interface ServiceProps {
  theme: Theme;
}

export interface ServiceDef {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  status: "ready" | "coming-soon";
  component: ComponentType<ServiceProps>;
}

export const SERVICES: ServiceDef[] = [
  {
    id: "asr",
    name: "Speech to Text",
    description: "Khmer & English ASR",
    icon: AudioWaveform,
    status: "ready",
    component: AsrPlayground,
  },
  {
    id: "live",
    name: "Real-time ASR",
    description: "Live microphone transcription",
    icon: Radio,
    status: "ready",
    component: LivePlayground,
  },
  {
    id: "ocr",
    name: "OCR",
    description: "Extract text from images",
    icon: ScanText,
    status: "ready",
    component: OcrPlayground,
  },
];

export const DEFAULT_SERVICE_ID = SERVICES[0].id;

export function findService(id: string): ServiceDef {
  return SERVICES.find((service) => service.id === id) ?? SERVICES[0];
}
