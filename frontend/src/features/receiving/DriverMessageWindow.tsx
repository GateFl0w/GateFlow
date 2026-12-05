import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CheckCheck, MessageCircle, Truck, X } from 'lucide-react';
import type { DecisionAction } from '../../data/types';

export interface DriverMessage {
  loadId: string;
  crop: string;
  tons: number;
  action: DecisionAction;
  roomName?: string;
  note?: string;
}

// Synthetic driver identity, stable per load so repeat views don't shuffle.
const DRIVER_NAMES = ['Karim B.', 'Yacine M.', 'Sofiane H.', 'Rachid A.', 'Mourad T.', 'Bilal K.'];
const TRUCK_PLATES = ['16-2345-119/16', '31-8842-116/31', '25-1077-119/25', '19-5561-116/19'];

function driverFor(loadId: string): { name: string; plate: string } {
  let hash = 0;
  for (let i = 0; i < loadId.length; i++) hash = (hash * 31 + loadId.charCodeAt(i)) >>> 0;
  return {
    name: DRIVER_NAMES[hash % DRIVER_NAMES.length],
    plate: TRUCK_PLATES[hash % TRUCK_PLATES.length],
  };
}

function buildMessage(m: DriverMessage): string {
  const cropName = m.crop.charAt(0).toUpperCase() + m.crop.slice(1);
  switch (m.action) {
    case 'COLD_ROOM':
      return `Deliver ${m.tons} t of ${cropName} to ${m.roomName ?? 'the assigned cold room'}. Unload at the cold-room gate on arrival.`;
    case 'PROCESS':
      return `Proceed to the processing line — unload ${m.tons} t of ${cropName} on arrival.`;
    case 'DIVERT':
      return `Divert to the processing plant. Keep the load sealed for salvage intake.`;
    case 'DELAY':
      return `Hold at your current location. Wait for dispatch confirmation before departing.`;
  }
}

export const DriverMessageWindow: React.FC<{
  message: DriverMessage | null;
  onClose: () => void;
}> = ({ message, onClose }) => {
  const prefersReduced = useReducedMotion();

  // Auto-dismiss after a few seconds so it stays a "little window", not a blocker.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, 9000);
    return () => clearTimeout(timer);
  }, [message, onClose]);

  return (
    <motion.div
      aria-live="polite"
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }}
      transition={{ duration: prefersReduced ? 0.12 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
      className="fixed z-[55] bottom-24 md:bottom-5 end-4 md:end-5 w-[min(92vw,340px)] bg-surface border border-surface-2 rounded-card overflow-hidden"
      style={{ boxShadow: '0 16px 40px rgba(34, 51, 59, 0.3)' }}
      role="status"
      dir="ltr"
    >
      {/* Header: driver identity */}
      <div className="flex items-center justify-between gap-2 bg-ink text-paper px-3 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-full bg-paper/15 inline-flex items-center justify-center shrink-0">
            <Truck className="w-4.5 h-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold leading-tight truncate">
              {message ? driverFor(message.loadId).name : ''}
            </div>
            <div className="text-[11px] text-paper/70 leading-tight tabular-nums truncate">
              Truck {message ? driverFor(message.loadId).plate : ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close driver message"
          onClick={onClose}
          className="w-8 h-8 inline-flex items-center justify-center rounded text-paper/80 hover:text-paper hover:bg-paper/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body: the message that was sent */}
      {message ? (
        <div className="p-3 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-muted uppercase tracking-wide">
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            Message sent to driver
          </div>
          <div className="relative bg-ink text-paper rounded-btn rounded-tr-sm px-3 py-2.5 text-[13.5px] leading-[19px]">
            {buildMessage(message)}
            {message.note ? (
              <span className="block mt-1.5 pt-1.5 border-t border-paper/20 text-[12.5px] text-paper/85">
                Note: {message.note}
              </span>
            ) : null}
            <span className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-paper/60">
              {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              <CheckCheck className="w-3.5 h-3.5 text-medium" aria-hidden="true" />
            </span>
          </div>
          <div className="text-[11.5px] text-muted">
            Load {message.loadId} · decision forwarded automatically (simulated)
          </div>
        </div>
      ) : null}
    </motion.div>
  );
};
