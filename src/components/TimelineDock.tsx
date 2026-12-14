import React, { useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  Volume2,
  VolumeX,
  RefreshCw,
} from 'lucide-react';
import {
  HyperframesProject,
  WhisperWordToken,
  getActiveSceneAtTime,
} from '../engine/videoEngine';

interface TimelineDockProps {
  project: HyperframesProject;
  currentTimeSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  isMuted: boolean;
  words: WhisperWordToken[];
  selectedSceneId: string;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSelectScene: (sceneId: string) => void;
  onResyncAllTiming: () => void;
}

export const TimelineDock: React.FC<TimelineDockProps> = ({
  project,
  currentTimeSec,
  totalDurationSec,
  isPlaying,
  isMuted,
  words,
  selectedSceneId,
  onSeek,
  onTogglePlay,
  onToggleMute,
  onSelectScene,
  onResyncAllTiming,
}) => {
  const trackContainerRef = useRef<HTMLDivElement | null>(null);

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? clickX / rect.width : 0;
    onSeek(Number((ratio * totalDurationSec).toFixed(2)));
  };

  const formatTimecode = (sec: number) => {
    const clamped = Math.max(0, sec);
    const mins = Math.floor(clamped / 60);
    const secs = Math.floor(clamped % 60);
    const hundredths = Math.floor((clamped % 1) * 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(
      2,
      '0'
    )}.${String(hundredths).padStart(2, '0')}`;
  };

  const currentFrame = Math.round(currentTimeSec * project.fps);
  const totalFrames = Math.round(totalDurationSec * project.fps);
  const playheadPct =
    totalDurationSec > 0
      ? Math.min(100, Math.max(0, (currentTimeSec / totalDurationSec) * 100))
      : 0;
  const activeSnap = getActiveSceneAtTime(project.scenes, currentTimeSec);

  return (
    <section
      aria-label="Multi-Track Timeline Scrubber"
      className="bg-[#0E131F] border-t border-slate-800 px-6 py-3 select-none"
    >
      {/* Top Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Jump to Start"
            className="p-2 text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Timeline' : 'Play Timeline'}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Play Preview</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              onSeek(Math.max(0, Number((currentTimeSec - 1 / project.fps).toFixed(3))))
            }
            className="px-2.5 py-1.5 text-xs font-mono text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            -1f
          </button>
          <button
            type="button"
            onClick={() =>
              onSeek(
                Math.min(
                  totalDurationSec,
                  Number((currentTimeSec + 1 / project.fps).toFixed(3))
                )
              )
            }
            className="px-2.5 py-1.5 text-xs font-mono text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            +1f
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute Voiceover Monitor' : 'Mute Voiceover Monitor'}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                <span>Voice Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Voice Monitor On</span>
              </>
            )}
          </button>
        </div>

        {/* Center Timecode & Frame Counter */}
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
          <span className="text-slate-100 font-semibold text-sm">
            {formatTimecode(currentTimeSec)}
          </span>
          <span>/</span>
          <span>{formatTimecode(totalDurationSec)}</span>
          <span aria-hidden="true">·</span>
          <span>
            Frame {String(currentFrame).padStart(4, '0')} / {String(totalFrames).padStart(4, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <span>{words.length} Whisper Tokens</span>
        </div>

        {/* Right Quick Resync Action */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResyncAllTiming}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
            <span>Synthesize & Align Timeline</span>
          </button>
        </div>
      </div>

      {/* Multi-Track Scrubber Area */}
      <div className="mt-3 grid grid-cols-[150px_1fr] gap-4 items-center">
        {/* Track Labels */}
        <div className="space-y-2 text-xs font-medium text-slate-400">
          <div className="h-8 flex items-center justify-between pr-2">
            <span className="text-slate-200">01. Hyperframes</span>
            <span className="font-mono text-[11px] text-slate-500">9:16</span>
          </div>
          <div className="h-7 flex items-center justify-between pr-2">
            <span className="text-slate-200">02. Whisper Words</span>
            <span className="font-mono text-[11px] text-slate-500">ASS</span>
          </div>
          <div className="h-7 flex items-center justify-between pr-2">
            <span className="text-slate-200">03. Edge-TTS Audio</span>
            <span className="font-mono text-[11px] text-slate-500">WAV</span>
          </div>
        </div>

        {/* Interactive Tracks Canvas */}
        <div
          ref={trackContainerRef}
          onClick={handleTrackClick}
          className="relative space-y-2 cursor-pointer py-0.5"
        >
          {/* Playhead Vertical Line */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-blue-400 z-20 pointer-events-none"
          >
            <div className="w-2.5 h-2.5 -ml-1 -mt-1 rounded-full bg-blue-400 shadow" />
          </div>

          {/* Track 1: Hyperframes Scene Blocks */}
          <div className="h-8 w-full flex rounded-lg overflow-hidden bg-slate-950 border border-slate-800">
            {project.scenes.map((scene, idx) => {
              const widthPct =
                totalDurationSec > 0 ? (scene.durationSec / totalDurationSec) * 100 : 25;
              const isSelected = scene.id === selectedSceneId;
              const isCurrent = activeSnap?.scene.id === scene.id;

              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectScene(scene.id);
                    // Also seek to scene start
                    const startSec = project.scenes
                      .slice(0, idx)
                      .reduce((acc, s) => acc + s.durationSec, 0);
                    onSeek(Number(startSec.toFixed(2)));
                  }}
                  style={{ width: `${widthPct}%` }}
                  className={`h-full px-2.5 flex items-center justify-between text-xs border-r border-slate-800/90 last:border-r-0 transition-colors overflow-hidden cursor-pointer ${
                    isSelected
                      ? 'bg-blue-950/75 text-white'
                      : isCurrent
                      ? 'bg-slate-900 text-slate-100'
                      : 'bg-slate-950 text-slate-400 hover:bg-slate-900/60'
                  }`}
                >
                  <span className="truncate font-medium">{scene.title}</span>
                  <span className="font-mono text-[11px] text-slate-400 ml-2 shrink-0 tabular-nums">
                    {scene.durationSec.toFixed(1)}s
                  </span>
                </button>
              );
            })}
          </div>

          {/* Track 2: Whisper Word-Level Forced Alignment Tokens */}
          <div className="h-7 w-full relative rounded-lg overflow-hidden bg-slate-950 border border-slate-800/90">
            {words.map((w) => {
              const leftPct =
                totalDurationSec > 0 ? (w.startSec / totalDurationSec) * 100 : 0;
              const widthPct =
                totalDurationSec > 0
                  ? Math.max(0.4, ((w.endSec - w.startSec) / totalDurationSec) * 100)
                  : 1;
              const isSpokenNow =
                currentTimeSec >= w.startSec && currentTimeSec <= w.endSec;

              return (
                <div
                  key={w.id}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                  }}
                  title={`${w.word} (${w.startSec.toFixed(2)}s - ${w.endSec.toFixed(2)}s)`}
                  className={`absolute top-1 bottom-1 rounded-sm border-r border-slate-950 px-1 flex items-center overflow-hidden text-[10px] font-mono ${
                    isSpokenNow
                      ? 'bg-sky-500 text-slate-950 font-bold z-10'
                      : w.isEmphasis
                      ? 'bg-slate-800 text-sky-300'
                      : 'bg-slate-900 text-slate-400'
                  }`}
                >
                  <span className="truncate">{w.cleanWord}</span>
                </div>
              );
            })}
          </div>

          {/* Track 3: Edge-TTS Neural Audio Waveform Envelope */}
          <div className="h-7 w-full flex items-center rounded-lg overflow-hidden bg-slate-950 border border-slate-800/90 px-1 gap-[2px]">
            {project.scenes.flatMap((scene, sIdx) =>
              scene.waveformPeaks.map((peak, pIdx) => {
                const sceneStart = project.scenes
                  .slice(0, sIdx)
                  .reduce((acc, s) => acc + s.durationSec, 0);
                const barTime =
                  sceneStart + (pIdx / scene.waveformPeaks.length) * scene.durationSec;
                const isPast = barTime <= currentTimeSec;
                return (
                  <div
                    key={`${scene.id}-p-${pIdx}`}
                    style={{ height: `${Math.max(18, Math.round(peak * 90))}%` }}
                    className={`flex-1 rounded-full transition-colors ${
                      isPast ? 'bg-blue-500' : 'bg-slate-700/70'
                    }`}
                  />
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
