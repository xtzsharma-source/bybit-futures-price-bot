import WebSocket from 'ws';
import { logger, parseTickerData, getBackoffDelay, formatPriceData } from './utils.js';

class BybitWebSocketClient {
  constructor(redisManager, config = {}) {
    this.wsUrl = config.wsUrl || process.env.BYBIT_WS_URL || 'wss://stream.bybit.com/v5/public/linear';
    this.redisManager = redisManager;
    this.ws = null;
    this.subscribedSymbols = new Set();
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = config.maxReconnectAttempts || parseInt(process.env.RECONNECT_MAX_ATTEMPTS) || 10;
    this.reconnectInterval = config.reconnectInterval || parseInt(process.env.RECONNECT_INTERVAL_MS) || 5000;
    this.pingInterval = null;
    this.pongTimeout = null;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      try {
        logger.info(`Connecting to Bybit WebSocket: ${this.wsUrl}`);
        
        this.ws = new WebSocket(this.wsUrl);
        
        this.ws.on('open', () => {
          logger.info('WebSocket connected successfully');
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.setupPingPong();
          
          // Resubscribe to previously subscribed symbols
          if (this.subscribedSymbols.size > 0) {
            const symbols = Array.from(this.subscribedSymbols);
            this.subscribedSymbols.clear(); // Clear to allow resubscription
            this.subscribeToSymbols(symbols);
          }
          
          resolve();
        });

        this.ws.on('message', async (data) => {
          try {
            const message = JSON.parse(data.toString());
            
            // Handle pong messages
            if (message.op === 'pong') {
              logger.debug('Received pong from server');
              this.clearPongTimeout();
              return;
            }
            
            // Handle subscription responses
            if (message.op === 'subscribe') {
              if (message.success === true) {
                logger.info('Subscription successful:', message.req_id);
              } else {
                logger.error('Subscription failed:', message);
              }
              return;
            }
            
            // Handle ticker data
            const tickerData = parseTickerData(message);
            if (tickerData) {
              const { symbol, price, timestamp } = tickerData;
              const coinName = symbol.replace('USDT', '');
              
              // Format and display
              const formattedData = formatPriceData(symbol, price, timestamp);
              console.log(formattedData);
              
              // Store in Redis
              await this.redisManager.storePriceData(coinName, price, timestamp);
            }
          } catch (error) {
            logger.error('Error processing message:', error);
          }
        });

        this.ws.on('error', (error) => {
          logger.error('WebSocket error:', error);
          this.isConnected = false;
          reject(error);
        });

        this.ws.on('close', (code, reason) => {
          logger.warn(`WebSocket closed. Code: ${code}, Reason: ${reason}`);
          this.isConnected = false;
          this.clearPingPong();
          
          // Attempt reconnection
          if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.scheduleReconnect();
          } else {
            logger.error('Max reconnection attempts reached. Giving up.');
          }
        });

        // Set connection timeout
        setTimeout(() => {
          if (!this.isConnected) {
            this.ws.terminate();
            reject(new Error('Connection timeout'));
          }
        }, 10000); // 10 second timeout
        
      } catch (error) {
        logger.error('Failed to create WebSocket connection:', error);
        reject(error);
      }
    });
  }

  setupPingPong() {
    // Send ping every 20 seconds
    this.pingInterval = setInterval(() => {
      if (this.isConnected && this.ws.readyState === WebSocket.OPEN) {
        const pingMessage = JSON.stringify({ op: 'ping' });
        this.ws.send(pingMessage);
        logger.debug('Sent ping to server');
        
        // Set pong timeout
        this.pongTimeout = setTimeout(() => {
          logger.error('Pong timeout - connection might be dead');
          this.ws.terminate();
        }, 10000); // 10 second timeout for pong
      }
    }, 20000);
  }

  clearPongTimeout() {
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  clearPingPong() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.clearPongTimeout();
  }

  scheduleReconnect() {
    const delay = getBackoffDelay(this.reconnectAttempts, this.reconnectInterval);
    logger.info(`Scheduling reconnection attempt ${this.reconnectAttempts + 1}/${this.maxReconnectAttempts} in ${delay}ms`);
    
    setTimeout(async () => {
      this.reconnectAttempts++;
      try {
        await this.connect();
      } catch (error) {
        logger.error('Reconnection failed:', error);
      }
    }, delay);
  }

  subscribeToSymbols(symbols) {
    if (!this.isConnected || this.ws.readyState !== WebSocket.OPEN) {
      logger.warn('WebSocket not connected. Cannot subscribe to symbols.');
      return false;
    }

    const newSymbols = symbols.filter(symbol => !this.subscribedSymbols.has(symbol));
    
    if (newSymbols.length === 0) {
      logger.info('All symbols already subscribed');
      return true;
    }

    try {
      const subscribeMessage = {
        op: 'subscribe',
        args: newSymbols.map(symbol => `tickers.${symbol}`)
      };
      
      this.ws.send(JSON.stringify(subscribeMessage));
      
      // Add to subscribed symbols
      newSymbols.forEach(symbol => this.subscribedSymbols.add(symbol));
      
      logger.info(`Subscribed to symbols: ${newSymbols.join(', ')}`);
      return true;
    } catch (error) {
      logger.error('Failed to subscribe to symbols:', error);
      return false;
    }
  }

  unsubscribeFromSymbols(symbols) {
    if (!this.isConnected || this.ws.readyState !== WebSocket.OPEN) {
      logger.warn('WebSocket not connected. Cannot unsubscribe from symbols.');
      return false;
    }

    const subscribedToRemove = symbols.filter(symbol => this.subscribedSymbols.has(symbol));
    
    if (subscribedToRemove.length === 0) {
      logger.info('No symbols to unsubscribe');
      return true;
    }

    try {
      const unsubscribeMessage = {
        op: 'unsubscribe',
        args: subscribedToRemove.map(symbol => `tickers.${symbol}`)
      };
      
      this.ws.send(JSON.stringify(unsubscribeMessage));
      
      // Remove from subscribed symbols
      subscribedToRemove.forEach(symbol => this.subscribedSymbols.delete(symbol));
      
      logger.info(`Unsubscribed from symbols: ${subscribedToRemove.join(', ')}`);
      return true;
    } catch (error) {
      logger.error('Failed to unsubscribe from symbols:', error);
      return false;
    }
  }

  updateSubscriptions(newSymbols) {
    const currentSymbols = Array.from(this.subscribedSymbols);
    const toAdd = newSymbols.filter(s => !currentSymbols.includes(s));
    const toRemove = currentSymbols.filter(s => !newSymbols.includes(s));
    
    if (toRemove.length > 0) {
      this.unsubscribeFromSymbols(toRemove);
    }
    
    if (toAdd.length > 0) {
      this.subscribeToSymbols(toAdd);
    }
  }

  disconnect() {
    logger.info('Disconnecting WebSocket...');
    this.clearPingPong();
    
    if (this.ws) {
      this.ws.removeAllListeners();
      
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.close(1000, 'Normal closure');
      } else {
        this.ws.terminate();
      }
    }
    
    this.isConnected = false;
    this.subscribedSymbols.clear();
  }

  getStatus() {
    return {
      connected: this.isConnected,
      subscribedSymbols: Array.from(this.subscribedSymbols),
      reconnectAttempts: this.reconnectAttempts
    };
  }
}

export default BybitWebSocketClient;