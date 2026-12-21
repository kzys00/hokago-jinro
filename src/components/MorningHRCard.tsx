import React from 'react';
import { ShieldCheck, Sun, AlertCircle } from 'lucide-react';

interface Props {
  dayNumber: number;
  summary: string;
  highlight: 'victim' | 'saved' | 'none';
  onDismiss: () => void;
}

export const MorningHRCard: React.FC<Props> = ({
  dayNumber,
  summary,
  highlight,
  onDismiss,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18141c]/82 px-4 cursor-pointer"
      onClick={onDismiss}
      role="dialog"
      aria-label="朝のホームルーム"
    >
      <div className="w-full max-w-md rounded-md bg-chalkboard border-[10px] border-[#73573e] p-7 text-center text-[#f1efea] shadow-2xl font-chalk anim-pop">
        <div className="flex items-center justify-center gap-2 text-[#f5ce52] text-xs tracking-widest mb-3">
          <Sun className="h-4 w-4" />
          <span>{dayNumber}日目 · 朝のホームルーム</span>
        </div>

        <div className="flex justify-center mb-4">
          {highlight === 'saved' ? (
            <ShieldCheck className="h-12 w-12 text-[#80c7a9]" />
          ) : highlight === 'victim' ? (
            <AlertCircle className="h-12 w-12 text-[#f2958b]" />
          ) : (
            <Sun className="h-12 w-12 text-[#f5ce52]" />
          )}
        </div>

        <h2 className="text-xl font-bold mb-2">
          {highlight === 'saved'
            ? '平和な朝でした！'
            : highlight === 'victim'
            ? '昨夜の報告'
            : '朝の連絡事項'}
        </h2>

        <p className="text-sm text-[#f1efea]/92 leading-relaxed mb-5">
          {summary}
        </p>

        <div className="text-[11px] text-[#f1efea]/55">
          まもなく学級会が始まります（クリックで進む）
        </div>
      </div>
    </div>
  );
};
