import React, { useEffect, useRef, useState } from 'react';
import {
  HyperframesProject,
  WhisperCaptionChunk,
  getActiveSceneAtTime,
  computeHyperframeTransform,
} from '../engine/videoEngine';

interface HyperframeCanvasPlayerProps {
  project: HyperframesProject;
  currentTimeSec: number;
  isPlaying: boolean;
  chunks: WhisperCaptionChunk[];
  onTogglePlay: () => void;
  onToggleSafeZones: () => void;
}

export const HyperframeCanvasPlayer: React.FC<HyperframeCanvasPlayerProps> = ({
  project,
  currentTimeSec,
  isPlaying,
  chunks,
  onTogglePlay,
  onToggleSafeZones,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Record<string, HTMLImageElement>>({});
  const [imagesLoadedVersion, setImagesLoadedVersion] = useState(0);

  // Preload all scene images into an offscreen cache for zero-flicker 60fps canvas rendering
  useEffect(() => {
    let mounted = true;
    project.scenes.forEach((scene) => {
      if (!scene.imageUrl || imageCacheRef.current[scene.imageUrl]) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        imageCacheRef.current[scene.imageUrl] = img;
        if (mounted) setImagesLoadedVersion((v) => v + 1);
      };
      img.src = scene.imageUrl;
    });
    return () => {
      mounted = false;
    };
  }, [project.scenes]);

  // Draw the 9:16 vertical Hyperframe composition at currentTimeSec
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width; // 540
    const H = canvas.height; // 960
    ctx.clearRect(0, 0, W, H);

    const activeSnap = getActiveSceneAtTime(project.scenes, currentTimeSec);
    if (!activeSnap) return;

    const { scene, sceneIndex, progress, localTimeSec } = activeSnap;
    const transform = computeHyperframeTransform(scene.motionCurve, progress);

    ctx.save();

    // 1. Apply visual filter grade
    if (scene.visualFilter === 'cyber-cool') {
      ctx.filter = 'contrast(1.08) saturate(1.18) hue-rotate(-6deg)';
    } else if (scene.visualFilter === 'warm-studio') {
      ctx.filter = 'contrast(1.06) saturate(1.12) sepia(0.08)';
    } else if (scene.visualFilter === 'monochrome-slate') {
      ctx.filter = 'grayscale(0.92) contrast(1.16)';
    } else {
      ctx.filter = 'contrast(1.06) saturate(1.08)';
    }

    // 2. Render background image with Hyperframe camera transform (or procedural fallback)
    const cachedImg = imageCacheRef.current[scene.imageUrl];
    ctx.translate(W / 2 + transform.translateX, H / 2 + transform.translateY);
    ctx.scale(transform.scale, transform.scale);

    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
      const imgRatio = cachedImg.naturalWidth / cachedImg.naturalHeight;
      const canvasRatio = W / H;
      let drawW = W;
      let drawH = H;
      if (imgRatio > canvasRatio) {
        drawH = H;
        drawW = H * imgRatio;
      } else {
        drawW = W;
        drawH = W / imgRatio;
      }
      ctx.drawImage(cachedImg, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      // Resilient procedural architectural background grid
      const grad = ctx.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
      grad.addColorStop(0, '#0F172A');
      grad.addColorStop(0.5, '#1E293B');
      grad.addColorStop(1, '#090D16');
      ctx.fillStyle = grad;
      ctx.fillRect(-W / 2, -H / 2, W, H);
    }
    ctx.restore();

    // 3. Apply measured contrast scrims for broadcast legibility (top + bottom)
    const topScrim = ctx.createLinearGradient(0, 0, 0, 210);
    topScrim.addColorStop(0, 'rgba(6, 10, 18, 0.82)');
    topScrim.addColorStop(1, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, W, 210);

    const bottomScrim = ctx.createLinearGradient(0, H * 0.48, 0, H);
    bottomScrim.addColorStop(0, 'rgba(6, 10, 18, 0.0)');
    bottomScrim.addColorStop(0.45, 'rgba(6, 10, 18, 0.72)');
    bottomScrim.addColorStop(1, 'rgba(6, 10, 18, 0.94)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, H * 0.48, W, H * 0.52);

    // 4. Crossfade transition overlay on first 0.25s of scene
    if (scene.transition !== 'cut' && localTimeSec < 0.25 && sceneIndex > 0) {
      const fadeAlpha = Math.max(0, 1 - localTimeSec / 0.25) * 0.45;
      ctx.fillStyle = `rgba(9, 13, 22, ${fadeAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 5. Render Scene Chapter Header & Lower-Third Kicker
    ctx.save();
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillStyle = scene.accentHex || '#38BDF8';
    ctx.textAlign = 'left';
    ctx.fillText(
      `SCENE 0${sceneIndex + 1} · ${scene.lowerThirdKicker.toUpperCase()}`,
      36,
      54
    );

    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(scene.title, 36, 82);
    ctx.restore();

    // 6. Render Real-Time Edge-TTS Waveform Energy Bars (above caption zone)
    const peaks = scene.waveformPeaks || [];
    if (peaks.length > 0) {
      const activePeakIdx = Math.min(
        peaks.length - 1,
        Math.floor(progress * peaks.length)
      );
      const barCount = 28;
      const totalBarW = 240;
      const startX = (W - totalBarW) / 2;
      const baseY = (H * project.captionStyle.verticalPositionPct) / 100 - 62;

      ctx.save();
      for (let i = 0; i < barCount; i++) {
        const sampleIdx = Math.min(
          peaks.length - 1,
          Math.floor((i / barCount) * peaks.length)
        );
        const dist = Math.abs(sampleIdx - activePeakIdx);
        const energyBoost = isPlaying && dist <= 2 ? 1.25 : 0.85;
        const amp = Math.min(1, peaks[sampleIdx] * energyBoost);
        const barH = Math.max(4, Math.round(amp * 26));
        const x = startX + i * (totalBarW / barCount);

        ctx.fillStyle =
          sampleIdx <= activePeakIdx
            ? scene.accentHex || '#38BDF8'
            : 'rgba(148, 163, 184, 0.35)';
        ctx.fillRect(x, baseY - barH / 2, 5, barH);
      }
      ctx.restore();
    }

    // 7. Render Whisper Word-Level Karaoke Caption Chunk
    const activeChunk =
      chunks.find(
        (c) => currentTimeSec >= c.startSec && currentTimeSec <= c.endSec + 0.08
      ) ||
      chunks.find(
        (c) =>
          c.sceneId === scene.id &&
          currentTimeSec >= c.startSec - 0.15 &&
          currentTimeSec <= c.endSec + 0.25
      );

    if (activeChunk && activeChunk.words.length > 0) {
      ctx.save();
      const scaledFontPx = Math.round(project.captionStyle.fontSizePx * 0.52);
      ctx.font = `800 ${scaledFontPx}px "Plus Jakarta Sans", sans-serif`;
      ctx.textBaseline = 'middle';

      const wordStrings = activeChunk.words.map((w) =>
        project.captionStyle.uppercase ? w.word.toUpperCase() : w.word
      );

      // Measure total line width for centered multi-word layout
      const spaceWidth = ctx.measureText(' ').width * 1.15;
      const wordWidths = wordStrings.map((str) => ctx.measureText(str).width);
      const totalLineWidth =
        wordWidths.reduce((a, b) => a + b, 0) +
        spaceWidth * Math.max(0, wordStrings.length - 1);

      const captionY = (H * project.captionStyle.verticalPositionPct) / 100;

      // Subtle dark pill-free contrast plate behind karaoke words
      const platePadX = 22;
      const platePadY = 16;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.76)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      const plateX = Math.max(20, (W - totalLineWidth) / 2 - platePadX);
      const plateW = Math.min(W - 40, totalLineWidth + platePadX * 2);
      ctx.beginPath();
      ctx.roundRect(
        plateX,
        captionY - scaledFontPx / 2 - platePadY,
        plateW,
        scaledFontPx + platePadY * 2,
        10
      );
      ctx.fill();
      ctx.stroke();

      let cursorX = (W - totalLineWidth) / 2;
      activeChunk.words.forEach((wordObj, idx) => {
        const displayStr = wordStrings[idx];
        const wWidth = wordWidths[idx];
        const isCurrentSpoken =
          currentTimeSec >= wordObj.startSec - 0.02 &&
          currentTimeSec <= wordObj.endSec + 0.04;
        const isAlreadySpoken = currentTimeSec > wordObj.endSec + 0.04;

        ctx.save();
        const wordCenterX = cursorX + wWidth / 2;
        ctx.translate(wordCenterX, captionY);
        if (isCurrentSpoken) {
          ctx.scale(1.08, 1.08);
        }

        // Crisp dark outline stroke
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2, project.captionStyle.strokeWidthPx);
        ctx.strokeStyle = '#050811';
        ctx.textAlign = 'center';
        ctx.strokeText(displayStr, 0, 0);

        if (isCurrentSpoken) {
          ctx.fillStyle = project.captionStyle.activeHighlightHex;
        } else if (isAlreadySpoken) {
          ctx.fillStyle = project.captionStyle.primaryHex;
        } else {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        }
        ctx.fillText(displayStr, 0, 0);
        ctx.restore();

        cursorX += wWidth + spaceWidth;
      });

      ctx.restore();
    }

    // 8. Optional Short-Form Safe-Zone Guide Overlay (TikTok / Reels / YouTube Shorts)
    if (project.captionStyle.showSafeZones) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;

      // Safe content frame
      ctx.strokeRect(28, 110, W - 96, H - 250);

      // Right-hand social engagement icon rail exclusion zone
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(W - 60, H * 0.44, 44, H * 0.34);
      ctx.strokeRect(W - 60, H * 0.44, 44, H * 0.34);

      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.textAlign = 'right';
      ctx.fillText('9:16 SAFE FRAME · 1080×1920', W - 32, H - 122);
      ctx.restore();
    }
  }, [project, currentTimeSec, isPlaying, chunks, imagesLoadedVersion]);

  const activeSnap = getActiveSceneAtTime(project.scenes, currentTimeSec);

  return (
    <div className="flex flex-col items-center justify-between h-full px-4 py-3 bg-[#0B0F17] select-none">
      {/* Top Viewport Telemetry Header (Clean unboxed metadata with middle-dot separators) */}
      <div className="w-full flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800/80">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span className="text-slate-200 font-medium">9:16 Vertical</span>
          <span aria-hidden="true">·</span>
          <span>1080×1920</span>
          <span aria-hidden="true">·</span>
          <span>{project.fps} FPS</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleSafeZones}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              project.captionStyle.showSafeZones
                ? 'bg-slate-800 text-blue-400 border border-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {project.captionStyle.showSafeZones ? 'Hide Safe Zones' : 'Show Safe Zones'}
          </button>
        </div>
      </div>

      {/* Center 9:16 Interactive Canvas Stage */}
      <div className="relative my-auto flex items-center justify-center py-2">
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
          <canvas
            ref={canvasRef}
            width={540}
            height={960}
            onClick={onTogglePlay}
            data-testid="hyperframes-canvas"
            aria-label="Hyperframes 9:16 Vertical Video Preview Canvas"
            className="w-[270px] h-[480px] sm:w-[306px] sm:h-[544px] block cursor-pointer"
          />
        </div>
      </div>

      {/* Bottom Active Hyperframe Scene & Motion Readout */}
      <div className="w-full flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80 font-mono tabular-nums">
        <div className="truncate max-w-[230px]">
          {activeSnap ? (
            <>
              <span className="text-slate-200">Scene 0{activeSnap.sceneIndex + 1}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{activeSnap.scene.motionCurve}</span>
            </>
          ) : (
            <span>No active scene</span>
          )}
        </div>
        <div>
          <span>Progress: </span>
          <span className="text-slate-200">
            {activeSnap ? `${Math.round(activeSnap.progress * 100)}%` : '0%'}
          </span>
        </div>
      </div>
    </div>
  );
};
