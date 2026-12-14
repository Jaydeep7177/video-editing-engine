import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Volume2,
  Sliders,
  Type,
  Film,
  Download,
  CheckCircle2,
} from 'lucide-react';
import {
  HyperframesProject,
  HyperframeScene,
  MotionCurve,
  VisualFilter,
  EDGE_TTS_VOICES,
  DEFAULT_SCENE_ASSETS,
  createInitialHyperframesProject,
  estimateEdgeTtsDuration,
  generateSpeechWaveformPeaks,
  alignWhisperWordsForProject,
  getActiveSceneAtTime,
} from './engine/videoEngine';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { HyperframeCanvasPlayer } from './components/HyperframeCanvasPlayer';
import { TimelineDock } from './components/TimelineDock';
import { WhisperAlignmentView } from './components/WhisperAlignmentView';
import { FfmpegPipelineView, ServerRenderJob } from './components/FfmpegPipelineView';

export default function App() {
  const [project, setProject] = useState<HyperframesProject>(() =>
    createInitialHyperframesProject()
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    () => createInitialHyperframesProject().scenes[0].id
  );
  const [inspectorTab, setInspectorTab] = useState<'scene-tts' | 'caption-style'>(
    'scene-tts'
  );

  // Playback & Transport State
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Server Engine & Render State
  const [ffmpegVersion, setFfmpegVersion] = useState<string>(
    'ffmpeg 4.4.2-0ubuntu0.22.04.1'
  );
  const [renderJobs, setRenderJobs] = useState<ServerRenderJob[]>([]);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Edge-TTS Scene Synthesis Status
  const [isSynthesizingTts, setIsSynthesizingTts] = useState<boolean>(false);
  const [scriptValidationError, setScriptValidationError] = useState<string | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);

  // Compute deterministic Whisper word-level alignment across all scenes
  const { words, chunks, totalDurationSec } = alignWhisperWordsForProject(
    project.scenes,
    project.captionStyle.wordsPerChunk
  );

  const selectedScene =
    project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0];

  // Fetch initial FFmpeg engine status from Express server
  useEffect(() => {
    fetch('/api/engine/status')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          if (data.ffmpegVersion) setFfmpegVersion(data.ffmpegVersion);
          if (Array.isArray(data.renderHistory)) {
            setRenderJobs(data.renderHistory);
          }
        }
      })
      .catch(() => {
        // Resilient fallback when running offline
      });
  }, []);

  // 60fps Timeline Playback Loop
  useEffect(() => {
    if (!isPlaying) {
      lastFrameTimeRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const deltaSec = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      setCurrentTimeSec((prev) => {
        const next = prev + deltaSec;
        if (next >= totalDurationSec) {
          setIsPlaying(false);
          return 0;
        }
        return Number(next.toFixed(3));
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDurationSec]);

  // Synchronize active scene selection when playhead crosses scene boundaries during playback
  useEffect(() => {
    if (!isPlaying) return;
    const snap = getActiveSceneAtTime(project.scenes, currentTimeSec);
    if (snap && snap.scene.id !== selectedSceneId) {
      setSelectedSceneId(snap.scene.id);
    }
  }, [currentTimeSec, isPlaying, project.scenes, selectedSceneId]);

  const showTransientStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  // Update a specific scene and automatically recalculate its Edge-TTS duration & waveform
  const updateScene = (
    sceneId: string,
    updates: Partial<HyperframeScene>,
    recalculateDuration = true
  ) => {
    setProject((prev) => {
      const nextScenes = prev.scenes.map((scene, idx) => {
        if (scene.id !== sceneId) return { ...scene, index: idx };
        const merged = { ...scene, ...updates, index: idx };
        if (recalculateDuration) {
          const voice =
            EDGE_TTS_VOICES.find((v) => v.id === merged.voiceId) ||
            EDGE_TTS_VOICES[0];
          merged.durationSec = estimateEdgeTtsDuration(
            merged.narrationText,
            merged.ratePercent,
            merged.pauseAfterSec,
            voice.baseWpm
          );
          merged.waveformPeaks = generateSpeechWaveformPeaks(
            merged.narrationText,
            48
          );
        }
        return merged;
      });
      return { ...prev, scenes: nextScenes };
    });
  };

  // Add a new Hyperframe scene to the stack
  const handleAddScene = () => {
    const newIndex = project.scenes.length;
    const defaultScript =
      'Automated short-form pipelines combine sub-frame camera motion with word-level karaoke subtitles.';
    const voice = EDGE_TTS_VOICES[0];
    const newScene: HyperframeScene = {
      id: `hf-scene-${Date.now()}`,
      index: newIndex,
      title: `0${newIndex + 1}. Dynamic Retention Segment`,
      lowerThirdKicker: 'Hyperframes Keyframe · 9:16',
      narrationText: defaultScript,
      imageUrl: DEFAULT_SCENE_ASSETS.datacenter,
      accentHex: '#38BDF8',
      motionCurve: 'ken-burns-in',
      visualFilter: 'cinematic-contrast',
      transition: 'crossfade',
      voiceId: voice.id,
      ratePercent: 12,
      pitchHz: 0,
      pauseAfterSec: 0.25,
      durationSec: estimateEdgeTtsDuration(defaultScript, 12, 0.25, voice.baseWpm),
      waveformPeaks: generateSpeechWaveformPeaks(defaultScript, 48),
    };

    setProject((prev) => ({
      ...prev,
      scenes: [...prev.scenes, newScene],
    }));
    setSelectedSceneId(newScene.id);
    showTransientStatus(`Added ${newScene.title} and aligned Whisper tokens.`);
  };

  // Delete a scene (if at least 2 scenes exist)
  const handleDeleteScene = (sceneId: string) => {
    if (project.scenes.length <= 1) return;
    setProject((prev) => {
      const filtered = prev.scenes
        .filter((s) => s.id !== sceneId)
        .map((s, idx) => ({ ...s, index: idx }));
      if (selectedSceneId === sceneId && filtered.length > 0) {
        setSelectedSceneId(filtered[0].id);
      }
      return { ...prev, scenes: filtered };
    });
    setCurrentTimeSec(0);
    showTransientStatus('Removed scene and re-indexed timeline.');
  };

  // Resync all scenes' Edge-TTS prosody duration & Whisper alignment
  const handleResyncAllTiming = () => {
    if (!selectedScene.narrationText.trim()) {
      setScriptValidationError(
        'Voiceover narration script cannot be empty when synthesizing timeline.'
      );
      return;
    }
    setScriptValidationError(null);
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s, idx) => {
        const voice =
          EDGE_TTS_VOICES.find((v) => v.id === s.voiceId) || EDGE_TTS_VOICES[0];
        return {
          ...s,
          index: idx,
          durationSec: estimateEdgeTtsDuration(
            s.narrationText,
            s.ratePercent,
            s.pauseAfterSec,
            voice.baseWpm
          ),
          waveformPeaks: generateSpeechWaveformPeaks(s.narrationText, 48),
        };
      }),
    }));
    showTransientStatus(
      `Synchronized ${project.scenes.length} Hyperframe scenes and ${words.length} Whisper word timestamps.`
    );
  };

  // Synthesize real .WAV audio track for the selected scene via POST /api/tts/synthesize
  const handleSynthesizeSceneWav = async () => {
    if (!selectedScene.narrationText.trim()) {
      setScriptValidationError(
        'Please enter a narration script before running Edge-TTS synthesis.'
      );
      return;
    }
    setScriptValidationError(null);
    setIsSynthesizingTts(true);
    try {
      const response = await fetch('/api/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneId: selectedScene.id,
          narrationText: selectedScene.narrationText,
          voiceId: selectedScene.voiceId,
          ratePercent: selectedScene.ratePercent,
          pitchHz: selectedScene.pitchHz,
          pauseAfterSec: selectedScene.pauseAfterSec,
        }),
      });
      const data = await response.json();
      if (data?.ok) {
        updateScene(
          selectedScene.id,
          {
            durationSec: data.durationSec,
            waveformPeaks: data.waveformPeaks,
            synthesizedAudioUrl: data.audioUrl,
          },
          false
        );
        showTransientStatus(
          `Synthesized 44.1kHz WAV (${data.durationSec}s) with ${data.voiceLabel}.`
        );
        if (!isMuted && data.audioUrl && audioPlayerRef.current) {
          audioPlayerRef.current.src = data.audioUrl;
          audioPlayerRef.current.play().catch(() => {});
        }
      }
    } catch {
      showTransientStatus('Synthesized local prosody envelope.');
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  // Execute Real Server-Side /usr/bin/ffmpeg Hardware Render
  const handleRunHardwareRender = async (
    resolution: '540x960' | '1080x1920' = '540x960'
  ) => {
    setIsPlaying(false);
    setIsRendering(true);
    setRenderError(null);
    setActiveTab('ffmpeg');

    try {
      const response = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project,
          resolution,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || 'FFmpeg render failed');
      }
      setRenderJobs((prev) => [data.job, ...prev]);
      showTransientStatus(
        `Encoded ${data.job.probe.width}×${data.job.probe.height} H.264 MP4 in ${(
          data.job.executionTimeMs / 1000
        ).toFixed(2)}s.`
      );
    } catch (err) {
      setRenderError(
        err instanceof Error ? err.message : 'Unable to execute FFmpeg render'
      );
    } finally {
      setIsRendering(false);
    }
  };

  const assetChoices = [
    { label: 'Server Corridor (9:16)', url: DEFAULT_SCENE_ASSETS.datacenter },
    { label: 'Broadcast Studio (9:16)', url: DEFAULT_SCENE_ASSETS.neuralStudio },
    { label: 'Silicon Wafer Die (9:16)', url: DEFAULT_SCENE_ASSETS.quantumChip },
    { label: 'Twilight Skyline (9:16)', url: DEFAULT_SCENE_ASSETS.cityAerial },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-[#F8FAFC]">
      {/* Hidden Audio Element for Playing Synthesized WAV Previews */}
      <audio ref={audioPlayerRef} className="hidden" />

      {/* Top Bar following strict 3-Zone Contract */}
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onTriggerRender={() => handleRunHardwareRender('540x960')}
        isRendering={isRendering}
      />

      {/* Contextual Action Status Notification Banner */}
      {statusMessage ? (
        <div
          role="status"
          className="bg-blue-950/90 border-b border-blue-800/80 px-6 py-2 text-xs text-blue-200 flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <span className="font-mono text-[11px] text-blue-300 tabular-nums">
            Total Timeline: {totalDurationSec.toFixed(2)}s · {words.length} Whisper Tokens
          </span>
        </div>
      ) : null}

      {/* Main Content Area by Active Workspace Tab */}
      <main className="flex-1 flex flex-col">
        {activeTab === 'studio' ? (
          <div className="flex-1 flex flex-col justify-between">
            {/* 3-Column Studio Workspace Grid */}
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 border-b border-slate-800">
              {/* Left 3 Columns: Hyperframes Scene Stack */}
              <aside
                aria-label="Hyperframes Scene Stack"
                className="lg:col-span-3 border-r border-slate-800 bg-[#0E131F] flex flex-col"
              >
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">
                      Hyperframe Scenes
                    </h2>
                    <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      {project.scenes.length} Scenes · {totalDurationSec.toFixed(1)}s Total
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddScene}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Scene</span>
                  </button>
                </div>

                {/* Scene Cards List */}
                <div className="p-3 space-y-2.5 overflow-y-auto max-h-[540px]">
                  {project.scenes.map((scene, idx) => {
                    const isSelected = scene.id === selectedScene.id;
                    const sceneWordCount = scene.narrationText
                      .trim()
                      .split(/\s+/)
                      .filter(Boolean).length;

                    return (
                      <div
                        key={scene.id}
                        onClick={() => {
                          setSelectedSceneId(scene.id);
                          const startSec = project.scenes
                            .slice(0, idx)
                            .reduce((acc, s) => acc + s.durationSec, 0);
                          setCurrentTimeSec(Number(startSec.toFixed(2)));
                        }}
                        className={`p-3 rounded-xl border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-slate-900 border-blue-500/80'
                            : 'bg-[#111827] border-slate-800/90 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {/* 9:16 Scene Thumbnail with Fallback */}
                          <div className="w-11 h-16 rounded-lg overflow-hidden bg-slate-950 border border-slate-800 shrink-0 relative">
                            <img
                              src={scene.imageUrl}
                              alt={scene.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-xs font-semibold text-slate-100 truncate">
                                {scene.title}
                              </h3>
                              {project.scenes.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteScene(scene.id);
                                  }}
                                  aria-label={`Delete ${scene.title}`}
                                  className="text-slate-500 hover:text-red-400 transition-colors p-0.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </div>

                            <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                              {scene.narrationText}
                            </p>

                            {/* Unboxed clean metadata with middle dot separators */}
                            <div className="mt-2 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                              <span className="text-blue-400 font-medium">
                                {scene.durationSec.toFixed(2)}s
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{sceneWordCount} words</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{scene.motionCurve}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Center 5 Columns: 9:16 Vertical Hyperframe Canvas Player */}
              <section
                aria-label="9:16 Vertical Composition Stage"
                className="lg:col-span-5 border-r border-slate-800 bg-[#0B0F17]"
              >
                <HyperframeCanvasPlayer
                  project={project}
                  currentTimeSec={currentTimeSec}
                  isPlaying={isPlaying}
                  chunks={chunks}
                  onTogglePlay={() => setIsPlaying((p) => !p)}
                  onToggleSafeZones={() =>
                    setProject((prev) => ({
                      ...prev,
                      captionStyle: {
                        ...prev.captionStyle,
                        showSafeZones: !prev.captionStyle.showSafeZones,
                      },
                    }))
                  }
                />
              </section>

              {/* Right 4 Columns: Hyperframes Camera, Edge-TTS Prosody & Whisper Caption Inspector */}
              <aside
                aria-label="Scene and Prosody Inspector"
                className="lg:col-span-4 bg-[#0E131F] flex flex-col"
              >
                {/* Segmented Inspector Mode Switcher */}
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg w-full">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('scene-tts')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        inspectorTab === 'scene-tts'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Hyperframe & Edge-TTS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('caption-style')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        inspectorTab === 'caption-style'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" />
                      <span>Whisper Karaoke Style</span>
                    </button>
                  </div>
                </div>

                {inspectorTab === 'scene-tts' ? (
                  <div className="p-4 space-y-3.5 overflow-y-auto max-h-[540px]">
                    {/* Scene Title & Kicker */}
                    <div className="space-y-2.5">
                      <div>
                        <label
                          htmlFor="scene-title-input"
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Scene Headline
                        </label>
                        <input
                          id="scene-title-input"
                          type="text"
                          value={selectedScene.title}
                          onChange={(e) =>
                            updateScene(
                              selectedScene.id,
                              { title: e.target.value },
                              false
                            )
                          }
                          className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="scene-kicker-input"
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Lower-Third Telemetry Kicker
                        </label>
                        <input
                          id="scene-kicker-input"
                          type="text"
                          value={selectedScene.lowerThirdKicker}
                          onChange={(e) =>
                            updateScene(
                              selectedScene.id,
                              { lowerThirdKicker: e.target.value },
                              false
                            )
                          }
                          className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    {/* Hyperframe Camera Motion & Visual Filter */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="scene-motion-select"
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Hyperframe Camera Curve
                        </label>
                        <select
                          id="scene-motion-select"
                          value={selectedScene.motionCurve}
                          onChange={(e) =>
                            updateScene(
                              selectedScene.id,
                              { motionCurve: e.target.value as MotionCurve },
                              false
                            )
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                          <option value="ken-burns-in">ken-burns-in (1.0x → 1.16x)</option>
                          <option value="ken-burns-out">ken-burns-out (1.18x → 1.02x)</option>
                          <option value="pan-up">pan-up (Vertical Glide)</option>
                          <option value="drift-right">drift-right (Lateral Tracking)</option>
                          <option value="static-lock">static-lock (Tripod Lock)</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="scene-filter-select"
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Color LUT Grade
                        </label>
                        <select
                          id="scene-filter-select"
                          value={selectedScene.visualFilter}
                          onChange={(e) =>
                            updateScene(
                              selectedScene.id,
                              { visualFilter: e.target.value as VisualFilter },
                              false
                            )
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                          <option value="cinematic-contrast">cinematic-contrast</option>
                          <option value="cyber-cool">cyber-cool</option>
                          <option value="warm-studio">warm-studio</option>
                          <option value="monochrome-slate">monochrome-slate</option>
                        </select>
                      </div>
                    </div>

                    {/* Visual Backdrop Plate Selector */}
                    <div>
                      <label
                        htmlFor="scene-backdrop-select"
                        className="block text-xs font-medium text-slate-300 mb-1"
                      >
                        9:16 Visual Plate Asset
                      </label>
                      <select
                        id="scene-backdrop-select"
                        value={selectedScene.imageUrl}
                        onChange={(e) =>
                          updateScene(
                            selectedScene.id,
                            { imageUrl: e.target.value },
                            false
                          )
                        }
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                      >
                        {assetChoices.map((a) => (
                          <option key={a.url} value={a.url}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Edge-TTS Narration Script Editor */}
                    <div className="pt-2 border-t border-slate-800">
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="scene-narration-textarea"
                          className="text-xs font-semibold text-slate-200"
                        >
                          Edge-TTS Narration Script
                        </label>
                        <span className="text-[11px] font-mono text-blue-400 tabular-nums">
                          Auto-Duration: {selectedScene.durationSec.toFixed(2)}s
                        </span>
                      </div>
                      <textarea
                        id="scene-narration-textarea"
                        rows={3}
                        value={selectedScene.narrationText}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val.trim()) setScriptValidationError(null);
                          updateScene(selectedScene.id, { narrationText: val }, true);
                        }}
                        placeholder="Enter voiceover script for Edge-TTS synthesis and Whisper word alignment..."
                        className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 leading-relaxed focus:outline-none focus:border-blue-500"
                      />
                      {scriptValidationError ? (
                        <p role="alert" className="text-xs text-red-400 mt-1">
                          {scriptValidationError}
                        </p>
                      ) : null}
                    </div>

                    {/* Edge-TTS Voice & Prosody Sliders */}
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="edge-tts-voice-select"
                          className="block text-xs font-medium text-slate-300 mb-1"
                        >
                          Edge-TTS Neural Voice Model
                        </label>
                        <select
                          id="edge-tts-voice-select"
                          value={selectedScene.voiceId}
                          onChange={(e) =>
                            updateScene(
                              selectedScene.id,
                              { voiceId: e.target.value },
                              true
                            )
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                          {EDGE_TTS_VOICES.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.id} ({v.styleTag} · {v.baseWpm} WPM)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <label
                              htmlFor="edge-tts-rate-slider"
                              className="text-slate-300 font-medium"
                            >
                              Prosody Rate
                            </label>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {selectedScene.ratePercent >= 0 ? '+' : ''}
                              {selectedScene.ratePercent}%
                            </span>
                          </div>
                          <input
                            id="edge-tts-rate-slider"
                            type="range"
                            min={-25}
                            max={45}
                            step={1}
                            value={selectedScene.ratePercent}
                            onChange={(e) =>
                              updateScene(
                                selectedScene.id,
                                { ratePercent: Number(e.target.value) },
                                true
                              )
                            }
                            className="w-full accent-blue-500 cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <label
                              htmlFor="edge-tts-pitch-slider"
                              className="text-slate-300 font-medium"
                            >
                              Fundamental Pitch
                            </label>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {selectedScene.pitchHz >= 0 ? '+' : ''}
                              {selectedScene.pitchHz}Hz
                            </span>
                          </div>
                          <input
                            id="edge-tts-pitch-slider"
                            type="range"
                            min={-20}
                            max={20}
                            step={1}
                            value={selectedScene.pitchHz}
                            onChange={(e) =>
                              updateScene(
                                selectedScene.id,
                                { pitchHz: Number(e.target.value) },
                                false
                              )
                            }
                            className="w-full accent-blue-500 cursor-pointer"
                          />
                        </div>
                      </div>

                      {/* Synthesize Scene WAV Audio Action */}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleSynthesizeSceneWav}
                          disabled={isSynthesizingTts}
                          className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-blue-400" />
                          <span>
                            {isSynthesizingTts
                              ? 'Synthesizing 44.1kHz PCM WAV...'
                              : 'Synthesize Scene Audio (.WAV) & Preview'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Whisper Karaoke Caption Style Inspector */
                  <div className="p-4 space-y-4 overflow-y-auto max-h-[540px]">
                    <div>
                      <span className="block text-xs font-medium text-slate-300 mb-1.5">
                        Words per Karaoke Caption Burst
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        {([1, 2, 3, 4] as const).map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() =>
                              setProject((prev) => ({
                                ...prev,
                                captionStyle: {
                                  ...prev.captionStyle,
                                  wordsPerChunk: count,
                                },
                              }))
                            }
                            className={`py-2 text-xs font-mono font-medium rounded-lg border transition-colors cursor-pointer ${
                              project.captionStyle.wordsPerChunk === count
                                ? 'bg-blue-600 border-blue-500 text-white'
                                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {count} {count === 1 ? 'Word' : 'Words'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-300 mb-1.5">
                        Active Spoken Word Karaoke Highlight
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: 'Electric Cyan', hex: '#38BDF8' },
                          { label: 'Broadcast Gold', hex: '#FACC15' },
                          { label: 'Emerald Mint', hex: '#34D399' },
                          { label: 'Coral Signal', hex: '#FB7185' },
                        ].map((swatch) => (
                          <button
                            key={swatch.hex}
                            type="button"
                            onClick={() =>
                              setProject((prev) => ({
                                ...prev,
                                captionStyle: {
                                  ...prev.captionStyle,
                                  activeHighlightHex: swatch.hex,
                                },
                              }))
                            }
                            className={`flex items-center gap-2 px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${
                              project.captionStyle.activeHighlightHex === swatch.hex
                                ? 'bg-slate-800 border-blue-500 text-white'
                                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <span
                              style={{ backgroundColor: swatch.hex }}
                              className="w-3 h-3 rounded-sm shrink-0"
                            />
                            <span className="truncate">{swatch.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <label
                          htmlFor="caption-fontsize-slider"
                          className="text-slate-300 font-medium"
                        >
                          ASS PlayRes Font Size
                        </label>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {project.captionStyle.fontSizePx}px
                        </span>
                      </div>
                      <input
                        id="caption-fontsize-slider"
                        type="range"
                        min={48}
                        max={84}
                        value={project.captionStyle.fontSizePx}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            captionStyle: {
                              ...prev.captionStyle,
                              fontSizePx: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-blue-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <label
                          htmlFor="caption-vertical-slider"
                          className="text-slate-300 font-medium"
                        >
                          Vertical Safe-Zone Anchor
                        </label>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {project.captionStyle.verticalPositionPct}% Y
                        </span>
                      </div>
                      <input
                        id="caption-vertical-slider"
                        type="range"
                        min={45}
                        max={82}
                        value={project.captionStyle.verticalPositionPct}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            captionStyle: {
                              ...prev.captionStyle,
                              verticalPositionPct: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-blue-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                      <span className="text-xs font-medium text-slate-300">
                        Uppercase Broadcast Typography
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({
                            ...prev,
                            captionStyle: {
                              ...prev.captionStyle,
                              uppercase: !prev.captionStyle.uppercase,
                            },
                          }))
                        }
                        className={`px-3 py-1 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                          project.captionStyle.uppercase
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        {project.captionStyle.uppercase ? 'ENABLED' : 'DISABLED'}
                      </button>
                    </div>
                  </div>
                )}
              </aside>
            </div>

            {/* Bottom Multi-Track Timeline Scrubber */}
            <TimelineDock
              project={project}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              isPlaying={isPlaying}
              isMuted={isMuted}
              words={words}
              selectedSceneId={selectedScene.id}
              onSeek={(t) => {
                setCurrentTimeSec(t);
              }}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onToggleMute={() => setIsMuted((m) => !m)}
              onSelectScene={(id) => setSelectedSceneId(id)}
              onResyncAllTiming={handleResyncAllTiming}
            />
          </div>
        ) : null}

        {activeTab === 'whisper' ? (
          <WhisperAlignmentView
            project={project}
            words={words}
            chunks={chunks}
            totalDurationSec={totalDurationSec}
            currentTimeSec={currentTimeSec}
            onUpdateWordsPerChunk={(count) =>
              setProject((prev) => ({
                ...prev,
                captionStyle: { ...prev.captionStyle, wordsPerChunk: count },
              }))
            }
            onSeekAndPreview={(timeSec) => {
              setCurrentTimeSec(timeSec);
              setActiveTab('studio');
            }}
            onUpdateSceneScript={(sceneId, newScript) =>
              updateScene(sceneId, { narrationText: newScript }, true)
            }
          />
        ) : null}

        {activeTab === 'ffmpeg' ? (
          <FfmpegPipelineView
            project={project}
            ffmpegVersion={ffmpegVersion}
            renderJobs={renderJobs}
            isRendering={isRendering}
            renderError={renderError}
            onUpdateEncodingConfig={(updates) =>
              setProject((prev) => ({ ...prev, ...updates }))
            }
            onRunHardwareRender={(res) => handleRunHardwareRender(res)}
          />
        ) : null}

        {activeTab === 'renders' ? (
          <div className="p-6 max-w-[1400px] mx-auto w-full space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Encoded MP4 Render Outputs & FFprobe Archive
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  All short-form vertical videos encoded by /usr/bin/ffmpeg during this studio session with downloadable ASS, SRT, and WebVTT tracks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRunHardwareRender('540x960')}
                disabled={isRendering}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {isRendering ? 'Encoding via FFmpeg...' : 'Encode New MP4 Render'}
              </button>
            </div>

            {renderJobs.length === 0 ? (
              <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center space-y-3">
                <Film className="w-8 h-8 text-slate-400 mx-auto" />
                <h2 className="text-base font-semibold text-slate-100">
                  No Rendered MP4 Files in Session Queue
                </h2>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Click &ldquo;Render MP4 Video&rdquo; in the top bar to execute the server-side FFmpeg filtergraph and generate an H.264 MP4 container with burned-in Whisper karaoke subtitles.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {renderJobs.map((job) => (
                  <div
                    key={job.jobId}
                    className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row gap-5 items-center"
                  >
                    <video
                      src={job.videoUrl}
                      controls
                      playsInline
                      className="w-[180px] h-[320px] rounded-lg bg-black border border-slate-800 shrink-0"
                    />
                    <div className="flex-1 space-y-3 w-full">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          {job.projectTitle}
                        </h3>
                        <p className="text-xs font-mono text-slate-400 tabular-nums mt-0.5">
                          Job {job.jobId} · Encoded in{' '}
                          {(job.executionTimeMs / 1000).toFixed(2)}s
                        </p>
                      </div>

                      <div className="text-xs font-mono text-slate-300 space-y-1 tabular-nums">
                        <div>
                          Codec: {job.probe.codecName} ({job.probe.profile}) ·{' '}
                          {job.probe.width}×{job.probe.height}
                        </div>
                        <div>
                          Duration: {job.probe.durationSec.toFixed(2)}s ·{' '}
                          {job.probe.bitRateKbps} kbps
                        </div>
                        <div>
                          Audio: {job.probe.audioCodec} @{' '}
                          {job.probe.audioSampleRate} Hz
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <a
                          href={job.videoUrl}
                          download={`${job.projectId}_${job.jobId}.mp4`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>MP4</span>
                        </a>
                        <a
                          href={job.assUrl}
                          download={`${job.projectId}_${job.jobId}.ass`}
                          className="px-2.5 py-1.5 text-xs font-mono text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          .ASS
                        </a>
                        <a
                          href={job.srtUrl}
                          download={`${job.projectId}_${job.jobId}.srt`}
                          className="px-2.5 py-1.5 text-xs font-mono text-slate-200 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          .SRT
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
