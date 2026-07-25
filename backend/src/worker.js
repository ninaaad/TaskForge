require('dns').setDefaultResultOrder('ipv4first');

const pool = require('./config/db');
const jobQueue = require('./queue/queue');
const { withTimeout } = require('./utils/withTimeout');
const { Worker } = require('bullmq');
const connection = require('./config/redis');
const { processNotificationJob } = require('./queue/handlers/notification.handler');
const { processWebhookJob } = require('./queue/handlers/webhook.handler');
const { processReportJob } = require('./queue/handlers/report.handler');

const express = require('express');
const healthApp = express();
healthApp.get('/', (req, res) => res.send('Worker is alive'));
healthApp.listen(process.env.PORT || process.env.WORKER_PORT || 10001, () => {
    console.log('Worker health-check endpoint listening');
});

const worker = new Worker('taskforge-jobs', async (job) => {
    const { jobId, type } = job.data;

    console.log(`Processing job ${jobId} of type ${type}`);

    if (type === 'NOTIFICATION') {
        await processNotificationJob(jobId);
    } else if (type === 'WEBHOOK_DELIVERY') {
        await processWebhookJob(jobId);
    } else if (type === 'REPORT_GENERATION') {
        await processReportJob(jobId);
    }

}, { connection });

worker.on('completed', (job) => {
    console.log(`BullMQ job ${job.id} finished — actual outcome (COMPLETED/RETRYING/DEAD_LETTERED) lives in Postgres`);
});

worker.on('failed', (job, err) => {

    console.error(`BullMQ job ${job?.id} errored unexpectedly (outside the handler's own error handling):`, err.message);
});

async function checkForDueRetries() {
    try {
        const result = await pool.query(
            `UPDATE jobs
             SET scheduled_for = NULL
             WHERE status = 'RETRYING' AND scheduled_for <= NOW()
             RETURNING id, job_type`
        );

        for (const job of result.rows) {
            console.log(`Re-queueing job ${job.id} — retry delay elapsed`);
            try {
                await withTimeout(
                    jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                    5000,
                    'enqueue'
                );
            } catch (queueErr) {
                console.error(`Failed to re-queue job ${job.id} — scheduled_for is already cleared, next reconciliation sweep will retry it:`, queueErr.message);
            }
        }
    } catch (err) {
        console.error('Retry check error:', err);
    }
}

async function reconcileStaleJobs() {
    try {
        const orphanedProcessing = await pool.query(
            `UPDATE jobs
             SET status = 'RETRYING', scheduled_for = NOW(),
                 last_error = 'Recovered after worker restart — previous attempt never finished',
                 updated_at = NOW()
             WHERE status = 'PROCESSING' AND updated_at <= NOW() - INTERVAL '2 minutes'
             RETURNING id`
        );
        if (orphanedProcessing.rows.length > 0) {
            console.log(`Recovered ${orphanedProcessing.rows.length} job(s) stuck in PROCESSING`);
        }

        const orphanedRetrying = await pool.query(
            `UPDATE jobs
             SET scheduled_for = NOW()
             WHERE status = 'RETRYING' AND scheduled_for IS NULL AND updated_at <= NOW() - INTERVAL '2 minutes'
             RETURNING id`
        );
        if (orphanedRetrying.rows.length > 0) {
            console.log(`Recovered ${orphanedRetrying.rows.length} job(s) stuck in RETRYING with no scheduled_for`);
        }

        const stalePending = await pool.query(
            `SELECT id, job_type FROM jobs
             WHERE status = 'PENDING' AND created_at <= NOW() - INTERVAL '2 minutes'`
        );
        for (const job of stalePending.rows) {
            console.log(`Re-enqueueing stale PENDING job ${job.id}`);
            try {
                await withTimeout(
                    jobQueue.add('process-job', { jobId: job.id, type: job.job_type }),
                    5000,
                    'enqueue'
                );
            } catch (queueErr) {
                console.error(`Failed to re-enqueue job ${job.id} — it's still PENDING, will retry on the next sweep:`, queueErr.message);
            }
        }
    } catch (err) {
        console.error('Reconciliation error:', err);
    }
}

reconcileStaleJobs();

setInterval(checkForDueRetries, 30 * 1000);
setInterval(reconcileStaleJobs, 2 * 60 * 1000);

console.log('Retry scheduler active — checking every 30 seconds');
console.log('Reconciliation sweep active — checking every 2 minutes');
console.log('Worker is running and listening for jobs...');