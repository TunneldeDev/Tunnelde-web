import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mountBuild, roots } from './browser-fixture.mjs';

const output = process.env.TD_GUIDED_SCROLL_RESULTS;
const scroll = (page, top) => page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), top);
const at = (page, top) => page.waitForFunction((top) => Math.abs(scrollY - top) < 1, top);

async function frameLog(page) {
  await page.evaluate(() => {
    window.wheelFrames = [];
    function read(time) {
      const y = scrollY;
      const last = window.wheelFrames.at(-1);
      if (!last || last.y !== y) window.wheelFrames.push({ y, time });
      requestAnimationFrame(read);
    }
    requestAnimationFrame(read);
    window.wheelInputs = [];
    window.addEventListener('wheel', (event) => {
      window.wheelInputs.push({
        y: scrollY,
        delta: event.deltaY,
        prevented: event.defaultPrevented,
        time: performance.now(),
      });
    });
  });
}

async function getLog(page) {
  return page.evaluate(() => ({ frames: window.wheelFrames, inputs: window.wheelInputs }));
}

async function wheel(page, delta, horizontal = 0) {
  const length = await page.evaluate(() => window.wheelInputs.length);
  await page.mouse.wheel(horizontal, delta);
  await page.waitForFunction((length) => window.wheelInputs.length > length, length);
  return page.evaluate(() => window.wheelInputs.at(-1));
}

async function checkNotches(page) {
  await page.mouse.move(730, 460);
  const notches = [];
  let target = 0;
  for (const delta of [100, 120]) {
    const input = await wheel(page, delta);
    const previous = target;
    target += delta;
    await at(page, target);
    const { frames } = await getLog(page);
    const travel = frames.filter(({ y }) => y > previous && y <= target);
    const hops = travel.map(({ y }, index) => y - (travel[index - 1]?.y ?? previous));
    assert.ok(input.prevented && travel.length >= 5);
    assert.ok(hops.every((hop) => hop > 0 && hop < delta * 0.5));
    notches.push({
      delta,
      intermediateFrames: travel.length - 1,
      largestStep: Math.max(...hops),
      duration: Math.round(travel.at(-1).time - input.time),
    });
  }
  await Promise.all([page.mouse.wheel(0, 120), page.mouse.wheel(0, 120), page.mouse.wheel(0, 120)]);
  target += 360;
  await at(page, target);
  await page.mouse.wheel(0, 120);
  await page.mouse.wheel(0, 120);
  await page.waitForFunction((y) => scrollY > y, target);
  const reverse = await wheel(page, -120);
  await at(page, reverse.y - 120);
  const { frames } = await getLog(page);
  const reversed = frames.find(({ y, time }) => time >= reverse.time && y < reverse.y);
  assert.ok(reverse.prevented && reversed && reversed.time - reverse.time < 110);
  return {
    notches,
    rapidThreeNotches: target - 220,
    reverseDelay: Math.round(reversed.time - reverse.time),
  };
}

async function checkNativeInput(page) {
  assert.equal((await wheel(page, 18.5)).prevented, false, 'Precision deltas stay native');
  assert.equal((await wheel(page, 120, 4)).prevented, false, 'Diagonal input stays native');
  for (const key of ['Control', 'Meta']) {
    await page.keyboard.down(key);
    assert.equal((await wheel(page, 120)).prevented, false, key + ' wheel stays native');
    await page.keyboard.up(key);
  }
  await page.evaluate(() => {
    const scrollbox = document.createElement('div');
    scrollbox.id = 'wheel-test-scrollbox';
    scrollbox.style.cssText =
      'position:fixed;z-index:900;top:92px;left:20px;width:180px;height:120px;overflow:auto';
    const content = document.createElement('div');
    content.style.height = '680px';
    scrollbox.append(content);
    document.body.append(scrollbox);
  });
  await page.mouse.move(100, 140);
  assert.equal((await wheel(page, 120)).prevented, false, 'An inner scrollbox owns its wheel');
  await page.waitForFunction(() => document.querySelector('#wheel-test-scrollbox').scrollTop > 0);
  await page.evaluate(() => document.querySelector('#wheel-test-scrollbox').remove());
  await page.evaluate(() => document.querySelector('#film').showModal());
  assert.equal((await wheel(page, 120)).prevented, false, 'The modal owns its wheel');
  await page.evaluate(() => document.querySelector('#film').close());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal((await wheel(page, 120)).prevented, false, 'Reduced motion uses native wheel scrolling');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

async function checkTakeover(page) {
  await page.goto(roots.site + '/en-us/');
  await page.locator('[data-tour-start]').waitFor();
  await frameLog(page);
  await page.mouse.move(730, 450);
  await page.locator('[data-tour-start]').press('Enter');
  await page.waitForFunction(() => scrollY > 50);
  const takeover = await wheel(page, 120);
  assert.ok(takeover.prevented);
  await page.locator('[data-tour-control][data-state=paused]').waitFor();
  const wheelTarget = takeover.y + 120;
  await at(page, wheelTarget);
  await page.waitForTimeout(240);
  assert.equal(await page.evaluate(() => scrollY), wheelTarget);

  await scroll(page, 800);
  const keyboard = await wheel(page, 120);
  await page.waitForFunction((y) => scrollY > y, keyboard.y);
  await page.keyboard.press('Home');
  await at(page, 0);
  await page.waitForTimeout(240);
  assert.equal(await page.evaluate(() => scrollY), 0);

  await scroll(page, 800);
  const external = await wheel(page, 120);
  await page.waitForFunction((y) => scrollY > y, external.y);
  await scroll(page, 430);
  await page.waitForTimeout(240);
  assert.equal(await page.evaluate(() => scrollY), 430);
  return { tourHandoff: wheelTarget - takeover.y, keyboardEnd: 0, externalScrollEnd: 430 };
}

async function chapterStop(page) {
  await page.goto(roots.site + '/en-us/');
  await page.locator('.story.flowing').waitFor();
  const geometry = await page.evaluate(async () => {
    await document.fonts.ready;
    const story = document.querySelector('.story');
    return {
      start:
        story.getBoundingClientRect().top + scrollY - document.querySelector('.td-header').offsetHeight,
      step: (story.offsetHeight - document.querySelector('.story-pin').offsetHeight) / 3,
    };
  });
  await scroll(page, geometry.start + geometry.step * 0.66);
  await page.mouse.move(1380, 420);
  await page.mouse.wheel(0, 100);
  const target = geometry.start + geometry.step;
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, target);
  await page.waitForFunction(
    () => document.querySelector('.transfer svg:last-child').style.opacity === '1',
  );
  const end = await page.evaluate(async () => {
    const y = scrollY;
    await new Promise((resolve) => setTimeout(resolve, 550));
    return { y, last: scrollY, selected: document.querySelector('.story [aria-selected=true]').id };
  });
  assert.equal(end.y, end.last);
  assert.equal(end.selected, 'tab-files');
  return { top: end.y, selected: end.selected };
}

