import { PlayerBrainComponent } from './PlayerBrainComponent.js';

/**
 * AI Players-compatible component entry point. The constructor's `entity`
 * argument is always the native Entity/SimulatedPlayer. The ArtificialPlayer wrapper is
 * passed separately as `controller` for convenience methods only.
 */
export class BigBrainComponent extends PlayerBrainComponent {
  constructor(entity, options = {}) {
    super(entity, {
      owner: options.owner ?? null,
      controller: options.controller ?? null,
    });
  }
}

export default BigBrainComponent;
