import { TicksPerSecond } from "@minecraft/server";
import EntityContextVar from "../../state-skeleton/EntityContextVar.js";

export class HungerVar extends EntityContextVar {
    computeValue() {
        const comp = this.entity.getComponent('minecraft:player.hunger')
            ?? this.entity.getComponent('minecraft:hunger');
        // Players expose foodLevel; mobs and older components use currentValue.
        return comp?.foodLevel ?? comp?.currentValue ?? comp?.value ?? 20;
    }
    constructor(...args) {
        super(...args);
        this.invalidationDuration = 1 * TicksPerSecond;
        this.isLazy = true;
    }
}
HungerVar.identifier = "hunger";
