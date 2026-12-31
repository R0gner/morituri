/**
 * #lab panel for all Morituri sound effects.
 * Discovered automatically by src/lab.ts via `export const items: LabItem[]`.
 * Every sound has a button that plays its four variations one after another;
 * dual-version sounds include an A/B toggle so the user can switch and compare.
 */
import { LANGUAGES, t } from '../i18n';
import type { LabItem, LabView } from '../labitem';
import { WEAPON_AUDIO } from './materials';
import { summarizeVariations, type SoundMetrics, type VariationSummary } from './measure';
import { Mixer } from './mixer';
import { RECIPES, VARIATIONS, renderRecipe, type RecipeId, type RecipeParams, type RenderedTake } from './recipes';
import { DUAL_SOUND_IDS, soundSettings, soundVariants, type DualSoundId, type SoundVariant } from './settings';

type SoundText = ReturnType<typeof t>['sound'];
type ItemKey = keyof SoundText['items'];
type GroupKey = keyof SoundText['groups'];

export interface LabSoundEntry {
  key: ItemKey;
  group: GroupKey;
  recipe: RecipeId;
  cacheKey: string;
  params: Omit<RecipeParams, 'variation' | 'version'>;
  dual?: DualSoundId;
}

const wParams = (weapon: keyof typeof WEAPON_AUDIO, force = 0.95): Omit<RecipeParams, 'variation' | 'version'> => {
  const w = WEAPON_AUDIO[weapon];
  return { material: w.material, secondary: w.secondary, weight: w.weight, force, weapon };
};

