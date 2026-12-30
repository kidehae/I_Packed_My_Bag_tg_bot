import { logger } from '../config/logger';
import type { TimeoutOutcome, TimeoutService } from '../services/timeoutService';

export class TimeoutScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isSweeping = false;
  private stopped = false;

  constructor(
    private readonly timeoutService: TimeoutService,
    private readonly intervalMs: number,
    private readonly onOutcome: (outcome: TimeoutOutcome) => Promise<void>
  ) {}

  async recoverOnStartup(): Promise<void> {
    const activeCount = await this.timeoutService.getActivePlayingCount();
    logger.info('Recovering active games from database', { activePlayingGames: activeCount });
    await this.sweep();
  }

  start(): void {
    if (this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.sweep();
    }, this.intervalMs);
    this.timer.unref?.();
    logger.info('Timeout scheduler started', { intervalMs: this.intervalMs });
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('Timeout scheduler stopped');
    }
  }

  async sweep(): Promise<void> {
    if (this.isSweeping || this.stopped) return;
    this.isSweeping = true;
    try {
      const outcomes = await this.timeoutService.processExpiredGames();
      for (const outcome of outcomes) {
        try {
          await this.onOutcome(outcome);
        } catch (err) {
          logger.error('Failed to deliver timeout notification', {
            gameId: outcome.game.id,
            error: err,
          });
        }
      }
    } catch (err) {
      logger.error('Timeout sweep failed', { error: err });
    } finally {
      this.isSweeping = false;
    }
  }
}
