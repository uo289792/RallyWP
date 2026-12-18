type WaitingWorker = Pick<ServiceWorker, "postMessage">;
export class UpdateCoordinator {
  private waiting?: WaitingWorker;
  private changed = false;
  private activated = false;
  private reloaded = false;
  private ticking = false;
  constructor(
    private safe: () => boolean,
    private flush: () => Promise<void>,
    private reload: () => void,
  ) {}
  offer(worker: WaitingWorker) {
    if (!this.activated) this.waiting = worker;
  }
  controllerChanged() {
    this.changed = true;
  }
  async tick() {
    if (
      this.ticking ||
      this.reloaded ||
      !this.safe() ||
      (!this.waiting && !this.changed)
    )
      return;
    this.ticking = true;
    try {
      await this.flush();
      // Puede haber empezado otra edición mientras terminaba el guardado.
      if (!this.safe()) return;
      if (this.changed) {
        this.reloaded = true;
        this.reload();
      } else if (this.waiting && !this.activated) {
        this.activated = true;
        this.waiting.postMessage("ACTIVATE_UPDATE");
      }
    } finally {
      this.ticking = false;
    }
  }
}
export function startAutomaticUpdates(options: {
  busy: () => boolean;
  flush: () => Promise<void>;
  pending: (value: boolean) => void;
}) {
  if (!("serviceWorker" in navigator)) return () => {};
  let stopped = false,
    reg: ServiceWorkerRegistration | undefined,
    lastInteraction = Date.now();
  const hadController = !!navigator.serviceWorker.controller;
  const coordinator = new UpdateCoordinator(
    () =>
      !stopped &&
      !options.busy() &&
      document.visibilityState === "visible" &&
      document.hasFocus() &&
      !document.activeElement?.matches(
        'input,textarea,select,[contenteditable="true"]',
      ) &&
      Date.now() - lastInteraction > 3000,
    options.flush,
    () => location.reload(),
  );
  const interaction = () => {
    lastInteraction = Date.now();
  };
  const events = ["pointerdown", "keydown", "input", "change"];
  events.forEach((event) =>
    document.addEventListener(event, interaction, true),
  );
  const changed = () => {
    if (hadController) {
      coordinator.controllerChanged();
      void coordinator.tick().catch(() => {});
    }
  };
  navigator.serviceWorker.addEventListener("controllerchange", changed);
  const offer = () => {
    if (reg?.waiting && navigator.serviceWorker.controller) {
      coordinator.offer(reg.waiting);
      options.pending(true);
    }
  };
  const check = () => {
    if (!stopped && navigator.onLine && document.visibilityState === "visible")
      void reg?.update().catch(() => {});
  };
  void navigator.serviceWorker
    .register("./sw.js")
    .then((value) => {
      if (stopped) return;
      reg = value;
      offer();
      reg.addEventListener("updatefound", () =>
        reg?.installing?.addEventListener("statechange", offer),
      );
    })
    .catch(() => {});
  const tick = setInterval(() => void coordinator.tick().catch(() => {}), 1000);
  const poll = setInterval(check, 5 * 60 * 1000);
  window.addEventListener("online", check);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    stopped = true;
    clearInterval(tick);
    clearInterval(poll);
    events.forEach((event) =>
      document.removeEventListener(event, interaction, true),
    );
    navigator.serviceWorker.removeEventListener("controllerchange", changed);
    window.removeEventListener("online", check);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  };
}
