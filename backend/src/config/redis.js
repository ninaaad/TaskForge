const IORedis = require('ioredis');
require('dotenv').config();

const connection = new IORedis(process.env.REDIS_URL, {
    maxRetriesPerRequest: null
});

connection.on('connect', () => console.log('Connected to Redis'));
connection.on('error', (err) => console.error('Redis connection error:', err));

module.exports = connection;

// connection.ping().then((res) => console.log('Redis PING response:', res));