export const LAB_SOUNDS: readonly LabSoundEntry[] = [
  // Weapon swings
  { key: 'swingFist', group: 'swings', recipe: 'swing', cacheKey: 'swing:fist', params: wParams('fist') },
  { key: 'swingSword', group: 'swings', recipe: 'swing', cacheKey: 'swing:sword', params: wParams('sword') },
  { key: 'swingSpear', group: 'swings', recipe: 'swing', cacheKey: 'swing:spear', params: wParams('spear') },
  { key: 'swingAxe', group: 'swings', recipe: 'swing', cacheKey: 'swing:axe', params: wParams('axe') },
  { key: 'swingRoundShield', group: 'swings', recipe: 'swing', cacheKey: 'swing:roundShield', params: wParams('roundShield') },
  { key: 'swingLargeShield', group: 'swings', recipe: 'swing', cacheKey: 'swing:largeShield', params: wParams('largeShield') },
  { key: 'swingGreatsword', group: 'swings', recipe: 'swing', cacheKey: 'swing:greatsword', params: wParams('greatsword') },
  { key: 'swingHalberd', group: 'swings', recipe: 'swing', cacheKey: 'swing:halberd', params: wParams('halberd') },
  { key: 'swingLongSpear', group: 'swings', recipe: 'swing', cacheKey: 'swing:longSpear', params: wParams('longSpear') },
  { key: 'swingStone', group: 'swings', recipe: 'swing', cacheKey: 'swing:stone', params: wParams('stone') },

  // Hits, clashes and blocks
  { key: 'hitKillSword', group: 'hits', recipe: 'hitKill', cacheKey: 'hitKill:sword', params: wParams('sword', 1.0), dual: 'hitKill' },
  { key: 'hitKillSpear', group: 'hits', recipe: 'hitKill', cacheKey: 'hitKill:spear', params: wParams('spear', 1.0), dual: 'hitKill' },
  { key: 'hitKillAxe', group: 'hits', recipe: 'hitKill', cacheKey: 'hitKill:axe', params: wParams('axe', 1.05), dual: 'hitKill' },
  { key: 'hitKillGreatsword', group: 'hits', recipe: 'hitKill', cacheKey: 'hitKill:greatsword', params: wParams('greatsword', 1.15), dual: 'hitKill' },
  { key: 'hitKillHalberd', group: 'hits', recipe: 'hitKill', cacheKey: 'hitKill:halberd', params: wParams('halberd', 1.15), dual: 'hitKill' },
  { key: 'hitPommel', group: 'hits', recipe: 'hitPommel', cacheKey: 'hitPommel:sword', params: wParams('sword', 1.0) },
  { key: 'hitBluntFist', group: 'hits', recipe: 'hitBlunt', cacheKey: 'hitBlunt:fist', params: wParams('fist', 0.95) },
  { key: 'hitBluntRoundShield', group: 'hits', recipe: 'hitBlunt', cacheKey: 'hitBlunt:roundShield', params: wParams('roundShield', 1.0) },
  { key: 'hitBluntLargeShield', group: 'hits', recipe: 'hitBlunt', cacheKey: 'hitBlunt:largeShield', params: wParams('largeShield', 1.1) },
  { key: 'hitBluntStone', group: 'hits', recipe: 'hitBlunt', cacheKey: 'hitBlunt:stone', params: wParams('stone', 1.05) },
  { key: 'clashIronIron', group: 'hits', recipe: 'clash', cacheKey: 'clash:iron:iron:l', params: { material: 'iron', secondary: 'iron', weight: 0.55, force: 1.05 }, dual: 'clash' },
  { key: 'clashIronBronze', group: 'hits', recipe: 'clash', cacheKey: 'clash:bronze:iron:l', params: { material: 'iron', secondary: 'bronze', weight: 0.5, force: 1.05 }, dual: 'clash' },
  { key: 'clashIronWood', group: 'hits', recipe: 'clash', cacheKey: 'clash:iron:wood:h', params: { material: 'iron', secondary: 'wood', weight: 0.72, force: 1.05 }, dual: 'clash' },
  { key: 'clashWoodWood', group: 'hits', recipe: 'clash', cacheKey: 'clash:wood:wood:h', params: { material: 'wood', secondary: 'wood', weight: 0.75, force: 1.0 }, dual: 'clash' },
  { key: 'blockBronze', group: 'hits', recipe: 'block', cacheKey: 'block:iron:bronze:0', params: { material: 'iron', secondary: 'bronze', weight: 0.5, force: 1.0, weapon: 'sword' } },
  { key: 'blockWood', group: 'hits', recipe: 'block', cacheKey: 'block:iron:wood:0', params: { material: 'iron', secondary: 'wood', weight: 0.75, force: 1.0, weapon: 'sword' } },
  { key: 'blockTorn', group: 'hits', recipe: 'block', cacheKey: 'block:iron:bronze:1', params: { material: 'iron', secondary: 'bronze', weight: 0.62, force: 1.1, weapon: 'axe', flag: true } },
  { key: 'blockPerfect', group: 'hits', recipe: 'blockPerfect', cacheKey: 'blockPerfect:bronze', params: { material: 'iron', secondary: 'bronze', weight: 0.5, force: 1.15, weapon: 'sword' }, dual: 'blockPerfect' },
  { key: 'blockBroken', group: 'hits', recipe: 'blockBroken', cacheKey: 'blockBroken:wood', params: { material: 'iron', secondary: 'wood', weight: 0.96, force: 1.25, weapon: 'greatsword' } },

  // Throws, edges and walls
  { key: 'throwSword', group: 'throws', recipe: 'throw', cacheKey: 'throw:sword', params: wParams('sword', 1.0) },
  { key: 'throwSpear', group: 'throws', recipe: 'throw', cacheKey: 'throw:spear', params: wParams('spear', 1.0) },
  { key: 'throwGreatsword', group: 'throws', recipe: 'throw', cacheKey: 'throw:greatsword', params: wParams('greatsword', 1.05) },
  { key: 'throwShield', group: 'throws', recipe: 'throw', cacheKey: 'throw:roundShield', params: wParams('roundShield', 1.0) },
  { key: 'throwStone', group: 'throws', recipe: 'throw', cacheKey: 'throw:stone', params: wParams('stone', 1.0) },
  { key: 'deflect', group: 'throws', recipe: 'deflect', cacheKey: 'deflect:iron', params: { material: 'iron', weight: 0.5, force: 1.1, weapon: 'sword' } },
  { key: 'catch', group: 'throws', recipe: 'catch', cacheKey: 'catch:iron', params: { material: 'iron', weight: 0.45, force: 1.0, weapon: 'sword' } },
  { key: 'edge', group: 'throws', recipe: 'edge', cacheKey: 'edge', params: { material: 'iron', weight: 0.5, force: 1.0 }, dual: 'edge' },
  { key: 'wallStickSpear', group: 'throws', recipe: 'wallStick', cacheKey: 'wallStick:spear', params: wParams('spear', 1.05) },
  { key: 'wallStickLongSpear', group: 'throws', recipe: 'wallStick', cacheKey: 'wallStick:longSpear', params: wParams('longSpear', 1.05) },
  { key: 'wallBounceSword', group: 'throws', recipe: 'wallBounce', cacheKey: 'wallBounce:sword', params: wParams('sword', 0.95) },
  { key: 'wallBounceShield', group: 'throws', recipe: 'wallBounce', cacheKey: 'wallBounce:roundShield', params: wParams('roundShield', 0.95) },
  { key: 'wallBounceStone', group: 'throws', recipe: 'wallBounce', cacheKey: 'wallBounce:stone', params: wParams('stone', 0.95) },

  // Body, ground and boxes
  { key: 'landSword', group: 'body', recipe: 'land', cacheKey: 'land:sword', params: wParams('sword', 0.75) },
  { key: 'landShield', group: 'body', recipe: 'land', cacheKey: 'land:roundShield', params: wParams('roundShield', 0.8) },
  { key: 'landStone', group: 'body', recipe: 'land', cacheKey: 'land:stone', params: wParams('stone', 0.8) },
  { key: 'pickupSword', group: 'body', recipe: 'pickup', cacheKey: 'pickup:sword', params: wParams('sword', 0.7) },
  { key: 'pickupSpear', group: 'body', recipe: 'pickup', cacheKey: 'pickup:spear', params: wParams('spear', 0.7) },
  { key: 'pickupShield', group: 'body', recipe: 'pickup', cacheKey: 'pickup:roundShield', params: wParams('roundShield', 0.7) },
  { key: 'dropWeapon', group: 'body', recipe: 'drop', cacheKey: 'drop:sword', params: wParams('sword', 0.7) },
  { key: 'roll', group: 'body', recipe: 'roll', cacheKey: 'roll', params: { material: 'sand', weight: 0.5, force: 0.9 } },
  { key: 'step', group: 'body', recipe: 'step', cacheKey: 'step', params: { material: 'sand', weight: 0.2, force: 0.6 } },
  { key: 'down', group: 'body', recipe: 'down', cacheKey: 'down', params: { material: 'flesh', secondary: 'sand', weight: 0.8, force: 1.0 } },
  { key: 'jump', group: 'body', recipe: 'jump', cacheKey: 'jump', params: { material: 'flesh', secondary: 'sand', weight: 0.8, force: 1.0 } },
  { key: 'punch', group: 'body', recipe: 'punch', cacheKey: 'punch:hit', params: { material: 'flesh', weight: 0.5, force: 0.9, flag: false } },
  { key: 'punchKill', group: 'body', recipe: 'punch', cacheKey: 'punch:kill', params: { material: 'flesh', weight: 0.7, force: 1.25, flag: true } },
  { key: 'death', group: 'body', recipe: 'death', cacheKey: 'death', params: { material: 'flesh', secondary: 'sand', weight: 0.85, force: 1.2 } },
  { key: 'boxLight', group: 'body', recipe: 'box', cacheKey: 'box:light', params: { material: 'wood', secondary: 'iron', weight: 0.5, force: 0.9, flag: false } },
  { key: 'boxHeavy', group: 'body', recipe: 'box', cacheKey: 'box:heavy', params: { material: 'wood', secondary: 'iron', weight: 0.9, force: 1.15, flag: true } },
  { key: 'hatchTremble', group: 'body', recipe: 'hatchTremble', cacheKey: 'hatchTremble:0', params: { material: 'wood', secondary: 'sand', weight: 0.65, force: 0.9, flag: false } },
  { key: 'boxRise', group: 'body', recipe: 'boxRise', cacheKey: 'boxRise:light:0', params: { material: 'wood', secondary: 'iron', weight: 0.65, force: 0.95, flag: false } },
  { key: 'boxSink', group: 'body', recipe: 'boxSink', cacheKey: 'boxSink:light:0', params: { material: 'wood', secondary: 'stone', weight: 0.65, force: 0.85, flag: false } },

  // Stands and round signals
  { key: 'edgeIgnite', group: 'arena', recipe: 'edgeIgnite', cacheKey: 'edgeIgnite', params: { material: 'stone', weight: 0.85, force: 1.0 } },
  { key: 'edgeFire', group: 'arena', recipe: 'edgeFire', cacheKey: 'edgeFire', params: { material: 'stone', weight: 0.7, force: 0.85 } },
  { key: 'stoneThrown', group: 'arena', recipe: 'stoneThrown', cacheKey: 'stoneThrown:stone', params: { material: 'stone', weight: 0.6, force: 0.95, duration: 0.8, flag: false } },
  { key: 'spearThrown', group: 'arena', recipe: 'stoneThrown', cacheKey: 'stoneThrown:spear', params: { material: 'iron', weight: 0.5, force: 0.95, duration: 0.8, flag: true } },
  { key: 'stoneLands', group: 'arena', recipe: 'stoneLands', cacheKey: 'stoneLands:stone', params: { material: 'stone', secondary: 'sand', weight: 0.7, force: 1.05, flag: false } },
  { key: 'spearLands', group: 'arena', recipe: 'spearLands', cacheKey: 'spearLands', params: { material: 'iron', secondary: 'wood', weight: 0.58, force: 1.05, weapon: 'spear' } },
  { key: 'twoLeft', group: 'arena', recipe: 'twoLeft', cacheKey: 'twoLeft', params: { material: 'bronze', weight: 0.9, force: 1.0 } },
  { key: 'roundStart', group: 'arena', recipe: 'roundStart', cacheKey: 'roundStart', params: { material: 'bronze', secondary: 'iron', weight: 0.9, force: 1.0 } },
  { key: 'roundOverWin', group: 'arena', recipe: 'roundOver', cacheKey: 'roundOver:win', params: { material: 'bronze', weight: 0.9, force: 1.0 } },
  { key: 'roundOverDraw', group: 'arena', recipe: 'roundOver', cacheKey: 'roundOver:draw', params: { material: 'bronze', weight: 0.9, force: 0.25 } },

  // Victory poses
  { key: 'winClangBronze', group: 'winning', recipe: 'winClang', cacheKey: 'winClang:bronze:iron', params: { material: 'iron', secondary: 'bronze', weight: 0.5, force: 1, weapon: 'sword' } },
  { key: 'winClangWood', group: 'winning', recipe: 'winClang', cacheKey: 'winClang:iron:wood', params: { material: 'iron', secondary: 'wood', weight: 0.66, force: 1, weapon: 'sword' } },
  { key: 'winClangIron', group: 'winning', recipe: 'winClang', cacheKey: 'winClang:iron:iron', params: { material: 'iron', secondary: 'iron', weight: 0.45, force: 1, weapon: 'sword' } },
  { key: 'winSkyBlade', group: 'winning', recipe: 'winSky', cacheKey: 'winSky:sword', params: wParams('sword', 1.0) },
  { key: 'winSkyShield', group: 'winning', recipe: 'winSky', cacheKey: 'winSky:roundShield', params: wParams('roundShield', 1.0) },
  { key: 'winBoot', group: 'winning', recipe: 'winBoot', cacheKey: 'winBoot:step', params: { material: 'sand', secondary: 'flesh', weight: 0.75, force: 1.0 } },
  { key: 'winRoar', group: 'winning', recipe: 'winRoar', cacheKey: 'winRoar:iron', params: wParams('sword', 1.0) },

  // Flying weapon hums
  { key: 'flightSword', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:sword', params: wParams('sword', 1.0), dual: 'flightHum' },
  { key: 'flightAxe', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:axe', params: wParams('axe', 1.0), dual: 'flightHum' },
  { key: 'flightGreatsword', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:greatsword', params: wParams('greatsword', 1.0), dual: 'flightHum' },
  { key: 'flightHalberd', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:halberd', params: wParams('halberd', 1.0), dual: 'flightHum' },
  { key: 'flightSpear', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:spear', params: wParams('spear', 1.0), dual: 'flightHum' },
  { key: 'flightShield', group: 'flight', recipe: 'flightHum', cacheKey: 'flightHum:roundShield', params: wParams('roundShield', 1.0), dual: 'flightHum' },

  // Crowd reactions
  { key: 'crowdMurmur', group: 'crowd', recipe: 'crowdMurmur', cacheKey: 'crowdMurmur', params: { material: 'flesh', weight: 0.5, force: 0.7 }, dual: 'crowd' },
  { key: 'crowdHush', group: 'crowd', recipe: 'crowdHush', cacheKey: 'crowdHush', params: { material: 'flesh', weight: 0.4, force: 0.5 }, dual: 'crowd' },
  { key: 'crowdAngry', group: 'crowd', recipe: 'crowdAngry', cacheKey: 'crowdAngry', params: { material: 'flesh', weight: 0.75, force: 0.95 }, dual: 'crowd' },
  { key: 'crowdRoar', group: 'crowd', recipe: 'crowdRoar', cacheKey: 'crowdRoar', params: { material: 'flesh', weight: 0.8, force: 1.1 }, dual: 'crowd' },
  { key: 'crowdGasp', group: 'crowd', recipe: 'crowdGasp', cacheKey: 'crowdGasp', params: { material: 'flesh', weight: 0.6, force: 1.0 }, dual: 'crowd' },
  { key: 'crowdWin', group: 'crowd', recipe: 'crowdWin', cacheKey: 'crowdWin', params: { material: 'flesh', weight: 0.7, force: 0.9 }, dual: 'crowd' },
  { key: 'crowdMatchWin', group: 'crowd', recipe: 'crowdMatchWin', cacheKey: 'crowdMatchWin', params: { material: 'flesh', weight: 0.85, force: 1.05 }, dual: 'crowd' },
  { key: 'crowdCheer', group: 'crowd', recipe: 'crowdCheer', cacheKey: 'crowdCheer', params: { material: 'flesh', weight: 0.9, force: 1.15 }, dual: 'crowd' },
];

const GROUP_ORDER: readonly GroupKey[] = ['swings', 'hits', 'throws', 'body', 'arena', 'winning', 'flight', 'crowd'];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function openSoundBoard(place: HTMLElement): LabView {
  const text = t().sound;
  let ctx: AudioContext | null = null;
  let mixer: Mixer | null = null;
  let runToken = 0;
  let slowMode = false;
  let activeStatus: HTMLElement | null = null;

  const ensureMixer = (): Mixer | null => {
    if (mixer && ctx) {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      return mixer;
    }
    const Ctor = globalThis.AudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      mixer = new Mixer(ctx);
      mixer.setSlow(slowMode ? 0.12 : 1);
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      return mixer;
    } catch {
      return null;
    }
  };

  const stopSequence = (): void => {
    runToken++;
    mixer?.stopAll();
    if (activeStatus) {
      activeStatus.textContent = '';
      activeStatus = null;
    }
  };

  const playFour = async (entry: LabSoundEntry, badge: HTMLElement): Promise<void> => {
    stopSequence();
    const myRun = ++runToken;
    const m = ensureMixer();
    if (!m) return;
    m.syncSettings();
    m.setSlow(slowMode ? 0.12 : 1);
    activeStatus = badge;

    for (const v of VARIATIONS) {
      if (myRun !== runToken) return;
      badge.textContent = text.playing.replace('{n}', String(v + 1));
      const dur = await m.playAsync({
        recipe: entry.recipe,
        cacheKey: entry.cacheKey,
        params: entry.params,
        variation: v,
        version: entry.dual ? soundVariants[entry.dual] : undefined,
      });
      if (myRun !== runToken) return;
      const waitMs = Math.round((Math.max(0.12, dur) + 0.14) * 1000);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    if (myRun === runToken) {
      badge.textContent = '';
      activeStatus = null;
    }
  };

  const root = el('div', { className: 'sound-lab' });
  Object.assign(root.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'auto',
    padding: '16px 20px 32px',
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
  });

  // Top controls: master/sounds/crowd sliders, slow motion toggle, stop button
  const controls = el('div');
  Object.assign(controls.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '14px',
    alignItems: 'center',
    paddingBottom: '12px',
    borderBottom: '1px solid #5a3f22',
  });

  const makeSlider = (label: string, key: keyof typeof soundSettings): HTMLElement => {
    const input = el('input', {
      type: 'range',
      min: '0',
      max: '1',
      step: '0.05',
      value: String(soundSettings[key]),
    });
    const out = el('span', { textContent: `${Math.round(soundSettings[key] * 100)}%` });
    input.oninput = () => {
      soundSettings[key] = Number(input.value);
      out.textContent = `${Math.round(soundSettings[key] * 100)}%`;
      mixer?.syncSettings();
    };
    const wrap = el('label', {}, `${label}: `, input, ' ', out);
    Object.assign(wrap.style, { display: 'inline-flex', alignItems: 'center', gap: '6px' });
    return wrap;
  };

  const slowBtn = el('button', { type: 'button', textContent: text.slowOff });
  slowBtn.onclick = () => {
    slowMode = !slowMode;
    slowBtn.textContent = slowMode ? text.slowOn : text.slowOff;
    mixer?.setSlow(slowMode ? 0.12 : 1);
  };
  const stopBtn = el('button', { type: 'button', textContent: text.stop });
  stopBtn.onclick = () => stopSequence();

  controls.append(
    makeSlider(text.master, 'master'),
    makeSlider(text.sounds, 'sounds'),
    makeSlider(text.crowd, 'crowd'),
    slowBtn,
    stopBtn,
  );
  root.append(controls);

  // Dual-version A/B switches
  const dualBar = el('div');
  Object.assign(dualBar.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    paddingBottom: '12px',
    borderBottom: '1px solid #5a3f22',
  });
  for (const id of DUAL_SOUND_IDS) {
    const names = text.dual[id];
    const toggle = el('button', { type: 'button' });
    const renderToggle = (): void => {
      const cur = soundVariants[id];
      toggle.dataset['dual'] = id;
      toggle.dataset['version'] = cur;
      toggle.textContent = `${names.label} (${text.version} ${cur.toUpperCase()}): ${names[cur]}`;
    };
    toggle.onclick = () => {
      soundVariants[id] = soundVariants[id] === 'a' ? 'b' : 'a';
      renderToggle();
    };
    renderToggle();
    dualBar.append(toggle);
  }
  root.append(dualBar);

  // Categorized sound buttons
  for (const group of GROUP_ORDER) {
    const entries = LAB_SOUNDS.filter((s) => s.group === group);
    if (!entries.length) continue;
    const heading = el('h3', { textContent: text.groups[group] });
    Object.assign(heading.style, { margin: '4px 0 6px', color: '#c9a36a', fontSize: '15px' });
    const grid = el('div');
    Object.assign(grid.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
      gap: '8px',
    });

    for (const entry of entries) {
      const badge = el('span');
      Object.assign(badge.style, { marginLeft: '8px', opacity: '0.8', fontSize: '13px' });
      const btn = el('button', { type: 'button' }, text.items[entry.key], badge);
      btn.dataset['sound'] = entry.key;
      Object.assign(btn.style, { textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' });
      btn.onclick = () => void playFour(entry, badge);
      grid.append(btn);
    }

    const section = el('section', {}, heading, grid);
    root.append(section);
  }

  place.replaceChildren(root);

  return {
    at(): void {},
    close(): void {
      stopSequence();
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = mixer = null;
      }
    },
  };
}

export interface MeasuredEntry {
  key: string;
  version: SoundVariant | '-';
  duration: number;
  peakDb: number;
  loudnessDb: number;
  centroidHz: number;
  variations: VariationSummary;
  takes: SoundMetrics[];
}

/** Render every lab sound across all 4 variations in OfflineAudioContext and measure it. */
export async function measureLabSounds(keys?: readonly string[]): Promise<MeasuredEntry[]> {
  const results: MeasuredEntry[] = [];
  const entries = keys ? LAB_SOUNDS.filter((e) => keys.includes(e.key)) : LAB_SOUNDS;

  for (const entry of entries) {
    const versions: (SoundVariant | undefined)[] = entry.dual ? ['a', 'b'] : [undefined];
    for (const version of versions) {
      const takes: SoundMetrics[] = [];
      const buffers: Float32Array[] = [];
      for (const variation of VARIATIONS) {
        const rendered = await renderRecipe(entry.recipe, { ...entry.params, variation, version }, 48_000);
        takes.push(rendered.metrics);
        buffers.push(rendered.buffer.getChannelData(0).slice());
      }
      const variations = summarizeVariations(takes, buffers);
      const mean = (fn: (m: SoundMetrics) => number): number =>
        takes.reduce((sum, m) => sum + fn(m), 0) / takes.length;
      results.push({
        key: entry.key,
        version: version ?? '-',
        duration: mean((m) => m.duration),
        peakDb: Math.max(...takes.map((m) => m.peakDb)),
        loudnessDb: mean((m) => m.loudnessDb),
        centroidHz: mean((m) => m.centroidHz),
        variations,
        takes,
      });
    }
  }
  return results;
}

export interface LabCatalogItem {
  key: string;
  group: string;
  recipe: RecipeId;
  dual?: DualSoundId;
  labelDe: string;
  labelEn: string;
  groupDe: string;
  groupEn: string;
}

export interface RenderedLabWav {
  key: string;
  group: string;
  duration: number;
  takes: number;
  peakDb: number;
  loudnessDb: number;
  centroidHz: number;
  wavBase64: string;
}

function encodePcm16Wav(buffer: AudioBuffer): string {
  const numCh = buffer.numberOfChannels;
  const frames = buffer.length;
  const rate = buffer.sampleRate;
  const dataSize = frames * numCh * 2;
  const raw = new ArrayBuffer(44 + dataSize);
  const view = new DataView(raw);
  const putStr = (off: number, str: string): void => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  putStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  putStr(8, 'WAVE');
  putStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  putStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
  let pos = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]![i]!));
      view.setInt16(pos, s < 0 ? s * 32768 : s * 32767, true);
      pos += 2;
    }
  }
  const bytes = new Uint8Array(raw);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/** Catalog of all lab sounds with German and English labels for offline rendering tools. */