async function dockBounces(page) {
  await page.goto(roots.site + '/en-us/');
  await page.locator('.in-flight').waitFor();
  await frameLog(page);
  const approach = await page.evaluate(async () => {
    await document.fonts.ready;
    const header = document.querySelector('.td-header').offsetHeight;
    const dock = document.querySelector('.arrival-core').getBoundingClientRect();
    return scrollY + dock.top + dock.height / 2 - header - (innerHeight - header) * 0.52;
  });
  await scroll(page, approach);
  await page.mouse.move(730, 450);
  await page.evaluate(() => {
    const icon = document.querySelector('.tunnel-object');
    window.dock = { starts: 0, ends: 0, samples: [] };
    icon.addEventListener('animationstart', (event) => {
      if (event.animationName === 'td-dock') window.dock.starts++;
    });
    icon.addEventListener('animationend', (event) => {
      if (event.animationName === 'td-dock') window.dock.ends++;
    });
    function sample(time) {
      const translate = getComputedStyle(icon).translate.split(' ')[1] ?? '0';
      window.dock.samples.push({ time, y: -(parseFloat(translate) || 0) });
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await wheel(page, 100);
  await page.waitForFunction(() => window.dock.starts === 1);
  await wheel(page, -120);
  await page.waitForTimeout(160);
  await wheel(page, 120);
  await page.waitForFunction(() => window.dock.ends === 1);
  await wheel(page, 120);
  await page.waitForTimeout(600);
  await wheel(page, -120);
  await page.waitForTimeout(950);
  const result = await page.evaluate(() => window.dock);
  let peak = 0;
  const peaks = [];
  for (const { y } of result.samples) {
    if (y > 1) peak = Math.max(peak, y);
    else if (peak) {
      peaks.push(Math.round(peak * 10) / 10);
      peak = 0;
    }
  }
  assert.equal(result.starts, 1);
  assert.equal(result.ends, 1);
  assert.equal(peaks.length, 3, JSON.stringify(peaks));
  assert.ok(peaks[0] <= 18 && peaks[0] >= 15, JSON.stringify(peaks));
  assert.ok(peaks.every((value, index) => value >= 3 && (index === 0 || value < peaks[index - 1])));
  const end = result.samples.at(-1).time;
  assert.ok(result.samples.filter(({ time }) => time > end - 600).every(({ y }) => y === 0));
  if (output) await page.screenshot({ path: join(output, 'dock-at-rest.png') });
  return { starts: result.starts, finishes: result.ends, peaks, stationaryForAtLeastMs: 600 };
}

export async function checkWheelScroll(browser) {
  if (output) await mkdir(output, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const { errors } = await mountBuild(context);
    const page = await context.newPage();
    await page.goto(roots.site + '/en-us/');
    await page.locator('[data-tour-start]').waitFor();
    await frameLog(page);
    const notches = await checkNotches(page);
    await checkNativeInput(page);
    const takeover = await checkTakeover(page);
    const chapter = await chapterStop(page);
    const dock = await dockBounces(page);
    assert.deepEqual(errors, []);
    if (output)
      await writeFile(
        join(output, 'wheel-and-dock.json'),
        JSON.stringify({ ...notches, takeover, chapter, dock }, null, 2) + '\n',
      );
  } finally {
    await context.close();
  }
}
