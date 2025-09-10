import winston from 'winston';

// Configure logger
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Format price data for display and storage
export function formatPriceData(symbol, price, timestamp = new Date()) {
  const coinName = symbol.replace('USDT', '');
  const formattedTimestamp = timestamp instanceof Date ? timestamp.toISOString() : timestamp;
  return `${coinName}|${price}|${formattedTimestamp}`;
}

// Parse Bybit ticker data
export function parseTickerData(data) {
  try {
    if (data.topic && data.topic.includes('tickers')) {
      const tickerData = data.data;
      if (tickerData && tickerData.symbol && tickerData.lastPrice) {
        return {
          symbol: tickerData.symbol,
          price: tickerData.lastPrice,
          timestamp: new Date(parseInt(tickerData.updatedTime || Date.now()))
        };
      }
    }
  } catch (error) {
    logger.error('Error parsing ticker data:', error);
  }
  return null;
}

// Validate coin symbol
export function validateCoinSymbol(symbol) {
  // Check if symbol matches pattern and ends with USDT
  return typeof symbol === 'string' && 
         symbol.length > 4 && 
         symbol.endsWith('USDT');
}

// Exponential backoff for reconnection
export function getBackoffDelay(attemptNumber, baseDelay = 1000, maxDelay = 30000) {
  const delay = Math.min(baseDelay * Math.pow(2, attemptNumber), maxDelay);
  // Add some jitter to prevent thundering herd
  return delay + Math.random() * 1000;
}

// Graceful shutdown handler
export async function setupGracefulShutdown(cleanup) {
  const signals = ['SIGINT', 'SIGTERM', 'SIGQUIT'];
  
  signals.forEach(signal => {
    process.on(signal, async () => {
      logger.info(`Received ${signal}, starting graceful shutdown...`);
      try {
        await cleanup();
        logger.info('Graceful shutdown completed');
        process.exit(0);
      } catch (error) {
        logger.error('Error during shutdown:', error);
        process.exit(1);
      }
    });
  });
}