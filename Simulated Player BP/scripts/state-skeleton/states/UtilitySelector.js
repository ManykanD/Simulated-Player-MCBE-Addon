import Composite from "./Composite.js";

/**
 * AI Players' UtilitySelectorState, unchanged.
 * Every tick it picks the highest score and switches immediately.
 * Equal scores are broken by priority. There is no hold.
 */
class UtilitySelector extends Composite {
    activeTick() {
        this.transitionToBetterState();
        super.activeTick();
    }

    transitionToBetterState() {
        const bestState = this.calculateBestState();
        if (!bestState) return;
        if (this.currentSubstate === bestState) return;
        this.setSubstate(bestState);
    }

    calculateBestState() {
        let bestState;
        let bestUtility = -Infinity;
        for (const state of Object.values(this.substates)) {
            let stateUtility = null;
            try { stateUtility = state.computeScore(); } catch { stateUtility = null; }
            this.scores[state.identifier] = stateUtility;
            if (stateUtility === null) continue;
            if (bestState === undefined) {
                bestState = state;
                bestUtility = stateUtility;
                continue;
            }
            if (stateUtility < bestUtility) continue;
            const bestPriority = bestState.definition.priority ?? 0;
            const statePriority = state.definition.priority ?? 0;
            if (stateUtility === bestUtility && bestPriority >= statePriority) continue;
            bestState = state;
            bestUtility = stateUtility;
        }
        return bestState;
    }

    constructor(...args) {
        super(...args);
        this.scores = {};
    }
}

export { UtilitySelector as default };
