import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TelemetryPoint } from '../types/sim';

interface TelemetryChartsProps {
  history: TelemetryPoint[];
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({ history }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 h-full">
      {/* 1. Speed */}
      <div className="bg-[#121419] border border-zinc-800/90 rounded-xl p-2.5 flex flex-col min-h-[135px]">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Speed (km/h)
          </span>
          <span className="text-[10px] font-mono-tech text-zinc-500">10Hz live</span>
        </div>
        <div className="flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="speedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
              <XAxis dataKey="t" hide />
              <YAxis domain={[50, 360]} tick={{ fontSize: 10, fill: '#71717a' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '11px',
                }}
              />
              <Area
                type="monotone"
                dataKey="speed"
                stroke="#ef4444"
                strokeWidth={2}
                fill="url(#speedGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Throttle & Brake */}
      <div className="bg-[#121419] border border-zinc-800/90 rounded-xl p-2.5 flex flex-col min-h-[135px]">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Throttle & Brake (%)
          </span>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="text-emerald-400">● Thr</span>
            <span className="text-red-400">● Brk</span>
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
              <XAxis dataKey="t" hide />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#71717a' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '11px',
                }}
              />
              <Line
                type="monotone"
                dataKey="throttle"
                stroke="#22c55e"
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="brake"
                stroke="#ef4444"
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Tire Temperatures */}
      <div className="bg-[#121419] border border-zinc-800/90 rounded-xl p-2.5 flex flex-col min-h-[135px]">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Tire Temps (°C)
          </span>
          <div className="flex items-center gap-2 text-[10px]">
            <span className="text-amber-400">● Front</span>
            <span className="text-sky-400">● Rear</span>
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
              <XAxis dataKey="t" hide />
              <YAxis domain={[40, 130]} tick={{ fontSize: 10, fill: '#71717a' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '11px',
                }}
              />
              <Line
                type="monotone"
                dataKey="tireTempFL"
                name="Front L"
                stroke="#f59e0b"
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="tireTempRL"
                name="Rear L"
                stroke="#38bdf8"
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
