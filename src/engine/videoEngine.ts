export type MotionCurve =
  | 'ken-burns-in'
  | 'ken-burns-out'
  | 'pan-up'
  | 'drift-right'
  | 'static-lock';

export type VisualFilter =
  | 'cinematic-contrast'
  | 'cyber-cool'
  | 'warm-studio'
  | 'monochrome-slate';

export type TransitionType = 'cut' | 'crossfade' | 'dip-to-black';

export interface EdgeTtsVoice {
  id: string;
  label: string;
  locale: string;
  gender: 'Male' | 'Female';
  styleTag: string;
  baseWpm: number;
  fundamentalHz: number;
}

export const EDGE_TTS_VOICES: EdgeTtsVoice[] = [
  {
    id: 'en-US-ChristopherNeural',
    label: 'Christopher Neural',
    locale: 'en-US',
    gender: 'Male',
    styleTag: 'Documentary Authority',
    baseWpm: 165,
    fundamentalHz: 118,
  },
  {
    id: 'en-US-AriaNeural',
    label: 'Aria Neural',
    locale: 'en-US',
    gender: 'Female',
    styleTag: 'High-Retention Hook',
    baseWpm: 178,
    fundamentalHz: 215,
  },
  {
    id: 'en-US-GuyNeural',
    label: 'Guy Neural',
    locale: 'en-US',
    gender: 'Male',
    styleTag: 'Technical Explainer',
    baseWpm: 172,
    fundamentalHz: 128,
  },
  {
    id: 'en-GB-SoniaNeural',
    label: 'Sonia Neural',
    locale: 'en-GB',
    gender: 'Female',
    styleTag: 'Editorial Precision',
    baseWpm: 168,
    fundamentalHz: 205,
  },
  {
    id: 'en-US-JennyNeural',
    label: 'Jenny Neural',
    locale: 'en-US',
    gender: 'Female',
    styleTag: 'Conversational Story',
    baseWpm: 170,
    fundamentalHz: 222,
  },
  {
    id: 'en-AU-NatashaNeural',
    label: 'Natasha Neural',
    locale: 'en-AU',
    gender: 'Female',
    styleTag: 'Dynamic Pace',
    baseWpm: 175,
    fundamentalHz: 210,
  },
];

export interface CaptionStyleConfig {
  wordsPerChunk: 1 | 2 | 3 | 4;
  fontSizePx: number;
  verticalPositionPct: number; // 15 to 85 (default 74 for TikTok/Shorts safe zone)
  primaryHex: string; // Inactive word color e.g. #F8FAFC
  activeHighlightHex: string; // Active spoken word color e.g. #38BDF8 or #FACC15
  strokeWidthPx: number;
  uppercase: boolean;
  showSafeZones: boolean;
}

export interface HyperframeScene {
  id: string;
  index: number;
  title: string;
  lowerThirdKicker: string;
  narrationText: string;
  imageUrl: string;
  accentHex: string;
  motionCurve: MotionCurve;
  visualFilter: VisualFilter;
  transition: TransitionType;
  voiceId: string;
  ratePercent: number; // -25 to +50
  pitchHz: number; // -20 to +20
  pauseAfterSec: number; // 0.1 to 1.0
  durationSec: number;
  waveformPeaks: number[];
  synthesizedAudioUrl?: string;
}

export interface WhisperWordToken {
  id: string;
  sceneId: string;
  sceneIndex: number;
  wordIndexInScene: number;
  word: string;
  cleanWord: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  confidence: number;
  syllables: number;
  isEmphasis: boolean;
}

export interface WhisperCaptionChunk {
  id: string;
  sceneId: string;
  sceneIndex: number;
  startSec: number;
  endSec: number;
  text: string;
  words: WhisperWordToken[];
}

export interface HyperframesProject {
  id: string;
  title: string;
  fps: 30 | 60;
  width: 1080;
  height: 1920;
  videoCodec: 'libx264' | 'libvpx-vp9';
  audioCodec: 'aac' | 'libopus';
  crf: number;
  preset: 'ultrafast' | 'veryfast' | 'medium';
  captionStyle: CaptionStyleConfig;
  scenes: HyperframeScene[];
}

/**
 * Counts approximate English syllables in a word for deterministic prosody duration weighting.
 */
