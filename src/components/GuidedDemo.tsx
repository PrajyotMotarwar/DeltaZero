import React, { useEffect, useState } from 'react';
import { ChevronRight, Play, Square, X } from 'lucide-react';
import { BASELINE_SETUP, type CarSetup, type ViewMode } from '../types/sim';

export interface DemoStep {
  title: string;
  description: string;
  view: ViewMode;
  durationMs: number;
  applySetup?: (prev: CarSetup) => CarSetup;
}

const DEMO_STEPS: DemoStep[] = [
  {
    title: '1. Garage — Inspect the Valkyrie VX-26',
    description:
      'Welcome to DeltaZero! In the Garage, you can rotate the 3D car and click any component—wings, floor, sidepods, suspension, brakes, or tires—to learn what it does.',
    view: 'garage',
    durationMs: 5500,
    applySetup: () => ({ ...BASELINE_SETUP }),
  },
  {
    title: '2. High-Downforce Setup',
    description:
      'Let’s crank the Front and Rear Wings to 40° and fit Soft tires. Notice the Predicted Lap Time drops, cornering speed rises, and top speed trims due to extra drag.',
    view: 'garage',
    durationMs: 5500,
    applySetup: (prev) => ({
      ...prev,
      frontWing: 38,
      rearWing: 40,
      tireCompound: 'soft',
      trackWetness: 0,
    }),
  },
  {
    title: '3. Circuit — Live Telemetry in Action',
    description:
      'Now we’re lapping Apex Valley International at 2x speed. Watch the car brake into hairpins, accelerate down straights, and update tire temps & fuel live at 10Hz.',
    view: 'circuit',
    durationMs: 6500,
  },
  {
    title: '4. Wind Tunnel — Airflow & Aero Forces',
    description:
      'In the Wind Tunnel, particles are colored by local airspeed. High wing angles generate strong downforce (blue/green arrows) alongside higher drag (red arrow).',
    view: 'wind-tunnel',
    durationMs: 6500,
  },
  {
    title: '5. Low-Drag Monza-Style Trim',
    description:
      'Dropping wings to 8° slashes drag and boosts straight-line speed—watch the drag arrow shrink and aero balance shift.',
    view: 'wind-tunnel',
    durationMs: 5500,
    applySetup: (prev) => ({
      ...prev,
      frontWing: 10,
      rearWing: 8,
    }),
  },
  {
    title: '6. Race Strategy — Pit Stops & Weather',
    description:
      'Finally, compare three race strategies across tire compounds and weather. Use the Optimizer to find the fastest 1-stop and 2-stop plans!',
    view: 'strategy',
    durationMs: 6500,
    applySetup: () => ({ ...BASELINE_SETUP }),
  },
];

interface GuidedDemoProps {
  active: boolean;
  onStop: () => void;
  onSetView: (v: ViewMode) => void;
  onSetSetup: React.Dispatch<React.SetStateAction<CarSetup>>;
  onSetSimSpeed: (s: 1 | 2 | 4) => void;
  onSetPaused: (p: boolean) => void;
}

export const GuidedDemo: React.FC<GuidedDemoProps> = ({
  active,
  onStop,
  onSetView,
  onSetSetup,
  onSetSimSpeed,
  onSetPaused,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!active) {
      setStepIdx(0);
      return;
    }

    const current = DEMO_STEPS[stepIdx];
    onSetView(current.view);
    if (current.view === 'circuit') {
      onSetPaused(false);
      onSetSimSpeed(2);
    }
    if (current.applySetup) {
      onSetSetup(current.applySetup);
    }

    const timer = window.setTimeout(() => {
      if (stepIdx < DEMO_STEPS.length - 1) {
        setStepIdx((i) => i + 1);
      } else {
        onStop();
      }
    }, current.durationMs);

    return () => window.clearTimeout(timer);
  }, [active, stepIdx, onSetView, onSetSetup, onSetSimSpeed, onSetPaused, onStop]);

  if (!active) return null;

  const step = DEMO_STEPS[stepIdx];

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-xl bg-zinc-950/95 backdrop-blur-md border border-red-500/60 rounded-2xl p-4 shadow-2xl shadow-black/80">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600/20 border border-red-500/40 text-red-400 text-[10px] font-bold uppercase tracking-wider">
              <Play className="w-2.5 h-2.5 fill-current" /> Guided Demo ({stepIdx + 1}/
              {DEMO_STEPS.length})
            </span>
          </div>
          <h4 className="text-sm font-bold text-white font-display">{step.title}</h4>
          <p className="text-xs text-zinc-300 leading-relaxed">{step.description}</p>
        </div>

        <button
          onClick={onStop}
          className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          title="Exit Guided Demo"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        {/* Progress dots */}
        <div className="flex items-center gap-1.5">
          {DEMO_STEPS.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setStepIdx(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === stepIdx
                  ? 'w-6 bg-red-500'
                  : idx < stepIdx
                    ? 'w-2.5 bg-red-800'
                    : 'w-2.5 bg-zinc-700'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onStop}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-300 cursor-pointer"
          >
            <Square className="w-3 h-3" /> Stop
          </button>
          <button
            onClick={() =>
              stepIdx < DEMO_STEPS.length - 1 ? setStepIdx((i) => i + 1) : onStop()
            }
            className="flex items-center gap-1 px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
          >
            {stepIdx < DEMO_STEPS.length - 1 ? 'Next' : 'Finish'}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
