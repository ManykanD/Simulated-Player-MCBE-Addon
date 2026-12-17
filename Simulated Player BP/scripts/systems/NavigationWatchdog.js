// Shared watchdog for path procedures. It detects no-progress without forcing a second path API.
export class NavigationWatchdog {
  constructor(timeoutTicks = 60, minDistance = 0.25) { this.timeoutTicks = timeoutTicks; this.minDistance = minDistance; this.reset(); }
  reset(location = null, tick = 0) { this.location = location ? { ...location } : null; this.lastProgressTick = tick; }
  update(location, tick) {
    if (!location) return false;
    if (!this.location) { this.reset(location, tick); return false; }
    const dx=location.x-this.location.x, dy=location.y-this.location.y, dz=location.z-this.location.z;
    if (dx*dx+dy*dy+dz*dz >= this.minDistance*this.minDistance) { this.location={...location}; this.lastProgressTick=tick; }
    return tick-this.lastProgressTick >= this.timeoutTicks;
  }
}
