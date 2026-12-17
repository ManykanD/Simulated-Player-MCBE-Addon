import { TicksPerSecond } from "@minecraft/server";
class EatRoutineData {
}
EatRoutineData.Priority = 1;
EatRoutineData.BaseScore = 0.9;
/** How much to passively increase the "hunger" score by each tick. Once the score reaches 1, food will be consumed, regardless of health. */ EatRoutineData.HungerScoreIncreasePerTick = 0.00025;
/** The duration in ticks to hold the food before starting the eat animation */ EatRoutineData.HoldFoodDuration = 0.5 * TicksPerSecond;
/** The most hunger a player can have (20 = full bar) */ EatRoutineData.MaxHunger = 20;
/** Start eating when hunger is at or below this (20 = full bar, so 14 means 3 drumsticks missing) */ EatRoutineData.EatBelowHunger = 14;
/** Once eating, keep going until hunger reaches this (18 is where natural health regeneration starts) */ EatRoutineData.EatUntilHunger = 18;
/** When hurt, eat if hunger is below this, because health only regenerates at 18 or more */ EatRoutineData.RegenHunger = 18;
/** At or below this hunger the bot will use foods it normally saves (golden apples, chorus fruit, raw chicken) */ EatRoutineData.StarvingHunger = 6;
/** Foods the bot avoids unless it is starving */ EatRoutineData.AvoidFoods = new Set([
    "minecraft:golden_apple",
    "minecraft:enchanted_golden_apple",
    "minecraft:chorus_fruit",
    "minecraft:chicken"
]);
export { EatRoutineData as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkVhdFJvdXRpbmVEYXRhLnRzIl0sInNvdXJjZXNDb250ZW50IjpbImltcG9ydCB7IFRpY2tzUGVyU2Vjb25kIH0gZnJvbSBcIkBtaW5lY3JhZnQvc2VydmVyXCI7XHJcblxyXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBFYXRSb3V0aW5lRGF0YSB7XHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IFByaW9yaXR5ID0gMTtcclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgQmFzZVNjb3JlID0gMC45O1xyXG5cclxuICAgIC8qKiBIb3cgbXVjaCB0byBwYXNzaXZlbHkgaW5jcmVhc2UgdGhlIFwiaHVuZ2VyXCIgc2NvcmUgYnkgZWFjaCB0aWNrLiBPbmNlIHRoZSBzY29yZSByZWFjaGVzIDEsIGZvb2Qgd2lsbCBiZSBjb25zdW1lZCwgcmVnYXJkbGVzcyBvZiBoZWFsdGguICovXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IEh1bmdlclNjb3JlSW5jcmVhc2VQZXJUaWNrID0gMC4wMDAyNTtcclxuXHJcbiAgICAvKiogVGhlIGR1cmF0aW9uIGluIHRpY2tzIHRvIGhvbGQgdGhlIGZvb2QgYmVmb3JlIHN0YXJ0aW5nIHRoZSBlYXQgYW5pbWF0aW9uICovXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IEhvbGRGb29kRHVyYXRpb24gPSAwLjUgKiBUaWNrc1BlclNlY29uZDtcclxufVxyXG4iXSwibmFtZXMiOlsiVGlja3NQZXJTZWNvbmQiLCJFYXRSb3V0aW5lRGF0YSIsIlByaW9yaXR5IiwiQmFzZVNjb3JlIiwiSHVuZ2VyU2NvcmVJbmNyZWFzZVBlclRpY2siLCJIb2xkRm9vZER1cmF0aW9uIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFTQSxjQUFjLFFBQVEsb0JBQW9CO0FBRXBDLE1BQU1DO0FBU3JCO0FBVHFCQSxlQUNNQyxXQUFXO0FBRGpCRCxlQUVNRSxZQUFZO0FBRW5DLDJJQUEySSxHQUoxSEYsZUFLTUcsNkJBQTZCO0FBRXBELDZFQUE2RSxHQVA1REgsZUFRTUksbUJBQW1CLE1BQU1MO0FBUnBELFNBQXFCQyw0QkFTcEIifQ==