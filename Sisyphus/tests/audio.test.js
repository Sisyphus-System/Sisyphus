import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../src/Script/audio.js", import.meta.url), "utf8");

function load({ fetchImpl, convertFileSrc } = {}) {
  const calls = { fetch: [], created: [], audios: [] };
  const window = {};
  if (convertFileSrc) {
    window.__TAURI__ = { core: { convertFileSrc } };
  }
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
        // simule un média illisible : la WebView refuse ces URLs
        if (this.src.startsWith("asset://localhost/missing")) {
          return Promise.reject(new Error("NotSupportedError"));
        }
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

function failingFetch(url) {
  if (url.startsWith("asset://localhost/missing")) {
    return Promise.reject(new Error("gone"));
  }
  return Promise.resolve({ ok: true, status: 200, blob: async () => ({ size: 1 }) });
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
    const { audio } = load({
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });

    const played = await audio.play("/assets/test.wav", 2);

    assert.equal(played.src, "/assets/test.wav");
    assert.equal(played.volume, 1);
    assert.equal(played.playCalls, 1);
  });

  it("plays the fallback sound when the chosen one cannot be played", async () => {
    const { audio, calls } = load({ fetchImpl: failingFetch });

    const played = await audio.play("asset://localhost/missing.wav", 0.5, "/assets/alarm.wav");

    assert.equal(calls.audios[0].src, "asset://localhost/missing.wav");
    assert.equal(calls.fetch.at(-1), "/assets/alarm.wav");
    assert.equal(played.src, calls.created[0].url);
    assert.equal(played.volume, 0.5);
  });

  it("still rejects when there is no fallback", async () => {
    const { audio } = load({ fetchImpl: failingFetch });

    await assert.rejects(audio.play("asset://localhost/missing.wav", 1));
  });

  it("converts a bare filesystem path from a previous version into an asset URL", async () => {
    const { audio, calls } = load({
      convertFileSrc: (path) => `asset://localhost/${encodeURIComponent(path)}`,
    });

    await audio.play("C:\\Users\\arthu\\music\\alarm.mp3", 1);

    const expected = `asset://localhost/${encodeURIComponent(
      "C:\\Users\\arthu\\music\\alarm.mp3",
    )}`;
    assert.equal(calls.fetch[0], expected);
    assert.equal(audio.toPlayableUrl("C:\\Users\\arthu\\music\\alarm.mp3"), expected);
  });

  it("leaves bundled assets and real URLs untouched", async () => {
    const { audio } = load({
      convertFileSrc: () => {
        throw new Error("should not be called");
      },
    });

    assert.equal(audio.toPlayableUrl("/assets/alarm.wav"), "/assets/alarm.wav");
    assert.equal(audio.toPlayableUrl("asset://localhost/a"), "asset://localhost/a");
    assert.equal(audio.toPlayableUrl("blob:test/1"), "blob:test/1");
  });
});
