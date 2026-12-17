// Small priority task arbiter inspired by AI Players' routine ownership.
export class TaskManager {
  constructor() { this.current = null; }
  start(name, priority = 0, cancel = null) {
    if (this.current && this.current.name !== name && this.current.priority > priority) return false;
    if (this.current && this.current.name !== name) try { this.current.cancel?.(); } catch {}
    this.current = { name, priority, cancel, startedTick: Date.now() };
    return true;
  }
  isActive(name) { return this.current?.name === name; }
  finish(name) { if (!name || this.current?.name === name) this.current = null; }
  cancel() { try { this.current?.cancel?.(); } finally { this.current = null; } }
}
