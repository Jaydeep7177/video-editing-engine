import React, { useState } from 'react';
import {
  Copy,
  Check,
  Play,
  Download,
  Film,
  Terminal,
  FileCode2,
} from 'lucide-react';
import {
  HyperframesProject,
  buildFfmpegPipelineCommands,
} from '../engine/videoEngine';

export interface ServerRenderJob {
  jobId: string;
  projectId: string;
  projectTitle: string;
  createdAt: string;
  status: 'completed' | 'failed';
  resolution: '540x960' | '1080x1920';
  executionTimeMs: number;
  videoUrl: string;
  srtUrl: string;
  assUrl: string;
  vttUrl: string;
  ffmpegCommandUsed: string;
  probe: {
    codecName: string;
    profile: string;
    width: number;
    height: number;
    fps: number;
    durationSec: number;
    sizeBytes: number;
    bitRateKbps: number;
    audioCodec: string;
    audioSampleRate: number;
  };
}

interface FfmpegPipelineViewProps {
  project: HyperframesProject;
  ffmpegVersion: string;
  renderJobs: ServerRenderJob[];
  isRendering: boolean;
  renderError: string | null;
  onUpdateEncodingConfig: (
    updates: Partial<Pick<HyperframesProject, 'fps' | 'crf' | 'preset' | 'videoCodec'>>
  ) => void;
  onRunHardwareRender: (resolution: '540x960' | '1080x1920') => void;
}

