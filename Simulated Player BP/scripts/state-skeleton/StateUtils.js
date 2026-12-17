import Composite from "./States/Composite.js";
class StateUtils {
    /**
     * Generates a Mermaid flowchart diagram for a state machine.
     * @returns A Mermaid flowchart diagram string
     */ static generateMermaidDiagram(rootState) {
        const lines = [
            "flowchart TD"
        ];
        const classes = [];
        // Add root nodes
        const rootLabel = this.getNodeLabel(rootState);
        const rootClass = this.getNodeClass(rootState);
        lines.push(`${this.INDENT}root["${rootLabel}"]`);
        classes.push(`${this.INDENT}class root ${rootClass}`);
        // Add subnodes
        const subNodes = this.generateMermaidSubtree(rootState, rootState.identifier, 1, classes);
        if (subNodes) lines.push(subNodes);
        if (classes.length > 0) lines.push("", ...classes);
        return lines.join("\n");
    }
    /**
     * Recursively generates mermaid diagram nodes for a composite state's substates.
     * @param state - The state to generate diagram nodes for
     * @param parentId - The ID of the parent node in the diagram
     * @param depth - The current depth in the state hierarchy (for indentation)
     * @param classes - Array to accumulate class definitions for states
     * @returns The generated mermaid diagram string for this subtree
     */ static generateMermaidSubtree(state, parentId, depth, classes) {
        if (!this.hasSubstates(state)) return "";
        const lines = [];
        const indent = this.INDENT.repeat(depth);
        for (const StateClass of state.definition.registry) {
            const identifier = StateClass.identifier;
            const nodeId = `${parentId}-${identifier}`;
            const substate = state.getSubstate(StateClass);
            const label = this.getNodeLabel(substate);
            const nodeClass = this.getNodeClass(substate);
            lines.push(`${indent}${nodeId}["${label}"]`, `${indent}${parentId} --> ${nodeId}`);
            classes.push(`${indent}class ${nodeId} ${nodeClass}`);
            if (!this.hasSubstates(substate)) continue;
            const diagram = this.generateMermaidSubtree(substate, nodeId, depth + 1, classes);
            if (diagram) lines.push(diagram);
        }
        return lines.join("\n");
    }
    /**
     * Gets the label for a state node in the diagram.
     * @param state - The state to get the label for
     * @returns The label string for the state node
     */ static getNodeLabel(state) {
        const isLocked = state instanceof Composite && state.isLocked;
        const lockPrefix = isLocked ? "🔒" : "";
        let label = `${lockPrefix}${state.definition.identifier}`;
        const score = state.computeScore();
        if (score === null) return label;
        const scoreSuffix = `(${score.toFixed(2)})`;
        label = `${label}\n${scoreSuffix}`;
        return label;
    }
    /**
     * Gets the style for a state node in the diagram.
     * @param state - The state to get the style for
     * @returns The style string for the state node
     */ static getNodeClass(state) {
        if (state.isActive) return "active";
        return "inactive";
    }
    /**
     * Type guard to check if a state is a composite state with substates.
     * @param state - The state to check
     * @returns True if the state is a CompositeState with a non-empty registry
     */ static hasSubstates(state) {
        return state instanceof Composite && state.definition.registry.length > 0;
    }
    /**
     * Type guard to check if a composite state has an active substate.
     * @param state - The state to check
     * @returns True if the state is a CompositeState with a non-null current substate
     */ static hasCurrentSubstate(state) {
        return state instanceof Composite && state.currentSubstate !== null;
    }
}
StateUtils.INDENT = " ".repeat(4);
export { StateUtils as default };