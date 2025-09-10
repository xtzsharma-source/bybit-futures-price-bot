import { createClient } from 'redis';
import { logger } from './utils.js';

class RedisManager {
  constructor(config = {}) {
    this.config = {
      host: config.host || process.env.REDIS_HOST || 'localhost',
      port: config.port || process.env.REDIS_PORT || 6379,
      password: config.password || process.env.REDIS_PASSWORD || undefined,
      db: config.db || process.env.REDIS_DB || 0
    };
    
    this.client = null;
    this.isConnected = false;
  }

  async connect() {
    try {
      const url = this.config.password 
        ? `redis://:${this.config.password}@${this.config.host}:${this.config.port}/${this.config.db}`
        : `redis://${this.config.host}:${this.config.port}/${this.config.db}`;

      this.client = createClient({
        url,
        socket: {
          reconnectStrategy: (retries) => {
            if (retries > 10) {
              logger.error('Redis: Max reconnection attempts reached');
              return new Error('Max reconnection attempts reached');
            }
            const delay = Math.min(retries * 100, 3000);
            logger.info(`Redis: Reconnecting in ${delay}ms (attempt ${retries})`);
            return delay;
          }
        }
      });

      // Set up event handlers
      this.client.on('error', (err) => {
        logger.error('Redis Client Error:', err);
        this.isConnected = false;
      });

      this.client.on('connect', () => {
        logger.info('Redis: Connecting...');
      });

      this.client.on('ready', () => {
        logger.info('Redis: Connected and ready');
        this.isConnected = true;
      });

      this.client.on('end', () => {
        logger.info('Redis: Connection closed');
        this.isConnected = false;
      });

      await this.client.connect();
      return true;
    } catch (error) {
      logger.error('Failed to connect to Redis:', error);
      throw error;
    }
  }

  async storePriceData(coinName, price, timestamp) {
    if (!this.isConnected) {
      // Silently skip storage when Redis is not connected
      return false;
    }

    try {
      // Simple key structure: bybit:COINNAME -> price
      const key = `bybit:${coinName}`;
      
      // Store only the price value
      await this.client.set(key, price.toString());
      
      logger.debug(`Updated price for ${coinName}: ${price}`);
      return true;
    } catch (error) {
      logger.error(`Failed to store price for ${coinName}:`, error);
      return false;
    }
  }

  async getLatestPrice(coinName) {
    if (!this.isConnected) {
      logger.warn('Redis not connected');
      return null;
    }

    try {
      const key = `bybit:${coinName}`;
      const value = await this.client.get(key);
      
      if (value) {
        return { price: parseFloat(value), coinName };
      }
      return null;
    } catch (error) {
      logger.error(`Failed to get latest price for ${coinName}:`, error);
      return null;
    }
  }

  async getHistoricalPrices(coinName, startTime, endTime) {
    if (!this.isConnected) {
      logger.warn('Redis not connected');
      return [];
    }

    try {
      const results = await this.client.zRangeByScore(
        `crypto:timeseries:${coinName}`,
        startTime,
        endTime,
        { WITHSCORES: false }
      );
      
      return results.map(entry => {
        const [timestamp, price] = entry.split(':');
        return {
          timestamp: parseInt(timestamp),
          price: parseFloat(price)
        };
      });
    } catch (error) {
      logger.error(`Failed to get historical prices for ${coinName}:`, error);
      return [];
    }
  }

  async ping() {
    if (!this.isConnected || !this.client) {
      return false;
    }
    
    try {
      await this.client.ping();
      return true;
    } catch (error) {
      logger.error('Redis ping failed:', error);
      return false;
    }
  }

  async disconnect() {
    if (this.client) {
      try {
        await this.client.quit();
        logger.info('Redis: Disconnected');
      } catch (error) {
        logger.error('Error disconnecting from Redis:', error);
      }
    }
  }
}

export default RedisManager;