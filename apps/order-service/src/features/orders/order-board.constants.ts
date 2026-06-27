import { parseIntEnv } from '../../common/util/parse-int-env';

/**
 * Max rows any board query (customer orders, restaurant board, shipper board)
 * returns. Every list is "newest-first, capped" so a large order table (e.g. the
 * evaluation dataset) can never make a single board fetch unbounded — which was
 * what let the shipper board return tens of thousands of rows and stall the DB.
 * Env-overridable (`ORDER_BOARD_LIMIT`) for tuning; defaults to 20.
 */
export const ORDER_BOARD_LIMIT = parseIntEnv(process.env.ORDER_BOARD_LIMIT, 20);
