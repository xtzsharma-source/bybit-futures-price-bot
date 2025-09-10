import http from 'http';
import { logger } from './utils.js';

class HealthCheckServer {
  constructor(wsClient, redisManager, port = 3000) {
    this.wsClient = wsClient;
    this.redisManager = redisManager;
    this.port = port || parseInt(process.env.HEALTH_CHECK_PORT) || 3000;
    this.server = null;
  }

  start() {
    if (process.env.ENABLE_HEALTH_CHECK !== 'true') {
      logger.info('Health check server disabled');
      return;
    }

    this.server = http.createServer(async (req, res) => {
      if (req.url === '/health' && req.method === 'GET') {
        await this.handleHealthCheck(req, res);
      } else if (req.url === '/status' && req.method === 'GET') {
        await this.handleStatus(req, res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    this.server.listen(this.port, () => {
      logger.info(`Health check server listening on port ${this.port}`);
    });
  }

  async handleHealthCheck(req, res) {
    const wsStatus = this.wsClient.getStatus();
    const redisConnected = await this.redisManager.ping();
    
    const isHealthy = wsStatus.connected && redisConnected;
    const status = isHealthy ? 'healthy' : 'unhealthy';
    
    const response = {
      status,
      timestamp: new Date().toISOString(),
      services: {
        websocket: {
          connected: wsStatus.connected,
          subscribedSymbols: wsStatus.subscribedSymbols.length,
          reconnectAttempts: wsStatus.reconnectAttempts
        },
        redis: {
          connected: redisConnected
        }
      }
    };

    res.writeHead(isHealthy ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(response, null, 2));
  }

  async handleStatus(req, res) {
    const wsStatus = this.wsClient.getStatus();
    const redisConnected = await this.redisManager.ping();
    
    // Get latest prices for all subscribed symbols
    const latestPrices = {};
    for (const symbol of wsStatus.subscribedSymbols) {
      const coinName = symbol.replace('USDT', '');
      const latestPrice = await this.redisManager.getLatestPrice(coinName);
      if (latestPrice) {
        latestPrices[coinName] = latestPrice;
      }
    }
    
    const response = {
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage(),
      websocket: wsStatus,
      redis: {
        connected: redisConnected
      },
      latestPrices
    };

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(response, null, 2));
  }

  stop() {
    if (this.server) {
      logger.info('Stopping health check server...');
      this.server.close();
    }
  }
}

export default HealthCheckServer;