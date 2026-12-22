import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../src/Script/audio.js", import.meta.url), "utf8");

function load({ fetchImpl } = {}) {
  const calls = { fetch: [], created: [], audios: [] };
  const window = {};
  const sandbox = {
    window,
    console: { error() {}, log() {} },
    fetch: async (url) => {
      calls.fetch.push(url);
      if (fetchImpl) return fetchImpl(url);
      return { ok: true, status: 200, blob: async () => ({ size: 1 }) };
    },
    URL: {
      createObjectURL(blob) {
        const url = `blob:test/${calls.created.length + 1}`;
        calls.created.push({ blob, url });
        return url;
      },
    },
    Audio: class {
      constructor(src) {
        this.src = src;
        this.volume = 1;
        this.paused = true;
        this.playCalls = 0;
        calls.audios.push(this);
      }
      play() {
        this.playCalls++;
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    },
  };

  vm.runInNewContext(source, sandbox);
  return { audio: window.SisyphusAudio, calls };
}

describe("audio.js", () => {
  it("plays a sound through a blob URL and clamps the volume", async () => {
    const { audio, calls } = load();

    const played = await audio.play("/assets/alarm.wav", 0.5);

    assert.equal(calls.fetch[0], "/assets/alarm.wav");
    assert.equal(calls.created.length, 1);
    assert.equal(played.src, calls.created[0].url);
    assert.equal(played.volume, 0.5);
    assert.equal(played.playCalls, 1);
  });

  it("reuses the cached blob URL across preload and plays", async () => {
    const { audio, calls } = load();

    audio.preload("/assets/alarm.wav");
    await audio.play("/assets/alarm.wav", 1);
    await audio.play("/assets/alarm.wav", 1);

    assert.equal(calls.fetch.length, 1);
    assert.equal(calls.created.length, 1);
    assert.equal(calls.audios[0].src, calls.audios[1].src);
  });

  it("falls back to the original URL when fetching fails", async () => {
    const { audio, calls } = load({
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });

    const played = await audio.play("/assets/test.wav", 2);

    assert.equal(played.src, "/assets/test.wav");
    assert.equal(played.volume, 1);
    assert.equal(played.playCalls, 1);
  });
});
