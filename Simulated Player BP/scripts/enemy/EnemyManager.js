// EnemyManager — ports AI Players' enemy/EnemyManager.
//
// Tags every entity in an enemy family with EnemyData.EnemyTag as soon as it
// spawns or loads. CombatRoutine and MeleeAttackStep then target exactly the
// tagged entities, so the brain never attacks villagers, pets or farm animals
// just because they happen to be nearby.
//
// Simulated players are skipped: their own bodies report type_family
// "player" here, but a bot body must never be marked as an enemy — bots
// fighting each other would deadlock the combat routine.
import { EntityComponentTypes, world } from "@minecraft/server";
import EnemyData from "../data/EnemyData.js";

class EnemyManager {
    static init() {
        try {
            world.afterEvents.entitySpawn.subscribe(EnemyManager.onEntitySpawn);
            world.afterEvents.entityLoad.subscribe(EnemyManager.onEntityLoad);
        } catch (e) {
            console.warn(`[EnemyManager] could not subscribe: ${e}`);
        }
    }
    static onEntitySpawn(event) {
        EnemyManager.tryTagEntity(event.entity);
    }
    static onEntityLoad(event) {
        EnemyManager.tryTagEntity(event.entity);
    }
    static tryTagEntity(entity) {
        try {
            if (!EnemyManager.isEnemy(entity)) return;
            entity.addTag(EnemyData.EnemyTag);
        } catch { /* entity may vanish between spawn and tag */ }
    }
    static isEnemy(entity) {
        try {
            if (!entity?.isValid) return false;
            if (EnemyData.IgnoredTypes.includes(entity.typeId)) return false;
            if (typeof entity.hasTag === "function" && entity.hasTag(EnemyData.ProtectedTag)) return false;
            // Never tag our own bot bodies.
            const familyComponent = entity.getComponent(EntityComponentTypes.TypeFamily);
            const families = familyComponent?.getTypeFamilies?.() ?? [];
            if (!families.length) return false;
            return families.some((f) => EnemyData.EnemyFamilies.includes(f));
        } catch {
            return false;
        }
    }
}

export { EnemyManager as default };
