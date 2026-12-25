import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  Save,
  Send,
  Trophy,
} from 'lucide-react';
import { predictLapTime } from '../sim/physics';
import type { CarSetup } from '../types/sim';

interface AIStudioViewProps {
  setup: CarSetup;
  backendOnline: boolean;
}

interface AIReply {
  workflow?: string[];
  citations?: {id:string;name:string;page:number;excerpt:string}[];
  direct_answer: string;
  supporting_evidence: Record<string, unknown>;
  assumptions: string;
  uncertainty: string;
  recommended_next_action: string;
  provider: string;
  provenance: string;
}

interface MLPrediction {
  predicted_lap_sec: number;
  uncertainty_std_sec: number;
  confidence_interval_95: [number, number];
  model_metrics: {
    ridge: { mae: number; rmse: number; r2: number };
    random_forest: { mae: number; rmse: number; r2: number };
  };
  provenance: string;
}

interface ChallengeItem {
  id: string;
  title: string;
  difficulty: string;
  objective: string;
  hint: string;
}

export const AIStudioView: React.FC<AIStudioViewProps> = ({ setup, backendOnline }) => {
  const [question, setQuestion] = useState(
    'How does increasing rear wing angle affect simulated lap time and top speed?'
  );
  const [aiReply, setAiReply] = useState<AIReply | null>(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const [mlPred, setMlPred] = useState<MLPrediction | null>(null);
  const [challenges, setChallenges] = useState<ChallengeItem[]>([
    {
      id: 'monza-low-drag',
      title: 'Monza Low-Drag Trim',
      difficulty: 'Beginner',
      objective:
        'Reach at least 345 km/h top speed while keeping predicted lap time under 82.0s on dry track.',
      hint: 'Lower Front & Rear Wing angles below 15° and fit Soft or Medium tyres.',
    },
    {
      id: 'wet-mastery',
      title: 'Monsoon Setup Mastery',
      difficulty: 'Intermediate',
      objective:
        'With Track Wetness at 75%, achieve a predicted lap time under 95.0s without front lockup.',
      hint: 'Switch to Wet tyres, soften suspension (≤ 5), and keep Brake Balance ≤ 58%.',
    },
    {
      id: 'high-downforce-attack',
      title: 'Maximum Downforce Attack',
      difficulty: 'Advanced',
      objective:
        'Generate at least 15,000 N of downforce at 250 km/h while keeping lap time under 79.0s.',
      hint: 'Raise wings above 34° and use Soft tyres on a dry track.',
    },
  ]);
  const [challengeResult, setChallengeResult] = useState<{
    id: string;
    passed: boolean;
    score: number;
    summary: string;
  } | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [registryModels, setRegistryModels] = useState<
    { model_id: string; target?: string; best_model?: string; artifact: string; duration_sec?: number }[]
  >([]);
  const [vehicleDyn, setVehicleDyn] = useState<Record<string, unknown> | null>(null);
  const [lapProfile, setLapProfile] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!backendOnline) return;
    fetch('/api/v1/ml/registry')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.models) setRegistryModels(d.models);
      })
      .catch(() => {});
  }, [backendOnline]);

  const runPhysicsSuite = async () => {
    if (!backendOnline) return;
    try {
      const [vdRes, lpRes] = await Promise.all([
        fetch('/api/v1/simulation/vehicle-dynamics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mass_kg: 798,
            fuel_kg: 45,
            brake_bias_front_pct: setup.brakeBalance,
            track_wetness_pct: setup.trackWetness,
          }),
        }),
        fetch('/api/v1/simulation/lap-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mass_kg: 843 }),
        }),
      ]);
      if (vdRes.ok) setVehicleDyn(await vdRes.json());
      if (lpRes.ok) setLapProfile(await lpRes.json());
    } catch {
      // ignore offline
    }
  };

  const setupPayload = {
    name: `Setup ${setup.tireCompound.toUpperCase()} (${setup.frontWing}°/${setup.rearWing}°)`,
    circuit_id: 'monza',
    front_wing: setup.frontWing,
    rear_wing: setup.rearWing,
    suspension_stiffness: setup.suspensionStiffness,
    brake_balance: setup.brakeBalance,
    tire_pressure: setup.tirePressure,
    tire_compound: setup.tireCompound,
    track_wetness: setup.trackWetness,
  };

  useEffect(() => {
    if (!backendOnline) return;
    fetch('/api/v1/ml/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setupPayload),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setMlPred(data);
      })
      .catch(() => {});

    fetch('/api/v1/challenges')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.challenges) setChallenges(data.challenges);
      })
      .catch(() => {});
  }, [backendOnline, setup]);

  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoadingAI(true);
    try {
      if (backendOnline) {
        const res = await fetch('/api/v1/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, setup }),
        });
        if (res.ok) {
          setAiReply(await res.json());
          setLoadingAI(false);
          return;
        }
      }
      // Client-side grounded fallback when backend is offline
      const perf = predictLapTime(setup);
      setAiReply({
        direct_answer: `Current setup predicts ${perf.lapTimeSec.toFixed(
          3
        )}s (Vmax ${Math.round(perf.topSpeedKmh)} km/h, Downforce ${Math.round(
          perf.downforceAt250N
        )} N at 250 km/h).`,
        supporting_evidence: {
          simulated_lap_sec: Number(perf.lapTimeSec.toFixed(3)),
          top_speed_kmh: Math.round(perf.topSpeedKmh),
          aero_balance_pct: Number(perf.aeroBalancePct.toFixed(1)),
        },
        assumptions: 'Client-side deterministic physics fallback (FastAPI backend offline).',
        uncertainty: 'N/A (deterministic physics)',
        recommended_next_action: 'Start the FastAPI backend for ML predictions and persistent workspace saves.',
        provider: 'client-fallback',
        provenance: 'AI Interpretation',
      });
    } finally {
      setLoadingAI(false);
    }
  };

  const handleEvaluateChallenge = async (challengeId: string) => {
    if (backendOnline) {
      const res = await fetch('/api/v1/challenges/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge_id: challengeId, setup: setupPayload }),
      });
      if (res.ok) {
        const data = await res.json();
        setChallengeResult({ id: challengeId, ...data });
        return;
      }
    }
    const perf = predictLapTime(setup);
    const passed =
      challengeId === 'monza-low-drag'
        ? perf.topSpeedKmh >= 345 && perf.lapTimeSec < 82
        : challengeId === 'wet-mastery'
          ? setup.trackWetness >= 75 && perf.lapTimeSec < 95 && setup.brakeBalance <= 59
          : perf.downforceAt250N >= 15000 && perf.lapTimeSec < 79;
    setChallengeResult({
      id: challengeId,
      passed,
      score: passed ? 100 : 45,
      summary: `Lap ${perf.lapTimeSec.toFixed(3)}s, Vmax ${Math.round(perf.topSpeedKmh)} km/h`,
    });
  };

  const handleSaveSetup = async () => {
    if (!backendOnline) {
      setSaveStatus('Backend offline — start FastAPI to persist to DB');
      return;
    }
    const res = await fetch('/api/v1/workspace/setups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setupPayload),
    });
    if (res.ok) {
      const d = await res.json();
      setSaveStatus(`Saved "${d.name}" (#${d.id})`);
    }
  };

  const handleExportReport = (format: 'json' | 'csv') => {
    const perf = predictLapTime(setup);
    const content =
      format === 'json'
        ? JSON.stringify(
            {
              platform: 'DeltaZero',
              provenance: 'Simulated Data + ML Prediction · synthetic training',
              setup,
              simulation: perf,
              mlPrediction: mlPred,
              generatedAt: new Date().toISOString(),
            },
            null,
            2
          )
        : `metric,value,unit,provenance\nlap_time,${perf.lapTimeSec.toFixed(
            3
          )},s,Simulated Data\ntop_speed,${Math.round(
            perf.topSpeedKmh
          )},km/h,Simulated Data\ndownforce_250,${Math.round(
            perf.downforceAt250N
          )},N,Simulated Data\ndrag_250,${Math.round(perf.dragAt250N)},N,Simulated Data\n`;

    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deltazero-report.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-[#0c0e13] border border-zinc-800/90 rounded-xl p-3.5 overflow-y-auto space-y-3">
      {/* Top Action Bar: Workspace Save & Reports Export */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#15191F] border border-zinc-800 rounded-xl px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#00D9FF]" />
          <span className="text-xs font-bold uppercase tracking-wider text-white">
            AI Race Engineer • ML Predictor • Challenges & Reports
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={handleSaveSetup}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#00D9FF]" />
            Save Setup
          </button>
          <button
            onClick={() => handleExportReport('json')}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Export JSON
          </button>
          <button
            onClick={() => handleExportReport('csv')}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            Export CSV
          </button>
        </div>
      </div>

      {saveStatus && (
        <div className="text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/50 rounded-lg px-3 py-1.5">
          {saveStatus}
        </div>
      )}

      {/* Middle Row: AI Race Engineer + ML Predictive Intelligence */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-3">
        {/* AI Race Engineer */}
        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3.5 flex flex-col space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">AI Race Engineer</span>
            <span className="px-2 py-0.5 rounded bg-[#00D9FF]/15 text-[#00D9FF] text-[10px] font-semibold">
              AI Interpretation
            </span>
          </div>

          <form onSubmit={handleAskAI} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about wing drag, strategy, or setup trade-offs..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-[#00D9FF]"
            />
            <button
              type="submit"
              disabled={loadingAI}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF3030] hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {loadingAI ? 'Analyzing...' : 'Ask'}
            </button>
          </form>

          {aiReply && (
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-lg p-3 space-y-1.5 text-xs">
              <p className="text-zinc-100 leading-relaxed font-medium">
                {aiReply.workflow?.join(' → ')}<br/>
                {aiReply.direct_answer}
                {aiReply.citations?.map(r=><span className="block mt-2" key={r.id}>{r.name} · p. {r.page} — {r.excerpt}</span>)}
              </p>
              <div className="text-[11px] text-zinc-400">
                <strong className="text-zinc-300">Next Action:</strong>{' '}
                {aiReply.recommended_next_action}
              </div>
              <div className="flex flex-wrap justify-between gap-2 pt-1 border-t border-zinc-800 text-[10px] text-zinc-500">
                <span>Provider: {aiReply.provider}</span>
                <span>{aiReply.uncertainty}</span>
              </div>
            </div>
          )}
        </div>

        {/* ML Predictive Intelligence */}
        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#00D9FF]" />
              ML Lap Time Predictor
            </span>
            <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-700/50 text-purple-300 text-[10px] font-semibold">
              ML Prediction · synthetic training
            </span>
          </div>

          {mlPred ? (
            <div className="space-y-2">
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-2.5 flex items-baseline justify-between">
                <span className="text-[11px] text-zinc-400">Random Forest Pred</span>
                <span className="font-mono-tech text-lg font-bold text-white">
                  {mlPred.predicted_lap_sec.toFixed(3)}s{' '}
                  <span className="text-xs text-[#00D9FF]">
                    ±{mlPred.uncertainty_std_sec}s
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-zinc-950/70 border border-zinc-800 rounded-lg p-2">
                  <span className="text-zinc-400 block">Random Forest</span>
                  <span className="font-mono-tech text-emerald-400 font-semibold">
                    R² {mlPred.model_metrics.random_forest.r2} • MAE{' '}
                    {mlPred.model_metrics.random_forest.mae}s
                  </span>
                </div>
                <div className="bg-zinc-950/70 border border-zinc-800 rounded-lg p-2">
                  <span className="text-zinc-400 block">Ridge Baseline</span>
                  <span className="font-mono-tech text-zinc-200 font-semibold">
                    R² {mlPred.model_metrics.ridge.r2} • MAE{' '}
                    {mlPred.model_metrics.ridge.mae}s
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-zinc-400 bg-zinc-950/70 border border-zinc-800 rounded-lg p-3">
              Start the FastAPI backend (`uvicorn app.main:app`) to view live Scikit-learn Random Forest vs. Ridge predictions, R²/MAE metrics, and uncalibrated tree spread.
            </div>
          )}
        </div>
      </div>

      {/* ML Model Registry & Physics Simulation Adapters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Trained ML Model Registry ({registryModels.length})</span>
            <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-[10px] font-semibold">
              Historical F1 Data
            </span>
          </div>
          {registryModels.length > 0 ? (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {registryModels.map((m) => (
                <div key={m.model_id} className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-2 text-[11px] flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-tech font-semibold text-white">{m.model_id}</span>
                    {m.best_model && <span className="ml-2 text-cyan-300">({m.best_model})</span>}
                    <div className="text-[10px] text-zinc-400">{m.target || 'Driver Performance Aggregation'}</div>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono-tech shrink-0">{m.artifact}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">Connect backend to view registered ML artifacts.</p>
          )}
        </div>

        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Vehicle Dynamics &amp; QSS Lap Solver</span>
            <button
              onClick={runPhysicsSuite}
              disabled={!backendOnline}
              className="px-2.5 py-1 rounded bg-[#FF3030] hover:bg-red-500 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
            >
              Run Physics Adapters
            </button>
          </div>
          {vehicleDyn || lapProfile ? (
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {vehicleDyn && (
                <div className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-2 space-y-1">
                  <div className="text-cyan-300 font-semibold">Chrono Adapter ({String(vehicleDyn.engine)})</div>
                  <div className="text-zinc-300 font-mono-tech">
                    0–100: {String((vehicleDyn.metrics as Record<string, unknown>)?.accel_0_100_kmh_s)}s • 0–200: {String((vehicleDyn.metrics as Record<string, unknown>)?.accel_0_200_kmh_s)}s
                  </div>
                  <div className="text-zinc-400 font-mono-tech">
                    300→80 Brake: {String((vehicleDyn.metrics as Record<string, unknown>)?.brake_300_80_dist_m)}m ({String((vehicleDyn.metrics as Record<string, unknown>)?.peak_braking_g)}g)
                  </div>
                </div>
              )}
              {lapProfile && (
                <div className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-2 space-y-1">
                  <div className="text-emerald-300 font-semibold">Fastest-Lap Adapter ({String(lapProfile.engine)})</div>
                  <div className="text-zinc-300 font-mono-tech">
                    Lap: {String(lapProfile.lap_time_sec)}s • Vmax: {String(lapProfile.max_speed_kmh)} km/h
                  </div>
                  <div className="text-zinc-400 font-mono-tech">
                    Track: {String(lapProfile.track_length_m)}m • Vmin: {String(lapProfile.min_speed_kmh)} km/h
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Click &ldquo;Run Physics Adapters&rdquo; to execute the Project Chrono 4-DOF vehicle dynamics solver and Fastest-Lap QSS speed-profile solver.
            </p>
          )}
        </div>
      </div>

      {/* Engineering Challenges */}
      <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            Engineering Challenges (Test Current Car Setup)
          </span>
          {challengeResult && (
            <span
              className={`flex items-center gap-1 text-xs font-semibold ${
                challengeResult.passed ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {challengeResult.passed ? 'PASSED' : 'TRY AGAIN'} ({challengeResult.score}/100) —{' '}
              {challengeResult.summary}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {challenges.map((ch) => (
            <div
              key={ch.id}
              className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-3 flex flex-col justify-between space-y-2"
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-white">{ch.title}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400">
                    {ch.difficulty}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-snug">{ch.objective}</p>
                <p className="text-[10px] text-zinc-500 mt-1">Hint: {ch.hint}</p>
              </div>
              <button
                onClick={() => handleEvaluateChallenge(ch.id)}
                className="w-full py-1.5 rounded-lg bg-zinc-900 hover:bg-[#FF3030] border border-zinc-700 hover:border-[#FF3030] text-xs font-semibold text-zinc-100 transition-colors cursor-pointer"
              >
                Evaluate Setup
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
