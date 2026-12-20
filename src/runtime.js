(() => {
  "use strict";

  const PRIORITY = Object.freeze({
    SHUTDOWN: 100,
    SUSPEND: 90,
    SYSTEM_SUSPEND: 89,
    RESUME: 85,
    SYSTEM_RESUME: 84,
    FULLSCREEN: 80,
    MEDIA_CHANGED: 60,
    SCREEN_CHANGED: 40,
    EXPAND: 30,
    COLLAPSE: 20,
  });

  class AeroRuntime {
    constructor() {
      this.state = {
        expanded: false,
        activeScreen: "home",
        mediaAvailable: false,
        mediaPlaying: false,
        fullscreen: false,
        paused: false,
        systemSuspended: false,
        suspended: false,
        mode: "idle",
      };
      this.queue = [];
      this.listeners = new Set();
      this.processing = false;
      this.sequence = 0;
    }

    subscribe(listener) {
      if (typeof listener !== "function") {
        throw new TypeError("Подписчик AeroRuntime должен быть функцией");
      }
      this.listeners.add(listener);
      listener(this.snapshot());
      return () => this.listeners.delete(listener);
    }

    snapshot() {
      return Object.freeze({ ...this.state });
    }

    dispatch(type, payload = {}) {
      if (!Object.prototype.hasOwnProperty.call(PRIORITY, type)) {
        return false;
      }

      this.queue.push({
        type,
        payload,
        priority: PRIORITY[type],
        sequence: this.sequence++,
      });

      if (!this.processing) this.flush();
      return true;
    }

    flush() {
      this.processing = true;
      try {
        while (this.queue.length) {
          this.queue.sort((a, b) =>
            b.priority - a.priority || a.sequence - b.sequence
          );
          const event = this.queue.shift();
          this.reduce(event);
        }
      } finally {
        this.processing = false;
      }
    }

    reduce({ type, payload }) {
      switch (type) {
        case "SHUTDOWN":
        case "SUSPEND":
          this.state.paused = true;
          this.state.expanded = false;
          break;
        case "RESUME":
          this.state.paused = false;
          break;
        case "SYSTEM_SUSPEND":
          this.state.systemSuspended = true;
          this.state.expanded = false;
          break;
        case "SYSTEM_RESUME":
          this.state.systemSuspended = false;
          break;
        case "FULLSCREEN":
          this.state.fullscreen = Boolean(payload.active);
          if (this.state.fullscreen) this.state.expanded = false;
          break;
        case "MEDIA_CHANGED":
          this.state.mediaAvailable = Boolean(payload.available);
          this.state.mediaPlaying = Boolean(payload.playing);
          break;
        case "SCREEN_CHANGED":
          if (["home", "music", "focus", "settings"].includes(payload.screen)) {
            this.state.activeScreen = payload.screen;
          }
          break;
        case "EXPAND":
          if (!this.state.suspended && !this.state.fullscreen) {
            this.state.expanded = true;
          }
          break;
        case "COLLAPSE":
          this.state.expanded = false;
          break;
      }

      this.state.suspended = this.state.paused || this.state.systemSuspended;
      this.state.mode = this.state.suspended
        ? "suspended"
        : this.state.fullscreen
          ? "fullscreen"
          : this.state.expanded
            ? "expanded"
            : this.state.mediaAvailable
              ? "compact-activity"
              : "idle";

      const snapshot = this.snapshot();
      for (const listener of this.listeners) {
        try {
          listener(snapshot, type);
        } catch (error) {
          console.error("Ошибка обработчика состояния Aero:", error);
        }
      }
    }
  }

  window.AeroRuntime = AeroRuntime;
})();