export function labCatalog(): LabCatalogItem[] {
  const de = LANGUAGES['de']!.sound;
  const en = LANGUAGES['en']!.sound;
  return LAB_SOUNDS.map((e) => ({
    key: e.key,
    group: e.group,
    recipe: e.recipe,
    dual: e.dual,
    labelDe: de.items[e.key],
    labelEn: en.items[e.key],
    groupDe: de.groups[e.group],
    groupEn: en.groups[e.group],
  }));
}

/** Render a single lab sound (variations in sequence) through the real Mixer and speakers chain into a WAV. */
export async function renderLabSound(key: string, version?: SoundVariant): Promise<RenderedLabWav> {
  const entry = LAB_SOUNDS.find((e) => e.key === key);
  if (!entry) throw new Error(`Unknown lab sound: ${key}`);
  const sampleRate = 48_000;
  const takeCount = RECIPES[entry.recipe].len <= 0.75 ? 4 : 2;
  const gap = 0.22;
  const usedVersion = version ?? (entry.dual ? soundVariants[entry.dual] : undefined);

  const takes: RenderedTake[] = [];
  for (let v = 0; v < takeCount; v++) {
    takes.push(await renderRecipe(entry.recipe, { ...entry.params, variation: v, version: usedVersion }, sampleRate));
  }

  let cursor = 0.04;
  const starts: number[] = [];
  for (const take of takes) {
    starts.push(cursor);
    cursor += take.buffer.duration + gap;
  }
  const totalSec = cursor + 0.06;
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const prevSettings = { ...soundSettings };
  soundSettings.master = 1;
  soundSettings.sounds = 1;
  soundSettings.crowd = 1;
  const mixer = new Mixer(offline as unknown as AudioContext);
  soundSettings.master = prevSettings.master;
  soundSettings.sounds = prevSettings.sounds;
  soundSettings.crowd = prevSettings.crowd;

  for (let i = 0; i < takes.length; i++) {
    const src = offline.createBufferSource();
    src.buffer = takes[i]!.buffer;
    src.connect(mixer.sfxBus);
    src.start(starts[i]!);
  }

  const rendered = await offline.startRendering();
  const mean = (fn: (m: SoundMetrics) => number): number =>
    takes.reduce((sum, tk) => sum + fn(tk.metrics), 0) / takes.length;
  return {
    key: entry.key,
    group: entry.group,
    duration: rendered.duration,
    takes: takeCount,
    peakDb: Math.max(...takes.map((tk) => tk.metrics.peakDb)),
    loudnessDb: mean((m) => m.loudnessDb),
    centroidHz: mean((m) => m.centroidHz),
    wavBase64: encodePcm16Wav(rendered),
  };
}

if (typeof window !== 'undefined' && (import.meta.env.DEV || import.meta.env.MODE === 'test')) {
  Object.assign(window, {
    morituriSoundLab: { measureLabSounds, renderLabSound, labCatalog, soundSettings, soundVariants },
  });
}

export const items: LabItem[] = [
  {
    id: 'sounds',
    group: 'sound',
    length: 0,
    open: openSoundBoard,
  },
];
