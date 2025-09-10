import dotenv from 'dotenv';
import { promises as fs } from 'fs';
import { watch } from 'chokidar';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger, validateCoinSymbol, setupGracefulShutdown } from './utils.js';
import RedisManager from './redis.js';
import BybitWebSocketClient from './websocket.js';
import HealthCheckServer from './health.js';

// Load environment variables
dotenv.config();

// Get current directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class CryptoPriceBot {
  constructor() {
    this.redisManager = new RedisManager();
    this.wsClient = new BybitWebSocketClient(this.redisManager);
    this.healthServer = new HealthCheckServer(this.wsClient, this.redisManager);
    this.configPath = path.join(__dirname, '..', 'config', 'coins.json');
    this.configWatcher = null;
    this.currentConfig = { coins: [] };
  }

  async loadConfig() {
    try {
      const configData = await fs.readFile(this.configPath, 'utf8');
      const config = JSON.parse(configData);
      
      // Validate coins
      const validCoins = config.coins.filter(coin => {
        const isValid = validateCoinSymbol(coin);
        if (!isValid) {
          logger.warn(`Invalid coin symbol: ${coin}`);
        }
        return isValid;
      });
      
      this.currentConfig = { coins: validCoins };
      logger.info(`Loaded configuration with ${validCoins.length} coins: ${validCoins.join(', ')}`);
      
      return validCoins;
    } catch (error) {
      logger.error('Failed to load configuration:', error);
      throw error;
    }
  }

  setupConfigWatcher() {
    logger.info('Setting up configuration file watcher...');
    
    this.configWatcher = watch(this.configPath, {
      persistent: true,
      ignoreInitial: true
    });

    this.configWatcher.on('change', async () => {
      logger.info('Configuration file changed, reloading...');
      
      try {
        const newCoins = await this.loadConfig();
        
        // Update WebSocket subscriptions
        if (this.wsClient.isConnected) {
          this.wsClient.updateSubscriptions(newCoins);
        }
      } catch (error) {
        logger.error('Failed to reload configuration:', error);
      }
    });

    this.configWatcher.on('error', (error) => {
      logger.error('Config watcher error:', error);
    });
  }

  async initialize() {
    try {
      logger.info('=================================================');
      logger.info('Crypto Futures Price Bot - Starting...');
      logger.info('=================================================');
      
      // Load initial configuration
      const coins = await this.loadConfig();
      
      // Connect to Redis
      logger.info('Connecting to Redis...');
      await this.redisManager.connect();
      
      // Connect to WebSocket
      logger.info('Connecting to Bybit WebSocket...');
      await this.wsClient.connect();
      
      // Subscribe to initial coins
      this.wsClient.subscribeToSymbols(coins);
      
      // Setup config watcher
      this.setupConfigWatcher();
      
      // Start health check server
      this.healthServer.start();
      
      // Setup graceful shutdown
      setupGracefulShutdown(async () => {
        await this.shutdown();
      });
      
      logger.info('=================================================');
      logger.info('Bot initialized successfully!');
      logger.info('Receiving real-time prices...');
      logger.info('=================================================');
      
    } catch (error) {
      logger.error('Failed to initialize bot:', error);
      throw error;
    }
  }

  async shutdown() {
    logger.info('Starting shutdown process...');
    
    // Stop health check server
    this.healthServer.stop();
    
    // Stop config watcher
    if (this.configWatcher) {
      await this.configWatcher.close();
    }
    
    // Disconnect WebSocket
    this.wsClient.disconnect();
    
    // Disconnect Redis
    await this.redisManager.disconnect();
    
    logger.info('Shutdown complete');
  }

  async run() {
    try {
      await this.initialize();
      
      // Keep the process running
      process.stdin.resume();
      
    } catch (error) {
      logger.error('Fatal error:', error);
      process.exit(1);
    }
  }
}

// Start the bot
const bot = new CryptoPriceBot();
bot.run().catch(error => {
  logger.error('Unhandled error:', error);
  process.exit(1);
});