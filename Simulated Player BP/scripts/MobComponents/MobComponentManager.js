import { Entity, world, system } from '@minecraft/server';
import MobComponents from './MobComponentRegistry.js';

/**
 * AI Players-compatible component store. Components are keyed by entity id,
 * then by their registered class name, so Entity#getMobComponent can return
 * the actual component instance directly.
 */
class MobComponentManager {
  static mobComponents = Object.create(null);
  static #wired = false;

  static init() {
    if (this.#wired) return;
    this.#wired = true;
    system.run(() => {
      for (const id of ['overworld', 'nether', 'the_end']) {
        try {
          for (const entity of world.getDimension(id).getEntities()) {
            if (this.isManagedEntity(entity)) this.attach(entity);
          }
        } catch {}
      }
    });
    try {
      world.afterEvents.entitySpawn.subscribe(({ entity }) => {
        if (this.isManagedEntity(entity)) this.attach(entity);
      });
    } catch {}
    try {
      world.afterEvents.playerSpawn.subscribe(({ player }) => {
        if (this.isManagedEntity(player)) this.attach(player);
      });
    } catch {}
    try {
      world.beforeEvents.playerLeave.subscribe(({ player }) => this.detach(player));
    } catch {}
    system.runInterval(() => this.cleanup(), 200);
  }

  static isManagedEntity(entity) {
    if (!entity?.isValid) return false;
    if (entity.typeId === 'spui:aip' || entity.typeId === 'spui:home_marker') return true;
    try {
      return entity.typeId === 'minecraft:player' && (entity.hasTag('spui:player') || entity.hasTag('simulated:player'));
    } catch {
      return false;
    }
  }

  /**
   * Register components once. A custom spui:aip needs its brain before
   * MovementComponent is constructed; a native SimulatedPlayer gets its brain
   * later through SPlayer.attachBrain().
   */
  static attach(entity, options = {}) {
    if (!this.isManagedEntity(entity)) return null;
    const id = entity.id;
    const bag = this.mobComponents[id] ?? (this.mobComponents[id] = Object.create(null));
    if (entity.typeId === 'spui:home_marker') {
      const Component = MobComponents.HomeMarkerComponent;
      if (!bag.HomeMarkerComponent && Component) {
        try { bag.HomeMarkerComponent = new Component(entity); }
        catch (error) { console.warn(`[MobComponentManager] Could not attach HomeMarkerComponent to ${id}: ${error}`); }
      }
      return bag;
    }

    const isSimulatedPlayer = entity.typeId === 'minecraft:player' &&
      (() => { try { return entity.hasTag('spui:player') || entity.hasTag('simulated:player'); } catch { return false; } })();
    const includeBrain = options.includeBrain === true || entity.typeId === 'spui:aip';

    // BigBrainComponent must be constructed first because MovementComponent
    // reads it in its constructor, just as AI Players does.
    const entries = Object.entries(MobComponents).sort(([a], [b]) => {
      if (a === 'BigBrainComponent') return -1;
      if (b === 'BigBrainComponent') return 1;
      return 0;
    });

    for (const [name, Component] of entries) {
      if (bag[name]) continue;
      if (name === 'BigBrainComponent' && !includeBrain) continue;

      const types = Component?.EntityTypes;
      // These components control custom-entity behavior/events. A
      // minecraft:player SimulatedPlayer uses its own movement API instead.
      if (isSimulatedPlayer && (name === 'CollisionComponent' || name === 'MovementComponent')) continue;
      if (Array.isArray(types) && !types.includes(entity.typeId) && !(isSimulatedPlayer && types.includes('spui:aip'))) continue;

      try {
        const component = name === 'BigBrainComponent'
          ? new Component(entity, { controller: options.controller ?? options.bot ?? null, owner: options.owner ?? null })
          : new Component(entity);
        bag[name] = component;
      } catch (error) {
        console.warn(`[MobComponentManager] Could not attach ${name} to ${id}: ${error}`);
      }
    }
    return bag;
  }

  static get(entity, name) {
    const bag = this.mobComponents[entity?.id];
    if (name === 'FeatureReacherEmitterComponent') {
      return bag?.FeatureReacherEmitterComponent ?? bag?.BigBrainComponent?.featureReacherEmitter ?? null;
    }
    return bag?.[name] ?? null;
  }

  static detachComponent(entity, name) {
    const bag = this.mobComponents[entity?.id];
    const component = bag?.[name];
    if (!component) return;
    try { component.destroy?.(); } catch {}
    delete bag[name];
  }

  static detach(entity) {
    const bag = this.mobComponents[entity?.id];
    if (!bag) return;
    for (const component of Object.values(bag)) {
      try { component.destroy?.(); } catch {}
    }
    delete this.mobComponents[entity.id];
  }

  static cleanup() {
    for (const id of Object.keys(this.mobComponents)) {
      let entity;
      try { entity = world.getEntity(id); } catch {}
      if (entity?.isValid) continue;
      const bag = this.mobComponents[id];
      for (const component of Object.values(bag ?? {})) {
        try { component.destroy?.(); } catch {}
      }
      delete this.mobComponents[id];
    }
  }
}

// Same lookup contract as AI Players' Typing/Prototypes/Entity.ts:
// MobComponentManager.mobComponents[entity.id]?.[mobComponent]
Entity.prototype.getMobComponent = function (mobComponent) {
  return MobComponentManager.get(this, mobComponent);
};

export { MobComponentManager };
export default MobComponentManager;
