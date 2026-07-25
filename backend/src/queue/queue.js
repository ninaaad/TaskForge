const { Queue } = require('bullmq');
const connection = require('../config/redis');

const jobQueue = new Queue('taskforge-jobs', {
    connection,
    defaultJobOptions: {

        attempts: 1,

        removeOnComplete: 100,
        removeOnFail: 100
    }
});

module.exports = jobQueue;