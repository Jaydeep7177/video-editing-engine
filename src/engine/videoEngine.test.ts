import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSyllables,
  estimateEdgeTtsDuration,
  computeHyperframeTransform,
  getActiveSceneAtTime,
  alignWhisperWordsForProject,
  formatSrtTimestamp,
  formatAssTimestamp,
  compileSrtSubtitles,
  compileAssSubtitles,
  compileVttSubtitles,
  buildFfmpegPipelineCommands,
  createInitialHyperframesProject,
} from './videoEngine';

test('countSyllables accurately estimates English syllable counts', () => {
  assert.equal(countSyllables('code'), 1);
  assert.equal(countSyllables('whisper'), 2);
  assert.equal(countSyllables('hyperframes'), 3);
  assert.equal(countSyllables('synchronization'), 5);
});

test('estimateEdgeTtsDuration scales inversely with speaking rate percentage', () => {
  const script =
    'Hyperframes synchronizes neural Edge-TTS prosody with Whisper word-level timestamps.';
  const slowDur = estimateEdgeTtsDuration(script, -20, 0.25, 170);
  const normalDur = estimateEdgeTtsDuration(script, 0, 0.25, 170);
  const fastDur = estimateEdgeTtsDuration(script, 30, 0.25, 170);

  assert.ok(slowDur > normalDur, `Expected slowDur (${slowDur}) > normalDur (${normalDur})`);
  assert.ok(normalDur > fastDur, `Expected normalDur (${normalDur}) > fastDur (${fastDur})`);
});

test('computeHyperframeTransform interpolates smoothly between progress 0 and 1', () => {
  const start = computeHyperframeTransform('ken-burns-in', 0);
  const mid = computeHyperframeTransform('ken-burns-in', 0.5);
  const end = computeHyperframeTransform('ken-burns-in', 1);

  assert.equal(start.scale, 1.0);
  assert.ok(mid.scale > 1.0 && mid.scale < 1.16);
  assert.equal(end.scale, 1.16);
});

test('alignWhisperWordsForProject produces monotonic word timestamps and chunk groupings', () => {
  const project = createInitialHyperframesProject();
  const { words, chunks, totalDurationSec } = alignWhisperWordsForProject(
    project.scenes,
    project.captionStyle.wordsPerChunk
  );

  assert.ok(words.length > 30, 'Expected at least 30 aligned word tokens across 4 scenes');
  assert.ok(chunks.length >= 10, 'Expected at least 10 caption bursts');
  assert.ok(totalDurationSec > 10, 'Expected total duration over 10 seconds');

  for (let i = 1; i < words.length; i++) {
    assert.ok(
      words[i].startSec >= words[i - 1].startSec,
      `Word ${i} startSec (${words[i].startSec}) must be >= previous (${words[i - 1].startSec})`
    );
    assert.ok(
      words[i].endSec > words[i].startSec,
      `Word ${i} endSec (${words[i].endSec}) must be > startSec (${words[i].startSec})`
    );
  }

  for (const chunk of chunks) {
    assert.ok(
      chunk.words.length <= project.captionStyle.wordsPerChunk,
      `Chunk "${chunk.text}" exceeded max words per chunk`
    );
  }
});

test('getActiveSceneAtTime resolves correct scene and progress across timeline', () => {
  const project = createInitialHyperframesProject();
  const snapStart = getActiveSceneAtTime(project.scenes, 0);
  assert.ok(snapStart);
  assert.equal(snapStart.sceneIndex, 0);
  assert.equal(snapStart.progress, 0);

  const firstDur = project.scenes[0].durationSec;
  const snapSecond = getActiveSceneAtTime(project.scenes, firstDur + 0.5);
  assert.ok(snapSecond);
  assert.equal(snapSecond.sceneIndex, 1);
  assert.ok(snapSecond.localTimeSec > 0);
});

test('subtitle compilers produce valid SRT, VTT, and ASS karaoke scripts', () => {
  const project = createInitialHyperframesProject();
  const { chunks } = alignWhisperWordsForProject(project.scenes, 3);

  assert.equal(formatSrtTimestamp(65.432), '00:01:05,432');
  assert.equal(formatAssTimestamp(65.432), '0:01:05.43');

  const srt = compileSrtSubtitles(chunks, true);
  assert.ok(srt.includes('00:00:00,000 -->'));
  assert.ok(srt.includes('WHY DO NINETY'));

  const vtt = compileVttSubtitles(chunks, 74, true);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('line:74%'));

  const ass = compileAssSubtitles(chunks, project.captionStyle);
  assert.ok(ass.includes('[Script Info]'));
  assert.ok(ass.includes('PlayResX: 1080'));
  assert.ok(ass.includes('PlayResY: 1920'));
  assert.ok(ass.includes('{\\k'));
});

test('buildFfmpegPipelineCommands builds edge-tts, whisper, and ffmpeg filtergraph', () => {
  const project = createInitialHyperframesProject();
  const pipeline = buildFfmpegPipelineCommands(project);

  assert.equal(pipeline.edgeTtsCommands.length, project.scenes.length);
  assert.ok(pipeline.edgeTtsCommands[0].includes('edge-tts --voice "en-US-ChristopherNeural"'));
  assert.ok(pipeline.whisperCommands[1].includes('--word_timestamps True'));
  assert.ok(pipeline.ffmpegCommand.includes('zoompan='));
  assert.ok(pipeline.ffmpegCommand.includes("ass='build/whisper_karaoke.ass'"));
  assert.ok(pipeline.ffmpegCommand.includes('loudnorm=I=-14'));
});
