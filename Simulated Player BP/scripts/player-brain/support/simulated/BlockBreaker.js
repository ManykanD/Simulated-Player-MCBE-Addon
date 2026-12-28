/**
 * Script block breaker for Simulated Player.
 * Calls ArtificialPlayer.breakBlock / stopBreakingBlock instead of a block_breaker entity.
 */
export class BlockBreaker {
    /**
     * @param {import('../../../classes/ArtificialPlayer.js').ArtificialPlayer} bot
     * @param {{x:number,y:number,z:number}} blockLocation
     * @param {import('@minecraft/server').Direction} [direction]
     */
    constructor(bot, blockLocation, direction) {
        this.bot = bot;
        this.blockLocation = blockLocation;
        this.direction = direction;
        this._valid = true;
        this.started = false;
    }

    get isValid() { return this._valid && !!this.bot?.isValid; }

    /** Start mining. SimulatedPlayer keeps swinging until stop() or the block breaks. */
    start() {
        if (!this.isValid || !this.blockLocation) return false;
        try {
            this.bot.lookAt?.(this.blockLocation);
            this.started = this.bot.breakBlock(this.blockLocation, this.direction) === true;
            return this.started;
        } catch {
            return false;
        }
    }

    stop() {
        try { this.bot?.stopBreakingBlock?.(); } catch { /* already stopped */ }
        this.started = false;
    }

    remove() {
        this.stop();
        this._valid = false;
        return true;
    }
}

export function createBlockBreaker(bot, blockLocation, direction) {
    return new BlockBreaker(bot, blockLocation, direction);
}
