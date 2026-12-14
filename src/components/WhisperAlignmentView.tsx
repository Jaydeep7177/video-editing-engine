import React, { useState } from 'react';
import { Copy, Check, Download, Play } from 'lucide-react';
import {
  HyperframesProject,
  WhisperWordToken,
  WhisperCaptionChunk,
  compileAssSubtitles,
  compileSrtSubtitles,
  compileVttSubtitles,
} from '../engine/videoEngine';

interface WhisperAlignmentViewProps {
  project: HyperframesProject;
  words: WhisperWordToken[];
  chunks: WhisperCaptionChunk[];
  totalDurationSec: number;
  currentTimeSec: number;
  onUpdateWordsPerChunk: (wordsPerChunk: 1 | 2 | 3 | 4) => void;
  onSeekAndPreview: (timeSec: number) => void;
  onUpdateSceneScript: (sceneId: string, newScript: string) => void;
}

export const WhisperAlignmentView: React.FC<WhisperAlignmentViewProps> = ({
  project,
  words,
  chunks,
  totalDurationSec,
  currentTimeSec,
  onUpdateWordsPerChunk,
  onSeekAndPreview,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSceneFilter, setSelectedSceneFilter] = useState<string>('all');
  const [subtitleFormat, setSubtitleFormat] = useState<'ass' | 'srt' | 'vtt'>('ass');
  const [copied, setCopied] = useState(false);

  const filteredWords = words.filter((w) => {
    const matchesScene =
      selectedSceneFilter === 'all' || w.sceneId === selectedSceneFilter;
    const matchesQuery =
      !searchQuery.trim() ||
      w.word.toLowerCase().includes(searchQuery.trim().toLowerCase());
    return matchesScene && matchesQuery;
  });

  const avgConfidence =
    words.length > 0
      ? (
          (words.reduce((acc, w) => acc + w.confidence, 0) / words.length) *
          100
        ).toFixed(1)
      : '98.0';

  const effectiveWpm =
    totalDurationSec > 0 ? Math.round((words.length / totalDurationSec) * 60) : 170;

  const compiledSubtitleText =
    subtitleFormat === 'ass'
      ? compileAssSubtitles(chunks, project.captionStyle)
      : subtitleFormat === 'srt'
      ? compileSrtSubtitles(chunks, project.captionStyle.uppercase)
      : compileVttSubtitles(
          chunks,
          project.captionStyle.verticalPositionPct,
          project.captionStyle.uppercase
        );

  const handleCopySubtitles = async () => {
    try {
      await navigator.clipboard.writeText(compiledSubtitleText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const handleDownloadSubtitleFile = () => {
    const blob = new Blob([compiledSubtitleText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}_whisper.${subtitleFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Header & Summary Telemetry Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Whisper Forced Word-Level Alignment & Karaoke Compiler
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Phoneme-weighted syllable boundaries synchronized with Edge-TTS neural prosody rates and compiled into ASS, SRT, and WebVTT tracks.
          </p>
        </div>

        {/* Clean unboxed tabular metric readout */}
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-400">
          <div>
            <span className="text-slate-500">Words: </span>
            <span className="text-slate-100 font-semibold">{words.length}</span>
          </div>
          <span aria-hidden="true">·</span>
          <div>
            <span className="text-slate-500">Caption Bursts: </span>
            <span className="text-slate-100 font-semibold">{chunks.length}</span>
          </div>
          <span aria-hidden="true">·</span>
          <div>
            <span className="text-slate-500">Cadence: </span>
            <span className="text-slate-100 font-semibold">{effectiveWpm} WPM</span>
          </div>
          <span aria-hidden="true">·</span>
          <div>
            <span className="text-slate-500">Mean Confidence: </span>
            <span className="text-emerald-400 font-semibold">{avgConfidence}%</span>
          </div>
        </div>
      </div>

      {/* Filter Bar & Burst Chunking Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="whisper-word-search" className="sr-only">
              Filter aligned words
            </label>
            <input
              id="whisper-word-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search aligned word tokens..."
              className="w-64 px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSelectedSceneFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedSceneFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Scenes ({words.length})
            </button>
            {project.scenes.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSceneFilter(s.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedSceneFilter === s.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scene 0{idx + 1}
              </button>
            ))}
          </div>
        </div>

        {/* Words Per Burst Segmented Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Words per Karaoke Burst:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            {([1, 2, 3, 4] as const).map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => onUpdateWordsPerChunk(count)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  project.captionStyle.wordsPerChunk === count
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {count} {count === 1 ? 'Word' : 'Words'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Split: Word-Level Timestamp Matrix + Live Subtitle Compiler */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: High-Density Word Alignment Table */}
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Word-Level Forced Timestamp Matrix
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Showing {filteredWords.length} of {words.length} tokens
            </span>
          </div>

          <div className="max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900/90 sticky top-0 z-10 border-b border-slate-800 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Scene</th>
                  <th className="py-2.5 px-3">Token</th>
                  <th className="py-2.5 px-3 text-right">Start (s)</th>
                  <th className="py-2.5 px-3 text-right">End (s)</th>
                  <th className="py-2.5 px-3 text-right">Dur (ms)</th>
                  <th className="py-2.5 px-3 text-right">Syllables</th>
                  <th className="py-2.5 px-3 text-right">Conf</th>
                  <th className="py-2.5 px-3 text-right">Cue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filteredWords.map((w, idx) => {
                  const isActive =
                    currentTimeSec >= w.startSec && currentTimeSec <= w.endSec;
                  return (
                    <tr
                      key={w.id}
                      onClick={() => onSeekAndPreview(w.startSec)}
                      className={`transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-950/60 text-white'
                          : 'hover:bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-slate-500 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                        S0{w.sceneIndex + 1}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-100">
                        <span>{w.word}</span>
                        {w.isEmphasis ? (
                          <span className="ml-2 text-[11px] text-sky-400 font-mono">
                            · Accent
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                        {w.startSec.toFixed(2)}s
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                        {w.endSec.toFixed(2)}s
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                        {Math.round(w.durationSec * 1000)}ms
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                        {w.syllables}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-400">
                        {Math.round(w.confidence * 100)}%
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeekAndPreview(w.startSec);
                          }}
                          aria-label={`Seek to word ${w.cleanWord}`}
                          className="p-1 text-slate-400 hover:text-blue-400 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right 5 Columns: Live Subtitle Compiler (.ass, .srt, .vtt) */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setSubtitleFormat('ass')}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subtitleFormat === 'ass'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Karaoke (.ass)
              </button>
              <button
                type="button"
                onClick={() => setSubtitleFormat('srt')}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subtitleFormat === 'srt'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                SubRip (.srt)
              </button>
              <button
                type="button"
                onClick={() => setSubtitleFormat('vtt')}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subtitleFormat === 'vtt'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                WebVTT (.vtt)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySubtitles}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Track</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadSubtitleFile}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .{subtitleFormat}</span>
              </button>
            </div>
          </div>

          <div className="p-4 bg-slate-950/90 flex-1">
            <pre className="text-xs font-mono text-slate-300 overflow-x-auto max-h-[480px] overflow-y-auto leading-relaxed">
              {compiledSubtitleText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
