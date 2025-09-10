# Crypto Futures Price Bot

A production-ready Node.js application that fetches real-time cryptocurrency futures prices from Bybit exchange and stores them in Redis.

## Features

- 🚀 Real-time WebSocket connection to Bybit futures market
- 💾 Redis storage for price data with time-series support
- 🔄 Automatic reconnection with exponential backoff
- 📝 Dynamic configuration with hot-reload support
- 🏥 Health check endpoints for monitoring
- 📊 Structured logging with Winston
- 🛡️ Comprehensive error handling
- ⚡ Graceful shutdown handling

## Prerequisites

- Node.js >= 18.0.0
- Redis server
- npm or yarn

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd crypto-futures-price-bot
```

2. Install dependencies:
```bash
npm install
```

3. Create `.env` file from example:
```bash
cp .env.example .env
```

4. Configure your environment variables in `.env`:
```env
# Bybit WebSocket Configuration
BYBIT_WS_URL=wss://stream.bybit.com/v5/public/linear

# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# Application Configuration
LOG_LEVEL=info
ENABLE_HEALTH_CHECK=true
HEALTH_CHECK_PORT=3000

# Reconnection Configuration
RECONNECT_INTERVAL_MS=5000
RECONNECT_MAX_ATTEMPTS=10
```

## Configuration

### Adding/Removing Coins

Edit the `config/coins.json` file to add or remove cryptocurrency pairs:

```json
{
  "coins": [
    "BTCUSDT",
    "ETHUSDT",
    "SOLUSDT",
    "BNBUSDT",
    "DOGEUSDT"
  ]
}
```

**Note:** 
- All coins must be USDT perpetual futures pairs
- Changes are automatically detected and applied without restart
- Invalid symbols are filtered out with warnings

## Usage

### Starting the Application

Production mode:
```bash
npm start
```

Development mode (with auto-reload):
```bash
npm run dev
```

### Console Output

The application displays real-time prices in the format:
```
BTC|67250.50|2024-09-09T15:30:25.123Z
ETH|2580.75|2024-09-09T15:30:25.456Z
SOL|142.30|2024-09-09T15:30:25.789Z
```

### Health Check Endpoints

When `ENABLE_HEALTH_CHECK=true`:

- **GET /health** - Basic health check
  ```bash
  curl http://localhost:3000/health
  ```

- **GET /status** - Detailed status with latest prices
  ```bash
  curl http://localhost:3000/status
  ```

## Redis Data Structure

### Key Patterns

1. **Latest Prices**: `crypto:latest:{COIN}`
   - Example: `crypto:latest:BTC`
   - Value: `"67250.50|2024-09-09T15:30:25.123Z"`

2. **Historical Prices**: `crypto:prices:{COIN}:{TIMESTAMP_MS}`
   - Example: `crypto:prices:BTC:1725894625123`
   - Value: `"67250.50"`
   - TTL: 7 days

3. **Time Series**: `crypto:timeseries:{COIN}`
   - Sorted set for time-series queries
   - Score: timestamp in milliseconds
   - Value: `"{TIMESTAMP}:{PRICE}"`
   - Maintains last 10,000 entries

### Querying Redis Data

Get latest price:
```bash
redis-cli GET crypto:latest:BTC
```

Get historical prices (time range):
```bash
redis-cli ZRANGEBYSCORE crypto:timeseries:BTC {start_timestamp} {end_timestamp}
```

## Project Structure

```
crypto-price-bot/
├── src/
│   ├── index.js           # Main application entry point
│   ├── websocket.js       # Bybit WebSocket client
│   ├── redis.js           # Redis connection manager
│   ├── health.js          # Health check server
│   └── utils.js           # Utility functions and logger
├── config/
│   └── coins.json         # Configurable coin list
├── package.json           # Project dependencies
├── .env.example           # Environment variables template
├── .env                   # Environment variables (create from .env.example)
└── README.md              # Documentation
```

## Architecture

### Components

1. **WebSocket Client** (`websocket.js`)
   - Manages Bybit WebSocket connection
   - Handles subscriptions and message parsing
   - Implements reconnection logic with exponential backoff
   - Maintains ping-pong heartbeat

2. **Redis Manager** (`redis.js`)
   - Handles Redis connection and operations
   - Stores latest and historical price data
   - Manages time-series data with automatic trimming
   - Implements pipeline operations for atomicity

3. **Health Check Server** (`health.js`)
   - Provides HTTP endpoints for monitoring
   - Reports WebSocket and Redis connection status
   - Returns latest prices and system metrics

4. **Configuration Watcher**
   - Monitors `coins.json` for changes
   - Hot-reloads configuration without restart
   - Validates coin symbols before subscribing

## Error Handling

- **WebSocket Disconnections**: Automatic reconnection with exponential backoff
- **Redis Connection Failures**: Graceful degradation with logging
- **Invalid Data**: Validation and filtering with detailed logging
- **Configuration Errors**: Validation with fallback to last known good config
- **System Signals**: Graceful shutdown on SIGINT, SIGTERM, SIGQUIT

## Logging

The application uses Winston for structured logging:

- **Levels**: error, warn, info, debug
- **Format**: Timestamp, colorized console output
- **Configuration**: Set `LOG_LEVEL` in `.env`

## Performance Considerations

- **WebSocket**: Single persistent connection for all subscriptions
- **Redis Pipeline**: Atomic batch operations for consistency
- **Memory Management**: Automatic trimming of time-series data
- **Connection Pooling**: Reusable connections with health monitoring
- **Efficient Parsing**: Optimized message parsing and validation

## Troubleshooting

### WebSocket Connection Issues

1. Check network connectivity to Bybit servers
2. Verify WebSocket URL in `.env`
3. Check logs for specific error messages
4. Ensure firewall allows WebSocket connections

### Redis Connection Issues

1. Verify Redis server is running:
   ```bash
   redis-cli ping
   ```
2. Check Redis configuration in `.env`
3. Verify Redis authentication if password is set
4. Check Redis memory usage and available space

### Missing Price Updates

1. Check if coins are correctly listed in `config/coins.json`
2. Verify coin symbols are valid USDT pairs
3. Check WebSocket subscription status via `/status` endpoint
4. Review logs for subscription errors

### High Memory Usage

1. Check Redis time-series data size
2. Verify automatic trimming is working
3. Monitor Node.js memory via `/status` endpoint
4. Consider adjusting data retention settings

## Development

### Running Tests

```bash
npm test
```

### Code Style

The project uses ES6 modules and modern JavaScript features. Ensure Node.js >= 18.0.0 for full compatibility.

### Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## Security Considerations

- Never commit `.env` file with sensitive credentials
- Use strong Redis passwords in production
- Implement rate limiting for health check endpoints
- Consider TLS for Redis connections in production
- Regularly update dependencies for security patches

## License

MIT

## Support

For issues, questions, or contributions, please open an issue in the repository.