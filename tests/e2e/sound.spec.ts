/**
 * Browser verification of the Morituri sound engine:
 * - Renders sounds with OfflineAudioContext in headless Chrome and checks peak <= -1 dBFS,
 *   loudness hierarchy, spectral centroid (brightness), and 4-variation distinctiveness/cohesion.
 * - Verifies #lab=sounds UI, A/B dual switches, zero console/page errors, and auto-unlock in a match.
 */
import { expect, test } from '@playwright/test';
import type { render, ROUND } from '../../src/music/lab';
import { LAB_SOUNDS, type MeasuredEntry } from '../../src/sound/lab';
import { started, steps } from './helpers';

declare global {
  interface Window {
    morituriSoundLab?: {
      measureLabSounds(keys?: readonly string[]): Promise<MeasuredEntry[]>;
    };
    morituriMusicLab: {
      render: typeof render;
      ROUND: typeof ROUND;
    };
  }
}

test('sound lab renders all recipes within peak/loudness/brightness targets and game unlocks cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/?draw=off#lab=sounds');
  await expect(page.locator('.sound-lab button[data-sound]')).toHaveCount(LAB_SOUNDS.length);

  // Switch a dual-version toggle and verify it flips A -> B -> A
  const clashToggle = page.locator('.sound-lab button[data-dual="clash"]');
  await expect(clashToggle).toHaveAttribute('data-version', 'a');
  await clashToggle.click();
  await expect(clashToggle).toHaveAttribute('data-version', 'b');
  await clashToggle.click();
  await expect(clashToggle).toHaveAttribute('data-version', 'a');

  // Measure every sound across all 4 variations (and both A/B versions) in OfflineAudioContext
  const measured = await page.evaluate(async () => window.morituriSoundLab!.measureLabSounds());
  expect(measured.length).toBeGreaterThan(70);

  if (process.env['PRINT_SOUND_TABLE']) {
    const lines = [
      '| Sound | Ver | Len (s) | Peak (dBFS) | Loud (dB) | Centroid (Hz) | Var diff | Loud spread (dB) |',
      '|---|---:|---:|---:|---:|---:|---:|---:|',
      ...measured.map((r) =>
        `| ${r.key} | ${r.version} | ${r.duration.toFixed(2)} | ${r.peakDb.toFixed(1)} | ${r.loudnessDb.toFixed(1)} | ${Math.round(r.centroidHz)} | ${r.variations.minDiff.toFixed(2)}-${r.variations.maxDiff.toFixed(2)} | ${r.variations.loudnessSpreadDb.toFixed(2)} |`,
      ),
    ];
    console.log('\n' + lines.join('\n') + '\n');
  }

  for (const row of measured) {
    expect(row.duration, `${row.key} (${row.version}) duration`).toBeGreaterThan(0.03);
    expect(row.peakDb, `${row.key} (${row.version}) peak <= -1 dBFS`).toBeLessThanOrEqual(-1.0);
    expect(row.loudnessDb, `${row.key} (${row.version}) audible`).toBeGreaterThan(-45);
    expect(row.centroidHz, `${row.key} (${row.version}) centroid`).toBeGreaterThan(80);
    expect(row.variations.minDiff, `${row.key} (${row.version}) 4 variations differ`).toBeGreaterThan(0.08);
    expect(row.variations.loudnessSpreadDb, `${row.key} (${row.version}) variations stay cohesive in loudness`).toBeLessThan(4.5);
  }

  // Acoustic sanity checks: brightness and loudness hierarchy
  const find = (key: string, version = '-'): MeasuredEntry =>
    measured.find((m) => m.key === key && m.version === version)!;

  expect(find('swingSword').centroidHz).toBeGreaterThan(find('swingGreatsword').centroidHz * 2);
  expect(find('swingSword').centroidHz).toBeGreaterThan(find('swingHalberd').centroidHz * 2);
  expect(find('swingSpear').centroidHz).toBeGreaterThan(find('swingSword').centroidHz);
  expect(find('clashIronIron', 'a').centroidHz).toBeGreaterThan(find('clashWoodWood', 'a').centroidHz * 1.4);
  expect(find('clashIronBronze', 'a').duration).toBeGreaterThan(find('clashWoodWood', 'a').duration * 2);
  expect(find('hitKillSword', 'a').loudnessDb).toBeGreaterThan(find('step').loudnessDb + 8);
  expect(find('death').loudnessDb).toBeGreaterThan(find('swingSword').loudnessDb + 4);
  expect(find('crowdRoar', 'a').loudnessDb).toBeGreaterThan(find('crowdHush', 'a').loudnessDb + 6);
  expect(find('crowdGasp', 'a').centroidHz).toBeLessThan(3500);
  expect(find('winClangBronze').loudnessDb).toBeLessThan(find('clashIronBronze', 'a').loudnessDb - 3);
  expect(find('winClangIron').centroidHz).toBeGreaterThan(find('winClangWood').centroidHz);
  expect(find('winSkyBlade').centroidHz).toBeGreaterThan(find('winBoot').centroidHz * 1.8);
  expect(find('crowdMatchWin', 'a').loudnessDb).toBeGreaterThan(find('crowdWin', 'a').loudnessDb + 1);
  expect(find('crowdAngry', 'a').loudnessDb).toBeGreaterThan(find('crowdHush', 'a').loudnessDb + 5);
  expect(find('spearLands').duration).toBeGreaterThan(0.15);
  expect(find('hatchTremble').duration).toBeGreaterThan(0.25);

  // Trigger a lab button click (plays 4 variations) and verify no errors
  await page.locator('.sound-lab button[data-sound="swingSword"]').click();

  // Check victory crowd swells do not cover the music of victory
  await page.goto('/?draw=off#lab=music');
  await page.waitForFunction(() => window.morituriMusicLab);
  const victoryMusicDb = await page.evaluate(async () => {
    const { buffer } = await window.morituriMusicLab!.render('own', window.morituriMusicLab!.ROUND, 52, 22050, 1);
    const data = buffer.getChannelData(0);
    // Loudest 100 ms RMS in the victory section (43..48 s)
    const block = Math.round(22050 / 10);
    let best = 0;
    for (let i = 43 * 22050; i + block < 48 * 22050; i += block) {
      let sum = 0;
      for (let j = 0; j < block; j++) sum += data[i + j]! ** 2;
      if (sum / block > best) best = sum / block;
    }
    return 10 * Math.log10(best + 1e-12);
  });
  expect(find('crowdWin', 'a').loudnessDb).toBeLessThan(victoryMusicDb + 1);
  expect(find('crowdMatchWin', 'a').loudnessDb).toBeLessThan(victoryMusicDb + 2.5);

  // Verify live match hooks in sound cleanly and unlocks on first input
  await page.goto('/?draw=off&seed=1#play=bots&arena=sands');
  await started(page);
  await page.keyboard.press('Space');
  await steps(page, 180);
  expect(errors).toEqual([]);
});
