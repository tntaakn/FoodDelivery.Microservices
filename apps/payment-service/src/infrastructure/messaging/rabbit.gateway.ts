import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp, {
  type AmqpConnectionManager,
  type ChannelWrapper,
} from 'amqp-connection-manager';
import type { ConfirmChannel } from 'amqplib';
import {
  ATTEMPTS_HEADER,
  DEATH_REASON_HEADER,
  backoffMsForAttempt,
  dlqName,
  retryQueueName,
  retryQueuesFor,
  rmqEnvelope,
} from '@food-delivery/shared-messaging';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';

/**
 * DI token for the list of MAIN queues whose dead-letter + delayed-retry topology
 * this gateway owns. A service binds it to the queues it CONSUMES; producer-only
 * services may omit it.
 */
export const RABBIT_CONSUMER_QUEUES = Symbol('RABBIT_CONSUMER_QUEUES');

/**
 * The single AMQP gateway for a service, built on `amqp-connection-manager`
 * (background auto-reconnect) over a CONFIRM channel.
 *
 * Why hand-rolled instead of Nest's `ClientProxy`:
 *  - **Publisher Confirms** — `ChannelWrapper.sendToQueue` resolves only after the
 *    broker has acked the message (durably enqueued), not merely after it was
 *    written to the local socket buffer. That is the guarantee the outbox relay
 *    needs before it dares mark a row "published".
 *  - **Dead-letter + delayed-retry topology** — on every (re)connect it asserts a
 *    `<queue>.dlq` parking lot plus one `<queue>.retry.<ttl>ms` delay queue per
 *    backoff level, each dead-lettering back into the main queue after its TTL.
 *
 * Messages are published in the exact `{ pattern, data }` envelope a NestJS
 * `@EventPattern` consumer expects, so this gateway and Nest RMQ consumers
 * interoperate byte-for-byte.
 */
@Injectable()
export class RabbitGateway implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RabbitGateway.name);
  private readonly url: string;
  private readonly publishTimeoutMs: number;
  private readonly consumerQueues: string[];
  private connection: AmqpConnectionManager | null = null;
  private channel: ChannelWrapper | null = null;

  constructor(
    config: ConfigService,
    @Optional()
    @Inject(RABBIT_CONSUMER_QUEUES)
    consumerQueues?: string[],
  ) {
    this.url = config.getOrThrow<string>('RABBITMQ_URL');
    this.publishTimeoutMs = parseIntEnv(
      config.get<string>('RABBITMQ_PUBLISH_TIMEOUT_MS'),
      10000,
    );
    this.consumerQueues = consumerQueues ?? [];
  }

  onModuleInit(): void {
    this.connection = amqp.connect([this.url]);
    this.connection.on('connect', () => this.logger.log('RabbitGateway connected.'));
    this.connection.on('disconnect', ({ err }) =>
      this.logger.warn(`RabbitGateway disconnected: ${err ? toMessage(err) : 'unknown'}`),
    );
    // The setup runs on every (re)connect, so the DLQ + retry queues are always
    // (re)declared before we publish to them.
    this.channel = this.connection.createChannel({
      json: false,
      setup: async (ch: ConfirmChannel) => {
        for (const queue of this.consumerQueues) {
          await RabbitGateway.assertRetryTopology(ch, queue);
        }
      },
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  /** Declare a main queue's parking DLQ and one delay queue per backoff level. */
  private static async assertRetryTopology(
    ch: ConfirmChannel,
    queue: string,
  ): Promise<void> {
    await ch.assertQueue(dlqName(queue), { durable: true });
    for (const { ttlMs, name } of retryQueuesFor(queue)) {
      await ch.assertQueue(name, {
        durable: true,
        // Hold the message for ttlMs, then dead-letter it back into the main queue
        // via the default exchange (routing key = queue name).
        messageTtl: ttlMs,
        deadLetterExchange: '',
        deadLetterRoutingKey: queue,
      });
    }
  }

  /**
   * Publish an event with PUBLISHER CONFIRMS: the returned promise resolves only
   * after the broker durably accepts the message. Bounded by a timeout so a parked
   * broker fails fast instead of hanging the caller.
   */
  async publish(queue: string, pattern: string, payload: unknown): Promise<void> {
    const channel = this.requireChannel();
    const content = Buffer.from(JSON.stringify(rmqEnvelope(pattern, payload)));
    await this.withTimeout(
      channel.sendToQueue(queue, content, {
        persistent: true,
        contentType: 'application/json',
      }),
      `publish ${pattern} -> ${queue}`,
    );
  }

  /**
   * Re-publish a failed delivery to the backoff-matched retry queue. It waits out
   * the TTL there, then dead-letters back into the main queue for another attempt
   * — delayed redelivery instead of a tight requeue loop.
   */
  async scheduleRetry(
    queue: string,
    content: Buffer,
    headers: Record<string, unknown> | undefined,
    nextAttempt: number,
  ): Promise<void> {
    const channel = this.requireChannel();
    const ttlMs = backoffMsForAttempt(nextAttempt);
    await this.withTimeout(
      channel.sendToQueue(retryQueueName(queue, ttlMs), content, {
        persistent: true,
        headers: { ...(headers ?? {}), [ATTEMPTS_HEADER]: nextAttempt },
      }),
      `retry attempt ${nextAttempt} -> ${retryQueueName(queue, ttlMs)}`,
    );
  }

  /** Park a poison / retry-exhausted message in the queue's DLQ for inspection. */
  async park(
    queue: string,
    content: Buffer,
    headers: Record<string, unknown> | undefined,
    reason: string,
  ): Promise<void> {
    const channel = this.requireChannel();
    await this.withTimeout(
      channel.sendToQueue(dlqName(queue), content, {
        persistent: true,
        headers: { ...(headers ?? {}), [DEATH_REASON_HEADER]: reason.slice(0, 500) },
      }),
      `park -> ${dlqName(queue)}`,
    );
  }

  private requireChannel(): ChannelWrapper {
    if (!this.channel) {
      throw new ServiceUnavailableException('RabbitMQ chưa sẵn sàng.');
    }
    return this.channel;
  }

  private async withTimeout(promise: Promise<unknown>, label: string): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new ServiceUnavailableException(`RabbitMQ confirm timeout: ${label}`)),
        this.publishTimeoutMs,
      );
    });
    try {
      await Promise.race([promise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
