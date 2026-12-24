class EnemyData {
}
/** Families which count as enemies */ EnemyData.EnemyFamilies = [
    "monster",
    "panda_aggressive",
    "hoglin"
];
/** Types which are protected and should not be considered valid hit sources */ EnemyData.ProtectedTypes = [
    "minecraft:wolf",
    "spui:home_marker"
];
/** The tag used to identify enemies in the world */ EnemyData.EnemyTag = "simulated:enemy";
/** The tag used to identify protected entities in the world */ EnemyData.ProtectedTag = "simulated:protected";
/** The radius within which to search for nearby enemies */ EnemyData.EnemySearchRadius = 20;
/**
 * Types that are never valid combat targets: pickups, projectiles, effects,
 * other simulated players and their own pathing nodes.
 * Matches AI Players' entity filters (nearest_attackable_target) plus the
 * script-side exclusions a real query could not express.
 */ EnemyData.IgnoredTypes = [
    "minecraft:item",
    "minecraft:xp_orb",
    "minecraft:player",
    "minecraft:arrow",
    "minecraft:area_effect_cloud",
    "minecraft:snowball",
    "minecraft:fishing_hook",
    "minecraft:tnt",
    "minecraft:falling_block",
    "minecraft:painting",
    "minecraft:armor_stand",
    "minecraft:npc",
    "minecraft:ender_dragon",
    "minecraft:wither",
    "minecraft:lightning_bolt",
    "simulated:node",
    "spui:node",
    "simulated:inventory",
    "simulated:chest_opener",
    "spui:home_marker",
];
/**
 * Types that should never be TARGETED by a bot but ARE valid sources of damage
 * when one hits the bot (mirrors AI Players' has_nametag == false filter).
 */ EnemyData.UntaggedTargetSkipTypes = [
    "minecraft:villager_v2",
    "minecraft:villager",
    "minecraft:wandering_trader",
    "minecraft:iron_golem",
    "minecraft:snow_golem"
];
export { EnemyData as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkVuZW15RGF0YS50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJleHBvcnQgZGVmYXVsdCBjbGFzcyBFbmVteURhdGEge1xyXG4gICAgLyoqIEZhbWlsaWVzIHdoaWNoIGNvdW50IGFzIGVuZW1pZXMgKi9cclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgRW5lbXlGYW1pbGllcyA9IFtcIm1vbnN0ZXJcIiwgXCJwYW5kYV9hZ2dyZXNzaXZlXCIsIFwiaG9nbGluXCJdO1xyXG5cclxuICAgIC8qKiBUeXBlcyB3aGljaCBhcmUgcHJvdGVjdGVkIGFuZCBzaG91bGQgbm90IGJlIGNvbnNpZGVyZWQgdmFsaWQgaGl0IHNvdXJjZXMgKi9cclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgUHJvdGVjdGVkVHlwZXMgPSBbXCJtaW5lY3JhZnQ6d29sZlwiXTtcclxuXHJcbiAgICAvKiogVGhlIHRhZyB1c2VkIHRvIGlkZW50aWZ5IGVuZW1pZXMgaW4gdGhlIHdvcmxkICovXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IEVuZW15VGFnID0gXCJnbTFfc2t5OmVuZW15XCI7XHJcblxyXG4gICAgLyoqIFRoZSB0YWcgdXNlZCB0byBpZGVudGlmeSBwcm90ZWN0ZWQgZW50aXRpZXMgaW4gdGhlIHdvcmxkICovXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IFByb3RlY3RlZFRhZyA9IFwiZ20xX3NreTpwcm90ZWN0ZWRcIjtcclxuXHJcbiAgICAvKiogVGhlIHJhZGl1cyB3aXRoaW4gd2hpY2ggdG8gc2VhcmNoIGZvciBuZWFyYnkgZW5lbWllcyAqL1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBFbmVteVNlYXJjaFJhZGl1cyA9IDIwO1xyXG59XHJcbiJdLCJuYW1lcyI6WyJFbmVteURhdGEiLCJFbmVteUZhbWlsaWVzIiwiUHJvdGVjdGVkVHlwZXMiLCJFbmVteVRhZyIsIlByb3RlY3RlZFRhZyIsIkVuZW15U2VhcmNoUmFkaXVzIl0sIm1hcHBpbmdzIjoiQUFBZSxNQUFNQTtBQWVyQjtBQWRJLG9DQUFvQyxHQURuQkEsVUFFTUMsZ0JBQWdCO0lBQUM7SUFBVztJQUFvQjtDQUFTO0FBRWhGLDZFQUE2RSxHQUo1REQsVUFLTUUsaUJBQWlCO0lBQUM7Q0FBaUI7QUFFMUQsa0RBQWtELEdBUGpDRixVQVFNRyxXQUFXO0FBRWxDLDZEQUE2RCxHQVY1Q0gsVUFXTUksZUFBZTtBQUV0Qyx5REFBeUQsR0FieENKLFVBY01LLG9CQUFvQjtBQWQvQyxTQUFxQkwsdUJBZXBCIn0=