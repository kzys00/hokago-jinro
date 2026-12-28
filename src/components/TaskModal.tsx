import React, { useEffect, useRef, useState } from 'react';
import { Package, X } from 'lucide-react';
import { TaskDefinition } from '../game/taskRegistry';
import { schoolAudio } from '../game/audio';
import { MapId, PlayerAppearance } from '../game/types';

interface Props {
  task: TaskDefinition;
  mapId: MapId;
  stage: 'main' | 'pickup' | 'deliver';
  isCommon?: boolean;
  playerName?: string;
  playerAppearance?: PlayerAppearance;
  onComplete: (taskId: string, stage: 'main' | 'pickup' | 'deliver') => void;
  onCancel: () => void;
}

export const TaskModal: React.FC<Props> = ({
  task,
  mapId,
  stage,
  isCommon = false,
  playerName,
  playerAppearance,
  onComplete,
  onCancel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [stepCur, setStepCur] = useState(0);
  const [stepTotal, setStepTotal] = useState(1);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const onCancelRef = useRef(onCancel);
  const playerNameRef = useRef(playerName);
  const playerAppearanceRef = useRef(playerAppearance);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);
  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);
  useEffect(() => {
    playerAppearanceRef.current = playerAppearance;
  }, [playerAppearance]);

  // Capture-phase Escape closes ONLY this task modal cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    completedRef.current = false;
    setStepCur(0);
    setStepTotal(1);

    const cleanup = task.mount(
      el,
      {
        taskId: task.id,
        mapId,
        stage,
        difficulty: task.difficulty,
        carryVisual: task.carryVisual,
        label: task.title,
        playerName: playerNameRef.current,
        playerAppearance: playerAppearanceRef.current,
      },
      {
        onStep: (cur, total) => {
          setStepCur(cur);
          setStepTotal(Math.max(1, total));
        },
        onComplete: () => {
          if (completedRef.current) return;
          completedRef.current = true;
          schoolAudio.playTaskSfx(stage === 'pickup' ? 'pickup' : 'complete');
          window.setTimeout(() => onCompleteRef.current(task.id, stage), 240);
        },
        onCancel: () => onCancelRef.current(),
        playSfx: (name, param) => {
          schoolAudio.playTaskSfx(name, param);
        },
      }
    );

    return () => {
      try {
        cleanup?.();
      } catch {
        // Ignore teardown issues on fast unmount
      }
    };
  }, [task, mapId, stage]);

  const stageLabel =
    stage === 'pickup'
      ? '受取（完了後に手持ち運搬開始）'
      : stage === 'deliver'
      ? '配達（手持ちを提出）'
      : '校内作業';

  const progressPct = Math.min(100, Math.round((stepCur / Math.max(1, stepTotal)) * 100));

  return (
    <div
      data-testid="task-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1019]/76 backdrop-blur-sm p-3 sm:p-5 pointer-events-auto"
      onClick={onCancel}
    >
      <div
        data-testid="task-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-lg border-[8px] border-[#73573E] bg-[#283B33] shadow-[0_26px_64px_rgba(0,0,0,0.68)]"
      >
        {/* Header bar styled as classroom cream paper memo strip */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#73573E] bg-[#E6DFD3] px-4 py-2.5 text-[#262E3D]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm sm:text-base font-bold truncate">{task.title}</h2>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  isCommon
                    ? 'bg-[#5B82A6] text-white'
                    : 'bg-[#6BA38D] text-white'
                }`}
              >
                {task.scope === 'common' ? '共通' : `固有 ${task.mapId?.toUpperCase()}`}
              </span>
              {task.isCarry && (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#F5CE52] px-1.5 py-0.5 text-[10px] font-bold text-[#262E3D]">
                  <Package className="h-3 w-3" />
                  運搬
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#5C5144]">
              <span>{stageLabel}</span>
              <span className="font-mono-code font-bold text-[#283B33]">
                {stepCur}/{stepTotal}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="task-modal-close"
            onClick={onCancel}
            aria-label="タスクを閉じる"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#73573E]/40 bg-[#F7F2E7] text-[#262E3D] hover:bg-[#D4655A] hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="h-1.5 w-full bg-[#1C2A24]">
          <div
            className="h-full bg-[#F5CE52] transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Unified Pointer-Events + DPR-Canvas mount container */}
        <div
          ref={containerRef}
          className="relative w-full h-[360px] sm:h-[400px] bg-[#1E2D27] select-none"
          style={{ touchAction: 'none' }}
        />

        {/* Footer hint */}
        <div className="flex items-center justify-between gap-2 bg-[#1E2D27] px-4 py-1.5 text-[10.5px] text-[#E6DFD3]/72 border-t border-[#F1EFEA]/10">
          <span>ドラッグ・タップ操作（Pointer / タッチ対応）</span>
          <span className="font-mono-code text-[#F5CE52]">Esc で中断</span>
        </div>
      </div>
    </div>
  );
};