export function countSyllables(rawWord: string): number {
  const clean = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 1;
  if (clean.length <= 3) return 1;
  const withoutSilentE = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = withoutSilentE.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

/**
 * Estimates Edge-TTS duration in seconds for a given narration script, voice rate percentage, and trailing pause.
 */
export function estimateEdgeTtsDuration(
  narrationText: string,
  ratePercent: number = 10,
  pauseAfterSec: number = 0.25,
  baseWpm: number = 170
): number {
  const words = narrationText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) {
    return Math.max(1.0, Number(pauseAfterSec.toFixed(2)));
  }

  const rateMultiplier = Math.max(0.5, 1 + ratePercent / 100);
  const effectiveWpm = baseWpm * rateMultiplier;
  const baseSecPerSyllable = 60 / (effectiveWpm * 1.48);

  let totalSec = 0;
  for (const w of words) {
    const syllables = countSyllables(w);
    let wordSec = Math.max(0.16, syllables * baseSecPerSyllable);
    if (/[,;:—–]$/.test(w)) {
      wordSec += 0.14 / rateMultiplier;
    } else if (/[.!?]$/.test(w)) {
      wordSec += 0.24 / rateMultiplier;
    }
    totalSec += wordSec;
  }

  const clamped = Math.max(1.2, totalSec + Math.max(0, pauseAfterSec));
  return Number(clamped.toFixed(2));
}

/**
 * Generates a deterministic acoustic waveform peak envelope [0.12 .. 0.96] for a narration script.
 */
export function generateSpeechWaveformPeaks(narrationText: string, numBars: number = 48): number[] {
  const clean = narrationText.trim() || 'hyperframes silence';
  const words = clean.split(/\s+/).filter(Boolean);
  const peaks: number[] = [];

  for (let i = 0; i < numBars; i++) {
    const norm = i / Math.max(1, numBars - 1);
    const wordPos = norm * words.length;
    const wordIdx = Math.min(words.length - 1, Math.floor(wordPos));
    const intraWordPhase = wordPos - wordIdx;
    const word = words[wordIdx] || 'a';

    // Hash character codes for deterministic harmonic texture
    let charHash = 0;
    for (let c = 0; c < word.length; c++) {
      charHash = (charHash * 31 + word.charCodeAt(c)) % 997;
    }

    // Envelope dips between words (pause valley) and peaks in mid-syllable
    const syllableArch = Math.sin(intraWordPhase * Math.PI);
    const punctuationDip = /[.,!?;:—]$/.test(word) && intraWordPhase > 0.72 ? 0.18 : 1.0;
    const harmonicJitter = 0.25 + ((charHash % 65) / 100);
    const rawAmp = (0.22 + 0.68 * syllableArch * harmonicJitter) * punctuationDip;
    peaks.push(Number(Math.min(0.96, Math.max(0.12, rawAmp)).toFixed(2)));
  }

  return peaks;
}

/**
 * Computes camera transform (scale, translateX, translateY) for a Hyperframe scene at normalized progress p in [0, 1].
 */
export function computeHyperframeTransform(
  curve: MotionCurve,
  progress: number
): { scale: number; translateX: number; translateY: number } {
  const p = Math.min(1, Math.max(0, progress));
  // Smooth ease-in-out curve
  const smooth = 0.5 - 0.5 * Math.cos(p * Math.PI);

  switch (curve) {
    case 'ken-burns-in':
      return {
        scale: Number((1.0 + smooth * 0.16).toFixed(4)),
        translateX: Number((-smooth * 14).toFixed(2)),
        translateY: Number((-smooth * 18).toFixed(2)),
      };
    case 'ken-burns-out':
      return {
        scale: Number((1.18 - smooth * 0.16).toFixed(4)),
        translateX: Number(((1 - smooth) * 12).toFixed(2)),
        translateY: Number(((1 - smooth) * 14).toFixed(2)),
      };
    case 'pan-up':
      return {
        scale: 1.12,
        translateX: 0,
        translateY: Number((28 - smooth * 56).toFixed(2)),
      };
    case 'drift-right':
      return {
        scale: 1.12,
        translateX: Number((-26 + smooth * 52).toFixed(2)),
        translateY: 0,
      };
    case 'static-lock':
    default:
      return {
        scale: 1.02,
        translateX: 0,
        translateY: 0,
      };
  }
}

export interface ActiveSceneSnapshot {
  scene: HyperframeScene;
  sceneIndex: number;
  localTimeSec: number;
  progress: number;
  startTimeSec: number;
  endTimeSec: number;
  totalDurationSec: number;
}

/**
 * Finds the active HyperframeScene and normalized progress at global playhead time currentTimeSec.
 */