export const FfmpegPipelineView: React.FC<FfmpegPipelineViewProps> = ({
  project,
  ffmpegVersion,
  renderJobs,
  isRendering,
  renderError,
  onUpdateEncodingConfig,
  onRunHardwareRender,
}) => {
  const [selectedResolution, setSelectedResolution] = useState<'540x960' | '1080x1920'>('540x960');
  const [copiedStage, setCopiedStage] = useState<string | null>(null);

  const pipeline = buildFfmpegPipelineCommands(project);
  const latestJob = renderJobs[0] || null;

  const copyText = async (stageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedStage(stageId);
      setTimeout(() => setCopiedStage(null), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Header & Real Container FFmpeg Binary Telemetry */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            FFmpeg Filtergraph & Automated Render Pipeline
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Compile Hyperframes scene transforms, Edge-TTS neural audio streams, and Whisper libass karaoke subtitles into an H.264 MP4 container.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
          <span>Binary: /usr/bin/ffmpeg</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-400">{ffmpegVersion}</span>
        </div>
      </div>

      {/* Top Encoding Parameter Controls & Hardware Execution Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <label
              htmlFor="ffmpeg-res-select"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              Target Output Resolution
            </label>
            <select
              id="ffmpeg-res-select"
              value={selectedResolution}
              onChange={(e) =>
                setSelectedResolution(e.target.value as '540x960' | '1080x1920')
              }
              className="px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="540x960">540×960 (9:16 Fast Preview Encode)</option>
              <option value="1080x1920">1080×1920 (9:16 Full HD Master)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ffmpeg-preset-select"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              x264 Encoder Preset
            </label>
            <select
              id="ffmpeg-preset-select"
              value={project.preset}
              onChange={(e) =>
                onUpdateEncodingConfig({
                  preset: e.target.value as 'ultrafast' | 'veryfast' | 'medium',
                })
              }
              className="px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="ultrafast">ultrafast (Low Latency)</option>
              <option value="veryfast">veryfast (Balanced Production)</option>
              <option value="medium">medium (High Compression)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ffmpeg-crf-input"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              Constant Rate Factor (CRF {project.crf})
            </label>
            <input
              id="ffmpeg-crf-input"
              type="range"
              min={16}
              max={28}
              value={project.crf}
              onChange={(e) =>
                onUpdateEncodingConfig({ crf: Number(e.target.value) })
              }
              className="w-32 accent-blue-500 cursor-pointer"
            />
          </div>

          <div>
            <label
              htmlFor="ffmpeg-fps-select"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              Timeline Frame Rate
            </label>
            <select
              id="ffmpeg-fps-select"
              value={project.fps}
              onChange={(e) =>
                onUpdateEncodingConfig({ fps: Number(e.target.value) as 30 | 60 })
              }
              className="px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value={30}>30 FPS</option>
              <option value={60}>60 FPS</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onRunHardwareRender(selectedResolution)}
            disabled={isRendering}
            className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>
              {isRendering
                ? 'Running /usr/bin/ffmpeg...'
                : `Execute FFmpeg Render (${selectedResolution})`}
            </span>
          </button>
        </div>
      </div>

      {renderError ? (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-200 font-mono"
        >
          FFmpeg Execution Error: {renderError}
        </div>
      ) : null}

      {/* Main 2-Column Split: 3-Stage Automated Pipeline Commands + Live Encoded MP4 & FFprobe Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Reproducible CLI Commands (Edge-TTS -> Whisper -> FFmpeg) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Stage 1: Edge-TTS Neural Voiceover Commands */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  01. Edge-TTS Neural Prosody Synthesis Stage
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText('edge-tts', pipeline.edgeTtsCommands.join('\n'))
                }
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedStage === 'edge-tts' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Stage 01</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {pipeline.edgeTtsCommands.join('\n\n')}
            </pre>
          </div>

          {/* Stage 2: Whisper Forced Word-Level Timestamp Extraction */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  02. Whisper Word-Level Forced Alignment Stage
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText('whisper', pipeline.whisperCommands.join('\n'))
                }
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedStage === 'whisper' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Stage 02</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {pipeline.whisperCommands.join('\n\n')}
            </pre>
          </div>

          {/* Stage 3: FFmpeg Multi-Scene Filtergraph & libass Karaoke Burn-in */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  03. FFmpeg Complex Filtergraph & H.264 Hardware Composite
                </h2>
              </div>
              <button
                type="button"
                onClick={() => copyText('ffmpeg', pipeline.ffmpegCommand)}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedStage === 'ffmpeg' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Stage 03</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {pipeline.ffmpegCommand}
            </pre>
          </div>
        </div>

        {/* Right 5 Columns: Real FFmpeg Output Video Player & FFprobe Stream Telemetry */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Verified FFmpeg Output & FFprobe Telemetry
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {renderJobs.length} {renderJobs.length === 1 ? 'Render' : 'Renders'}
            </span>
          </div>

          {latestJob ? (
            <div className="p-5 space-y-5">
              {/* Playable Encoded H.264 MP4 Video */}
              <div className="flex flex-col items-center bg-slate-950 border border-slate-800 rounded-xl p-3">
                <video
                  key={latestJob.videoUrl}
                  src={latestJob.videoUrl}
                  controls
                  playsInline
                  data-testid="rendered-mp4-video"
                  className="w-[230px] h-[408px] rounded-lg bg-black object-contain border border-slate-800"
                />
                <div className="mt-2.5 flex items-center gap-2 text-xs font-mono text-slate-400 tabular-nums">
                  <span className="text-emerald-400 font-medium">
                    Encoded in {(latestJob.executionTimeMs / 1000).toFixed(2)}s
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(latestJob.probe.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {latestJob.probe.width}×{latestJob.probe.height}
                  </span>
                </div>
              </div>

              {/* FFprobe Stream Verification Table */}
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">
                  FFprobe Container & Stream Inspection
                </h3>
                <div className="border border-slate-800 rounded-lg overflow-hidden text-xs">
                  <table className="w-full text-left border-collapse">
                    <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                      <tr className="bg-slate-900/40">
                        <td className="py-2 px-3 text-slate-400">Video Stream</td>
                        <td className="py-2 px-3 text-right text-slate-100">
                          {latestJob.probe.codecName} ({latestJob.probe.profile}) ·{' '}
                          {latestJob.probe.width}×{latestJob.probe.height} @{' '}
                          {latestJob.probe.fps}fps
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-slate-400">Audio Stream</td>
                        <td className="py-2 px-3 text-right text-slate-100">
                          {latestJob.probe.audioCodec} ·{' '}
                          {latestJob.probe.audioSampleRate} Hz
                        </td>
                      </tr>
                      <tr className="bg-slate-900/40">
                        <td className="py-2 px-3 text-slate-400">Container Duration</td>
                        <td className="py-2 px-3 text-right text-slate-100">
                          {latestJob.probe.durationSec.toFixed(2)}s
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-slate-400">Bitrate & Size</td>
                        <td className="py-2 px-3 text-right text-slate-100">
                          {latestJob.probe.bitRateKbps} kbps ·{' '}
                          {formatBytes(latestJob.probe.sizeBytes)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Artifact Download Links */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={latestJob.videoUrl}
                  download={`${project.id}_${latestJob.jobId}.mp4`}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </a>
                <a
                  href={latestJob.assUrl}
                  download={`${project.id}_karaoke.ass`}
                  className="px-3 py-2 text-xs font-mono font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  .ASS
                </a>
                <a
                  href={latestJob.srtUrl}
                  download={`${project.id}_captions.srt`}
                  className="px-3 py-2 text-xs font-mono font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  .SRT
                </a>
                <a
                  href={latestJob.vttUrl}
                  download={`${project.id}_captions.vtt`}
                  className="px-3 py-2 text-xs font-mono font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  .VTT
                </a>
              </div>
            </div>
          ) : (
            /* Empty State before first hardware render */
            <div className="p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-400">
                <Film className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-sm font-semibold text-slate-100">
                  No Hardware MP4 Encoded Yet
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Execute the FFmpeg hardware pipeline to encode all Hyperframe scenes, burn in Whisper ASS karaoke subtitles, and inspect the output container with FFprobe.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRunHardwareRender(selectedResolution)}
                disabled={isRendering}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {isRendering
                    ? 'Encoding via FFmpeg...'
                    : 'Run First FFmpeg Render'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