export function getActiveSceneAtTime(
  scenes: HyperframeScene[],
  currentTimeSec: number
): ActiveSceneSnapshot | null {
  if (scenes.length === 0) return null;
  const totalDurationSec = Number(
    scenes.reduce((acc, s) => acc + Math.max(0.5, s.durationSec), 0).toFixed(2)
  );
  const clampedTime = Math.max(0, Math.min(currentTimeSec, totalDurationSec));

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const dur = Math.max(0.5, s.durationSec);
    const end = Number((cursor + dur).toFixed(3));
    if (clampedTime <= end || i === scenes.length - 1) {
      const localTimeSec = Number(Math.max(0, Math.min(dur, clampedTime - cursor)).toFixed(3));
      const progress = Number(Math.min(1, Math.max(0, localTimeSec / dur)).toFixed(4));
      return {
        scene: s,
        sceneIndex: i,
        localTimeSec,
        progress,
        startTimeSec: Number(cursor.toFixed(3)),
        endTimeSec: end,
        totalDurationSec,
      };
    }
    cursor = end;
  }

  return null;
}

/**
 * Runs deterministic Whisper word-level forced alignment across all scenes in the project.
 * Distributes scene voiceover duration across words proportional to syllable count + punctuation pauses.
 */
export function alignWhisperWordsForProject(
  scenes: HyperframeScene[],
  wordsPerChunk: 1 | 2 | 3 | 4 = 3
): {
  words: WhisperWordToken[];
  chunks: WhisperCaptionChunk[];
  totalDurationSec: number;
} {
  const allWords: WhisperWordToken[] = [];
  const allChunks: WhisperCaptionChunk[] = [];
  let sceneStartCursor = 0;

  scenes.forEach((scene, sIdx) => {
    const sceneDuration = Math.max(0.5, scene.durationSec);
    const activeSpeechWindow = Math.max(
      0.4,
      sceneDuration - Math.min(sceneDuration * 0.25, scene.pauseAfterSec)
    );
    const rawTokens = scene.narrationText
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (rawTokens.length === 0) {
      sceneStartCursor = Number((sceneStartCursor + sceneDuration).toFixed(3));
      return;
    }

    // Weight each word by syllable count + punctuation dwell
    const weights = rawTokens.map((token) => {
      const syl = countSyllables(token);
      const punctBonus = /[.!?]$/.test(token) ? 0.9 : /[,;:—–]$/.test(token) ? 0.45 : 0;
      return syl + punctBonus;
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

    let wordCursor = sceneStartCursor;
    const sceneWords: WhisperWordToken[] = rawTokens.map((token, wIdx) => {
      const share = (weights[wIdx] / totalWeight) * activeSpeechWindow;
      const startSec = Number(wordCursor.toFixed(2));
      const endSec = Number(
        (wIdx === rawTokens.length - 1
          ? sceneStartCursor + activeSpeechWindow
          : wordCursor + share
        ).toFixed(2)
      );
      const cleanWord = token.replace(/[^a-zA-Z0-9'-]/g, '');
      const syllables = countSyllables(token);
      const isEmphasis =
        syllables >= 3 ||
        /^[A-Z]{2,}$/.test(cleanWord) ||
        /\d/.test(cleanWord) ||
        /[!]$/.test(token);

      // Deterministic confidence between 0.94 and 0.99
      const confSeed = (token.length * 17 + sIdx * 13 + wIdx * 7) % 6;
      const confidence = Number((0.94 + confSeed * 0.01).toFixed(2));

      wordCursor += share;

      return {
        id: `${scene.id}-w-${wIdx}`,
        sceneId: scene.id,
        sceneIndex: sIdx,
        wordIndexInScene: wIdx,
        word: token,
        cleanWord: cleanWord || token,
        startSec,
        endSec: Math.max(Number((startSec + 0.08).toFixed(2)), endSec),
        durationSec: Number(Math.max(0.08, endSec - startSec).toFixed(2)),
        confidence,
        syllables,
        isEmphasis,
      };
    });

    allWords.push(...sceneWords);

    // Group scene words into short-form caption bursts (breaking early on sentence-ending punctuation)
    let currentGroup: WhisperWordToken[] = [];
    const flushGroup = () => {
      if (currentGroup.length === 0) return;
      const first = currentGroup[0];
      const last = currentGroup[currentGroup.length - 1];
      allChunks.push({
        id: `${scene.id}-chunk-${allChunks.length}`,
        sceneId: scene.id,
        sceneIndex: sIdx,
        startSec: first.startSec,
        endSec: last.endSec,
        text: currentGroup.map((w) => w.word).join(' '),
        words: [...currentGroup],
      });
      currentGroup = [];
    };

    for (const w of sceneWords) {
      currentGroup.push(w);
      const endsSentence = /[.!?]$/.test(w.word);
      if (currentGroup.length >= wordsPerChunk || endsSentence) {
        flushGroup();
      }
    }
    flushGroup();

    sceneStartCursor = Number((sceneStartCursor + sceneDuration).toFixed(3));
  });

  return {
    words: allWords,
    chunks: allChunks,
    totalDurationSec: Number(sceneStartCursor.toFixed(2)),
  };
}

/**
 * Formats seconds into SubRip (.srt) timestamp: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor((totalMs % 3600000) / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Formats seconds into WebVTT (.vtt) timestamp: HH:MM:SS.mmm
 */
export function formatVttTimestamp(sec: number): string {
  return formatSrtTimestamp(sec).replace(',', '.');
}

/**
 * Formats seconds into Advanced SubStation Alpha (.ass) timestamp: H:MM:SS.cc
 */
export function formatAssTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalCs = Math.round(clamped * 100);
  const hours = Math.floor(totalCs / 360000);
  const minutes = Math.floor((totalCs % 360000) / 6000);
  const seconds = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(
    2,
    '0'
  )}.${String(cs).padStart(2, '0')}`;
}

/**
 * Converts standard #RRGGBB hex to ASS &H00BBGGRR& color format.
 */
export function hexToAssColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '&H00FFFFFF&';
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H00${b}${g}${r}&`;
}

/**
 * Compiles WhisperCaptionChunk[] into a SubRip (.srt) file string.
 */
export function compileSrtSubtitles(chunks: WhisperCaptionChunk[], uppercase = false): string {
  return chunks
    .map((chunk, idx) => {
      const text = uppercase ? chunk.text.toUpperCase() : chunk.text;
      return `${idx + 1}\n${formatSrtTimestamp(chunk.startSec)} --> ${formatSrtTimestamp(
        chunk.endSec
      )}\n${text}\n`;
    })
    .join('\n');
}

/**
 * Compiles WhisperCaptionChunk[] into a WebVTT (.vtt) file string with word-level cue spans.
 */
export function compileVttSubtitles(
  chunks: WhisperCaptionChunk[],
  verticalPct = 74,
  uppercase = false
): string {
  const lines = ['WEBVTT', 'Kind: captions', 'Language: en-US', ''];
  chunks.forEach((chunk, idx) => {
    const wordTags = chunk.words
      .map((w) => {
        const display = uppercase ? w.word.toUpperCase() : w.word;
        return `<${formatVttTimestamp(w.startSec)}><c>${display}</c>`;
      })
      .join(' ');
    lines.push(
      `${idx + 1}`,
      `${formatVttTimestamp(chunk.startSec)} --> ${formatVttTimestamp(
        chunk.endSec
      )} line:${verticalPct}% position:50% align:center`,
      wordTags,
      ''
    );
  });
  return lines.join('\n');
}

/**
 * Compiles WhisperCaptionChunk[] into an Advanced SubStation Alpha (.ass) karaoke file for FFmpeg libass filter.
 */
export function compileAssSubtitles(
  chunks: WhisperCaptionChunk[],
  style: CaptionStyleConfig
): string {
  const primaryAss = hexToAssColor(style.activeHighlightHex); // Karaoke fill color
  const secondaryAss = hexToAssColor(style.primaryHex); // Pre-spoken word color
  const marginV = Math.round(((100 - style.verticalPositionPct) / 100) * 1920);

  const header = [
    '[Script Info]',
    'Title: Hyperframes Whisper Word-Level Karaoke Subtitles',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    'PlayResX: 1080',
    'PlayResY: 1920',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: KaraokeShort,DejaVu Sans,${style.fontSizePx},${primaryAss},${secondaryAss},&H00080C14&,&H80000000&,-1,0,0,0,100,100,1,0,1,${style.strokeWidthPx},2,2,60,60,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = chunks.map((chunk) => {
    const startAss = formatAssTimestamp(chunk.startSec);
    const endAss = formatAssTimestamp(chunk.endSec);
    const karaokeWords = chunk.words
      .map((w) => {
        const durCs = Math.max(8, Math.round((w.endSec - w.startSec) * 100));
        const wordStr = (style.uppercase ? w.word.toUpperCase() : w.word)
          .replace(/\\/g, '')
          .replace(/\{/g, '')
          .replace(/\}/g, '');
        return `{\\k${durCs}}${wordStr}`;
      })
      .join(' ');
    return `Dialogue: 0,${startAss},${endAss},KaraokeShort,,0,0,0,,${karaokeWords}`;
  });

  return [...header, ...events, ''].join('\n');
}

/**
 * Builds the reproducible CLI shell commands for Edge-TTS synthesis, Whisper alignment, and FFmpeg filtergraph rendering.
 */
export function buildFfmpegPipelineCommands(project: HyperframesProject): {
  edgeTtsCommands: string[];
  whisperCommands: string[];
  ffmpegCommand: string;
  filterComplex: string;
} {
  const edgeTtsCommands = project.scenes.map((scene, idx) => {
    const rateStr = `${scene.ratePercent >= 0 ? '+' : ''}${scene.ratePercent}%`;
    const pitchStr = `${scene.pitchHz >= 0 ? '+' : ''}${scene.pitchHz}Hz`;
    const escapedText = scene.narrationText.replace(/"/g, '\\"');
    return `edge-tts --voice "${scene.voiceId}" --rate="${rateStr}" --pitch="${pitchStr}" --text "${escapedText}" --write-media "build/scene_${idx + 1}_vo.wav" --write-subtitles "build/scene_${idx + 1}_raw.vtt"`;
  });

  const whisperCommands = [
    `ffmpeg -y ${project.scenes
      .map((_, i) => `-i "build/scene_${i + 1}_vo.wav"`)
      .join(' ')} -filter_complex "concat=n=${project.scenes.length}:v=0:a=1[vo_raw]" -map "[vo_raw]" "build/master_vo.wav"`,
    `whisper "build/master_vo.wav" --model base.en --language en --word_timestamps True --max_words_per_line ${project.captionStyle.wordsPerChunk} --output_format json --output_dir "build/whisper"`,
  ];

  // Construct FFmpeg zoompan & xfade filtergraph
  const sceneFilters = project.scenes.map((scene, idx) => {
    const frames = Math.max(15, Math.round(scene.durationSec * project.fps));
    let zoomExpr = `min(zoom+0.0008,1.16)`;
    if (scene.motionCurve === 'ken-burns-out') {
      zoomExpr = `if(eq(on,1),1.16,max(1.0,zoom-0.0008))`;
    } else if (scene.motionCurve === 'static-lock') {
      zoomExpr = `1.02`;
    }
    return `[${idx}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,zoompan=z='${zoomExpr}':d=${frames}:s=1080x1920:fps=${project.fps},setsar=1[v${idx}]`;
  });

  const concatInputs = project.scenes.map((_, i) => `[v${i}]`).join('');
  const filterComplexParts = [
    ...sceneFilters,
    `${concatInputs}concat=n=${project.scenes.length}:v=1:a=0,ass='build/whisper_karaoke.ass'[v_out]`,
    `[${project.scenes.length}:a]loudnorm=I=-14:TP=-1.5:LRA=11[a_out]`,
  ];

  const filterComplex = filterComplexParts.join(';\n  ');

  const inputs = [
    ...project.scenes.map((s) => `-loop 1 -t ${s.durationSec.toFixed(2)} -i "${s.imageUrl}"`),
    `-i "build/master_vo.wav"`,
  ].join(' \\\n  ');

  const ffmpegCommand = [
    `ffmpeg -y \\`,
    `  ${inputs} \\`,
    `  -filter_complex "\\`,
    `  ${filterComplex}" \\`,
    `  -map "[v_out]" -map "[a_out]" \\`,
    `  -c:v ${project.videoCodec} -preset ${project.preset} -crf ${project.crf} -pix_fmt yuv420p \\`,
    `  -c:a ${project.audioCodec} -b:a 192k -ar 44100 \\`,
    `  -movflags +faststart "output/${project.id}_1080x1920.mp4"`,
  ].join('\n');

  return {
    edgeTtsCommands,
    whisperCommands,
    ffmpegCommand,
    filterComplex,
  };
}

export const DEFAULT_SCENE_ASSETS = {
  datacenter: '/src/assets/images/scene_cyber_datacenter_1794985088731.jpg',
  quantumChip: '/src/assets/images/scene_quantum_chip_1794985089976.jpg',
  neuralStudio: '/src/assets/images/scene_neural_studio_1794985090489.jpg',
  cityAerial: '/src/assets/images/scene_future_city_aerial_1794985091705.jpg',
};

export function createInitialHyperframesProject(): HyperframesProject {
  const rawScenes: Array<
    Omit<HyperframeScene, 'durationSec' | 'waveformPeaks'>
  > = [
    {
      id: 'hf-scene-1',
      index: 0,
      title: '01. Sub-Millisecond Inference Hook',
      lowerThirdKicker: 'Architecture Benchmark · 9:16 Vertical',
      narrationText:
        'Why do ninety percent of short-form videos lose retention before second three? Because static frames fail to synchronize visual motion with vocal cadence.',
      imageUrl: DEFAULT_SCENE_ASSETS.datacenter,
      accentHex: '#38BDF8',
      motionCurve: 'ken-burns-in',
      visualFilter: 'cyber-cool',
      transition: 'crossfade',
      voiceId: 'en-US-ChristopherNeural',
      ratePercent: 12,
      pitchHz: 0,
      pauseAfterSec: 0.25,
    },
    {
      id: 'hf-scene-2',
      index: 1,
      title: '02. Edge-TTS & Whisper Alignment',
      lowerThirdKicker: 'Forced Phoneme Timing · 44.1 kHz PCM',
      narrationText:
        'First, Edge-TTS synthesizes neural prosody with exact rate and pitch control. Then Whisper extracts word-level timestamps down to ten millisecond precision.',
      imageUrl: DEFAULT_SCENE_ASSETS.neuralStudio,
      accentHex: '#F59E0B',
      motionCurve: 'pan-up',
      visualFilter: 'warm-studio',
      transition: 'crossfade',
      voiceId: 'en-US-ChristopherNeural',
      ratePercent: 12,
      pitchHz: 0,
      pauseAfterSec: 0.25,
    },
    {
      id: 'hf-scene-3',
      index: 2,
      title: '03. Silicon FFmpeg Filtergraph',
      lowerThirdKicker: 'libx264 · libass Karaoke Overlay',
      narrationText:
        'Finally, Hyperframes compiles keyframe camera curves and SubStation Alpha karaoke tags straight into a single hardware FFmpeg filtergraph.',
      imageUrl: DEFAULT_SCENE_ASSETS.quantumChip,
      accentHex: '#10B981',
      motionCurve: 'ken-burns-out',
      visualFilter: 'cinematic-contrast',
      transition: 'crossfade',
      voiceId: 'en-US-ChristopherNeural',
      ratePercent: 10,
      pitchHz: -2,
      pauseAfterSec: 0.3,
    },
    {
      id: 'hf-scene-4',
      index: 3,
      title: '04. Automated Batch Delivery',
      lowerThirdKicker: 'Loudness Normalized · -14 LUFS',
      narrationText:
        'Every export ships loudness-normalized to minus fourteen LUFS with fast-start MP4 headers ready for instant vertical streaming.',
      imageUrl: DEFAULT_SCENE_ASSETS.cityAerial,
      accentHex: '#60A5FA',
      motionCurve: 'drift-right',
      visualFilter: 'cinematic-contrast',
      transition: 'cut',
      voiceId: 'en-US-ChristopherNeural',
      ratePercent: 10,
      pitchHz: 0,
      pauseAfterSec: 0.35,
    },
  ];

  const scenes: HyperframeScene[] = rawScenes.map((s) => {
    const voice = EDGE_TTS_VOICES.find((v) => v.id === s.voiceId) || EDGE_TTS_VOICES[0];
    const durationSec = estimateEdgeTtsDuration(
      s.narrationText,
      s.ratePercent,
      s.pauseAfterSec,
      voice.baseWpm
    );
    const waveformPeaks = generateSpeechWaveformPeaks(s.narrationText, 48);
    return {
      ...s,
      durationSec,
      waveformPeaks,
    };
  });

  return {
    id: 'hyperframes-short-01',
    title: 'Automated Short-Form Pipeline Explainer',
    fps: 60,
    width: 1080,
    height: 1920,
    videoCodec: 'libx264',
    audioCodec: 'aac',
    crf: 20,
    preset: 'veryfast',
    captionStyle: {
      wordsPerChunk: 3,
      fontSizePx: 68,
      verticalPositionPct: 74,
      primaryHex: '#F8FAFC',
      activeHighlightHex: '#38BDF8',
      strokeWidthPx: 4,
      uppercase: true,
      showSafeZones: true,
    },
    scenes,
  };
}
